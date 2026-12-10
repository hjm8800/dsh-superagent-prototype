"""服务层测试：导入、项目列表、预览、生成、模板切换。"""

from __future__ import annotations

from pathlib import Path

import pytest
from openpyxl import load_workbook

from recordgen.builtin_template import build_builtin_template
from recordgen.service import RecordService, ServiceError


@pytest.fixture()
def service(tmp_path: Path, demo_files) -> RecordService:
    svc = RecordService(tmp_path / "data")
    svc.import_files(
        Path(demo_files["requisitions"]).read_bytes(),
        Path(demo_files["demands"]).read_bytes(),
    )
    return svc


def test_projects_and_status(service):
    projects = service.projects()
    assert [project.code for project in projects] == ["DEMO-2026-001", "DEMO-2026-002"]
    first = projects[0]
    assert first.material_count == 9
    assert first.demand_count == 8
    assert first.requisition_count == 8

    status = service.status()
    assert status["requisition"]["loaded"] is True
    assert status["demand"]["loaded"] is True
    assert status["template"]["loaded"] is False
    assert status["project_count"] == 2


def test_preview(service):
    preview = service.preview("DEMO-2026-001")
    assert preview["project"]["code"] == "DEMO-2026-001"
    assert len(preview["rows"]) == 9
    assert preview["summary"]["device_count"] == 1
    assert preview["template_capacity"] is None  # 还没模板


def test_generate_requires_template(service):
    with pytest.raises(ServiceError):
        service.generate("DEMO-2026-001")


def test_generate_with_builtin_template(service):
    service.use_builtin_template()
    content, filename, stats = service.generate("DEMO-2026-001")
    assert content[:2] == b"PK"
    assert filename.endswith(".xlsx")
    assert "DEMO-2026-001" in filename
    assert stats["rows"] == 9

    # 写盘后用 openpyxl 检查
    output = Path(service.data_dir) / "out.xlsx"
    output.write_bytes(content)
    wb = load_workbook(output)
    ws = wb.worksheets[0]
    assert ws["C2"].value.startswith("演示项目A")
    assert ws["C3"].value == "DEMO-2026-001"
    assert ws["C9"].value.startswith("10kV油浸变压器")
    assert ws["A9"].value == 1


def test_upload_template_keeps_style(service, tmp_path):
    template_path = tmp_path / "飞书模板.xlsx"
    build_builtin_template(template_path, data_rows=30)
    layout = service.import_template(template_path.read_bytes())
    assert layout.capacity == 30
    assert service.status()["template"]["builtin"] is False

    content, _, stats = service.generate("DEMO-2026-001")
    assert stats["rows"] == 9
    output = tmp_path / "out.xlsx"
    output.write_bytes(content)
    ws = load_workbook(output).worksheets[0]
    assert ws["C2"].value.startswith("演示项目A")


def test_custom_project_name_and_type_override(service):
    service.use_builtin_template()
    content, filename, _ = service.generate(
        "DEMO-2026-001",
        project_name="自定义项目名称（测试）",
        type_overrides={"C型线夹（演示），CT-70-70": "设备"},
    )
    assert "自定义项目名称" in filename
    output = Path(service.data_dir) / "custom.xlsx"
    output.write_bytes(content)
    ws = load_workbook(output).worksheets[0]
    assert ws["C2"].value == "自定义项目名称（测试）"
    # C 型线夹在数据区第 3 行
    assert ws["F11"].value == "设备"


def test_missing_project_raises(service):
    with pytest.raises(ServiceError):
        service.preview("NOT-EXIST")
