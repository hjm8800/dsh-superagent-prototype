# 一键部署：把匹克球国王赛静态站点上传到 morebrighter.cn 那台服务器
# 用法：.\deploy.ps1 -Domain pk.morebrighter.cn
# 说明：
#   - 服务器 43.138.176.177（腾讯云轻量，Ubuntu 24.04），root + SSH 私钥登录；
#   - 站点为纯静态文件，Caddy 直接托管，无需 systemd 服务；
#   - 重复执行是幂等的：文件覆盖，Caddy 区块整体替换；
#   - 新子域名需要先在 DNSPod 加 A 记录指向 43.138.176.177，Caddy 会自动签发证书。

param(
    [string]$Server = "43.138.176.177",
    [string]$RemoteUser = "root",
    [string]$Key = "$env:USERPROFILE\.ssh\dsh_market_deploy",
    [string]$SshPort = "22",
    [string]$Domain = "pk.morebrighter.cn"
)

$ErrorActionPreference = "Stop"
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$WorkDir = Join-Path $env:TEMP "pickleball-king-deploy"
$Package = Join-Path $WorkDir "pickleball-king.tar.gz"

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

Write-Host "== 1. 打包静态文件 ==" -ForegroundColor Cyan
Push-Location $AppDir
try {
    & tar -czf $Package web engine
    if ($LASTEXITCODE -ne 0) { throw "tar 打包失败" }
} finally {
    Pop-Location
}
Write-Host ("   代码包：" + $Package + " " + (Get-Item $Package).Length + " bytes")

Write-Host "== 2. 上传代码包与部署脚本 ==" -ForegroundColor Cyan
& $Scp @ScpOpts $Package "${Target}:/tmp/pickleball-king.tar.gz"
if ($LASTEXITCODE -ne 0) { throw "上传代码包失败" }
& $Scp @ScpOpts (Join-Path $PSScriptRoot "install-static.sh") "${Target}:/tmp/install-static.sh"
if ($LASTEXITCODE -ne 0) { throw "上传 install-static.sh 失败" }
& $Scp @ScpOpts (Join-Path $PSScriptRoot "configure-caddy.sh") "${Target}:/tmp/configure-caddy.sh"
if ($LASTEXITCODE -ne 0) { throw "上传 configure-caddy.sh 失败" }

Write-Host "== 3. 安装静态站点 ==" -ForegroundColor Cyan
Invoke-Ssh "bash /tmp/install-static.sh /tmp/pickleball-king.tar.gz"

Write-Host "== 4. 配置 Caddy 站点 ==" -ForegroundColor Cyan
Invoke-Ssh "DOMAIN=$Domain bash /tmp/configure-caddy.sh"

Write-Host "== 5. 外网验证 ==" -ForegroundColor Cyan
Start-Sleep -Seconds 3
try {
    $resp = Invoke-WebRequest -Uri "https://$Domain/" -UseBasicParsing -TimeoutSec 30
    Write-Host ("   https://" + $Domain + "/ -> " + $resp.StatusCode + "，标题：" + ([regex]::Match($resp.Content, '<title>(.*?)</title>').Groups[1].Value))
} catch {
    $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { $_.Exception.Message }
    Write-Host ("   访问失败（DNS 未生效或证书未签发）：" + $code)
    Write-Host "   DNS 生效后重新执行本脚本，或在服务器上执行：systemctl reload caddy"
}

Write-Host ""
Write-Host ("部署完成：https://$Domain/") -ForegroundColor Green