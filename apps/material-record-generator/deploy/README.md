# 服务器常驻部署

把《工程物资全过程管理记录表生成器》部署到腾讯云轻量应用服务器（`morebrighter.cn` 那台，43.138.176.177），以 systemd 服务常驻，由 Caddy 提供 HTTPS 入口与 HTTP Basic 认证。

## 组成

| 组件 | 说明 |
| --- | --- |
| 代码目录 | `/opt/material-record-generator`（系统用户 `matrec`） |
| systemd 服务 | `material-record-generator.service`，`127.0.0.1:8092`，`Restart=always`、仅允许本机网络 |
| 数据目录 | `/opt/material-record-generator/data`（上传的工作簿/模板持久化在这里） |
| 反向代理 | Caddy 服务器区块 `https://<域名>`，Basic Auth，标记 `# >>> dsh-apps: material-record-generator` |
| 访问控制 | 全站 HTTP Basic 认证（用户名/密码部署时指定），数据不公开 |

## 前置条件

1. SSH：`root@43.138.176.177`，私钥 `~/.ssh/dsh_market_deploy`。
   服务器 22 端口有**来源 IP 白名单**，连接超时说明当前出口 IP 未被放行，需要在腾讯云轻量服务器控制台防火墙里把 22 端口来源改为当前出口 IP（`/32`）。
2. DNS：在 DNSPod 为所选子域名（默认 `wz.morebrighter.cn`）添加 A 记录指向 `43.138.176.177`；Caddy 会自动申请 Let's Encrypt 证书。
3. 服务器已安装 Caddy（`caddy` 命令可用）且 80/443 端口对外开放。

## 部署 / 更新

在 Windows 本机执行（PowerShell）：

```powershell
cd apps/material-record-generator
.\deploy\deploy.ps1 -Domain wz.morebrighter.cn -AuthPassword '<访问密码>'
```

脚本会：打包代码 → scp 上传 → 服务器上安装/更新 systemd 服务 → 写入/替换 Caddy 站点区块（含 Basic Auth）→ 从本机做外网验证。

重复执行即更新（代码覆盖、服务重启、Caddy 区块整体替换），`data/` 不会被覆盖。

## 服务器运维

```bash
systemctl status material-record-generator
systemctl restart material-record-generator
journalctl -u material-record-generator -n 100

# Caddyfile（admin off，改完要 restart 而不是 reload）
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl restart caddy
```

**注意**：服务器 Caddyfile 由 dsh-webui 管理，整文件被重新生成时可能丢掉本应用的 `dsh-apps` 区块（此前 market-dept-tracker 也遇到过）。区块丢失后任选其一恢复：

```bash
# 方式一：直接用部署时保存的区块恢复（不需要密码）
bash /opt/material-record-generator/deploy/restore-caddy.sh
# 方式二：重新执行本机 deploy.ps1（幂等）
```

`configure-caddy.sh` 每次都会把站点区块另存到 `/opt/material-record-generator/deploy/caddy-site-block.caddy`，所以恢复不依赖部署机。

## 回滚

- 服务：`systemctl disable --now material-record-generator` 后删除 `/etc/systemd/system/material-record-generator.service`。
- Caddy：恢复 `/etc/caddy/Caddyfile.bak.<时间戳>` 后 `systemctl restart caddy`。
- 代码/数据：`/opt/material-record-generator/`，确认不需要后再删除。
