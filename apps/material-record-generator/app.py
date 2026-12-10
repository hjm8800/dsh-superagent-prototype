"""工程物资全过程管理记录表生成器 —— 本地网页服务。

运行：python -m uvicorn app:app --host 127.0.0.1 --port 8092
打开：http://127.0.0.1:8092
"""

from __future__ import annotations

import io
import json
import os
import shutil
import tempfile
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from recordgen.service import RecordService, ServiceError, safe_filename

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("MATERIAL_RECORD_DATA_DIR", BASE_DIR / "data"))

app = FastAPI(title="工程物资全过程管理记录表生成器", docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")

service = RecordService(DATA_DIR)


@app.on_event("startup")
def _startup() -> None:
    # 首次启动：准备内置模板，让工具开箱可用
    service.ensure_template()
    try:
        service.load_data_files()
    except Exception:  # 数据文件损坏时不让服务起不来，页面上会提示重新上传
        pass


@app.get("/")
def index() -> FileResponse:
    return FileResponse(BASE_DIR / "templates" / "index.html")


@app.get("/api/status")
def api_status() -> dict:
    return service.status()


@app.post("/api/import-data")
async def api_import_data(
    requisitions: UploadFile | None = File(default=None),
    demands: UploadFile | None = File(default=None),
):
    if not requisitions and not demands:
        raise HTTPException(status_code=400, detail="请至少选择一份数据文件")
    try:
        payload = {}
        if requisitions:
            payload["requisition_bytes"] = await requisitions.read()
        if demands:
            payload["demand_bytes"] = await demands.read()
        service.import_files(
            payload.get("requisition_bytes"), payload.get("demand_bytes")
        )
    except Exception as exc:  # 解析失败时给出可读信息
        raise HTTPException(status_code=400, detail=f"读取工作簿失败：{exc}") from exc
    return {"ok": True, "status": service.status()}


@app.post("/api/import-template")
async def api_import_template(template: UploadFile = File(...)):
    content = await template.read()
    if not content:
        raise HTTPException(status_code=400, detail="模板文件为空")
    try:
        layout = service.import_template(content)
    except ServiceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"解析模板失败：{exc}") from exc
    return {"ok": True, "layout": layout.summary(), "status": service.status()}


@app.post("/api/use-builtin-template")
def api_use_builtin_template() -> dict:
    layout = service.use_builtin_template()
    return {"ok": True, "layout": layout.summary(), "status": service.status()}


@app.post("/api/demo-data")
def api_demo_data() -> dict:
    """载入匿名演示数据，方便第一次打开时直接体验。"""
    from recordgen.demo import write_demo_files

    with tempfile.TemporaryDirectory() as tmp:
        pairing = write_demo_files(Path(tmp))
        service.import_files(
            Path(pairing["requisitions"]).read_bytes(),
            Path(pairing["demands"]).read_bytes(),
        )
    return {"ok": True, "status": service.status(), "projects": _projects()}


@app.get("/api/projects")
def api_projects() -> dict:
    return {"projects": _projects()}


def _projects() -> list[dict]:
    try:
        return [entry.__dict__ for entry in service.projects()]
    except ServiceError:
        return []


@app.get("/api/preview")
def api_preview(code: str = Query(..., description="项目编号")) -> dict:
    try:
        return service.preview(code)
    except ServiceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/generate")
def api_generate(
    code: str = Query(...),
    name: str | None = Query(default=None),
    type_overrides: str | None = Query(default=None),
):
    overrides: dict[str, str] = {}
    if type_overrides:
        try:
            overrides = json.loads(type_overrides)
        except json.JSONDecodeError:
            overrides = {}
    try:
        content, filename, stats = service.generate(code, name, overrides)
    except ServiceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    headers = {
        "Content-Disposition": (
            "attachment; filename=\"record.xlsx\"; "
            f"filename*=UTF-8''{quote(filename)}"
        ),
        "X-Record-Stats": json.dumps(stats, ensure_ascii=False),
    }
    return StreamingResponse(
        io.BytesIO(content),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )


@app.exception_handler(ServiceError)
def _service_error_handler(_request, exc: ServiceError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(exc)})


def main() -> None:
    import uvicorn

    uvicorn.run(
        "app:app",
        host=os.environ.get("MATERIAL_RECORD_HOST", "127.0.0.1"),
        port=int(os.environ.get("MATERIAL_RECORD_PORT", "8092")),
    )


if __name__ == "__main__":
    main()
