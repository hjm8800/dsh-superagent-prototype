# 本地一键部署：把应用打包上传到服务器，安装 systemd 服务并配置 Caddy 站点
# 用法示例：
#   .\deploy.ps1 -Domain wz.morebrighter.cn -AuthPassword 'Wz@xxxxxx'
# 说明：
#   - 服务器为腾讯云轻量服务器 43.138.176.177（morebrighter.cn 那台），root + SSH 私钥登录；
#   - SSH 22 端口有来源 IP 白名单，连接超时说明当前出口 IP 未被放行，需要在腾讯云控制台放行；
#   - 重复执行是幂等的：代码覆盖、服务重启、Caddy 区块整体替换。

param(
    [string]$Server = "43.138.176.177",
    [string]$RemoteUser = "root",
    [string]$Key = "$env:USERPROFILE\.ssh\dsh_market_deploy",
    [string]$SshPort = "22",
    [string]$Domain = "wz.morebrighter.cn",
    [string]$AppPort = "8092",
    [string]$AuthUser = "material",
    [string]$AuthPassword = "",
    [string]$AppName = "material-record-generator"
)

$ErrorActionPreference = "Stop"
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$WorkDir = Join-Path $env:TEMP "material-record-deploy"
$Package = Join-Path $WorkDir "material-record-generator.tar.gz"

if (-not $AuthPassword) {
    throw "请通过 -AuthPassword 指定访问密码（用于网页 Basic Auth）"
}
if (-not (Test-Path $Key)) {
    throw "找不到 SSH 私钥：$Key"
}

$Ssh = "C:\Windows\System32\OpenSSH\ssh.exe"
$Scp = "C:\Windows\System32\OpenSSH\scp.exe"
$SshOpts = @("-i", $Key, "-p", $SshPort, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "StrictHostKeyChecking=accept-new")
$ScpOpts = @("-i", $Key, "-P", $SshPort, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "StrictHostKeyChecking=accept-new")
$Target = "$RemoteUser@$Server"

function Invoke-Ssh([string]$Command) {
    & $Ssh @SshOpts $Target $Command
    if ($LASTEXITCODE -ne 0) { throw "SSH 命令失败（exit=$LASTEXITCODE）：$Command" }
}

New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null

Write-Host "== 1. 打包应用代码 ==" -ForegroundColor Cyan
Push-Location $AppDir
try {
    & tar -czf $Package --exclude=data --exclude=.venv --exclude=__pycache__ --exclude=.pytest_cache --exclude=pytest-cache-files-* .
    if ($LASTEXITCODE -ne 0) { throw "tar 打包失败" }
} finally {
    Pop-Location
}
Write-Host ("   代码包：" + $Package + " " + (Get-Item $Package).Length + " bytes")

Write-Host "== 2. 上传代码包与部署脚本 ==" -ForegroundColor Cyan
& $Scp @ScpOpts $Package "${Target}:/tmp/material-record-generator.tar.gz"
if ($LASTEXITCODE -ne 0) { throw "上传代码包失败" }
& $Scp @ScpOpts (Join-Path $PSScriptRoot "install-server.sh") "${Target}:/tmp/install-server.sh"
if ($LASTEXITCODE -ne 0) { throw "上传 install-server.sh 失败" }
& $Scp @ScpOpts (Join-Path $PSScriptRoot "configure-caddy.sh") "${Target}:/tmp/configure-caddy.sh"
if ($LASTEXITCODE -ne 0) { throw "上传 configure-caddy.sh 失败" }

Write-Host "== 3. 安装/更新 systemd 常驻服务 ==" -ForegroundColor Cyan
Invoke-Ssh "MATERIAL_RECORD_PORT=$AppPort bash /tmp/install-server.sh /tmp/material-record-generator.tar.gz"

Write-Host "== 4. 配置 Caddy 反向代理 + Basic Auth ==" -ForegroundColor Cyan
Invoke-Ssh "DOMAIN=$Domain PORT=$AppPort AUTH_USER=$AuthUser AUTH_PASSWORD='$AuthPassword' bash /tmp/configure-caddy.sh"

Write-Host "== 5. 外网验证 ==" -ForegroundColor Cyan
try {
    $unauth = Invoke-WebRequest -Uri "https://$Domain/" -TimeoutSec 20 -UseBasicParsing -ErrorAction Stop
    Write-Host ("   无认证访问状态：" + $unauth.StatusCode + "（应为 401）")
} catch {
    $code = $null
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    Write-Host ("   无认证访问状态：" + $code + "（应为 401）")
}
$auth = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("${AuthUser}:${AuthPassword}"))
$headers = @{ Authorization = "Basic $auth" }
$status = Invoke-RestMethod -Uri "https://$Domain/api/status" -Headers $headers -TimeoutSec 30
Write-Host ("   带认证 /api/status：模板已载入=" + $status.template.loaded + "，项目数=" + $status.project_count)

Write-Host ""
Write-Host "部署完成：https://$Domain/（用户名 $AuthUser）" -ForegroundColor Green
