"""材料记录表生成器。"""

from .builder import MaterialRow, ProjectData, RecordSummary, build_material_rows, summarize
from .template import TemplateError, TemplateLayout, fill_template, inspect_template

__all__ = [
    "MaterialRow",
    "ProjectData",
    "RecordSummary",
    "TemplateError",
    "TemplateLayout",
    "build_material_rows",
    "fill_template",
    "inspect_template",
    "summarize",
]
