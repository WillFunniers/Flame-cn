# 发布记录核对与维护说明（Release Records）

> 最近核对：2026-12-17（`v2.4.0-zh.4` 发布）。本文记录当前仓库可见的 Git tag、GitHub Release 与 GHCR 镜像之间的对应关系，区分**实际存在的发布制品**与**历史开发记录**；不虚构缺失记录，不删除历史 tag/Release，不修改已发布版本。
>
> 当前正式版本为 **`v2.4.0-zh.4`**（2026-12-17 发布）；上一正式版本为 `v2.4.0-zh.3`（2026-10-03 发布）。

## 1. 实际发布制品清单

| 版本 | Git tag（指向提交） | GitHub Release | GHCR 镜像 | 状态 |
|---|---|---|---|---|
| **`v2.4.0-zh.4`** | `v2.4.0-zh.4`（annotated）→ 发布提交（以 `git rev-parse v2.4.0-zh.4` 与 GitHub Release 为准） | 1 个：`v2.4.0-zh.4`，2026-12-17 发布，非 draft / 非 prerelease | `v2.4.0-zh.4`、`latest`，两者由该 tag 触发的工作流构建并指向同一 digest（linux/amd64；OCI labels revision=发布提交、version=v2.4.0-zh.4；digest 以 GHCR manifest 为准） | **当前正式版本**（tag + Release + GHCR 镜像） |
| `v2.4.0-zh.3` | `v2.4.0-zh.3`（annotated）→ `0db1890a0b538ae907a9c944e82f4bc4502f8415` | 1 个：`v2.4.0-zh.3`，published 2026-10-04T12:03:51Z，非 draft / 非 prerelease | `v2.4.0-zh.3`（digest `sha256:cdfde4fd8dd7ef8b7fbe49a4bd99cebe2fe9fc4f55cc2431630cbcd9ba07d6f6`，linux/amd64；OCI labels revision=0db1890、version=v2.4.0-zh.3）；`latest` 自 2026-12-17 起已指向 `v2.4.0-zh.4` | 上一正式版本（2026-10-03 发布；镜像仍可拉取，可用于回滚） |
| `v2.4.0-zh.2` | **无** | **无** | **无** | 历史开发候选（2026-09-30 记录）；未作为正式版本发布；README/CHANGELOG 旧表述已更正标注 |
| `v2.4.0-zh.1` | `v2.4.0-zh.1`（annotated）→ `594881d29d62a3a9387774b8adebd1756c8dd990` | **无** | **无**（GHCR 无该 tag） | 历史 tag（里程碑记录）；无对应 Release/GHCR 镜像 |

补充：
- `v2.4.0-zh.4` 发布后，GHCR 可见 `v2.4.0-zh.4`、`v2.4.0-zh.3` 与 `latest` 三个 tag（`latest` 指向 `v2.4.0-zh.4`）；`v2.4.0-zh.1`、`v2.4.0-zh.2`、`edge` 无镜像（404）。
- GHCR 镜像构建由仓库 `.github/workflows/publish-image.yml` 在 `pushed tag v*` 时触发（另有手动 `workflow_dispatch` 构建 `edge`，非稳定版）；历史构建记录对应 `v2.4.0-zh.3`（2026-10-04）与 `v2.4.0-zh.4`（2026-12-17）。
- 镜像 metadata（OCI labels）记录源码仓库 URL、`revision`（提交 SHA）与 `version`（tag）；可用 `docker buildx imagetools inspect ghcr.io/willfunniers/flame-cn:<tag>` 核对 digest。

## 2. 已发现的记录不一致与修订说明

| # | 现象 | 事实核对 | 本次文档处置 |
|---|---|---|---|
| 1 | README/CHANGELOG 曾把 `v2.4.0-zh.2` 描述为已发布版本并称有 `tag v2.4.0-zh.2` | 仓库无该 tag、无该 Release、GHCR 无该镜像 | **保留历史记录内容**，将 zh.2 标注为“历史开发候选（未发布）”，不再声称存在 tag/Release/镜像；不补造 tag/Release/镜像 |
| 2 | `v2.4.0-zh.1` 有 tag 但用户可能误以为可拉取镜像 | `v2.4.0-zh.4` 发布前 GHCR 仅 `v2.4.0-zh.3`/`latest` 可拉取；发布后为 `v2.4.0-zh.4`/`v2.4.0-zh.3`/`latest`；`v2.4.0-zh.1` 与 `v2.4.0-zh.2` 均无镜像 | 在 README/CHANGELOG 标注“仅有 tag、无 GHCR 镜像”；正式部署指向当前正式版本 |
| 3 | 历史 `v2.4.0-zh.3` 的 GitHub Release 元数据 `target_commitish` 字段与 tag 实际提交不一致 | tag 实际指向 `0db1890`；Release 的 `target_commitish` 字段是创建时的历史值（`f3d4e02`）；源码/镜像 labels 均对应 `0db1890` | 不改写既有 tag/Release（本任务范围外）；**以 tag 实际指向的提交 + GHCR 镜像 digest/OCI revision 为准**；建议所有者在后续发布时核对 Release 元数据并在发布说明中记录 digest |
| 4 | `v2.4.0-zh.3` 发布期间 tag 曾多次更新（历史构建记录显示不同 head SHA） | 当前 tag 已稳定指向 `0db1890`，GHCR image 与之一致 | 记录为历史事实；**后续发布规范：已发布 tag 不再移动；修正发布新版本** |

> 以上处置仅修改文档表述，不修改 Git tag、GitHub Release、GHCR 镜像或 `latest`；不创建新版本号；不删除任何历史版本记录。

## 3. 本次发布与后续发布规则

1. **版本命名**：所有者已批准本次正式版本使用 **`v2.4.0-zh.4`**（延续 `v2.4.0-zh.N` 序列；上游基线仍为 Flame `v2.4.0`）。后续版本的命名由所有者届时批准（可在 `v2.4.0-zh.N` 延续，或按需要提升 MINOR）。
2. **发布对象**：新版本必须从**已合并且通过验证的主线提交**创建 annotated tag；GitHub Release 以该 tag 为来源（非 draft、非 prerelease）；Release 说明中记录：commit SHA、tag、镜像 tag、镜像 digest、升级注意、已知限制。
3. **镜像发布**：tag 推送触发现有 `Publish container image` 工作流构建并推送版本 tag 与 `latest`（仅稳定版本使用 `v*` tag）；不手动重跑旧 tag 工作流，不将 `latest` 指向非稳定/未发布版本。
4. **发布后核对**：tag → commit → Actions 成功记录 → GHCR 版本 tag 与 `latest` 的 digest 一致 → OCI labels 的 `revision`/`version`/`source` 正确；记录 digest 于 Release 说明与内部发布记录。
5. **已知限制**：仅 linux/amd64；`latest` 为可变 tag，关键部署建议固定版本 tag 或 digest；`v2.4.0-zh.3` 为旧启动方式（root）且不含 Favicon/壁纸管理功能；`v2.4.0-zh.4` 切换为非 root 启动并要求显式强密码，`CI=true` 前端构建受仓库既有 lint 基线影响（见 [UPCOMING.md](UPCOMING.md)）。
6. **不得**：虚构缺失的 tag/Release/镜像；删除历史 tag/Release；移动已发布 tag；将未发布候选描述为正式版本。

## 4. 核对方法

- Git tag：`git ls-remote --tags https://github.com/WillFunniers/Flame-cn.git`（`v2.4.0-zh.3` → `0db1890`；`v2.4.0-zh.1` → `594881d`）。
- GitHub Release：仓库 Releases 页面 / GitHub API `repos/WillFunniers/Flame-cn/releases`。
- GHCR：匿名 token + Registry API `/v2/willfunniers/flame-cn/tags/list` 与 `/manifests/<tag>`（读取 `Docker-Content-Digest`）；或 `docker buildx imagetools inspect`。
- 核对时间：2026-12（开发分支文档）；后续发布后应更新本文件。
