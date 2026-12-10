"""模板识别与填充的单元测试。"""

from __future__ import annotations

from openpyxl import load_workbook

from recordgen.builder import MaterialRow
from recordgen.template import fill_template, inspect_template


def _demo_rows(count: int = 9) -> list[MaterialRow]:
    rows = []
    for index in range(1, count + 1):
        rows.append(
            MaterialRow(
                seq=index,
                category_code=f"CODE-{index}",
                material_name=f"演示物资{index}",
                demand_qty=float(index),
                unit="个",
                material_type="设备" if index == 1 else "材料",
                inbound_code=f"IN-{index}",
                inbound_qty=float(index),
                unit_price=10.0,
            )
        )
    return rows


def test_inspect_builtin_template(builtin_template):
    layout = builtin_template
    assert layout.header_row == 7
    assert layout.data_start == 9
    assert layout.capacity >= 100
    assert layout.signature_row == layout.data_end + 1
    assert layout.project_name_cell == (2, 3)  # C2
    assert layout.project_code_cell == (3, 3)  # C3
    assert layout.columns["material_name"] == 3
    assert layout.columns["demand_qty"] == 4
    assert layout.columns["unit"] == 5
    assert layout.columns["material_type"] == 6
    assert layout.columns["inbound_code"] == 8
    assert layout.columns["inbound_requisition"] == 9
    assert layout.columns["unit_price"] == 17


def test_fill_template_writes_values_and_keeps_formulas(builtin_template, tmp_path):
    template_path = tmp_path / "template.xlsx"
    # fixture 返回的是 layout，重新生成一份同路径文件便于调用
    from recordgen.builtin_template import build_builtin_template

    layout = build_builtin_template(template_path)
    rows = _demo_rows(9)
    content, stats = fill_template(
        layout,
        template_path,
        project_name="演示项目测试",
        project_code="DEMO-001",
        rows=rows,
    )
    assert stats["rows"] == 9
    assert stats["deleted_rows"] == layout.capacity - 9

    output = tmp_path / "out.xlsx"
    output.write_bytes(content)
    wb = load_workbook(output)
    ws = wb.worksheets[0]

    assert ws["C2"].value == "演示项目测试"
    assert ws["C3"].value == "DEMO-001"
    # 第一行数据
    assert ws["A9"].value == 1
    assert ws["B9"].value == "CODE-1"
    assert ws["C9"].value == "演示物资1"
    assert ws["D9"].value == 1
    assert ws["E9"].value == "个"
    assert ws["F9"].value == "设备"
    assert ws["H9"].value == "IN-1"
    assert ws["I9"].value == 1
    assert ws["Q9"].value == 10.0
    # 公式保留
    assert ws["L9"].value == "=J9+K9"
    assert ws["O9"].value == "=M9+N9"
    assert ws["P9"].value == "=I9-M9-N9"
    assert ws["R9"].value == "=P9*Q9"
    assert ws["S9"].value == "=P9-L9"
    assert ws["T9"].value == "=S9*Q9"
    assert ws["J2"].value == '=SUMIFS(R:R,F:F,"设备")'
    # 表头汇总公式保留
    assert ws["S2"].value == "=J2+P2"
    # 空数据行被删除：最后一行是第 9 行 + 9 行数据 = 第 18 行签章行
    signature_row = 9 + 9
    assert "设备专业管理部门" in str(ws.cell(row=signature_row, column=2).value)
    assert ws.max_row == signature_row


def test_fill_template_expands_rows_when_needed(small_template, tmp_path):
    template_path = tmp_path / "small.xlsx"
    from recordgen.builtin_template import build_builtin_template

    layout = build_builtin_template(template_path, data_rows=3)
    assert layout.capacity == 3
    rows = _demo_rows(8)
    content, stats = fill_template(
        layout,
        template_path,
        project_name="扩行测试",
        project_code="DEMO-EXPAND",
        rows=rows,
    )
    assert stats["inserted_rows"] == 5
    output = tmp_path / "expanded.xlsx"
    output.write_bytes(content)
    wb = load_workbook(output)
    ws = wb.worksheets[0]

    for index, row in enumerate(rows, start=9):
        assert ws.cell(row=index, column=1).value == row.seq
        assert ws.cell(row=index, column=3).value == row.material_name
        # 新复制出来的行也带公式
        assert ws.cell(row=index, column=12).value == f"=J{index}+K{index}"
        assert ws.cell(row=index, column=20).value == f"=S{index}*Q{index}"

    signature_row = 9 + len(rows)
    assert "设备专业管理部门" in str(ws.cell(row=signature_row, column=2).value)


def test_inspect_rejects_non_record_workbook(tmp_path):
    from openpyxl import Workbook

    from recordgen.template import TemplateError

    wb = Workbook()
    ws = wb.active
    ws["A1"] = "随便一张表"
    path = tmp_path / "random.xlsx"
    wb.save(path)
    try:
        inspect_template(path)
    except TemplateError as exc:
        assert "表头" in str(exc) or "项目名称" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("应当识别为不支持的模板")
