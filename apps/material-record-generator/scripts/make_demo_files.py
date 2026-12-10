"""生成演示数据与空白模板，便于本地体验 / 截图 / 手工验证。

用法：
    python scripts/make_demo_files.py [输出目录]

默认输出到 examples/demo/。
"""

from __future__ import annotations

import sys
from pathlib import Path

APP_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP_DIR))

from recordgen.builtin_template import build_builtin_template  # noqa: E402
from recordgen.demo import write_demo_files  # noqa: E402


def main() -> None:
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else APP_DIR / "examples" / "demo"
    output.mkdir(parents=True, exist_ok=True)
    files = write_demo_files(output)
    template = output / "工程物资全过程管理记录表_空白模板.xlsx"
    layout = build_builtin_template(template)
    print(f"领料明细：{files['requisitions']}")
    print(f"需求计划：{files['demands']}")
    print(f"空白模板：{template}（数据区 {layout.capacity} 行）")


if __name__ == "__main__":
    main()
