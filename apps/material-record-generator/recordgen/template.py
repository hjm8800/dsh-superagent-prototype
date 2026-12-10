"""在用户上传的《工程物资全过程管理记录表》模板上填数。

模板是飞书在线表格导出的 xlsx：外层是表头、项目信息、签章行，中间是一段
逐行带公式的空白数据行（当前模板有 124 行）。本模块不写死行列号，而是按
文字定位：找到“项目名称：/项目编码：”标签右边的合并单元格写入项目信息，
找到表头行/数据起始行/签章行后逐行填数，最后删掉模板里没用到的空数据行。
"""

from __future__ import annotations

import io
import re
from copy import copy
from dataclasses import dataclass, field
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

from .builder import MaterialRow
from .readers import normalize_header


class TemplateError(Exception):
    """模板不符合预期时抛出，消息直接展示给用户。"""


# 数据行子表头（用于判断表头有几行）
SUB_HEADER_LABELS = {"实际量", "损耗量", "材料总用量", "结余物资退料", "工程余料报废", "合计"}
# 数据区结束标志（签章行）
_SIGNATURE_KEYWORDS = ("签章", "签证日期", "审批人", "审核人")

# 需要写入的字段：内部字段名 -> 表头匹配规则
#   "exact": 表头归一化后完全相等
#   "prefix": 表头归一化后以该文字开头
#   "contains": 表头归一化后包含该文字
COLUMN_RULES: dict[str, tuple[str, str]] = {
    "seq": ("exact", "序号"),
    "category_code": ("prefix", "物资品类编码"),
    "material_name": ("exact", "物资名称"),
    "demand_qty": ("prefix", "需求数量"),
    "unit": ("exact", "单位"),
    "material_type": ("prefix", "物料类型"),
    "inbound_code": ("exact", "系统入库物资编码"),
    "inbound_requisition": ("contains", "(投产前)综合领料"),
    "returned_requisition": ("contains", "(退库后)综合领料"),
    "unit_price": ("exact", "单价"),
    "remark": ("exact", "备注"),
    "material_total": ("exact", "材料总用量"),
    "return_material": ("exact", "结余物资退料"),
    "scrap_material": ("exact", "工程余料报废"),
}

REQUIRED_FIELDS = ("seq", "material_name", "unit", "demand_qty", "material_type")


@dataclass
class TemplateLayout:
    """模板的结构信息。"""

    sheet_name: str
    header_row: int
    data_start: int
    data_end: int
    project_name_cell: tuple[int, int] | None
    project_code_cell: tuple[int, int] | None
    columns: dict[str, int] = field(default_factory=dict)
    title: str = ""
    signature_row: int | None = None

    @property
    def capacity(self) -> int:
        return self.data_end - self.data_start + 1

    def column_letter(self, key: str) -> str:
        col = self.columns.get(key)
        return get_column_letter(col) if col else "?"

    def summary(self) -> dict:
        return {
            "sheet_name": self.sheet_name,
            "title": self.title,
            "header_row": self.header_row,
            "data_start": self.data_start,
            "data_end": self.data_end,
            "capacity": self.capacity,
            "signature_row": self.signature_row,
            "project_name_cell": _cell_name(self.project_name_cell),
            "project_code_cell": _cell_name(self.project_code_cell),
            "columns": {k: get_column_letter(v) for k, v in self.columns.items()},
            "missing_fields": [
                k for k in REQUIRED_FIELDS if k not in self.columns
            ],
        }


def _cell_name(cell: tuple[int, int] | None) -> str | None:
    if not cell:
        return None
    return f"{get_column_letter(cell[1])}{cell[0]}"


def _text(value: object) -> str:
    if value is None:
        return ""
    return str(value).replace("\n", "").replace("\r", "").strip()


def _merged_lookup(ws: Worksheet) -> dict[str, object]:
    lookup: dict[str, object] = {}
    for rng in ws.merged_cells.ranges:
        lookup[rng.coord] = rng
        for row in range(rng.min_row, rng.max_row + 1):
            for col in range(rng.min_col, rng.max_col + 1):
                lookup[f"{get_column_letter(col)}{row}"] = rng
    return lookup


def _range_at(lookup: dict[str, object], row: int, col: int):
    return lookup.get(f"{get_column_letter(col)}{row}")


def _target_cell_after_label(ws: Worksheet, lookup: dict[str, object], row: int, col: int):
    """项目名称/编码标签右侧的填写格：跳过标签合并区，落到下一个合并区的左上角。"""
    rng = _range_at(lookup, row, col)
    next_col = (rng.max_col if rng else col) + 1
    if next_col > ws.max_column:
        return None
    target_rng = _range_at(lookup, row, next_col)
    if target_rng:
        return (target_rng.min_row, target_rng.min_col)
    return (row, next_col)


def inspect_template(path: str | Path) -> TemplateLayout:
    """解析模板结构；无法识别时抛出 TemplateError。"""
    wb = load_workbook(path)
    ws = wb.worksheets[0]
    lookup = _merged_lookup(ws)

    header_row = None
    for row in range(1, min(ws.max_row, 30) + 1):
        texts = [_text(ws.cell(row=row, column=col).value) for col in range(1, ws.max_column + 1)]
        if "序号" in texts and "物资名称" in texts:
            header_row = row
            break
    if header_row is None:
        raise TemplateError("未在模板中找到表头行（应包含“序号”“物资名称”等列）")

    # 列定位：先匹配表头行，再匹配紧随其后的子表头行
    columns: dict[str, int] = {}
    probe_rows = [header_row, header_row + 1, header_row + 2]
    for key, (mode, pattern) in COLUMN_RULES.items():
        for row in probe_rows:
            for col in range(1, ws.max_column + 1):
                header = normalize_header(ws.cell(row=row, column=col).value)
                if not header:
                    continue
                if mode == "exact" and header == pattern:
                    columns.setdefault(key, col)
                    break
                if mode == "prefix" and header.startswith(pattern):
                    columns.setdefault(key, col)
                    break
                if mode == "contains" and pattern in header:
                    columns.setdefault(key, col)
                    break
            if key in columns:
                break

    # 数据起始行：跨过两行表头
    data_start = header_row + 1
    for row in range(header_row + 1, min(header_row + 5, ws.max_row) + 1):
        texts = {_text(ws.cell(row=row, column=col).value) for col in range(1, ws.max_column + 1)}
        if texts & SUB_HEADER_LABELS:
            data_start = row + 1

    # 数据结束行：签章行之前
    signature_row = None
    data_end = ws.max_row
    for row in range(data_start, ws.max_row + 1):
        texts = [_text(ws.cell(row=row, column=col).value) for col in range(1, min(ws.max_column, 8) + 1)]
        if any(any(kw in t for kw in _SIGNATURE_KEYWORDS) for t in texts):
            signature_row = row
            data_end = row - 1
            break
    if data_end < data_start:
        raise TemplateError("模板数据区为空：没有找到可填写的空白数据行")

    # 项目名称 / 项目编码标签右侧的填写格
    project_name_cell = None
    project_code_cell = None
    for row in range(1, data_start):
        for col in range(1, min(ws.max_column, 10) + 1):
            text = _text(ws.cell(row=row, column=col).value)
            if not text:
                continue
            if project_name_cell is None and text.startswith("项目名称"):
                project_name_cell = _target_cell_after_label(ws, lookup, row, col)
            if project_code_cell is None and (
                text.startswith("项目编码") or text.startswith("项目编号")
            ):
                project_code_cell = _target_cell_after_label(ws, lookup, row, col)
    if project_name_cell is None:
        raise TemplateError("未在模板中找到“项目名称”填写位置")
    if project_code_cell is None:
        raise TemplateError("未在模板中找到“项目编码”填写位置")

    missing = [k for k in REQUIRED_FIELDS if k not in columns]
    if missing:
        raise TemplateError(
            "模板缺少必要列：" + "、".join(COLUMN_RULES[k][1] for k in missing)
        )

    title = _text(ws.cell(row=1, column=1).value)
    wb.close()
    return TemplateLayout(
        sheet_name=ws.title,
        header_row=header_row,
        data_start=data_start,
        data_end=data_end,
        project_name_cell=project_name_cell,
        project_code_cell=project_code_cell,
        columns=columns,
        title=title,
        signature_row=signature_row,
    )


# ---------------------------------------------------------------------------
# 填充
# ---------------------------------------------------------------------------

_FORMULA_ROW_RE = re.compile(r"(?<![A-Za-z0-9_$])([A-Z]{1,3})(\d+)(?![0-9])")


def _copy_row_style_and_formulas(ws: Worksheet, src_row: int, dst_row: int) -> None:
    max_col = ws.max_column
    for col in range(1, max_col + 1):
        src = ws.cell(row=src_row, column=col)
        dst = ws.cell(row=dst_row, column=col)
        dst._style = copy(src._style)
        if isinstance(src.value, str) and src.value.startswith("="):
            dst.value = _FORMULA_ROW_RE.sub(
                lambda m: f"{m.group(1)}{dst_row}" if int(m.group(2)) == src_row else m.group(0),
                src.value,
            )
        else:
            dst.value = None
    src_height = ws.row_dimensions[src_row].height
    if src_height:
        ws.row_dimensions[dst_row].height = src_height


def _shift_merges(ws: Worksheet, start_row: int, amount: int, direction: int) -> None:
    """删除/插入行后修正数据区下方的合并单元格位置。"""
    ranges = list(ws.merged_cells.ranges)
    for rng in ranges:
        ws.merged_cells.remove(rng)
    for rng in ranges:
        if rng.min_row >= start_row:
            new_min = rng.min_row + direction * amount
            new_max = rng.max_row + direction * amount
            if new_min < 1:
                continue
            ws.merge_cells(
                start_row=new_min,
                start_column=rng.min_col,
                end_row=new_max,
                end_column=rng.max_col,
            )
        else:
            ws.merge_cells(
                start_row=rng.min_row,
                start_column=rng.min_col,
                end_row=rng.max_row,
                end_column=rng.max_col,
            )


def fill_template(
    layout: TemplateLayout,
    template_path: str | Path,
    project_name: str,
    project_code: str,
    rows: list[MaterialRow],
    type_overrides: dict[str, str] | None = None,
) -> tuple[bytes, dict]:
    """按模板生成填好的 xlsx，返回 (文件内容, 统计信息)。"""
    type_overrides = type_overrides or {}
    wb = load_workbook(template_path)
    ws = wb[layout.sheet_name]
    cols = layout.columns

    # 项目名称 / 项目编码
    if layout.project_name_cell:
        ws.cell(row=layout.project_name_cell[0], column=layout.project_name_cell[1]).value = project_name
    if layout.project_code_cell:
        ws.cell(row=layout.project_code_cell[0], column=layout.project_code_cell[1]).value = project_code

    needed = len(rows)
    capacity = layout.capacity
    template_capacity = capacity
    data_start = layout.data_start
    data_end = layout.data_end

    # 数据行不够时，复制最后一行（含公式/样式）向下扩展
    if needed > capacity:
        extra = needed - capacity
        insert_at = data_end + 1
        ws.insert_rows(insert_at, extra)
        _shift_merges(ws, insert_at, extra, direction=1)
        for offset in range(extra):
            _copy_row_style_and_formulas(ws, data_end, insert_at + offset)
        data_end += extra
        capacity += extra

    def put(row: int, key: str, value, *, number_format: str | None = None) -> None:
        col = cols.get(key)
        if col is None:
            return
        cell = ws.cell(row=row, column=col)
        cell.value = value
        if number_format:
            cell.number_format = number_format

    for index, material in enumerate(rows):
        row = data_start + index
        put(row, "seq", material.seq or index + 1)
        put(row, "category_code", material.category_code or None)
        put(row, "material_name", material.material_name or None)
        put(row, "demand_qty", material.demand_qty)
        put(row, "unit", material.unit or None)
        override = type_overrides.get(material.material_name)
        put(row, "material_type", override or material.material_type)
        put(row, "inbound_code", material.inbound_code or None)
        put(row, "inbound_requisition", material.inbound_qty)
        put(row, "unit_price", material.unit_price)
        if material.return_qty:
            put(row, "return_material", material.return_qty)
        if material.scrap_qty:
            put(row, "scrap_material", material.scrap_qty)

    # 删掉模板里没用到的空数据行
    if needed < capacity:
        deleted = capacity - needed
        delete_at = data_start + needed
        ws.delete_rows(delete_at, deleted)
        _shift_merges(ws, delete_at, deleted, direction=-1)
        data_end -= deleted

    buffer = io.BytesIO()
    wb.save(buffer)
    wb.close()
    return buffer.getvalue(), {
        "rows": needed,
        "template_capacity": template_capacity,
        "deleted_rows": max(template_capacity - needed, 0),
        "inserted_rows": max(needed - template_capacity, 0),
    }
