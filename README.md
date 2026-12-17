# Flame-cn

> **基于 [pawelmalak/flame](https://github.com/pawelmalak/flame) 的中文增强分支。**
> An opinionated Chinese fork of Flame: full Simplified-Chinese UI, an independent wallpaper
> layer, and a server-side **QWeather (和风天气)** provider with **Ed25519 JWT** authentication.
>
> **当前正式版本：`v2.4.0-zh.4`** · 基于上游 Flame `v2.4.0`（`3e03c25`）
>
> **项目状态（2026-12）**：项目仍在积极维护。**`v2.4.0-zh.4`（2026-12-17）** 为当前正式版本，包含站点图标（Favicon）自动发现/安全抓取/缓存与手动刷新、壁纸上传/恢复默认，以及登录与部署安全加固（强制强密码、非 root 运行、限流、更严格的静态文件与 SSRF 边界）。历史版本与逐版本说明见 [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md)、[Releases](https://github.com/WillFunniers/Flame-cn/releases) 与 [docs/RELEASE-RECORDS.md](docs/RELEASE-RECORDS.md)；升级注意与已知限制见 [docs/UPCOMING.md](docs/UPCOMING.md) 与 [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md)。
>
> | 文档 | 说明 |
> |---|---|
> | [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md) | 本分支更新日志（含升级注意事项） |
> | [USER-GUIDE.zh-CN.md](USER-GUIDE.zh-CN.md) | 中文使用说明书（面向使用者，逐页讲解界面） |
> | [docs/UPCOMING.md](docs/UPCOMING.md) | v2.4.0-zh.4 升级注意、验证结果与已知限制 |
> | [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md) | v2.4.0-zh.4 的部署边界与安全说明 |
> | [SECURITY.md](SECURITY.md) | 安全问题报告方式与安全使用建议 |
> | [Releases](https://github.com/WillFunniers/Flame-cn/releases) | 正式版本与发行说明 |
>
> **正式部署请使用 tag 安装**（见 [Quick Start](#quick-start)）。`main` 与 `feature/zh-anime`
> 是开发分支，内容随时可能变动，不适合作为安装入口。

**TL;DR — 面板（Arcane / Portainer / Dockge，**不需要源码、不需要构建**）：**

把 [`compose.yaml`](compose.yaml) 的内容粘进面板的新项目，在面板的环境变量里加一行
`FLAME_PASSWORD=你的强密码`，然后部署即可。镜像已发布在 `ghcr.io/willfunniers/flame-cn`。

> 面板用户**不要**加 `--env-file` 参数 —— 面板不会传它。把变量填在面板的变量设置里即可
> （Arcane：Customization → Variables；Portainer/Dockge：stack 的环境变量编辑区）。

**TL;DR — docker compose（命令行）：**

```bash
git clone https://github.com/WillFunniers/Flame-cn.git && cd Flame-cn
git checkout v2.4.0-zh.4
cp .env.example .env.local          # 编辑它，至少设置 FLAME_PASSWORD
docker compose --env-file .env.local up -d
# open http://<server-ip>:5005
```

仓库自带 [`compose.yaml`](compose.yaml) 与 [`.env.example`](.env.example)：默认直接拉取已发布镜像；
数据落在 `./flame-data`；QWeather 私钥放进 `secrets/`（该目录与 `.env.local` 都已在 `.gitignore` 中）。
Podman 用户把 `docker` 换成 `podman` 即可。详见 [Docker](#docker) 章节。

**TL;DR — docker run（单条命令，用已发布镜像）：**

```bash
export DATA_DIR="$HOME/flame-data" && mkdir -p "$DATA_DIR"
docker run -d --name flame-cn -p 5005:5005 --restart unless-stopped \
  -e PASSWORD='<set-a-strong-password>' \
  -v "$DATA_DIR":/app/data \
  ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
# open http://<server-ip>:5005
```

**TL;DR — Podman:**

```bash
export DATA_DIR="$HOME/flame-data" && mkdir -p "$DATA_DIR"
podman run -d --name flame-cn -p 5005:5005 \
  -e PASSWORD='<set-a-strong-password>' \
  -v "$DATA_DIR":/app/data \
  ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
# open http://<server-ip>:5005
```

> **想从源码构建**（改了代码、或想完全离线自建）见 [从源码构建](#从源码构建) 一节；
> 镜像 `ghcr.io/willfunniers/flame-cn` 由仓库的 GitHub Actions 在打 tag 时自动构建发布（当前正式镜像为 `v2.4.0-zh.4` 与 `latest`；上一正式版 `v2.4.0-zh.3` 镜像仍可拉取）。

---

## Features

- 🈶 **完整中文界面** — 简体中文 / English 可切换，默认跟随浏览器语言；覆盖首页、应用、书签、设置全部页签与通知文案。
- 🖼️ **独立壁纸层** — 用自己的图片做背景，**与主题配色解耦**，任意主题都能搭配；可在设置里随时关掉，回到原版外观。
- 🌤 **和风天气（QWeather）Provider** — 作为**服务端**天气源，支持 **Ed25519 JWT 动态签发**（token 自动缓存与续签），同时保留 API Key 兼容。
- 🎨 **上游主题机制保持不变** — 16 套内置主题 + 自定义主题编辑器，与上游行为一致，可随时回原版外观。
- 🔐 **凭据只在服务端** — API Host / Credential ID / JWT / 私钥永不进入浏览器、响应体或前端 bundle。
- 🧩 **零新增依赖** — `v2.4.0-zh.4` 未新增任何 npm 依赖，未改动天气数据模型与天气 UI 结构；为保证非 root 运行调整了启动方式与 `.docker/Dockerfile`（`node /app/bin/start.js`，详见 [docs/UPCOMING.md](docs/UPCOMING.md) 与 [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md)）。
- 🐳 **Docker 集成保持上游原样** — 本分支**没有**为 Podman 做 Docker 集成适配（详见 [Configuration](#configuration)）。

> **`v2.4.0-zh.4` 新增**：站点图标（Favicon）自动发现/安全抓取/缓存与手动刷新、壁纸上传与恢复默认、生产强密码 fail-closed 与非 root 运行、登录限流与更严格的静态文件/SSRF 边界等。详见下文、[docs/UPCOMING.md](docs/UPCOMING.md) 与 [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md) 的 `v2.4.0-zh.4` 章节。

## v2.4.0-zh.4 新功能与使用说明

### 站点图标（Favicon）自动发现与手动刷新

- **自动发现**：为书签/应用解析站点图标；优先页面声明（`<link rel="icon">` / apple-touch-icon / manifest 图标），并回退常见根路径（`/favicon.ico`、`/favicon.png`、`/apple-touch-icon.png`）；只解析 HTML 中的 `<link>` / `<base>`，不执行页面脚本。
- **安全抓取**：仅允许公网 http/https 地址（拒绝私有/回环/链路本地/多播/保留等 IPv4/IPv6 地址）；DNS 全答案校验并固定到解析出的公网地址（防 DNS 重绑定）；限制重定向次数与每跳重新校验、限制响应大小与超时；请求 `Accept-Encoding: identity` 并拒绝压缩响应（防压缩绕过体积限制）；不引入 axios/fetch 等额外服务端网络库。
- **内容寻址缓存**：图标按 SHA-256 内容寻址保存到 `DATA_DIR/uploads/favicons/`；带容量/文件数上限与过期清理；重复解析不重复下载。
- **手动图标优先级**：书签若已手动设置图标（不是自动缓存图标），自动刷新不会覆盖；需要覆盖时由刷新操作显式传 `force=true`。
- **刷新接口**：`POST /api/bookmarks/:id/favicon/refresh`（需登录；只使用书签已保存的 URL，请求体不接受自填 URL，可含 `force`）；`POST /api/favicons/resolve`（需登录；仅解析并缓存，不写数据库）。两者均受登录认证、限流（每来源 IP 10 次/分钟）与并发上限（4）约束；限流/并发为进程内实现，仅保证单实例语义。
- **界面**：书签/应用图标可在编辑表单中预览与手动刷新；缓存图标随 `DATA_DIR` 持久化。

### 壁纸上传 / 替换 / 恢复默认

- 在 **设置 → 主题 → 背景图片** 中：选择本地图片并预览、上传/替换壁纸、一键恢复默认；显示加载/成功/失败状态，图片加载失败时回退。
- **仅接受 PNG / JPEG / WebP**（校验文件头 magic 与图像尺寸/结构）；单文件上限 10 MiB；单边 ≤8192 px、总像素 ≤40×1024×1024。
- 固定保存到 `DATA_DIR/uploads/wallpaper.png`；写入使用临时文件 + 原子替换，失败时保留旧壁纸；删除/恢复默认只影响壁纸文件，不影响书签、主题或数据库。
- `GET /api/wallpaper` 返回壁纸是否存在/格式/尺寸等非敏感元数据；上传与删除需要登录。壁纸与主题配色保持解耦，切换主题不会破坏壁纸。

### 认证与安全加固

- **生产强密码 fail-closed**：`FLAME_PASSWORD` / `PASSWORD` 未设置、为空或为已知占位符（`flame_password`、`please-change-me`）时生产容器拒绝启动；支持 `PASSWORD_FILE` 与 Docker secret（`/run/secrets/PASSWORD` 等）。
- **非 root 运行**：容器以 UID/GID 1000 运行；启动时仅做必要的 `/app/data`、`/app/public` 权限准备后降权；QWeather 私钥/密码文件需对 UID 1000 可读（见 [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md)）。
- **登录限流**：每来源 IP 10 次/分钟（进程内，单实例）；登录密码比较使用常量时间比较，登录时长参数经白名单校验（最长 365 天）。
- **静态文件边界**：`/uploads/favicons/` 专用守卫先于通用静态处理，拒绝编码斜杠、点段、符号链接与非法文件名。
- **JWT 与会话**：仍使用 `process.env.SECRET`（HS256）签发/校验；优先级为 Docker secret（`/run/secrets`）> 显式 `SECRET` 环境变量 > `data/.secret`（自动生成并持久化）；不会自动读取历史/旧密钥。修改密码不会使既有 token 立即失效；如需全部会话失效，请停止服务后轮换 `data/.secret`（所有用户需重新登录）。
- **退出**：SIGTERM/SIGINT 优雅退出并带 5 秒强制退出兜底（建议 `docker stop --time 10` 或更长）。

## Requirements

| 项 | 要求 |
|---|---|
| 操作系统 | 任意 Linux（已在 x86_64 上验证；上游基础镜像 `node:20-alpine` 同时提供 arm64） |
| 容器运行时 | **Docker** 或 **Podman** 二者之一（都支持；两条路径见 [Docker](#docker) / [Podman](#podman)） |
| 构建时 | 能访问 npm registry 与 Docker Hub 的网络（拉取 `node:20-alpine` 与 npm 包） |
| 磁盘 | 镜像约 230 MB + 数据目录（视应用图标/上传的壁纸而定） |
| 内存 | 256 MB 以上可用内存 |
| 端口 | 默认 `5005`（可用 `PORT` 环境变量改） |
| 可选 | 和风天气账号（只有要用 QWeather 天气源时才需要） |

> 构建过程会把前端 `client/` 编译为静态资源放进镜像，**运行时不需要 Node.js**。

## Quick Start

以下步骤在**一台全新的 Linux 主机**上可直接执行，不依赖任何既有环境。
Docker 与 Podman **任选其一**：完整命令见 [Docker](#docker) 与 [Podman](#podman)，两者的差别只有运行时命令本身与 Podman 构建时多加的 `--network=host`。

### 1. 获取源码并锁定版本

```bash
git clone https://github.com/WillFunniers/Flame-cn.git
cd Flame-cn
git checkout v2.4.0-zh.4        # 用 tag 固定版本，不要用 main / feature 分支
```

### 2. 准备数据目录（持久化，**不要删**）

```bash
export DATA_DIR="$HOME/flame-data"
mkdir -p "$DATA_DIR"
```

> 换成任何你喜欢的路径都可以（例如 `/srv/flame-data`）。这个目录保存配置、数据库、上传的壁纸与主题，**升级时必须保留**。

### 3. 构建镜像

```bash
# Docker
docker build -f .docker/Dockerfile -t flame-cn:v2.4.0-zh.4 .

# Podman（需要 --network=host 才能正常拉 npm 包）
podman build --network=host -f .docker/Dockerfile -t flame-cn:v2.4.0-zh.4 .
```

- `v2.4.0-zh.4` 为保证非 root 运行调整了启动方式（`node /app/bin/start.js`）与 `.docker/Dockerfile`；依赖、天气数据模型与天气 UI 结构未改（详见 [docs/UPCOMING.md](docs/UPCOMING.md) 与 [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md)）。
- `--network=host` 只有 Podman 需要；Docker 直接构建即可。

### 4. 启动容器

```bash
# Docker
docker run -d --name flame-cn -p 5005:5005 --restart unless-stopped \
  -e PASSWORD='换成你自己的强密码' \
  -v "$DATA_DIR":/app/data \
  flame-cn:v2.4.0-zh.4

# Podman
podman run -d --name flame-cn -p 5005:5005 \
  -e PASSWORD='换成你自己的强密码' \
  -v "$DATA_DIR":/app/data \
  --restart unless-stopped \
  flame-cn:v2.4.0-zh.4
```

### 5. 打开界面

```
http://<这台主机的IP>:5005
```

首次进入用你设置的 `PASSWORD` 登录。到这里就已经可以正常使用了 —— QWeather 是**可选**的，不配置也不影响其他任何功能（见 [QWeather](#qweather)）。

### 6. 升级到新版本

见 [Upgrade](#upgrade)。

## Docker

镜像已发布在 **`ghcr.io/willfunniers/flame-cn`**，由仓库的 GitHub Actions 在打 tag 时自动构建（当前正式镜像为 `v2.4.0-zh.4` 与 `latest`；上一正式版 `v2.4.0-zh.3` 仍可拉取）。
所以**默认不需要源码、不需要本地构建** —— 下面三种方式任选。

### 面板部署：Arcane / Portainer / Dockge（最省事）

这类面板的一个「项目 / Stack」就是**一个含 compose 文件的目录**，它们会直接执行 `docker compose up`：

1. 新建项目 / Stack，把下面的 compose 粘进去（**推荐用这份全字面值的版本**，见下方说明）
2. 在面板的**环境变量**里加 `FLAME_PASSWORD=你的强密码`（**不要**加 `--env-file` 参数，面板不支持它）
3. 部署

面板会自己从 GHCR 拉取镜像，**无需 clone 源码、无需构建**。

**可以直接粘贴的版本**（把路径和密码换成你自己的）：

```yaml
services:
  flame-cn:
    image: ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
    container_name: flame-cn
    restart: unless-stopped
    ports:
      - "5005:5005"
    volumes:
      - /srv/flame-data:/app/data          # 数据目录（绝对路径，不要删）
      - /srv/flame-secrets:/run/secrets:ro # QWeather 私钥目录（不用 QWeather 可删掉这行）
    environment:
      - PASSWORD=换成你的强密码
      # 以下 6 行只在用和风天气时需要
      - QWEATHER_API_HOST=你的专属APIHost
      - QWEATHER_AUTH_MODE=jwt
      - QWEATHER_KEY_ID=凭据ID
      - QWEATHER_DEVELOPER_ID=开发者ID
      - QWEATHER_PROJECT_ID=项目ID
      - QWEATHER_PRIVATE_KEY_PATH=/run/secrets/ed25519-private.pem
```

> ⚠️ **为什么这里用字面值而不是仓库里的 `compose.yaml`？**
> 仓库的 [`compose.yaml`](compose.yaml) 用了 `${VAR:-默认值}` 这种 Compose 变量语法，方便命令行用户。
> **部分面板（如 Arcane）不对 `image:` 字段做变量插值**，会把 `${...}` 原样当成 tag，报
> `invalid reference format`。上面这份把值写死，任何面板都能直接用。
>
> 想用变量（面板的 Variables / `.env` 生效）也可以用仓库的 `compose.yaml`，但**务必确认面板支持
> `${VAR:-默认值}` 语法**；不确定就用上面这份。

| 面板 | 变量填在哪 |
|---|---|
| **Arcane** | Customization → **Variables**（会写入 `.env.global`，compose 自动解析）；也可以直接编辑项目目录里的 `.env` |
| **Portainer** | Stack → Environment variables |
| **Dockge** | 项目目录里的 `.env` |

> **关于「版本」**：镜像地址后面的 `v2.4.0-zh.4` 就是版本 tag，也可以写 `latest`（跟随最新正式版）。
> 可用 tag 见 [Releases](#releases)。**换版本 = 改这一行**，别写 `${...}`。
>
> **想要更省事**：Arcane 等面板还有 **Git Sync**（直接从 git 仓库同步项目）。这时你可以把仓库地址、
> tag `v2.4.0-zh.4` 和 compose 路径 `compose.yaml` 填进去，面板自己 clone —— 但这只在你想让面板
> 管理源码时才需要；只想跑服务的话，**用上面的镜像方式就够了**。
>
> 面板用户请把数据目录设成**绝对路径**（如 `/srv/flame-data`），避免面板工作目录不同导致数据落到意外位置。

### 用 compose.yaml 一键部署（命令行）

仓库根目录自带可直接使用的 [`compose.yaml`](compose.yaml)，已经处理好镜像、数据卷、密钥只读挂载、重启策略与健康检查：

```bash
git clone https://github.com/WillFunniers/Flame-cn.git
cd Flame-cn
git checkout v2.4.0-zh.4

cp .env.example .env.local        # 编辑 .env.local，至少把 FLAME_PASSWORD 改成强密码
docker compose --env-file .env.local up -d
```

打开 `http://<服务器IP>:5005` 即可。

常用操作：

```bash
docker compose --env-file .env.local logs -f      # 看日志
docker compose --env-file .env.local ps           # 看状态（含 healthcheck）
docker compose --env-file .env.local restart
docker compose --env-file .env.local down         # 停并删容器；数据目录不受影响
docker compose --env-file .env.local up -d        # 改配置 / 换 tag 后重新部署
```

`.env.local` 里可配置的项（全部有默认值，详见 [`.env.example`](.env.example)）：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `FLAME_PASSWORD` | **必须设置** | 登录密码；未设置/空/`flame_password`/`please-change-me` 时生产容器拒绝启动 |
| `FLAME_PORT` | `5005` | 对外端口 |
| `DATA_DIR` | `./flame-data` | 数据目录（宿主路径） |
| `QWEATHER_SECRETS_DIR` | `./secrets` | 私钥目录（只读挂到容器 `/run/secrets`） |
| `QWEATHER_*` | 空 | 见 [QWeather](#qweather) 章节 |

> 非 root 运行要求 QWeather 私钥/密码文件对容器 UID 1000 可读；详见 [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md)。

> **镜像版本不是变量** —— 它写在 `compose.yaml` 的 `image:` 那一行（字面 tag），换版本直接改那一行。
> 之所以不写成 `${FLAME_VERSION}`，是因为部分面板（如 Arcane）不对 `image:` 做变量插值，
> 会报 `invalid reference format`。

> - `.env.local`、`secrets/`、`flame-data/` 都已写入 [`.gitignore`](.gitignore)，**不会**被提交。
> - QWeather 私钥请放进 `secrets/`（`compose.yaml` 已把该目录**只读**挂到容器内的 `/run/secrets`），然后把 `QWEATHER_PRIVATE_KEY_PATH=/run/secrets/ed25519-private.pem` 写进 `.env.local`。
> - **Podman 用户同样可用这份 compose**：`podman compose --env-file .env.local up -d`，或安装 `podman-compose` 后 `podman-compose --env-file .env.local up -d`。

### 从源码构建

想改了代码自己构建，或者完全离线自建时：

```bash
git clone https://github.com/WillFunniers/Flame-cn.git
cd Flame-cn
git checkout v2.4.0-zh.4

docker build -f .docker/Dockerfile -t flame-cn:v2.4.0-zh.4 .
```

用 compose 的话，把 [`compose.yaml`](compose.yaml) 里的 `image:` 换成 `flame-cn:v2.4.0-zh.4`，
再取消 `build:` 两行的注释，然后 `docker compose up -d --build`。

> 只有 Podman 构建时需要额外加 `--network=host`，Docker 不需要。
> `v2.4.0-zh.4` 使用新的非 root 启动方式（`node /app/bin/start.js`）与相应的 `.docker/Dockerfile`；详见 [docs/UPCOMING.md](docs/UPCOMING.md) 与 [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md)。

### 运行已发布镜像（不用 compose）

```bash
export DATA_DIR="$HOME/flame-data"
mkdir -p "$DATA_DIR"

docker run -d --name flame-cn -p 5005:5005 \
  --restart unless-stopped \
  -e PASSWORD='换成你自己的强密码' \
  -v "$DATA_DIR":/app/data \
  ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
```

自己构建了镜像的话，把最后的镜像名换成 `flame-cn:v2.4.0-zh.4` 即可。

### docker compose（自己写最小 compose）

直接使用仓库自带的 [`compose.yaml`](compose.yaml) 即可；如果你不想用仓库里的文件，也可以自己写一份最小 compose：

```yaml
services:
  flame-cn:
    image: ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
    container_name: flame-cn
    restart: unless-stopped
    ports:
      - "5005:5005"
    volumes:
      - ${DATA_DIR:-./flame-data}:/app/data
    environment:
      - PASSWORD=${FLAME_PASSWORD:?请先设置 FLAME_PASSWORD}
```

```bash
export DATA_DIR="$HOME/flame-data"
export FLAME_PASSWORD='换成你自己的强密码'
docker compose up -d
docker compose logs -f
docker compose down          # 删除容器；DATA_DIR 不受影响
```

### 用 Docker secret 提供密码（可选）

Flame 支持 `PASSWORD_FILE`，也支持读取 `/run/secrets`：

```yaml
services:
  flame-cn:
    image: ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
    container_name: flame-cn
    restart: unless-stopped
    ports:
      - "5005:5005"
    volumes:
      - ${DATA_DIR:-./flame-data}:/app/data
    environment:
      - PASSWORD_FILE=/run/secrets/flame_password
    secrets:
      - flame_password

secrets:
  flame_password:
    file: ./flame_password.txt      # 文件里只放一行密码
```

```bash
printf '%s' '你的强密码' > ./flame_password.txt && chmod 600 ./flame_password.txt
docker compose up -d
```

> QWeather 的私钥同样建议用 secret / 只读挂载提供（见 [QWeather](#qweather)），**不要**写进 `environment`。

### 常用运维

```bash
docker ps                          # 查看是否在运行
docker logs -f flame-cn            # 实时日志
docker restart flame-cn            # 重启
docker stop flame-cn               # 停止
docker start flame-cn              # 启动
docker rm -f flame-cn              # 删除容器（**不影响 DATA_DIR**）
docker images | grep flame-cn      # 查看镜像
```

### 升级

用已发布镜像时**不需要源码**，换个 tag 重新拉取即可：

```bash
# compose：把 compose.yaml 里 image: 那一行的 tag 改成新版本，然后
docker compose --env-file .env.local pull
docker compose --env-file .env.local up -d
```

```bash
# docker run：
docker pull ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
docker rm -f flame-cn
docker run -d --name flame-cn -p 5005:5005 --restart unless-stopped \
  -e PASSWORD='你的密码' \
  -v "$DATA_DIR":/app/data \
  ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
```

从源码构建的镜像则先更新源码再重新构建：

```bash
cd Flame-cn && git fetch --tags && git checkout v2.4.0-zh.4
docker build -f .docker/Dockerfile -t flame-cn:v2.4.0-zh.4 .
```

> **`DATA_DIR` 始终不变** —— 升级只换镜像与容器。数据库迁移由 Flame 启动时自动完成。
> 仓库里的 `.docker/docker-compose.yml` 是**上游官方镜像**的示例（`image: pawelmalak/flame`），请勿直接用于本分支 —— 用上面给出的 compose 内容。

### Docker 集成（自动发现容器）

Flame 的「Docker」页签通过 Docker socket 自动发现正在运行的容器。**默认没有挂载**，需要时自行加：

```yaml
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
```

> ⚠️ 挂载 Docker socket 相当于把宿主机 Docker 的控制权交给这个容器，请自行评估风险。本分支**未修改**这部分上游逻辑；在 Podman 环境下该功能不工作，这是预期行为。

## Podman

### 常用运维

```bash
podman ps                          # 查看是否在运行
podman logs -f flame-cn            # 实时日志
podman restart flame-cn            # 重启
podman stop flame-cn               # 停止
podman start flame-cn              # 启动
podman rm -f flame-cn              # 删除容器（**不影响 DATA_DIR**）
podman images | grep flame-cn      # 查看镜像
```

### 开机自启（Quadlet，Podman 5 推荐）

`podman generate systemd` 已标记 deprecated，推荐用 Quadlet：

```bash
mkdir -p ~/.config/containers/systemd
cat > ~/.config/containers/systemd/flame-cn.container <<'EOF'
[Unit]
Description=Flame-cn self-hosted start page

[Container]
Image=flame-cn:v2.4.0-zh.4
ContainerName=flame-cn
PublishPort=5005:5005
Environment=PASSWORD=换成你自己的强密码
Volume=%h/flame-data:/app/data

[Service]
Restart=always

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now flame-cn.service
loginctl enable-linger "$USER"     # 未登录时也能启动
```

> 注意：Quadlet 会自动创建容器，所以先 `podman rm -f flame-cn` 避免同名冲突。

## QWeather

和风天气是**可选的服务端天气源**。它的凭据**只从服务器环境变量和只读挂载的密钥文件读取**，永远不会下发到浏览器。

> 不配置 QWeather 时，Flame 的默认天气源仍是上游的 WeatherAPI.com（在设置页填 key），或干脆关掉天气组件。**缺少 QWeather 配置不会让容器启动失败。**

配置分三步：**第 1、2 步与部署方式无关**，第 3 步按你用的方式选一种。

| 步骤 | 内容 |
|---|---|
| 1 | 在本机生成 Ed25519 密钥对 |
| 2 | 把**公钥**上传到和风天气控制台，抄下 4 个值 |
| 3 | 把 4 个值 + 私钥交给容器 → [方式 A：面板](#方式-a面板arcane--portainer--dockge--最省事) · [方式 B：compose](#方式-bcompose命令行) · [方式 C：docker-run](#方式-cdocker-run不用-compose) |

### 第 1 步 — 生成密钥对（在你自己的机器上）

```bash
mkdir -p ~/qweather && cd ~/qweather
openssl genpkey -algorithm ED25519 -out ed25519-private.pem
openssl pkey -pubout -in ed25519-private.pem > ed25519-public.pem
chown 1000:1000 ed25519-private.pem && chmod 600 ed25519-private.pem
cat ed25519-public.pem        # 复制这段公钥，下一步粘贴到控制台
```

> 🔐 **私钥永远不要上传、不要提交、不要贴到聊天里。** 进入控制台的只有公钥。

**第 2 步 — 在[和风天气控制台](https://console.qweather.com)创建 JWT 凭据**

1. 「项目管理」→ 选择/新建项目 → 「添加凭据」
2. 身份认证方式选 **JSON Web Token**
3. 把上一步的**公钥**内容粘贴进去并保存
4. 记下这个凭据的 **ID**（对应 `QWEATHER_KEY_ID`）
5. 在「设置」里复制 **API Host**（形如 `abcxyz.xy.qweatherapi.com`）与 **开发者 ID**（Q 开头 10 位）
6. 在项目页面复制 **项目 ID**

**第 3 步 — 按部署方式选一种**

#### 方式 A：面板（Arcane / Portainer / Dockge）—— 最省事

面板里 compose 的 `./secrets` 是相对**面板自己的项目目录**的，把私钥塞进去很别扭。用**宿主机绝对路径**更省心：

1. 在宿主机建一个固定的密钥目录，把私钥放进去：

```bash
mkdir -p /srv/flame-secrets
cp ~/qweather/ed25519-private.pem /srv/flame-secrets/
chown 1000:1000 /srv/flame-secrets/ed25519-private.pem && chmod 600 /srv/flame-secrets/ed25519-private.pem
```

2. 在面板的**变量**里加这些（Arcane：Customization → **Variables**；Portainer：stack 的 Environment variables）：

```
FLAME_PASSWORD=你的强密码
DATA_DIR=/srv/flame-data
QWEATHER_SECRETS_DIR=/srv/flame-secrets
QWEATHER_API_HOST=你的专属APIHost
QWEATHER_AUTH_MODE=jwt
QWEATHER_KEY_ID=凭据ID
QWEATHER_DEVELOPER_ID=开发者ID
QWEATHER_PROJECT_ID=项目ID
QWEATHER_PRIVATE_KEY_PATH=/run/secrets/ed25519-private.pem
```

3. 重新部署（面板会重建容器，`DATA_DIR` 数据不受影响）
4. Flame 界面 → 设置 →「天气」→ **天气服务 = 和风天气** → 保存

> ⚠️ **第 4 步不能省。** 环境变量只代表"凭据可用"；**实际用哪个天气源由设置页决定**，默认仍是上游 WeatherAPI.com。
> 只配环境变量而不切换，`/api/weather/status` 会显示 `qweather.configured: true` 但天气仍然不出来。

> `QWEATHER_SECRETS_DIR` 是 [`compose.yaml`](compose.yaml) 里的变量，默认 `./secrets`（相对 compose 文件）。
> **面板用户请把它设成宿主机绝对路径**，私钥就不必放进面板的项目目录。
> 面板**不要**传 `--env-file`（不支持该参数），变量填在面板里即可。

#### 方式 B：compose（命令行）

1. 把私钥放进仓库旁的 `secrets/`（首次 `up` 会自动创建；该目录已在 `.gitignore` 中）：

```bash
mkdir -p secrets
cp ~/qweather/ed25519-private.pem secrets/
chown 1000:1000 secrets/ed25519-private.pem && chmod 600 secrets/ed25519-private.pem
```

2. 写 `.env.local`（`cp .env.example .env.local` 后编辑）：

```
FLAME_PASSWORD=你的强密码
QWEATHER_API_HOST=你的专属APIHost
QWEATHER_AUTH_MODE=jwt
QWEATHER_KEY_ID=凭据ID
QWEATHER_DEVELOPER_ID=开发者ID
QWEATHER_PROJECT_ID=项目ID
QWEATHER_PRIVATE_KEY_PATH=/run/secrets/ed25519-private.pem
```

3. 重新部署：

```bash
docker compose --env-file .env.local up -d
```

#### 方式 C：docker run（不用 compose）

把私钥文件只读挂到容器内 `/run/secrets/` 下的某个路径，并让 `QWEATHER_PRIVATE_KEY_PATH` 指向它：

```bash
cat > ~/qweather/qweather.env <<'EOF'
QWEATHER_API_HOST=<your-api-host>
QWEATHER_AUTH_MODE=jwt
QWEATHER_KEY_ID=<credential-id>
QWEATHER_DEVELOPER_ID=<developer-id>
QWEATHER_PROJECT_ID=<project-id>
QWEATHER_PRIVATE_KEY_PATH=/run/secrets/qweather_ed25519.pem
EOF
chown 1000:1000 ~/qweather/qweather.env && chmod 600 ~/qweather/qweather.env

docker rm -f flame-cn
docker run -d --name flame-cn -p 5005:5005 --restart unless-stopped \
  -e PASSWORD='你的强密码' \
  --env-file ~/qweather/qweather.env \
  -v ~/qweather/ed25519-private.pem:/run/secrets/qweather_ed25519.pem:ro \
  -v "$DATA_DIR":/app/data \
  ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
```

> 不要用 `-e QWEATHER_...=值` 逐个传 —— 那样凭据会明文出现在 `ps`、`docker inspect` 和 shell 历史里。
> 用 `--env-file`（如上）或面板变量。

**最后（三种方式都一样）**：Flame 界面 → 设置 →「天气」→ **天气服务 = 和风天气** → 保存，显示「已配置」即成功。

> ⚠️ **`QWEATHER_API_HOST` 必须是控制台给你的专属 Host。** 旧的公共地址
> `api.qweather.com` / `devapi.qweather.com` / `geoapi.qweather.com` 已被和风天气逐步停用，
> 本版会**直接拒绝**这些地址（状态显示「未配置」），**不会**静默回落到公共地址。

### 排错：天气显示「未配置」或没数据

| 症状 | 原因 / 处理 |
|---|---|
| 状态显示「未配置」 | `QWEATHER_AUTH_MODE` 未设或值不对（**必填**）。JWT 模式还要求 `KEY_ID`/`DEVELOPER_ID`/`PROJECT_ID`/`PRIVATE_KEY_PATH` 四项齐全 |
| **环境变量都填对了、状态里 `qweather.configured` 也是 `true`，但天气就是不出来**（手动更新报 `Weather provider is not configured`，HTTP 500） | **还差最后一步：去设置页把「天气服务」切成「和风天气」并保存。** 环境变量只代表"凭据可用"，**用不用这个源由设置页决定**，默认仍是上游 WeatherAPI.com |
| 状态「未配置」但你确实填了 Host | 用的是旧公共地址（`api.qweather.com` 等），会被直接拒绝 —— 换成专属 Host |
| 容器日志报私钥读不到 / 权限错误 | `QWEATHER_PRIVATE_KEY_PATH` 与挂载目标不一致，或容器内不可读。确认路径一致、宿主机文件对容器 UID 1000 可读（如 `chown 1000:1000` + `chmod 600`，或 `chmod 644`）、挂载带 `:ro` |
| 认证失败（上游返回 HTTP 401） | 凭据 ID / 开发者 ID / 项目 ID 抄错，或公钥没有成功上传到控制台 |
| 状态「已配置」但天气是 0°C 或空白 | 检查设置页的**经纬度**（纬度必须在 -90~90），改完点一次「立即更新」 |
| 想让面板里的私钥换位置 | 只需改 `QWEATHER_SECRETS_DIR`，然后重新部署 |

### 兼容方式：只用 API Key

```
QWEATHER_API_HOST=<your-api-host>
QWEATHER_AUTH_MODE=api-key
QWEATHER_API_KEY=<your-api-key>
```

### JWT 是怎么签的

Flame 在服务端用 Node 内置 `crypto` 签发 Ed25519 JWT，无需额外依赖：

| 字段 | 值 |
|---|---|
| `alg` | `EdDSA` |
| `kid` | `QWEATHER_KEY_ID` |
| `iss` | `QWEATHER_DEVELOPER_ID` |
| `sub` | `QWEATHER_PROJECT_ID` |
| `iat` | 当前时间 − 30 秒（容忍时钟偏差） |
| `exp` | `iat` + 900 秒 |

token 带模块级缓存，**剩余有效期少于 60 秒时自动重签**；请求以 `Authorization: Bearer <token>` 发出。`QWEATHER_AUTH_MODE` 显式决定认证方式，JWT 与 API Key **永远不会同时发送**。

### 关于 `/run/secrets`

Flame 沿用了上游的 docker-secret 支持：**挂在 `/run/secrets/` 下的文件会被读入进程环境变量**（用文件名大写作为变量名）。所以把私钥放在 `/run/secrets/` 时，你会看到一条
`... was overwritten with docker secret value` 的启动日志 —— 这是正常的，日志里**不会**出现密钥内容。若不希望它被读入环境，可把私钥挂到 `/run/secrets` 之外的路径并相应修改 `QWEATHER_PRIVATE_KEY_PATH`。

## Configuration

全部配置通过**环境变量**提供：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `5005` | Web 监听端口（容器内） |
| `PASSWORD` | **必须设置** | 登录密码；生产默认密码已禁用；Flame 不在界面上保存或显示它 |
| `PASSWORD_FILE` | — | 从文件读取密码（配合 docker/podman secret 使用） |
| `NODE_ENV` | `production`（镜像内置） | 运行模式；`development` 会输出更多日志 |
| `QWEATHER_API_HOST` | — | 和风天气专属 API Host（不含 `https://`、不含路径） |
| `QWEATHER_AUTH_MODE` | — | `jwt` 或 `api-key`。**必填**，不设即为「未配置」 |
| `QWEATHER_KEY_ID` | — | JWT 凭据 ID（`kid`） |
| `QWEATHER_DEVELOPER_ID` | — | 和风天气开发者 ID（`iss`） |
| `QWEATHER_PROJECT_ID` | — | 项目 ID（`sub`） |
| `QWEATHER_PRIVATE_KEY_PATH` | — | 容器内 Ed25519 私钥 PEM 路径 |
| `QWEATHER_API_KEY` | — | 仅 `api-key` 模式使用 |

**应用内设置**（界面里改，存在数据目录里）：主题与配色、壁纸开关、语言、天气源与经纬度、时区/日期格式、搜索提供方、自定义 CSS 等。详见 [USER-GUIDE.zh-CN.md](USER-GUIDE.zh-CN.md)。

> **Docker 集成**保持上游原样：它走 Docker socket/API。本分支**未做 Podman 适配**，也不默认挂载 `/var/run/docker.sock`，所以这一页不会自动发现容器 —— 这是预期行为。

## Upgrade

**核心原则：镜像可以随时删除重建，`DATA_DIR` 绝对不要删。**

### 用已发布镜像（不需要源码）

```bash
# 1) 把 compose.yaml 里 image: 那一行的 tag 改成目标版本（面板用户在面板里编辑这段 compose）
# 2) 拉取新镜像并重建容器
docker compose --env-file .env.local pull
docker compose --env-file .env.local up -d
```

`docker run` 用户：

```bash
docker pull ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
docker rm -f flame-cn
docker run -d --name flame-cn -p 5005:5005 --restart unless-stopped \
  -e PASSWORD='你的密码' \
  -v "$DATA_DIR":/app/data \
  ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
```

### 从源码构建（需要源码）

```bash
cd Flame-cn
git fetch --tags
git checkout v2.4.0-zh.4        # 换成目标版本

# Docker
docker build -f .docker/Dockerfile -t flame-cn:v2.4.0-zh.4 .
# Podman（--network=host 才能拉 npm 包）
podman build --network=host -f .docker/Dockerfile -t flame-cn:v2.4.0-zh.4 .

# 然后用新镜像重建容器（compose 用户：docker compose up -d --build）
docker rm -f flame-cn
docker run -d --name flame-cn -p 5005:5005 --restart unless-stopped \
  -e PASSWORD='你的密码' \
  --env-file ~/qweather/qweather.env \
  -v ~/qweather/ed25519-private.pem:/run/secrets/qweather_ed25519.pem:ro \
  -v "$DATA_DIR":/app/data \
  flame-cn:v2.4.0-zh.4
```

**清理旧镜像（可选，只删镜像不删数据）：**

```bash
docker rmi flame-cn:v2.4.0-zh.3      # Docker（示例：清理旧的本地构建镜像）
podman rmi flame-cn:v2.4.0-zh.3      # Podman
```

> **升级前请先读 [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md) 的「升级注意」。**
> 例如自 `v2.4.0-zh.3`（正式版）起 `QWEATHER_AUTH_MODE` 变为**必填**：老配置只有 `QWEATHER_API_KEY`
> 时会显示「未配置」，补上 `QWEATHER_AUTH_MODE=api-key` 即可恢复。这类问题**只影响天气功能**。

数据目录中的数据库由 Flame 自动迁移，正常升级无需手工操作。

### 升级到 `v2.4.0-zh.4`（从 `v2.4.0-zh.3` 或更早版本）

1. **备份数据目录**：升级前建议停止/暂停写入并备份 `DATA_DIR`（含 `db.sqlite`、`uploads/`、`config.json`、`.secret` 等）。升级不删除数据目录；**不要删除或重建 `DATA_DIR`**。
2. **设置强密码**：`v2.4.0-zh.4` 生产模式要求显式强密码（`FLAME_PASSWORD`/`PASSWORD`，或通过 `PASSWORD_FILE`/Docker secret 提供）；缺失/空/占位符会拒绝启动（fail-closed）。
3. **数据目录与权限**：新版本以 UID/GID 1000 运行；启动时会调整 `/app/data`、`/app/public` 权限。请确保宿主机 `DATA_DIR` 可写，QWeather 私钥/密码文件对 UID 1000 可读（如 `chown 1000:1000` + `chmod 600`，或 `chmod 644` + 只读挂载）。
4. **更换镜像 tag**：将 compose/面板中的 `image:` 改为 `ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4`（或固定 digest）；面板用户保持字面量 tag（不要用变量插值）。拉取并重建容器：`docker compose pull && docker compose up -d`（或面板重新部署）。
5. **首次启动迁移**：数据库结构未变（启动时自动执行既有迁移）；Favicon 缓存在 `DATA_DIR/uploads/favicons/`，壁纸在 `DATA_DIR/uploads/wallpaper.png`；既有书签/主题/设置保留。
6. **验证**：容器状态正常、`/api/config` 可访问、登录成功、书签/壁纸/天气/设置正常；如启用 QWeather，检查 `GET /api/weather/status`。
7. **回滚**：将镜像 tag 改回上一版本（如 `v2.4.0-zh.3` 或记录的 digest）并重建容器；如升级过程异常且确认数据受影响，使用升级前备份恢复 `DATA_DIR` 后再启动旧镜像。旧版本不具备 Favicon/壁纸管理与强密码 fail-closed 等新行为；回滚后仍建议尽快重新升级。**回滚仅针对本次升级，不改变 GHCR 上的发布制品。**

## Backup / Data

### 数据目录里有什么

容器内路径 `/app/data`（宿主机即 `DATA_DIR`）：

| 文件 / 目录 | 内容 |
|---|---|
| `config.json` | 全部应用设置（主题、天气源、经纬度、界面选项…） |
| `db.sqlite` | 应用、书签、分类、主题、天气记录（SQLite 数据库） |
| `uploads/` | 上传的图标与背景图（例如 `wallpaper.png`） |
| `themes.json` | 主题定义 |
| `customQueries.json` | 自定义搜索引擎 |
| `flame.css` | 你在「CSS」页签保存的自定义样式 |
| `.secret` | 用于签发登录 token 的密钥，**不要泄露，也不要删** |
| `db_backups/` | 数据库自动备份 |

### 备份

```bash
# 停一下更稳妥；也可以直接热备份
docker stop flame-cn            # Podman 用户换成：podman stop flame-cn
tar czf "flame-backup-$(date +%F).tar.gz" -C "$(dirname "$DATA_DIR")" "$(basename "$DATA_DIR")"
docker start flame-cn           # Podman 用户换成：podman start flame-cn
```

### 恢复

把备份解回同一个 `DATA_DIR`，然后按 [Quick Start](#quick-start) 第 4 步重新起容器即可。

> ⚠️ **不要删除 `DATA_DIR`**：所有应用、书签、设置、上传的壁纸都在里面。删容器、删镜像都不影响它；删它就等于恢复出厂设置。

## Security

- **凭据只走服务端。** QWeather 的 API Host、Credential ID、Developer ID、Project ID、API Key、JWT 与私钥**不会**出现在浏览器请求、响应体、前端 bundle 或页面 DOM 中；浏览器的全部流量只到 Flame 自己。
- **不要用 `-e KEY=value` 传凭据。** 那样凭据会明文出现在 `ps`、`docker inspect` / `podman inspect` 和 shell 历史里。请用 `--env-file` 加 **只读**挂载（`:ro`）的私钥文件。
- **私钥永不进入 Git。** 仓库里没有任何 `.pem`、密钥或真实凭据；请把它放在仓库目录之外（例如 `~/qweather/`）。
- **状态接口不泄露配置。** `GET /api/weather/status` 只返回 `provider` / `configured` / `authMode`，不返回 Host 或任何凭据。
- **日志不打印凭据。** 上游错误信息会保留 HTTP 状态与 `type`/`title`/`detail`/`invalidParams`，但其中的 Host、密钥、JWT 与 PEM 会被脱敏成 `[redacted-*]`；传输层失败（DNS/超时）的错误对象也会被清理掉请求配置与主机信息。
- **建议**：不要把 `5005` 端口直接暴露到公网。用 Nginx/Caddy 反向代理并配 HTTPS，必要时再套一层 VPN。Flame 的登录密码是唯一门槛，请使用强密码。
- **数据目录含 `.secret`**（签发登录 token 用），备份文件请妥善保管。

## 已知限制

- **前端 `CI=true` 构建（既有基线限制）**：仓库主分支既有 25 个 ESLint warnings 会被 `CI=true` 视为错误，导致 `CI=true npm run build` 失败；`v2.4.0-zh.4` 未新增 warning、未关闭任何 ESLint 规则。普通 `npm run build` 与 Docker 构建正常；当前发布流程不使用 `CI=true` 构建，如需启用请另行清理既有 lint 告警。
- **本次未重跑的验证范围**：真实外网第三方站点 Favicon 抓取、真实 QWeather 凭据/API、浏览器 E2E、多实例部署及客户环境升级未在本次发布验证中重新执行（不宣称已验证）。TLS/HTTPS 的 26 项自动化用例含测试私钥 fixture，不随公开仓库发布、公开 CI 不运行；本地隔离运行通过（见 [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md) `v2.4.0-zh.4` 验证节）。
- **登录会话**：JWT 无服务端撤销列表；修改密码不会使已签发 token 立即失效。如需强制所有会话失效，请停止服务后轮换 `data/.secret`，用户需重新登录。
- **限流/并发**：站点图标与登录限流为进程内实现（单实例）；多实例/多副本不共享限流桶，反向代理后可能共用同一限流桶，详见 [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md)。
- **QWeather**：需使用专属 API Host 与有效凭据；详见 [QWeather](#qweather) 章节。
- **升级**：升级到 `v2.4.0-zh.4` 前必须显式设置强密码、确认数据目录与 QWeather 私钥对 UID 1000 可读，并建议备份 `DATA_DIR`（详见 [docs/UPCOMING.md](docs/UPCOMING.md) 与 [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md)）。
- **Docker 集成 / Podman**：本分支未为 Podman 适配 Docker 集成（Docker 自动发现功能在 Podman 下不生效）。

## Releases

| 版本 | 说明 |
|---|---|
| **`v2.4.0-zh.4`** | **当前正式版本（2026-12-17）。** 新增站点图标（Favicon）自动发现/安全抓取/缓存与手动刷新、壁纸上传/恢复默认、生产强密码 fail-closed、非 root 运行、登录限流与静态/SSRF 安全加固；启动方式调整为 `bin/start.js`（非 root）。已知限制见上文 |
| `v2.4.0-zh.3` | 历史正式版本（2026-10-03）。修复真实和风天气 API 响应格式不匹配（天气显示 0°C 的问题）；旧启动方式（root），不含 Favicon/壁纸管理功能 |
| `v2.4.0-zh.2` | 历史开发候选（2026-09-30 记录）；**未创建对应 Git tag、GitHub Release 或 GHCR 镜像**，不作为正式发布版本 |
| `v2.4.0-zh.1` | 中文界面 + 独立壁纸层 + 上游主题机制恢复；Git tag 存在，但 GHCR 无对应镜像 |

> **发布记录核对**：当前同时具备 Git tag、GitHub Release 与 GHCR 镜像的正式版本为 `v2.4.0-zh.4`（2026-12-17）与 `v2.4.0-zh.3`；`v2.4.0-zh.2` 为历史开发候选（无 tag/Release/镜像），`v2.4.0-zh.1` 仅有 tag。详见 [docs/RELEASE-RECORDS.md](docs/RELEASE-RECORDS.md)。

### 容器镜像

打 tag 会触发 GitHub Actions 自动构建并发布镜像到 GitHub Container Registry（当前正式镜像为 `v2.4.0-zh.4`；上一正式版 `v2.4.0-zh.3` 仍可拉取；zh.2/zh.1 无 GHCR 镜像）：

| 镜像 tag | 对应 |
|---|---|
| `ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4` | 当前正式版本（**推荐用这个**） |
| `ghcr.io/willfunniers/flame-cn:v2.4.0-zh.3` | 上一正式版本（仍可拉取；升级前可用于回滚） |
| `ghcr.io/willfunniers/flame-cn:latest` | 跟随最新正式版本（当前为 `v2.4.0-zh.4`） |

> GHCR 提供 `v2.4.0-zh.4`、`v2.4.0-zh.3` 与 `latest`（`latest` 与当前正式版本 `v2.4.0-zh.4` 指向同一 digest）；`v2.4.0-zh.2` 与 `v2.4.0-zh.1` 无可拉取镜像。

```bash
docker pull ghcr.io/willfunniers/flame-cn:v2.4.0-zh.4
```

**从源码安装请始终使用 tag**（`main` 与 `feature/zh-anime` 是开发分支，**不是**安装入口）：

```bash
git clone https://github.com/WillFunniers/Flame-cn.git
cd Flame-cn
git fetch --tags
git checkout v2.4.0-zh.4
```

- 最新正式版本与发行说明：<https://github.com/WillFunniers/Flame-cn/releases>
- 镜像列表：<https://github.com/WillFunniers/Flame-cn/pkgs/container/flame-cn>
- 逐版本变更记录：[CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md)

## Upstream

- 上游项目：[pawelmalak/flame](https://github.com/pawelmalak/flame)（本项目基于其 `v2.4.0` / `3e03c25`）
- 上游官方镜像：`pawelmalak/flame`（原版，**不含**中文界面与 QWeather）
- 本分支镜像：`ghcr.io/willfunniers/flame-cn`
- 本分支目的：在不破坏上游结构的前提下提供中文界面、独立壁纸与和风天气支持。为了让上游同步保持容易，**`v2.4.0-zh.4`** 未新增 npm 依赖、未改天气数据模型与天气 UI 结构；为保证非 root 运行调整了启动方式与 `.docker/Dockerfile`（`node /app/bin/start.js`，详见 [docs/UPCOMING.md](docs/UPCOMING.md)）。
- 许可证：见 [LICENSE.md](LICENSE.md)（MIT，沿用上游）
- 第三方素材说明：[THIRD-PARTY-ASSETS.md](THIRD-PARTY-ASSETS.md)

## 开发与设计文档（可选阅读）

以下文件是开发/设计过程记录，普通使用者无需阅读：

[AUDIT.md](AUDIT.md) · [REVIEW.md](REVIEW.md) · [FINAL-REPORT.md](FINAL-REPORT.md) · [I18N-DESIGN.md](I18N-DESIGN.md) · [I18N-INVENTORY.md](I18N-INVENTORY.md) · [THEME-DESIGN.md](THEME-DESIGN.md)
