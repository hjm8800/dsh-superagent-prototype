# 工程物资全过程管理记录表生成器

根据飞书导出《综合领料查询明细》《需求计划查询列表》两份工作簿，为一个项目自动生成《工程物资全过程管理记录表》xlsx：自动填写项目名称/编码、需求计划数据、综合领料数据，模板中的金额与合计公式保留，打开后自动计算。

## 功能

- **项目自动识别**：导入两份工作簿后，按项目编号列出全部项目，显示需求计划条数、综合领料条数、物资种类数，可搜索。
- **智能填表**：以“物资名称 + 计量单位”把两份数据合成一行行物资；需求计划数据填 A-G 列（序号、物资品类编码、物资名称、需求数量、单位、物料类型、备注），综合领料数据填 H 列（系统入库物资编码）、I 列（投产前综合领料）、Q 列（不含税单价）；退库/冲红/报废记录分别归入剩余物资的“结余物资退料”“工程余料报废”列。
- **物料类型自动判断**：按需求计划里的“设备类别”和“采购目录全路径”自动区分“设备/材料”（记录表头部的设备金额、材料金额按类型汇总），预览页可逐行改。
- **模板保真**：上传飞书里「下载为 Excel」的《工程物资全过程管理记录表》模板，工具在原文件上填数、保留原有合并单元格/字体/边框/底色和逐行公式，并自动删掉模板里没用到的空白数据行；数据行超过模板容量时自动复制行扩展。
- **不传模板也能用**：内置一张结构一致的模板（表头文字、两级表头、公式、签章行相同，样式为简化版），开箱即可生成。
- **数据不外发**：解析与生成都在服务所在机器（本机或单位服务器）完成，不访问外部服务。

## 运行

要求 Python 3.10+（本机已验证 3.14）。首次运行安装依赖：

```powershell
cd apps/material-record-generator
python -m pip install -r requirements.txt
```

Windows 一键启动：

```powershell
.\start.ps1
```

打开 <http://127.0.0.1:8092>。如 PowerShell 执行策略限制脚本运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
# 或直接启动：
python -m uvicorn app:app --host 127.0.0.1 --port 8092
```

Linux / macOS：

```bash
python -m pip install -r requirements.txt
bash start.sh
```

## 部署到服务器（常驻）

需要多人、24 小时访问时，可部署到服务器：systemd 常驻服务 + Caddy HTTPS + HTTP Basic 认证，数据目录持久化，代码/部署脚本见 [`deploy/`](deploy/README.md)。本机一条命令部署/更新：

```powershell
cd apps/material-record-generator
.\deploy\deploy.ps1 -Domain wz.morebrighter.cn -AuthPassword '<访问密码>'
```

首次部署前需要在服务器防火墙放行 SSH 来源 IP，并在 DNSPod 为子域名添加 A 记录（详见 [deploy/README.md](deploy/README.md)）。

## 界面

| 空状态（首次打开） | 导入数据、选择项目与预览 |
| --- | --- |
| ![空状态](../../docs/shots/material-record/after-app-empty.png) | ![桌面主界面](../../docs/shots/material-record/after-app-desktop.png) |

手机窄屏（390px）：

![手机界面](../../docs/shots/material-record/after-app-mobile.png)

生成结果（匿名演示数据，记录表 xlsx 渲染）：

![生成结果](../../docs/shots/material-record/after-generated-record.png)

## 使用步骤

1. 从飞书云空间下载两份导出文件：《综合领料查询明细》《需求计划查询列表》（xlsx）。
2. 在页面第 1 步选择这两份文件，点“上传并解析”。
3. （可选）第 1 步下方上传《工程物资全过程管理记录表》模板 xlsx；不上传则使用内置模板。
4. 第 2 步选择项目（可搜索），第 3 步核对预览、按需修改项目名称和物料类型。
5. 点“生成并下载记录表”，得到 `<项目编号>-<项目名称>-工程物资全过程管理记录表.xlsx`。

第一次打开可点“载入演示数据”先体验整套流程，演示数据均为虚构。

## 口径与边界

- **一种物资一行**：两份数据之间没有可靠的单号外键（综合领料里的“需求计划明细单号”经常指向别的单据），因此按“物资名称 + 计量单位”聚合；名称不同会被视为两种物资，需人工核对。
- **综合领料口径**：正向领料（含冲红负数）累计进“（投产前）综合领料”；“实物退库”记入“结余物资退料”；“工程鉴定报废出库”记入“工程余料报废”；单价取加权平均不含税单价。
- **手工填报列留空**：“现场安装数量（实际量/损耗量）”、剩余物资里的退料/报废数量如需人工调整，在生成的表格里直接填写，L/O/P/R/S/T 列公式自动计算。
- **投产前/退库后**：模板的“（退库后）综合领料”是公式 `I-M-N`，工具不写该列。
- **模板容量**：内置模板数据区 120 行；上传的飞书模板按实际空白数据行数计算，超行会自动扩展。
- 生成的记录表保留公式但 xlsx 里没有缓存计算结果，用 Excel / WPS / 飞书表格打开后自动计算；若使用只读工具查看可能显示为空。

## 测试

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

## 目录结构

```
apps/material-record-generator/
├── app.py                      # FastAPI 服务（页面 + JSON API）
├── recordgen/
│   ├── readers.py              # 读两份工作簿（按表头文字定位列）
│   ├── builder.py              # 聚合物资行、分类、汇总
│   ├── template.py             # 识别模板结构并在模板上填数
│   ├── builtin_template.py     # 内置模板生成
│   ├── demo.py                 # 匿名演示数据
│   └── service.py              # 服务层（数据/模板/项目/生成）
├── templates/index.html
├── static/{style.css,app.js}
├── tests/
├── requirements.txt
└── start.ps1 / start.sh
```
