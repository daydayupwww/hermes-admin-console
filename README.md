# Hermes Admin Console

一个独立的企业管理 UI，用于通过浏览器管理 Hermes Agent，而不是让管理员 SSH 到服务器手工修改 YAML 或执行命令。

## 设计原则

- **不提供任意 Shell 输入框**。高危运维操作只通过 Hermes 官方受控 REST API 调用。
- **Hermes Dashboard API 只绑定 127.0.0.1**；Admin Console 是对外管理入口。
- **配置动态生成**：使用 Hermes `GET /api/config/schema`，因此 Hermes 新增配置字段后通常无需改前端。
- **Secret 脱敏**：读取 `/api/env` 只显示 Hermes 返回的 `redacted_value`；审计日志永不记录 Secret 明文。
- **配置变更先预览、后保存**，保存前自动生成快照。
- **可回滚**：每次配置更新前保留 JSON 快照；回滚前再自动生成一个安全快照。
- **有审计日志**：记录谁、何时、对哪个 Profile 做了什么操作。
- **支持 Profile**：配置、Secrets、MCP、Skills、Gateway 等按 Hermes 的 `profile` 参数管理。

## 已实现画面

1. Dashboard：Hermes 版本、Gateway、Session、内存/磁盘/系统资源。
2. 全部配置：基于 `/api/config/schema` 动态渲染 boolean / number / select / list / string / text。
3. API Keys / Secrets：查询脱敏值、设置、删除。
4. MCP：列表、新建、启停、连接测试、删除。
5. Skills / Toolsets：列表、启停。
6. Cron：列表、新建、暂停、恢复、立即触发、删除。
7. System / Gateway：Start / Stop / Restart、Doctor、Security Audit、Hermes Backup、Update Check。
8. Logs：gateway / agent / errors 日志查询和过滤。
9. 配置快照 / 回滚：本控制台写入前自动生成快照。
10. Audit Log：所有管理写操作审计。

## 架构

```text
Browser
   |
   | HTTPS (推荐 Nginx / LB)
   v
Hermes Admin Console :9180
   |-- React + Ant Design
   |-- FastAPI + JWT auth
   |-- SQLite audit / config snapshots
   |
   | loopback HTTP
   v
Hermes Dashboard API :9119
   |
   +-- ~/.hermes/config.yaml
   +-- ~/.hermes/.env
   +-- Profiles / MCP / Skills / Cron / Logs / Gateway / Ops
```

## Hermes 侧前置条件

当前 Hermes 官方文档支持：

```bash
hermes dashboard --host 127.0.0.1 --port 9119 --no-open
```

官方 Dashboard REST API 包含 `/api/config`、`/api/config/schema`、`/api/env`、`/api/mcp/servers`、`/api/skills`、`/api/cron/jobs`、`/api/gateway/*`、`/api/system/stats`、`/api/ops/*` 等。

参考：
- https://github.com/NousResearch/hermes-agent
- https://github.com/NousResearch/hermes-agent/blob/main/web/src/lib/api.ts
- https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/web-dashboard.md

## 本地开发

### 1. 启动 Hermes Dashboard

```bash
hermes dashboard --host 127.0.0.1 --port 9119 --no-open
```

### 2. 启动 FastAPI

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example .env
# 修改 ADMIN_PASSWORD / JWT_SECRET
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 9180
```

### 3. 启动 React

```bash
cd frontend
npm install
npm run dev
```

浏览器：`http://127.0.0.1:5173`

## 生产构建

```bash
./scripts/build.sh
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 9180
```

React 构建物会复制到 `backend/static/`，由 FastAPI 同源托管。

## Linux 一键安装（systemd）

假设 Hermes 是 Linux 用户 `ubuntu` 在运行：

```bash
HERMES_USER=ubuntu sudo -E ./scripts/install.sh
```

脚本会：

- 构建 React；
- 创建 `/opt/hermes-admin-console/venv`；
- 安装 FastAPI 依赖；
- 生成 `/etc/hermes-admin-console.env`；
- 首次生成随机 Admin 密码和 JWT Secret；
- 安装并启动 `hermes-admin.service`。

查看状态：

```bash
sudo systemctl status hermes-admin
sudo journalctl -u hermes-admin -f
```

## 推荐的生产网络方式

```text
Internet / Corporate Network
          |
      HTTPS :443
          |
      Nginx / ALB
          |
     127.0.0.1:9180    Hermes Admin Console
          |
     127.0.0.1:9119    Hermes Dashboard API
```

不要直接把 Hermes `9119` 暴露到公网。即使 Hermes 自己支持远程认证，企业部署仍建议把它放在 VPN/私网或只监听 loopback。

## 管理员密码 Hash

安装依赖后运行：

```bash
cd backend
source .venv/bin/activate
python ../scripts/generate_password_hash.py
```

将结果写入：

```text
ADMIN_PASSWORD_HASH=$2b$...
```

并删除/留空 `ADMIN_PASSWORD`，然后：

```bash
sudo systemctl restart hermes-admin
```

## Docker

Linux 上可使用：

```bash
cp .env.example .env
# 修改 ADMIN_PASSWORD / JWT_SECRET
docker compose up -d --build
```

`docker-compose.yml` 使用 `network_mode: host`，让容器可以访问宿主机 `127.0.0.1:9119`。如果你的 Hermes Dashboard 在其他机器上，请去掉 host network，并将 `HERMES_API_BASE_URL` 指向该受保护地址，同时配置 Hermes 认证。

## 安全说明

- Admin Console 本身拥有修改 Hermes 配置和 Secret 的高权限，必须使用 HTTPS。
- 生产环境建议接入 OIDC/Keycloak/Azure AD，而不是长期使用本项目的单用户本地登录。
- 不要把 `.env`、`/etc/hermes-admin-console.env`、SQLite DB、快照目录提交到 Git。
- Admin Console 不读取 Secret 明文用于快照；Secret 回滚请依赖 Hermes 自己的 Backup/Restore 或企业 Secret Manager。
- 所有写接口均显式实现，不存在 `/shell`、`/exec` 或 `subprocess(user_input, shell=True)` 形式的远程命令入口。

## 下一阶段建议

生产企业版可继续加入：OIDC SSO、RBAC（Admin/Operator/Viewer）、四眼审批、DEV/STG/PROD 多实例、Vault/Secrets Manager、告警、WebSocket 实时日志、配置 GitOps 和 HA。
