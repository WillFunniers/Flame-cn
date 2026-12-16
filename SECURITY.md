# Security Policy

## 支持的版本

| 版本 | 状态 |
|---|---|
| `v2.4.0-zh.3`（当前正式版） | 接收安全报告 |
| `main` / `feature/zh-anime`（开发分支） | 接收安全报告；内容随时可能变动 |
| 更早版本 / 旧镜像 | 建议升级到当前正式版或下一版本 |

## 报告安全问题

- **请勿在公开 Issue 中披露漏洞细节、密码、Token、私钥或其他凭据。**
- 优先使用 GitHub 的 **Security Advisories / Private Vulnerability Reporting**（仓库页面 → Security → Report a vulnerability）私下报告。
- **若该入口暂不可用**（仓库可能尚未启用 Private Vulnerability Reporting）：请**先开一个不含漏洞细节、复现步骤与凭据的 Issue**，仅说明「需要私下报告安全问题的渠道」，请维护者启用私报渠道或与你私下联系；在获得私下渠道前，**不要在公开 Issue 中描述漏洞细节或粘贴凭据**。
- 报告请包含：受影响版本/commit、复现步骤、影响范围、可能的缓解方式（如有）。
- 请对日志、截图、配置中的凭据做脱敏处理；**不要**发送真实密码、JWT、API Key 或私钥。
- 本仓库为个人维护的开源分支，不承诺 SLA 或赏金；但会尽力确认与修复。

## 安全使用建议

- **使用强密码**：登录密码是唯一门槛；不要使用默认/示例密码。下一版本在生产环境会拒绝缺失或占位符密码。
- **不要把 5005 端口直接暴露到公网**：使用反向代理 + HTTPS，必要时叠加 VPN。
- **凭据只走服务端**：QWeather API Host / Credential ID / 私钥不要进入浏览器、前端 bundle 或公开仓库。
- **不要用 `-e KEY=value` 传递凭据**：使用 `--env-file` 或只读 secret 挂载，避免出现在 `ps`、`docker inspect` 与 shell 历史中。
- **私钥不入 Git**：QWeather 私钥放在仓库目录之外。**当前版本树**不包含任何真实密钥或凭据；如你使用过旧版本/旧镜像的默认或示例配置，请按上文升级与轮换建议处理。
- **保护数据目录**：`data/` 含数据库、上传文件与 `.secret`（用于签发登录 token），备份文件请妥善保管；不要删除 `DATA_DIR`。
- **升级/轮换**：如曾使用旧版本的默认/示例配置，请升级到当前版本并更换登录密码；如需使所有既有登录会话失效，请停止服务后轮换 `data/.secret`（所有用户需重新登录）。
- **旧镜像/旧部署**：如果你仍运行较早的镜像或部署，请升级到当前正式版，并确保登录密码与 JWT 密钥（`data/.secret`）不是公开/示例值。

## 已知安全限制

- **登录会话**：JWT 无服务端撤销列表；修改密码不会使已签发 token 立即失效；如需强制失效，轮换 `data/.secret`。
- **限流**：站点图标与登录限流为进程内实现（单实例）；多实例/多副本不共享；反向代理后可能共用限流桶。详见 [docs/DEPLOYMENT-LIMITS.md](docs/DEPLOYMENT-LIMITS.md)。
- **Favicon 抓取**：仅允许公网地址并限制重定向/大小/超时；不保证对所有站点都能解析到图标。
- **Docker 集成**：未为 Podman 适配 Docker 集成；这是刻意保留的上游行为。
- **测试边界**：公开仓库测试集不包含使用测试私钥 fixture 的 TLS/HTTPS 用例；相关能力不宣称由公开 CI 全量覆盖。

## 依赖与第三方

- 上游基线：[pawelmalak/flame](https://github.com/pawelmalak/flame)（MIT）；第三方素材见 [THIRD-PARTY-ASSETS.md](THIRD-PARTY-ASSETS.md)。
- 本项目不收集遥测；数据全部保存在你自己的数据目录。
