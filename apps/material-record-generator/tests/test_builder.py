"""物资聚合、分类与汇总的单元测试。"""

from __future__ import annotations

from recordgen.builder import (
    classify_material_type,
    material_key,
    build_material_rows,
    summarize,
)
from recordgen.readers import DemandItem, RequisitionItem, read_demands, read_requisitions


def _rows_for_project(demo_files, code: str):
    demands, _ = read_demands(demo_files["demands"])
    requisitions, _ = read_requisitions(demo_files["requisitions"])
    demands = [d for d in demands if d.project_code == code]
    requisitions = [r for r in requisitions if r.project_code == code]
    return build_material_rows(demands, requisitions)


def test_aggregate_one_row_per_material(demo_files):
    rows = _rows_for_project(demo_files, "DEMO-2026-001")
    # 8 种需求计划物资 + 1 种只有综合领料的物资
    assert len(rows) == 9
    names = [row.material_name for row in rows]
    assert names[0].startswith("10kV油浸变压器")
    assert any("接地极" in name for name in names)

    transformer = rows[0]
    assert transformer.material_type == "设备"
    assert transformer.demand_qty == 1
    assert transformer.inbound_qty == 1
    assert transformer.unit_price == 52000.00
    assert transformer.amount == 52000.00

    # 只有需求计划、尚未领料
    demand_only = next(row for row in rows if "抱箍" in row.material_name)
    assert demand_only.demand_qty == 17
    assert demand_only.inbound_qty is None
    assert demand_only.amount is None
    assert any("暂无记录" in warning for warning in demand_only.warnings)

    # 只有综合领料、没有需求计划
    requisition_only = next(row for row in rows if "接地极" in row.material_name)
    assert requisition_only.demand_qty is None
    assert requisition_only.inbound_qty == 10
    assert any("无需求计划" in warning for warning in requisition_only.warnings)


def test_material_type_override(demo_files):
    demands, _ = read_demands(demo_files["demands"])
    demands = [d for d in demands if d.project_code == "DEMO-2026-001"]
    rows = build_material_rows(demands, [], {"抱箍（演示），BGL-60-150": "设备"})
    target = next(row for row in rows if "抱箍" in row.material_name)
    assert target.material_type == "设备"


def test_return_and_scrap_quantities():
    demands = [
        DemandItem(
            project_code="P1",
            project_name="测试项目",
            material_name="测试材料A",
            quantity=100,
            unit="个",
            category_code="0001",
        )
    ]
    requisitions = [
        RequisitionItem(
            project_code="P1",
            material_name="测试材料A",
            quantity=100,
            unit="个",
            unit_price=10,
            requisition_type="现场领料",
            category_code="0001",
        ),
        RequisitionItem(
            project_code="P1",
            material_name="测试材料A",
            quantity=-20,
            unit="个",
            requisition_type="实物退库",
        ),
        RequisitionItem(
            project_code="P1",
            material_name="测试材料A",
            quantity=5,
            unit="个",
            requisition_type="工程鉴定报废出库",
        ),
        RequisitionItem(
            project_code="P1",
            material_name="测试材料A",
            quantity=-10,
            unit="个",
            requisition_type="领用冲红",
        ),
    ]
    rows = build_material_rows(demands, requisitions)
    row = rows[0]
    assert row.inbound_qty == 90  # 100 - 10（冲红抵减）
    assert row.return_qty == 20
    assert row.scrap_qty == 5
    # P = I - M - N = 90 - 20 - 5
    assert row.remaining_qty == 65
    assert row.amount == 650


def test_summarize_counts_devices(demo_files):
    rows = _rows_for_project(demo_files, "DEMO-2026-001")
    summary = summarize(rows)
    assert summary.material_count == 9
    assert summary.device_count == 1
    assert summary.material_type_count == 8
    assert summary.device_amount == 52000.00
    assert summary.total_amount > 52000.00


def test_classify_material_type():
    assert classify_material_type(
        "10kV油浸变压器", "物资目录/配电设备/配电变压器", ""
    ) == "设备"
    assert classify_material_type("C型线夹", "物资目录/输电及配电线路/线路金具", "") == "材料"
    # 设备类别非空时优先按设备
    assert classify_material_type("某物资", "", "配电变压器") == "设备"
    # 名称关键字兜底
    assert classify_material_type("10kV柱上断路器（演示）") == "设备"


def test_material_key_normalizes_spaces_and_punctuation():
    assert material_key("C型线夹，CT-70-70", "个") == material_key(
        " C型线夹，CT-70-70 ", " 个"
    )
    assert material_key("C型线夹（测试）", "个") == material_key("C型线夹(测试)", "个")
