import sys
from pathlib import Path

import pytest

APP_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP_DIR))

from recordgen.builtin_template import build_builtin_template  # noqa: E402
from recordgen.demo import write_demo_files  # noqa: E402


@pytest.fixture()
def demo_files(tmp_path: Path) -> dict[str, str]:
    return write_demo_files(tmp_path / "demo")


@pytest.fixture()
def builtin_template(tmp_path: Path):
    return build_builtin_template(tmp_path / "工程物资全过程管理记录表.xlsx")


@pytest.fixture()
def small_template(tmp_path: Path):
    """数据区只有 3 行的模板，用于验证自动扩行。"""
    return build_builtin_template(tmp_path / "small-template.xlsx", data_rows=3)
