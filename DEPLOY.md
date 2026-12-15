# Docker 服务器一键部署指南（408Lab 五天冲刺刷题站）

## 1. 服务器启动（30 秒上线）

将本项目上传或 `git clone` 到服务器后，执行：

```bash
# 可选：国内服务器加速 npm 依赖下载
cp .env.example .env
# 如需国内源，编辑 .env 取消注释 NPM_REGISTRY=https://registry.npmmirror.com

docker compose up -d --build
```

启动后：
- 浏览器访问 `http://你的服务器IP:3000`
- 健康检查接口：`http://你的服务器IP:3000/api/health`（返回 `{"ok":true,"status":"healthy"}`）
- 数据持久化：SQLite 数据库保存在宿主机的 `./data/408lab.db`，重启或重新构建镜像都不会丢刷题记录、错题本、章节打卡和账号数据。

## 2. 手机当「刷题小程序」使用（PWA）

本项目已配置 Web App Manifest（`public/manifest.json`）与移动端底部快捷导航栏：
- **iPhone Safari**：打开网址 → 点击底部「分享」→「添加到主屏幕」→ 桌面出现独立图标，全屏打开即用（默认直达「五天冲刺」页）。
- **Android Chrome / Edge**：打开网址 → 右上角菜单 →「添加到主屏幕 / 安装应用」。
- 注册一个自己的账号登录后，电脑和手机的刷题进度、错题本、收藏备注和五天冲刺章节打卡都会实时云同步。

## 3. 绑定域名 + HTTPS（Caddy 示例）

如果服务器有域名，推荐用 Caddy 自动签发证书：

```caddyfile
408.yourdomain.com {
    reverse_proxy 127.0.0.1:3000
}
```

开启 HTTPS 后，可在 `.env` 中将 `COOKIE_SECURE=true` 并执行 `docker compose up -d` 重载。

## 4. 可选：开启站内 AI 追问讲题

每道题解析下方默认提供零配置的 **「复制给 AI 追问」** 按钮；如果希望直接在站内一键追问错因，只需在 `.env` 中配置任意 OpenAI 兼容接口（例如 DeepSeek / OpenAI / 硅基流动等）：

```env
AI_BASE_URL=https://api.deepseek.com/v1
AI_API_KEY=你的API_Key
AI_MODEL=deepseek-chat
```

保存后执行 `docker compose up -d` 重载即可（Key 仅保存在服务端环境变量，不暴露到前端）。

## 5. 常用维护命令

```bash
# 查看日志
docker compose logs -f cs408

# 备份 SQLite 数据库
cp ./data/408lab.db ./data/408lab.db.bak.$(date +%F)

# 拉取更新并重建
git pull && docker compose up -d --build
```
