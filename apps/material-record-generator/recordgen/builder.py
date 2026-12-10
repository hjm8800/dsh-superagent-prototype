"""把两份工作簿的数据聚合成《工程物资全过程管理记录表》的一行行物资。

记录表按“一种物资一行”组织：
- A-G 列（设计部分/需求计划数据）来自需求计划查询列表；
- H-U 列（物资使用情况）来自综合领料查询明细；
- 两张表之间没有可靠的单号外键（综合领料里的“需求计划明细单号”经常指向别的单据），
  因此按“物资名称 + 计量单位”聚合，名称相同即视为同一种物资。
"""

from __future__ import annotations

import re
from collections import OrderedDict
from dataclasses import dataclass, field

from .readers import DemandItem, RequisitionItem

# 判断“设备”的关键字：设备类别非空，或采购目录里出现这些词
_DEVICE_CATALOG_KEYWORDS = (
    "配电设备",
    "变电设备",
    "新能源设备",
    "辅助设备",
)
_DEVICE_NAME_KEYWORDS = (
    "变压器",
    "开关柜",
    "环网柜",
    "断路器",
    "隔离开关",
    "避雷器",
    "熔断器",
    "箱式变电站",
    "箱变",
    "配电箱",
    "电缆分支箱",
    "智能网关",
    "终端",
    "FTU",
    "TTU",
    "DTU",
)

_SPACE_RE = re.compile(r"\s+")
_PUNCT = str.maketrans("（）【】", "()[]")


def normalize_text(text: str) -> str:
    text = (text or "").translate(_PUNCT)
    return _SPACE_RE.sub("", text).strip()


def material_key(name: str, unit: str) -> tuple[str, str]:
    return normalize_text(name), normalize_text(unit)


def classify_material_type(
    name: str,
    catalog_path: str = "",
    device_category: str = "",
) -> str:
    """返回“设备”或“材料”。"""
    if (device_category or "").strip():
        return "设备"
    catalog = catalog_path or ""
    if any(word in catalog for word in _DEVICE_CATALOG_KEYWORDS):
        return "设备"
    upper_name = (name or "").upper()
    if any(word.upper() in upper_name for word in _DEVICE_NAME_KEYWORDS):
        return "设备"
    return "材料"


@dataclass
class MaterialRow:
    """记录表中的一行（已聚合、已计算）。"""

    seq: int = 0
    category_code: str = ""  # B 物资品类编码(*)
    material_name: str = ""  # C 物资名称
    demand_qty: float | None = None  # D 需求数量(*)
    unit: str = ""  # E 单位
    material_type: str = "材料"  # F 物料类型(*)
    inbound_code: str = ""  # H 系统入库物资编码
    inbound_qty: float | None = None  # I （投产前）综合领料
    unit_price: float | None = None  # Q 单价
    return_qty: float | None = None  # M 剩余物资-结余物资退料
    scrap_qty: float | None = None  # N 剩余物资-工程余料报废
    demand_detail_nos: list[str] = field(default_factory=list)
    requisition_biz_nos: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def remaining_qty(self) -> float | None:
        """P （退库后）综合领料 = I - M - N。"""
        if self.inbound_qty is None and not self.return_qty and not self.scrap_qty:
            return None
        return (self.inbound_qty or 0.0) - (self.return_qty or 0.0) - (self.scrap_qty or 0.0)

    @property
    def amount(self) -> float | None:
        """R 金额 = P × Q（预览用；模板里保留公式）。"""
        qty = self.remaining_qty
        if qty is None or self.unit_price is None:
            return None
        return round(qty * self.unit_price, 2)


@dataclass
class ProjectData:
    code: str
    name: str
    demands: list[DemandItem] = field(default_factory=list)
    requisitions: list[RequisitionItem] = field(default_factory=list)

    @property
    def material_count(self) -> int:
        return len(self.build_rows())

    def build_rows(self, type_overrides: dict[str, str] | None = None) -> list[MaterialRow]:
        return build_material_rows(self.demands, self.requisitions, type_overrides)


def build_material_rows(
    demands: list[DemandItem],
    requisitions: list[RequisitionItem],
    type_overrides: dict[str, str] | None = None,
) -> list[MaterialRow]:
    """按物资聚合出记录表的行。"""
    type_overrides = type_overrides or {}
    rows: "OrderedDict[tuple[str, str], MaterialRow]" = OrderedDict()

    for item in demands:
        key = material_key(item.material_name, item.unit)
        row = rows.get(key)
        if row is None:
            row = MaterialRow(
                material_name=item.material_name.strip(),
                unit=item.unit.strip(),
                category_code=(item.category_code or "").strip(),
            )
            rows[key] = row
        if not row.category_code:
            row.category_code = (item.category_code or "").strip()
        row.demand_qty = (row.demand_qty or 0.0) + (item.quantity or 0.0)
        if item.detail_no:
            row.demand_detail_nos.append(item.detail_no)
        row.material_type = classify_material_type(
            item.material_name, item.catalog_path, item.device_category
        )

    for item in requisitions:
        key = material_key(item.material_name, item.unit)
        row = rows.get(key)
        if row is None:
            row = MaterialRow(
                material_name=item.material_name.strip(),
                unit=item.unit.strip(),
                category_code=(item.category_code or "").strip(),
                material_type=classify_material_type(item.material_name),
            )
            rows[key] = row
        if not row.category_code:
            row.category_code = (item.category_code or "").strip()
        if not row.inbound_code:
            row.inbound_code = (item.category_code or "").strip()
        qty = item.quantity or 0.0
        if item.is_return:
            row.return_qty = (row.return_qty or 0.0) + abs(qty)
        elif item.is_scrap:
            row.scrap_qty = (row.scrap_qty or 0.0) + abs(qty)
        else:
            # 正向领料；冲红（负数）在这里直接抵减领料量
            row.inbound_qty = (row.inbound_qty or 0.0) + qty
            price = item.unit_price
            if price is None and item.amount_with_tax and qty:
                price = item.amount_with_tax / qty / 1.13
            if price is not None and qty > 0:
                # 加权平均不含税单价
                base_amount = (row.unit_price or 0.0) * (row.inbound_qty - qty)
                row.unit_price = round(
                    (base_amount + price * qty) / row.inbound_qty, 6
                ) if row.inbound_qty else price
        if item.biz_no:
            row.requisition_biz_nos.append(item.biz_no)

    result: list[MaterialRow] = []
    for idx, (key, row) in enumerate(rows.items(), start=1):
        row.seq = idx
        override = type_overrides.get(key[0]) or type_overrides.get(row.material_name)
        if override in ("设备", "材料"):
            row.material_type = override
        if row.demand_qty is None:
            row.warnings.append("无需求计划，仅综合领料有数据")
        if row.inbound_qty is None:
            row.warnings.append("需求计划有、综合领料暂无记录")
        elif row.demand_qty is not None and row.inbound_qty > row.demand_qty * 1.05:
            row.warnings.append(
                f"综合领料 {row.inbound_qty:g}{row.unit} 超过需求数量 {row.demand_qty:g}{row.unit}"
            )
        result.append(row)
    return result


@dataclass
class RecordSummary:
    material_count: int = 0
    device_count: int = 0
    material_type_count: int = 0
    device_amount: float = 0.0
    material_amount: float = 0.0

    @property
    def total_amount(self) -> float:
        return round(self.device_amount + self.material_amount, 2)


def summarize(rows: list[MaterialRow]) -> RecordSummary:
    summary = RecordSummary()
    summary.material_count = len(rows)
    for row in rows:
        amount = row.amount or 0.0
        if row.material_type == "设备":
            summary.device_count += 1
            summary.device_amount += amount
        else:
            summary.material_type_count += 1
            summary.material_amount += amount
    summary.device_amount = round(summary.device_amount, 2)
    summary.material_amount = round(summary.material_amount, 2)
    return summary
