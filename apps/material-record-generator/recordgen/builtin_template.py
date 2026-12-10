"""内置记录表模板。

当使用者没有上传飞书导出的模板文件时，用这里的代码生成一张结构一致的空白
模板（标题、项目信息、两级表头、合并单元格、逐行公式与签章行），保证工具开箱
可用。内置模板的字体/边框/配色是简化样式；对样式有要求时请上传飞书导出的
模板 xlsx，工具会原样保留模板样式。

列结构（A-U，共 21 列）：
A 序号 | B 物资品类编码 | C 物资名称 | D 需求数量 | E 单位 | F 物料类型 | G 备注
H 系统入库物资编码 | I （投产前）综合领料 | J 实际量 | K 损耗量 | L 材料总用量(公式)
M 结余物资退料 | N 工程余料报废 | O 合计(公式) | P （退库后）综合领料(公式)
Q 单价 | R 金额(公式) | S 应退未退物资(公式) | T 应退金额(公式) | U 备注
"""

from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.properties import PageSetupProperties

from .template import TemplateLayout, inspect_template

DEFAULT_DATA_ROWS = 120
MAX_COL = 21  # A-U

TITLE = "工程物资全过程管理记录表"

# 第 7 行表头（A-I、P-U 与第 8 行纵向合并；J-L、M-O 横向合并）
HEADER_ROW_7 = {
    1: "序号",
    2: "物资品类编码(*)",
    3: "物资名称",
    4: "需求数量(*)",
    5: "单位",
    6: "物料类型(*)",
    7: "备注",
    8: "系统入库物资编码",
    9: "（投产前）\n综合领料",
    10: "现场安装数量",
    13: "剩余物资",
    16: "（退库后）\n综合领料",
    17: "单价",
    18: "金额",
    19: "应退未退物资",
    20: "应退金额",
    21: "备注",
}
# 第 8 行表头
HEADER_ROW_8 = {
    10: "实际量",
    11: "损耗量",
    12: "材料总用量",
    13: "结余物资退料",
    14: "工程余料报废",
    15: "合计",
}

# 逐行公式（列号: 公式模板，{r} 为行号）
DATA_FORMULAS = {
    12: "=J{r}+K{r}",
    15: "=M{r}+N{r}",
    16: "=I{r}-M{r}-N{r}",
    18: "=P{r}*Q{r}",
    19: "=P{r}-L{r}",
    20: "=S{r}*Q{r}",
}

COLUMN_WIDTHS = {
    1: 6,
    2: 18,
    3: 44,
    4: 10,
    5: 8,
    6: 10,
    7: 8,
    8: 20,
    9: 13,
    10: 10,
    11: 10,
    12: 12,
    13: 11,
    14: 11,
    15: 13,
    16: 10,
    17: 12,
    18: 14,
    19: 12,
    20: 12,
    21: 12,
}

THIN = Side(style="thin", color="FF999999")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True)
HEADER_FILL = PatternFill("solid", fgColor="FFEFEFEF")
ORANGE_FILL = PatternFill("solid", fgColor="FFF8CBAD")
BLUE_FILL = PatternFill("solid", fgColor="FFBDD7EE")
YELLOW_FILL = PatternFill("solid", fgColor="FFFFE699")
FORMULA_FILL = PatternFill("solid", fgColor="FFF2F2F2")


def _style_row(ws, row: int, *, height: float | None = None) -> None:
    if height:
        ws.row_dimensions[row].height = height
    for col in range(1, MAX_COL + 1):
        cell = ws.cell(row=row, column=col)
        cell.border = BORDER


def build_builtin_template(path: str | Path, data_rows: int = DEFAULT_DATA_ROWS) -> TemplateLayout:
    """生成内置模板并返回其结构信息。"""
    wb = Workbook()
    ws = wb.active
    ws.title = "工程物资全过程管理记录表"

    for col, width in COLUMN_WIDTHS.items():
        ws.column_dimensions[get_column_letter(col)].width = width

    # ---- 标题 ----
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=MAX_COL)
    cell = ws.cell(row=1, column=1, value=TITLE)
    cell.font = Font(name="宋体", size=18, bold=True)
    cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 38

    # ---- 项目名称 / 项目编码 / 金额汇总 ----
    for rng in ("A2:B2", "C2:G2", "H2:I2", "J2:M2", "N2:O2", "P2:Q2", "S2:T2"):
        ws.merge_cells(rng)
    ws["A2"] = "项目名称："
    ws["H2"] = "设备金额："
    ws["J2"] = '=SUMIFS(R:R,F:F,"设备")'
    ws["N2"] = "材料金额："
    ws["P2"] = '=SUMIFS(R:R,F:F,"材料")'
    ws["R2"] = "总金额："
    ws["S2"] = "=J2+P2"
    ws["U2"] = "金额单位：（元）（不含税）"

    for rng in ("A3:B3", "C3:G3", "H3:I3", "J3:M3", "N3:Q3", "R3:U3"):
        ws.merge_cells(rng)
    ws["A3"] = "项目编码："
    ws["H3"] = "应退未退物资金额："
    ws["J3"] = "=SUM(T:T)"
    ws["N3"] = "应结算物资总金额："
    ws["R3"] = "=S2-J3"

    for row in (2, 3):
        _style_row(ws, row, height=26)
        for col in range(1, MAX_COL + 1):
            ws.cell(row=row, column=col).alignment = CENTER
            ws.cell(row=row, column=col).font = Font(name="宋体", size=11)
    for coord in ("J2", "P2", "S2", "J3", "S3"):
        ws[coord].number_format = "#,##0.00"
    for coord in ("C2", "D2", "E2", "F2", "G2", "C3", "D3", "E3", "F3", "G3"):
        ws[coord].fill = ORANGE_FILL
    ws["A2"].font = Font(name="宋体", size=11, bold=True)
    ws["A3"].font = Font(name="宋体", size=11, bold=True)
    ws["U2"].font = Font(name="宋体", size=9)
    ws["U2"].alignment = Alignment(horizontal="right", vertical="center")

    # ---- 签章行 ----
    ws.merge_cells(start_row=4, start_column=1, end_row=4, end_column=MAX_COL)
    ws["A4"] = (
        "     施工单位（签章）：                    业主项目部（签章）：                    仓储配送班："
    )
    ws["A4"].alignment = LEFT
    ws["A4"].font = Font(name="宋体", size=11)
    _style_row(ws, 4, height=40)

    # ---- 分区表头 ----
    ws.merge_cells("A5:G5")
    ws["A5"] = "设计部分\n（物资管理岗由系统需求计划查询模块取系统申购数）"
    ws.merge_cells(start_row=5, start_column=8, end_row=5, end_column=MAX_COL)
    ws["H5"] = "物资使用情况"
    ws.merge_cells("H6:I6")
    ws["H6"] = "完成全部物资入库后，系统取数"
    ws.merge_cells("J6:L6")
    ws["J6"] = "手工填报"
    ws.merge_cells("M6:R6")
    ws["M6"] = "办理退库后，系统取数"
    ws.merge_cells("S6:T6")
    ws["S6"] = "自动统计"
    for row in (5, 6):
        _style_row(ws, row, height=25)
        for col in range(1, MAX_COL + 1):
            cell = ws.cell(row=row, column=col)
            cell.font = Font(name="宋体", size=10, bold=True)
            cell.alignment = CENTER
            cell.fill = HEADER_FILL
    ws.row_dimensions[5].height = 36
    ws["A5"].alignment = LEFT

    # ---- 两级列头 ----
    for col in list(range(1, 10)) + list(range(16, MAX_COL + 1)):
        ws.merge_cells(start_row=7, start_column=col, end_row=8, end_column=col)
    ws.merge_cells("J7:L7")
    ws.merge_cells("M7:O7")
    # A-I、P-U 纵向合并，值写在第 7 行；J-L、M-O 横向合并，J/M 写第 7 行，J-O 写第 8 行
    for col in list(range(1, 10)) + list(range(16, MAX_COL + 1)):
        ws.cell(row=7, column=col).value = HEADER_ROW_7.get(col, "")
    ws.cell(row=7, column=10).value = HEADER_ROW_7[10]
    ws.cell(row=7, column=13).value = HEADER_ROW_7[13]
    for col in range(10, 16):
        ws.cell(row=8, column=col).value = HEADER_ROW_8.get(col, "")
    for row in (7, 8):
        _style_row(ws, row, height=28)
        for col in range(1, MAX_COL + 1):
            cell = ws.cell(row=row, column=col)
            cell.font = Font(name="宋体", size=9, bold=True)
            cell.alignment = CENTER
            cell.fill = HEADER_FILL

    # ---- 数据区 ----
    data_start = 9
    data_end = data_start + data_rows - 1
    for offset in range(data_rows):
        row = data_start + offset
        ws.row_dimensions[row].height = 23
        for col in range(1, MAX_COL + 1):
            cell = ws.cell(row=row, column=col)
            cell.border = BORDER
            cell.alignment = LEFT if col in (3, 7, 21) else CENTER
            if col in (1, 2, 3, 4, 5, 6, 7):
                cell.fill = BLUE_FILL
            elif col in (8, 9, 13, 14, 17):
                cell.fill = YELLOW_FILL
            elif col in DATA_FORMULAS:
                cell.fill = FORMULA_FILL
        for col, template in DATA_FORMULAS.items():
            ws.cell(row=row, column=col).value = template.format(r=row)
        # 金额类列保留两位小数（数量列用常规格式）
        for col in (17, 18, 20):
            ws.cell(row=row, column=col).number_format = "#,##0.00"

    # ---- 签章日期行 ----
    signature_row = data_end + 1
    ws.merge_cells(
        start_row=signature_row, start_column=2, end_row=signature_row, end_column=3
    )
    ws.merge_cells(
        start_row=signature_row, start_column=7, end_row=signature_row, end_column=8
    )
    ws.cell(row=signature_row, column=2, value="设备专业管理部门（签章）：")
    ws.cell(row=signature_row, column=7, value="签证日期：")
    ws.row_dimensions[signature_row].height = 32
    for col in range(1, MAX_COL + 1):
        ws.cell(row=signature_row, column=col).border = BORDER

    template_path = Path(path)
    template_path.parent.mkdir(parents=True, exist_ok=True)

    # 打印设置：A3 横向、按宽度缩放到一页，方便直接打印记录表
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A3
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.print_options.horizontalCentered = True
    ws.page_margins.left = 0.3
    ws.page_margins.right = 0.3
    ws.page_margins.top = 0.4
    ws.page_margins.bottom = 0.4

    wb.save(template_path)
    return inspect_template(template_path)
