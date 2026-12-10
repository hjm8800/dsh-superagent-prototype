"""读取两份工作簿的单元测试。"""

from __future__ import annotations

from recordgen.readers import parse_number, read_demands, read_requisitions


def test_read_requisitions(demo_files):
    items, info = read_requisitions(demo_files["requisitions"])
    assert info.header_row == 2
    assert len(items) == 10
    assert {item.project_code for item in items} == {"DEMO-2026-001", "DEMO-2026-002"}

    first = items[0]
    assert first.project_code == "DEMO-2026-001"
    assert first.material_name.startswith("10kV油浸变压器")
    assert first.quantity == 1
    assert first.unit == "台"
    assert first.unit_price == 52000.00
    assert first.requisition_type == "现场到货并调拨领料（常规）"
    assert first.plan_detail_no.startswith("DEMO-RD-")


def test_read_demands(demo_files):
    items, info = read_demands(demo_files["demands"])
    assert info.header_row == 2
    assert len(items) == 10

    first = items[0]
    assert first.project_code == "DEMO-2026-001"
    assert first.material_name.startswith("10kV油浸变压器")
    assert first.quantity == 1
    assert first.unit == "台"
    assert first.device_category == "配电变压器"
    assert "配电设备" in first.catalog_path
    assert first.category_code == "040100100010011"


def test_parse_number_handles_export_edge_cases():
    assert parse_number("1,234.50") == 1234.5
    assert parse_number("（空白）") is None
    assert parse_number("(空白)") is None
    assert parse_number("") is None
    assert parse_number(None) is None
    assert parse_number(0.07208) == 0.07208
