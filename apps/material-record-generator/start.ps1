# 启动《工程物资全过程管理记录表生成器》本地网页服务
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

$port = if ($env:MATERIAL_RECORD_PORT) { $env:MATERIAL_RECORD_PORT } else { "8092" }

function Resolve-Python {
    if ($env:PYTHON -and (Test-Path $env:PYTHON)) { return $env:PYTHON }
    $py = Get-Command py -ErrorAction SilentlyContinue
    if ($py) { return "py" }
    $python = Get-Command python -ErrorAction SilentlyContinue
    if ($python) { return $python.Source }
    throw "未找到 Python，请先安装 Python 3.10+ 并加入 PATH。"
}

$python = Resolve-Python
Write-Host "启动记录表生成器：http://127.0.0.1:$port" -ForegroundColor Cyan
Write-Host "按 Ctrl+C 停止服务。"

if ($python -eq "py") {
    & py -m uvicorn app:app --host 127.0.0.1 --port $port
} else {
    & $python -m uvicorn app:app --host 127.0.0.1 --port $port
}
