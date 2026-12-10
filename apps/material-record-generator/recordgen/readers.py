"""读取飞书导出的两类工作簿：综合领料查询明细、需求计划查询列表。

两份工作簿都由业务系统导出，真实表头不一定在第 1 行（当前样本第 1 行是汇总提示，
第 2 行才是表头），列的顺序也可能随导出模板变化，因此这里按“表头文字”定位列，
而不是写死列号。

注意：业务系统导出的 xlsx 没有写 worksheet 的 dimension（openpyxl 只读模式会把
max_row 读成 1），所以只读模式下必须显式给足 max_row 才能读全表。
"""

from __future__ import annotations

import datetime as _dt
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable, Iterator, Sequence

from openpyxl import load_workbook


# 领料类型里代表退库、冲红、报废的类型关键字（用于把数量归入不同统计口径）
RETURN_TYPES = ("实物退库",)
REVERSE_TYPES = ("领用冲红",)
SCRAP_TYPES = ("工程鉴定报废出库",)

# 只读模式读全表用的行上界（实际以文件结尾为准）
_READ_MAX_ROW = 200_000
# 只读模式下 max_column 同样来自缺失的 dimension，必须显式给足列数
_READ_MAX_COL = 300
_HEADER_SCAN_ROWS = 15


@dataclass
class DemandItem:
    """需求计划查询列表中的一行。"""

    project_code: str
    project_name: str
    detail_no: str = ""
    plan_no: str = ""
    material_name: str = ""
    spec: str = ""
    quantity: float | None = None
    unit: str = ""
    category_code: str = ""
    catalog_path: str = ""
    device_category: str = ""  # 设备类别；为空一般表示材料
    plan_status: str = ""
    created_at: str = ""


@dataclass
class RequisitionItem:
    """综合领料查询明细中的一行。"""

    project_code: str = ""
    project_name: str = ""
    doc_status: str = ""
    requisition_type: str = ""
    material_name: str = ""
    spec: str = ""
    quantity: float | None = None
    unit: str = ""
    amount_with_tax: float | None = None
    unit_price: float | None = None  # 不含税单价
    requisition_time: str = ""
    department: str = ""
    operator: str = ""
    warehouse: str = ""
    biz_no: str = ""
    original_code: str = ""
    category_code: str = ""
    return_reason: str = ""
    plan_no: str = ""
    plan_detail_no: str = ""

    @property
    def is_return(self) -> bool:
        return any(k in self.requisition_type for k in RETURN_TYPES)

    @property
    def is_reverse(self) -> bool:
        return any(k in self.requisition_type for k in REVERSE_TYPES)

    @property
    def is_scrap(self) -> bool:
        return any(k in self.requisition_type for k in SCRAP_TYPES)


@dataclass
class WorkbookInfo:
    """一次解析结果的概要，供页面显示。"""

    path: str
    sheet_name: str
    header_row: int
    rows: int
    projects: int
    missing_columns: list[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# 基础工具
# ---------------------------------------------------------------------------

_WS_RE = re.compile(r"\s+")
_FULLWIDTH = str.maketrans("（）【】，：；、．　", "()[],:;、. ")


def normalize_header(value: object) -> str:
    """把表头文字归一化：去空白、去换行、全角括号转半角。"""
    if value is None:
        return ""
    text = str(value).translate(_FULLWIDTH)
    text = text.replace("\n", "").replace("\r", "")
    text = _WS_RE.sub("", text)
    return text


def parse_number(value: object) -> float | None:
    """解析表格里的数字；"(空白)"、空串、非数字返回 None。"""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().replace(",", "").replace("，", "")
    if text in {"", "(空白)", "空白", "-", "—", "/"}:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def cell_text(value: object) -> str:
    """单元格值转字符串；去掉首尾空白与换行。"""
    if value is None:
        return ""
    if isinstance(value, _dt.datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S").replace(" 00:00:00", "")
    if isinstance(value, _dt.date):
        return value.strftime("%Y-%m-%d")
    return str(value).strip()


def _open_sheet(path: str | Path):
    wb = load_workbook(path, data_only=True, read_only=True)
    return wb, wb.worksheets[0]


def _find_header_row(ws, required: set[str], max_scan: int = _HEADER_SCAN_ROWS) -> int:
    """在前 max_scan 行中找到同时包含全部 required 列名的行。"""
    for row_idx, row in enumerate(
        ws.iter_rows(
            min_row=1, max_row=max_scan, max_col=_READ_MAX_COL, values_only=True
        ),
        start=1,
    ):
        headers = {normalize_header(value) for value in row if value is not None}
        if required.issubset(headers):
            return row_idx
    raise ValueError(f"未找到表头行（需要列：{', '.join(sorted(required))}）")


def _header_map(ws, header_row: int) -> dict[str, int]:
    """返回 归一化表头文字 -> 列下标（0 起，重复列名取最左一列）。"""
    row = next(
        ws.iter_rows(
            min_row=header_row,
            max_row=header_row,
            max_col=_READ_MAX_COL,
            values_only=True,
        )
    )
    mapping: dict[str, int] = {}
    for index, value in enumerate(row):
        name = normalize_header(value)
        if name and name not in mapping:
            mapping[name] = index
    return mapping


def _pick(mapping: dict[str, int], *names: str) -> int | None:
    for name in names:
        key = normalize_header(name)
        if key in mapping:
            return mapping[key]
    return None


def _value(row: Sequence, index: int | None):
    if index is None or index >= len(row):
        return None
    return row[index]


def _data_rows(ws, header_row: int) -> Iterator[Sequence]:
    for row in ws.iter_rows(
        min_row=header_row + 1,
        max_row=_READ_MAX_ROW,
        max_col=_READ_MAX_COL,
        values_only=True,
    ):
        if row is None:
            continue
        if all(value is None for value in row):
            continue
        yield row


# ---------------------------------------------------------------------------
# 综合领料查询明细
# ---------------------------------------------------------------------------

REQUISITION_REQUIRED = {"项目编号", "物资名称", "数量", "计量单位"}
REQUISITION_COLUMNS = {
    "project_code": ("项目编号",),
    "project_name": ("项目名称",),
    "doc_status": ("单据状态",),
    "requisition_type": ("领料类型",),
    "material_name": ("物资名称",),
    "spec": ("规格型号",),
    "quantity": ("数量",),
    "unit": ("计量单位",),
    "amount_with_tax": ("价税合计(元)", "价税合计（元）"),
    "unit_price": ("单价(元)", "单价（元）"),
    "requisition_time": ("领料时间",),
    "department": ("领料部门",),
    "operator": ("领料人",),
    "warehouse": ("仓位全称",),
    "biz_no": ("业务单号",),
    "original_code": ("原编码",),
    "category_code": ("物资品类编码",),
    "return_reason": ("退库原因",),
    "plan_no": ("需求计划单号",),
    "plan_detail_no": ("需求计划明细单号",),
}


def read_requisitions(path: str | Path) -> tuple[list[RequisitionItem], WorkbookInfo]:
    wb, ws = _open_sheet(path)
    try:
        header_row = _find_header_row(ws, REQUISITION_REQUIRED)
        mapping = _header_map(ws, header_row)
        cols = {key: _pick(mapping, *names) for key, names in REQUISITION_COLUMNS.items()}
        missing = [REQUISITION_COLUMNS[key][0] for key, col in cols.items() if col is None]

        items: list[RequisitionItem] = []
        for row in _data_rows(ws, header_row):
            name = cell_text(_value(row, cols["material_name"]))
            code = cell_text(_value(row, cols["project_code"]))
            if not name and not code:
                continue
            items.append(
                RequisitionItem(
                    project_code=code,
                    project_name=cell_text(_value(row, cols["project_name"])),
                    doc_status=cell_text(_value(row, cols["doc_status"])),
                    requisition_type=cell_text(_value(row, cols["requisition_type"])),
                    material_name=name,
                    spec=cell_text(_value(row, cols["spec"])),
                    quantity=parse_number(_value(row, cols["quantity"])),
                    unit=cell_text(_value(row, cols["unit"])),
                    amount_with_tax=parse_number(_value(row, cols["amount_with_tax"])),
                    unit_price=parse_number(_value(row, cols["unit_price"])),
                    requisition_time=cell_text(_value(row, cols["requisition_time"])),
                    department=cell_text(_value(row, cols["department"])),
                    operator=cell_text(_value(row, cols["operator"])),
                    warehouse=cell_text(_value(row, cols["warehouse"])),
                    biz_no=cell_text(_value(row, cols["biz_no"])),
                    original_code=cell_text(_value(row, cols["original_code"])),
                    category_code=cell_text(_value(row, cols["category_code"])),
                    return_reason=cell_text(_value(row, cols["return_reason"])),
                    plan_no=cell_text(_value(row, cols["plan_no"])),
                    plan_detail_no=cell_text(_value(row, cols["plan_detail_no"])),
                )
            )
    finally:
        wb.close()

    projects = {item.project_code for item in items if item.project_code}
    info = WorkbookInfo(
        path=str(path),
        sheet_name=ws.title,
        header_row=header_row,
        rows=len(items),
        projects=len(projects),
        missing_columns=missing,
    )
    return items, info


# ---------------------------------------------------------------------------
# 需求计划查询列表
# ---------------------------------------------------------------------------

DEMAND_REQUIRED = {"项目编号", "物资名称", "需求数量", "计量单位"}
DEMAND_COLUMNS = {
    "project_code": ("项目编号",),
    "project_name": ("项目名称",),
    "detail_no": ("需求计划明细单号",),
    "plan_no": ("需求计划单号",),
    "material_name": ("物资名称",),
    "spec": ("规格型号",),
    "quantity": ("需求数量",),
    "unit": ("计量单位",),
    "category_code": ("物资品类编码",),
    "catalog_path": ("采购目录全路径",),
    "device_category": ("设备类别",),
    "plan_status": ("计划跟踪状态",),
    "created_at": ("创建时间",),
}


def read_demands(path: str | Path) -> tuple[list[DemandItem], WorkbookInfo]:
    wb, ws = _open_sheet(path)
    try:
        header_row = _find_header_row(ws, DEMAND_REQUIRED)
        mapping = _header_map(ws, header_row)
        cols = {key: _pick(mapping, *names) for key, names in DEMAND_COLUMNS.items()}
        missing = [DEMAND_COLUMNS[key][0] for key, col in cols.items() if col is None]

        items: list[DemandItem] = []
        for row in _data_rows(ws, header_row):
            name = cell_text(_value(row, cols["material_name"]))
            code = cell_text(_value(row, cols["project_code"]))
            if not name and not code:
                continue
            items.append(
                DemandItem(
                    project_code=code,
                    project_name=cell_text(_value(row, cols["project_name"])),
                    detail_no=cell_text(_value(row, cols["detail_no"])),
                    plan_no=cell_text(_value(row, cols["plan_no"])),
                    material_name=name,
                    spec=cell_text(_value(row, cols["spec"])),
                    quantity=parse_number(_value(row, cols["quantity"])),
                    unit=cell_text(_value(row, cols["unit"])),
                    category_code=cell_text(_value(row, cols["category_code"])),
                    catalog_path=cell_text(_value(row, cols["catalog_path"])),
                    device_category=cell_text(_value(row, cols["device_category"])),
                    plan_status=cell_text(_value(row, cols["plan_status"])),
                    created_at=cell_text(_value(row, cols["created_at"])),
                )
            )
    finally:
        wb.close()

    projects = {item.project_code for item in items if item.project_code}
    info = WorkbookInfo(
        path=str(path),
        sheet_name=ws.title,
        header_row=header_row,
        rows=len(items),
        projects=len(projects),
        missing_columns=missing,
    )
    return items, info
