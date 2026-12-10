"""匿名演示数据：用于页面「载入演示数据」、测试与截图。

所有项目名称、编号、物资名称均为虚构演示数据，不对应任何真实工程。
"""

from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

REQUISITION_HEADERS = [
    "单据状态",
    "领料类型",
    "项目名称",
    "项目编号",
    "物资名称",
    "数量",
    "计量单位",
    "价税合计（元）",
    "过账时间",
    "领料时间",
    "领料部门",
    "领料人",
    "退库原因",
    "仓位全称",
    "业务单号",
    "凭证单号",
    "入库凭证单号",
    "原出库单号",
    "项目类型",
    "地市局（厂）项目编号",
    "单项工程名称",
    "合同编号",
    "物资品类编码",
    "规格型号",
    "原编码",
    "单价（元）",
    "单位税额（元）",
    "总金额（元）",
    "总税额（元）",
    "供应商名称",
    "连续退调领次数",
    "物资账",
    "逻辑仓",
    "制单人",
    "制单时间",
    "双调物资属性",
    "需求计划单号",
    "需求计划明细单号",
    "是否商城订单",
    "主单备注",
    "明细备注",
    "所属地市局",
]

DEMAND_HEADERS = [
    "序号",
    "需求计划明细流程跟踪",
    "需求计划明细单号",
    "物资名称",
    "需求数量",
    "计量单位",
    "退回原因",
    "要求交货时间",
    "送货地址",
    "需求计划单号",
    "合同编号",
    "项目编号",
    "项目名称",
    "单项工程名称",
    "是否标准物资",
    "非标准原因",
    "是否直接采购",
    "是否紧急需求",
    "紧急原因",
    "需求来源",
    "是否重复申购",
    "是否预测",
    "物资品类编码",
    "采购目录全路径",
    "规格型号",
    "设备配置信息",
    "设备类别",
    "是否需要授码",
    "概算单价（元）",
    "概算总金额（万元）",
    "计划跟踪状态",
]


def _style_sheet(ws, header_row: int, title: str, max_col: int) -> None:
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max_col)
    cell = ws.cell(row=1, column=1, value=title)
    cell.font = Font(name="宋体", size=12, bold=True)
    cell.alignment = Alignment(horizontal="left", vertical="center")
    for col in range(1, max_col + 1):
        header = ws.cell(row=header_row, column=col)
        header.font = Font(name="宋体", size=10, bold=True)
        header.fill = PatternFill("solid", fgColor="FFEFEFEF")
        header.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


def _write_requisitions(path: Path, rows: list[list]) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "综合领料查询明细"
    ws.append(["汇总税额（元）：1,234.56元    汇总金额（元）：9,876.54元  汇总价税合计（元）：11,111.10元"])
    ws.append(REQUISITION_HEADERS)
    for row in rows:
        ws.append(row)
    _style_sheet(ws, 2, "综合领料查询明细（演示数据）", len(REQUISITION_HEADERS))
    widths = {"A": 10, "B": 22, "C": 42, "D": 18, "E": 40, "F": 10, "G": 8, "H": 14, "J": 18, "L": 10, "O": 22, "W": 18, "X": 36, "Z": 12, "AF": 22, "AK": 22, "AL": 24}
    for col, width in widths.items():
        ws.column_dimensions[col].width = width
    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)


def _write_demands(path: Path, rows: list[list]) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "需求计划查询列表"
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(DEMAND_HEADERS))
    ws.cell(row=1, column=1, value="需求计划查询列表（演示数据）")
    ws.append(DEMAND_HEADERS)
    for row in rows:
        ws.append(row)
    _style_sheet(ws, 2, "需求计划查询列表（演示数据）", len(DEMAND_HEADERS))
    for col, width in {"A": 6, "C": 26, "D": 42, "E": 10, "F": 8, "J": 20, "L": 18, "M": 46, "W": 18, "X": 60, "Y": 24, "AA": 14, "AO": 14}.items():
        ws.column_dimensions[col].width = width
    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)


DEMO_PROJECTS = [
    {
        "code": "DEMO-2026-001",
        "name": "演示项目A：10kV××台区大修（演示数据）",
        "demands": [
            # 物资名称, 需求数量, 单位, 品类编码, 采购目录, 规格, 设备类别, 明细单号, 单价
            ("10kV油浸变压器（演示），S13-M-400kVA", 1, "台", "040100100010011", "物资目录结构/2025年框架招标目录/2025年配网设备第二批框架招标项目/配电设备/配电变压器", "S13-M-400kVA", "配电变压器", "DEMO-D-0001", 52000.00),
            ("1kV铝芯交联聚乙烯绝缘架空电缆（演示），JKLYJ-1 1×70", 0.714, "千米", "020200300010011", "2024年框架招标目录/2024年配网材料第二批框架招标项目/输电及配电线路/导地线/绝缘架空电缆", "JKLYJ-1 1×70", "", "DEMO-D-0002", 5760.00),
            ("C型线夹（演示），CT-70-70", 64, "个", "020501800010044", "物资目录结构/二级（A类）广东目录/2024年集中采购目录/输电及配电线路（框架）/线路金具", "CT-70-70", "", "DEMO-D-0003", 19.00),
            ("碗头挂板（演示），W-7B", 17, "套", "020500400020804", "物资目录结构/二级（A类）广东目录/2024年集中采购目录/输电及配电线路（框架）/线路金具", "W-7B", "", "DEMO-D-0004", 23.00),
            ("阻燃PVC管（演示），Φ25", 62, "米", "150100100010044", "物资目录结构/二级（A类）广东目录/2026年集中采购目录/五金材料（框架）/管材", "Φ25", "", "DEMO-D-0005", 7.30),
            ("钢绞线（演示），GJ-50mm2", 0.07208, "吨", "020200400010001", "2024年框架招标目录/2024年配网材料第二批框架招标项目/输电及配电线路/导地线/钢绞线", "GJ-50mm2", "", "DEMO-D-0006", 8200.00),
            ("玻璃绝缘子（演示），U100BLP-2", 17, "片", "020600100010011", "2024年框架招标目录/2024年主网线路材料第二批框架招标项目/输电及配电线路/交流绝缘子", "U100BLP-2", "", "DEMO-D-0007", 64.00),
            ("抱箍（演示），BGL-60-150", 17, "副", "020501200020146", "物资目录结构/二级（A类）广东目录/2024年集中采购目录/输电及配电线路（框架）/线路金具", "BGL-60-150", "", "DEMO-D-0008", 105.00),
        ],
        "requisitions": [
            # 类型, 名称, 数量, 单位, 含税金额, 领料时间, 品类编码, 业务单号, 单价(不含税)
            ("现场到货并调拨领料（常规）", "10kV油浸变压器（演示），S13-M-400kVA", 1, "台", 58760.00, "2026-10-09 09:15", "040100100010011", "DEMO-CK-0001", 52000.00),
            ("现场到货并调拨领料（常规）", "1kV铝芯交联聚乙烯绝缘架空电缆（演示），JKLYJ-1 1×70", 0.714, "千米", 4647.00, "2026-10-13 17:26", "020200300010011", "DEMO-CK-0002", 5760.00),
            ("常规物资调配仓库领料", "C型线夹（演示），CT-70-70", 64, "个", 1373.00, "2026-10-09 09:09", "020501800010044", "DEMO-CK-0003", 19.00),
            ("常规物资调配仓库领料", "碗头挂板（演示），W-7B", 17, "套", 441.00, "2026-10-09 09:09", "020500400020804", "DEMO-CK-0004", 23.00),
            ("现场领料", "阻燃PVC管（演示），Φ25", 62, "米", 74.40, "2026-10-16 16:13", "150100100010044", "DEMO-CK-0005", 1.06),
            ("现场到货并调拨领料（常规）", "钢绞线（演示），GJ-50mm2", 0.07208, "吨", 619.88, "2026-11-27 11:59", "020200400010001", "DEMO-CK-0006", 7610.62),
            ("现场到货并调拨领料（常规）", "玻璃绝缘子（演示），U100BLP-2", 17, "片", 1105.00, "2026-11-30 16:40", "020600100010011", "DEMO-CK-0007", 57.52),
            ("现场到货并调拨领料（常规）", "接地极（演示），∠50×5", 10, "根", 260.00, "2026-11-30 16:41", "020500400099999", "DEMO-CK-0008", 23.01),
        ],
    },
    {
        "code": "DEMO-2026-002",
        "name": "演示项目B：××线路改造（演示数据）",
        "demands": [
            ("10kV柱上真空断路器（演示），ZW20-630A", 2, "台", "040700100000001", "物资目录结构/2025年框架招标目录/2025年配网设备第一批框架招标项目/配电设备/柱上开关", "ZW20-630A", "柱上断路器", "DEMO-D-1001", 18000.00),
            ("低压电缆（演示），YJV-1×120", 0.56, "千米", "020200100010090", "2024年框架招标目录/2024年配网材料第二批框架招标项目/输电及配电线路/导地线/低压电缆", "YJV-1×120", "", "DEMO-D-1002", 38000.00),
        ],
        "requisitions": [
            ("现场到货并调拨领料（常规）", "10kV柱上真空断路器（演示），ZW20-630A", 2, "台", 40680.00, "2026-11-05 10:20", "040700100000001", "DEMO-CK-1001", 18000.00),
            ("现场到货并调拨领料（常规）", "低压电缆（演示），YJV-1×120", 0.56, "千米", 24036.18, "2026-11-12 15:58", "020200100010090", "DEMO-CK-1002", 38000.00),
        ],
    },
]


def write_demo_files(directory: str | Path) -> dict[str, str]:
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    requisition_rows: list[list] = []
    demand_rows: list[list] = []
    seq = 0
    for project in DEMO_PROJECTS:
        for row in project["requisitions"]:
            rtype, name, qty, unit, amount, req_time, code, biz_no, price = row
            requisition_rows.append(
                [
                    "审批完成",
                    rtype,
                    project["name"],
                    project["code"],
                    name,
                    qty,
                    unit,
                    amount,
                    req_time,
                    req_time,
                    "演示供电局/演示供电所",
                    "演示领料人",
                    "",
                    "演示仓库",
                    biz_no,
                    f"V{biz_no}",
                    f"VC{biz_no}",
                    "",
                    "修理项目",
                    "",
                    "",
                    "",
                    code,
                    "",
                    "",
                    price,
                    round(price * 0.13, 2) if price else 0,
                    round(price * qty, 2) if price else 0,
                    round(price * qty * 0.13, 2) if price else 0,
                    "演示供应商有限公司",
                    "",
                    "演示物资账",
                    "",
                    "演示制单人",
                    req_time,
                    "",
                    "DEMO-RM-0001",
                    f"DEMO-RD-{seq:04d}",
                    "否",
                    "",
                    "",
                    "演示供电局",
                ]
            )
        for idx, row in enumerate(project["demands"], start=1):
            seq += 1
            name, qty, unit, code, catalog, spec, device_cat, detail_no, price = row
            demand_rows.append(
                [
                    idx,
                    "调拨完成",
                    detail_no,
                    name,
                    qty,
                    unit,
                    "",
                    "2026-12-31",
                    "演示市××镇",
                    "DEMO-RM-0001",
                    "",
                    project["code"],
                    project["name"],
                    "",
                    "是",
                    "",
                    "否",
                    "否",
                    "",
                    "项目材料清册生成",
                    "否",
                    "否",
                    code,
                    catalog,
                    spec,
                    "",
                    device_cat,
                    "",
                    price,
                    round(price * qty / 10000, 6) if price else 0,
                    "领用计划",
                ]
            )

    requisition_path = directory / "综合领料查询明细_演示数据.xlsx"
    demand_path = directory / "需求计划查询列表_演示数据.xlsx"
    _write_requisitions(requisition_path, requisition_rows)
    _write_demands(demand_path, demand_rows)
    return {"requisitions": str(requisition_path), "demands": str(demand_path)}
