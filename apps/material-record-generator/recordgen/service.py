"""把读取、聚合、模板填充串起来的服务层。"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

from .builder import (
    MaterialRow,
    ProjectData,
    RecordSummary,
    build_material_rows,
    material_key,
    summarize,
)
from .readers import (
    DemandItem,
    RequisitionItem,
    WorkbookInfo,
    read_demands,
    read_requisitions,
)
from .template import TemplateError, TemplateLayout, fill_template, inspect_template

_ILLEGAL_FILENAME = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


class ServiceError(Exception):
    """可直接展示给用户的错误。"""


@dataclass
class ProjectEntry:
    code: str
    name: str
    demand_count: int
    requisition_count: int
    material_count: int = 0


@dataclass
class LoadedData:
    requisition_info: WorkbookInfo | None = None
    demand_info: WorkbookInfo | None = None
    demands: list[DemandItem] = field(default_factory=list)
    requisitions: list[RequisitionItem] = field(default_factory=list)


def _sort_projects(projects: list[ProjectEntry]) -> list[ProjectEntry]:
    return sorted(projects, key=lambda p: (-(p.demand_count + p.requisition_count), p.code))


def safe_filename(name: str, fallback: str = "工程物资全过程管理记录表") -> str:
    cleaned = _ILLEGAL_FILENAME.sub("_", name).strip().strip(".")
    return cleaned or fallback


class RecordService:
    """一次进程内共享的工作簿数据与模板状态。"""

    def __init__(self, data_dir: str | Path):
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.data: LoadedData = LoadedData()
        self.template_path: Path | None = None
        self.template_layout: TemplateLayout | None = None
        self.template_error: str = ""
        self.template_is_builtin: bool = False
        self._index: dict[str, dict[str, list]] = {}

    # -- 文件路径 ---------------------------------------------------------
    @property
    def requisition_path(self) -> Path:
        return self.data_dir / "综合领料查询明细.xlsx"

    @property
    def demand_path(self) -> Path:
        return self.data_dir / "需求计划查询列表.xlsx"

    @property
    def default_template_path(self) -> Path:
        return self.data_dir / "工程物资全过程管理记录表.xlsx"

    @property
    def _builtin_marker(self) -> Path:
        return self.data_dir / ".builtin-template"

    # -- 载入 -------------------------------------------------------------
    def has_any_data(self) -> bool:
        return bool(self.data.demands or self.data.requisitions)

    def load_data_files(self) -> None:
        """从 data 目录读取两份工作簿（不存在则跳过）。"""
        loaded = LoadedData()
        if self.requisition_path.exists():
            items, info = read_requisitions(self.requisition_path)
            loaded.requisitions = items
            loaded.requisition_info = info
        if self.demand_path.exists():
            items, info = read_demands(self.demand_path)
            loaded.demands = items
            loaded.demand_info = info
        self.data = loaded
        self._build_index()

    def import_files(
        self,
        requisition_bytes: bytes | None,
        demand_bytes: bytes | None,
    ) -> LoadedData:
        if requisition_bytes:
            self.requisition_path.write_bytes(requisition_bytes)
        if demand_bytes:
            self.demand_path.write_bytes(demand_bytes)
        self.load_data_files()
        return self.data

    def import_template(self, content: bytes) -> TemplateLayout:
        self.default_template_path.write_bytes(content)
        self._builtin_marker.unlink(missing_ok=True)
        self.template_path = self.default_template_path
        try:
            layout = inspect_template(self.default_template_path)
        except TemplateError as exc:
            self.template_layout = None
            self.template_error = str(exc)
            raise ServiceError(str(exc)) from exc
        self.template_layout = layout
        self.template_error = ""
        self.template_is_builtin = False
        return layout

    def use_builtin_template(self) -> TemplateLayout:
        from .builtin_template import build_builtin_template

        layout = build_builtin_template(self.default_template_path)
        self._builtin_marker.write_text("builtin", encoding="utf-8")
        self.template_path = self.default_template_path
        self.template_layout = layout
        self.template_error = ""
        self.template_is_builtin = True
        return layout

    def ensure_template(self) -> None:
        """模板不存在时生成内置模板；否则读取已保存的模板。"""
        if not self.default_template_path.exists():
            self.use_builtin_template()
            return
        layout = self.load_saved_template()
        self.template_is_builtin = self._builtin_marker.exists() and layout is not None

    def load_saved_template(self) -> TemplateLayout | None:
        if not self.default_template_path.exists():
            return None
        try:
            layout = inspect_template(self.default_template_path)
        except TemplateError as exc:
            self.template_error = str(exc)
            self.template_path = self.default_template_path
            self.template_layout = None
            return None
        self.template_path = self.default_template_path
        self.template_layout = layout
        self.template_error = ""
        return layout

    # -- 查询 -------------------------------------------------------------
    def _build_index(self) -> None:
        index: dict[str, dict[str, list]] = {}
        for item in self.data.demands:
            bucket = index.setdefault(item.project_code, {"demands": [], "requisitions": []})
            bucket["demands"].append(item)
        for item in self.data.requisitions:
            bucket = index.setdefault(item.project_code, {"demands": [], "requisitions": []})
            bucket["requisitions"].append(item)
        self._index = index

    def projects(self) -> list[ProjectEntry]:
        projects: list[ProjectEntry] = []
        for code, bucket in self._index.items():
            demands: list[DemandItem] = bucket["demands"]
            requisitions: list[RequisitionItem] = bucket["requisitions"]
            name = ""
            for item in demands:
                if item.project_name:
                    name = item.project_name
                    break
            if not name:
                for item in requisitions:
                    if item.project_name:
                        name = item.project_name
                        break
            keys = {material_key(d.material_name, d.unit) for d in demands}
            keys.update(material_key(r.material_name, r.unit) for r in requisitions)
            projects.append(
                ProjectEntry(
                    code=code,
                    name=name,
                    demand_count=len(demands),
                    requisition_count=len(requisitions),
                    material_count=len(keys),
                )
            )
        return _sort_projects(projects)

    def project(self, code: str) -> ProjectData:
        clean = (code or "").strip()
        bucket = self._index.get(clean)
        if not bucket:
            raise ServiceError(f"没有找到项目编号为“{clean}”的数据")
        demands: list[DemandItem] = bucket["demands"]
        requisitions: list[RequisitionItem] = bucket["requisitions"]
        name = ""
        for item in demands:
            if item.project_name:
                name = item.project_name
                break
        if not name:
            for item in requisitions:
                if item.project_name:
                    name = item.project_name
                    break
        return ProjectData(code=clean, name=name, demands=demands, requisitions=requisitions)

    def status(self) -> dict:
        return {
            "requisition": _workbook_status(self.data.requisition_info),
            "demand": _workbook_status(self.data.demand_info),
            "template": {
                "loaded": self.template_layout is not None,
                "builtin": self.template_is_builtin,
                "error": self.template_error,
                "layout": self.template_layout.summary() if self.template_layout else None,
            },
            "project_count": len(
                {p.project_code for p in self.data.demands}
                | {p.project_code for p in self.data.requisitions}
            ),
        }

    def preview(self, code: str) -> dict:
        project = self.project(code)
        rows = project.build_rows()
        summary = summarize(rows)
        warnings: list[str] = []
        for row in rows:
            warnings.extend(f"{row.material_name}：{w}" for w in row.warnings)
        capacity = self.template_layout.capacity if self.template_layout else None
        return {
            "project": {
                "code": project.code,
                "name": project.name,
                "demand_count": len(project.demands),
                "requisition_count": len(project.requisitions),
            },
            "rows": [_row_to_dict(row) for row in rows],
            "summary": _summary_to_dict(summary),
            "warnings": warnings,
            "template_capacity": capacity,
            "capacity_ok": capacity is None or len(rows) <= capacity,
        }

    def generate(
        self,
        code: str,
        project_name: str | None = None,
        type_overrides: dict[str, str] | None = None,
    ) -> tuple[bytes, str, dict]:
        if not self.template_layout or not self.template_path:
            raise ServiceError(
                "还没有可用的记录表模板：" + (self.template_error or "请先上传《工程物资全过程管理记录表》模板 xlsx")
            )
        project = self.project(code)
        rows = project.build_rows(type_overrides)
        if not rows:
            raise ServiceError("该项目在所选工作簿中没有物资数据")
        name = (project_name or project.name or "").strip()
        content, stats = fill_template(
            self.template_layout,
            self.template_path,
            project_name=name,
            project_code=project.code,
            rows=rows,
            type_overrides=type_overrides,
        )
        filename = safe_filename(f"{project.code}-{name}-工程物资全过程管理记录表")
        return content, f"{filename}.xlsx", stats


def _workbook_status(info: WorkbookInfo | None) -> dict:
    if not info:
        return {"loaded": False}
    return {
        "loaded": True,
        "sheet_name": info.sheet_name,
        "rows": info.rows,
        "projects": info.projects,
        "missing_columns": info.missing_columns,
    }


def _row_to_dict(row: MaterialRow) -> dict:
    return {
        "seq": row.seq,
        "category_code": row.category_code,
        "material_name": row.material_name,
        "demand_qty": row.demand_qty,
        "unit": row.unit,
        "material_type": row.material_type,
        "inbound_code": row.inbound_code,
        "inbound_qty": row.inbound_qty,
        "unit_price": row.unit_price,
        "remaining_qty": row.remaining_qty,
        "amount": row.amount,
        "warnings": row.warnings,
    }


def _summary_to_dict(summary: RecordSummary) -> dict:
    return {
        "material_count": summary.material_count,
        "device_count": summary.device_count,
        "material_type_count": summary.material_type_count,
        "device_amount": summary.device_amount,
        "material_amount": summary.material_amount,
        "total_amount": summary.total_amount,
    }
