"""Web API 测试：用 FastAPI TestClient 跑一遍页面用到的接口。"""

from __future__ import annotations

import importlib
import io
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

APP_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture()
def app_client(tmp_path, monkeypatch):
    monkeypatch.setenv("MATERIAL_RECORD_DATA_DIR", str(tmp_path / "data"))
    sys.modules.pop("app", None)
    module = importlib.import_module("app")
    with TestClient(module.app) as client:
        yield client
    sys.modules.pop("app", None)


def test_index_page(app_client):
    response = app_client.get("/")
    assert response.status_code == 200
    assert "工程物资全过程管理记录表生成器" in response.text
    assert "/static/app.js" in response.text


def test_status_has_builtin_template(app_client):
    body = app_client.get("/api/status").json()
    assert body["template"]["loaded"] is True
    assert body["template"]["builtin"] is True


def test_demo_data_then_projects_and_preview(app_client):
    response = app_client.post("/api/demo-data")
    assert response.status_code == 200
    body = response.json()
    assert len(body["projects"]) == 2

    projects = app_client.get("/api/projects").json()["projects"]
    assert {project["code"] for project in projects} == {"DEMO-2026-001", "DEMO-2026-002"}

    preview = app_client.get("/api/preview", params={"code": "DEMO-2026-001"}).json()
    assert len(preview["rows"]) == 9
    assert preview["project"]["name"].startswith("演示项目A")
    assert preview["capacity_ok"] is True


def test_generate_downloads_xlsx(app_client):
    app_client.post("/api/demo-data")
    response = app_client.get(
        "/api/generate",
        params={"code": "DEMO-2026-002", "name": "演示项目B（改名测试）"},
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(
        "application/vnd.openxmlformats"
    )
    disposition = response.headers["content-disposition"]
    assert "filename*=UTF-8''" in disposition
    assert ".xlsx" in disposition

    wb = load_workbook(io.BytesIO(response.content))
    ws = wb.worksheets[0]
    assert ws["C2"].value == "演示项目B（改名测试）"
    assert ws["C3"].value == "DEMO-2026-002"


def test_generate_unknown_project_returns_400(app_client):
    app_client.post("/api/demo-data")
    response = app_client.get("/api/generate", params={"code": "NO-SUCH"})
    assert response.status_code == 400


def test_import_data_files(app_client, demo_files):
    with open(demo_files["requisitions"], "rb") as handle:
        requisition_bytes = handle.read()
    with open(demo_files["demands"], "rb") as handle:
        demand_bytes = handle.read()

    response = app_client.post(
        "/api/import-data",
        files={
            "requisitions": (
                "综合领料查询明细.xlsx",
                requisition_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            ),
            "demands": (
                "需求计划查询列表.xlsx",
                demand_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            ),
        },
    )
    assert response.status_code == 200
    status = response.json()["status"]
    assert status["requisition"]["rows"] == 10
    assert status["demand"]["rows"] == 10
    assert status["project_count"] == 2


def test_import_template_replaces_builtin(app_client, tmp_path):
    template_path = tmp_path / "上传模板.xlsx"
    from recordgen.builtin_template import build_builtin_template

    build_builtin_template(template_path, data_rows=40)
    app_client.post("/api/demo-data")
    with open(template_path, "rb") as handle:
        content = handle.read()
    response = app_client.post(
        "/api/import-template",
        files={
            "template": (
                "工程物资全过程管理记录表.xlsx",
                content,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert response.status_code == 200
    assert response.json()["layout"]["capacity"] == 40
    status = app_client.get("/api/status").json()
    assert status["template"]["builtin"] is False

    # 恢复内置模板
    response = app_client.post("/api/use-builtin-template")
    assert response.status_code == 200
    assert app_client.get("/api/status").json()["template"]["builtin"] is True


def test_import_bad_template_returns_400(app_client, tmp_path):
    from openpyxl import Workbook

    wb = Workbook()
    wb.active["A1"] = "不是记录表"
    path = tmp_path / "bad.xlsx"
    wb.save(path)
    with open(path, "rb") as handle:
        content = handle.read()
    response = app_client.post(
        "/api/import-template",
        files={"template": ("bad.xlsx", content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert response.status_code == 400
    assert "模板" in response.json()["detail"]
