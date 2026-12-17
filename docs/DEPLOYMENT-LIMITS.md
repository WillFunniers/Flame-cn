# Deployment Limits and Security Notes

> **适用范围**：本文描述 **`v2.4.0-zh.4`（当前正式版本，2026-12-17 发布）** 的部署边界与安全约束；当前正式版本的部署方式与行为以 README、GitHub Release 说明与 [RELEASE-RECORDS.md](RELEASE-RECORDS.md) 为准。文中「安全加固」指 `v2.4.0-zh.4` 引入的强制强密码、非 root 运行、限流等改动；上一正式版本 `v2.4.0-zh.3` 的部署方式与行为以该版本说明为准。详见 [UPCOMING.md](UPCOMING.md)。

---

This document describes the supported deployment envelope for Flame-cn after
the security hardening. It is intentionally conservative: if a requirement
is not stated here, do not assume it is supported.

## 1. Single instance only

Favicon rate limiting and concurrency control are **process-local**:

- rate limit: 10 requests/minute per client key;
- concurrency: 4 active favicon operations per process;
- key: socket IP (IPv6 `/64`), never `X-Forwarded-For` or a token.

Therefore:

- Run **one** Flame-cn application instance per data directory.
- Do **not** use Compose scale/replicas, Kubernetes HPA, or multiple pods
  against the same `data/` volume for this feature.
- With N independently running instances, the effective limits become up to
  N rate buckets and **4N** concurrent favicon operations.
- A reverse proxy/ingress may make all clients appear to have the proxy IP.
  Favicon and login limits then become shared buckets for all clients behind
  that proxy. Configure a trusted-proxy/client-IP strategy or account for this
  operational limit.

Shared/distributed limiting (for example Redis) is **not implemented** and is
not a dependency of this release. It requires a separate design and approval.

## 2. Password and secrets

Production must set a strong password explicitly. The container refuses to
start in production when `PASSWORD` is missing, empty/whitespace, or one of the
known placeholders (`flame_password`, `please-change-me`). `NODE_ENV` unset is
treated as production/fail-closed.

Precedence:

1. explicit `PASSWORD` environment variable;
2. `PASSWORD_FILE` (path to a file containing only the password);
3. Docker secret files `/run/secrets/PASSWORD`, `/run/secrets/password`, or
   `/run/secrets/flame_password`.

The password file is read before the process drops privileges, has a 64 KiB
cap, and only a trailing newline is removed. Secret contents are never logged.

> `FLAME_PASSWORD` in `compose.yaml` is only a source template fallback; the
> application still fails closed if the resulting value is empty/default.

Changing `PASSWORD` does not revoke already-issued JWTs because the JWT signing
secret lives in `data/.secret`. Rotate `data/.secret` (or use a dedicated
session migration procedure) if old sessions must be invalidated.

Login attempts are limited to 10/minute per socket IP. The limiter is
process-local and is checked **before** password comparison. A shared/NAT IP
can therefore be rate-limited; this is a deliberate brute-force tradeoff. A
restart clears the in-memory bucket.

## 3. Non-root runtime and data permissions

The image starts a narrow root phase only to:

1. read `PASSWORD_FILE`/Docker password secret;
2. recursively `lchown` `/app/data` and `/app/public` without following
   symlinks;
3. drop supplementary groups, GID and UID to `node` (1000:1000).

The Node server then runs as UID/GID 1000. The root phase needs the default
Docker capabilities (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETUID`, `SETGID`).
If you use `cap_drop: ALL`, the container cannot prepare its data directory.

`/run/secrets` is read-only. Docker secrets must be readable by UID 1000 for
QWeather/private-key files; root-only `0600` files are not readable by the
non-root process. Use `0644` (or a group-readable mode with group 1000) and
keep the host directory non-world-writable. The JWT `.secret` is created with
mode `0600` where possible.

Current limitation: QWeather JWT private keys are read by path, not from the
`docker-secret` environment import. A root-only QWeather key must be made
readable by UID 1000 (or the deployment must use a supported key path).

Graceful shutdown: `SIGTERM`/`SIGINT` close the HTTP server with a 5-second
forced-exit fallback. Use `docker stop --time 10` or longer.

## 4. Favicon static boundary

- `/uploads/favicons/<64hex>.<png|ico|jpg>` is served by a dedicated guard.
- `/uploads` manual files retain the existing general upload behavior.
- Encoded slashes, duplicate slashes, dot segments, symlinked favicon files,
  and non-hash names are rejected.
- The dedicated gate runs before the general public static handler so encoded
  traversal cannot be normalized by `serve-static` first.
- The general `/uploads` handler is not a trusted-code directory; only upload
  files through the application. It follows symlinks by design for legacy
  compatibility, so never create symlinks in `data/uploads`.

## 5. Version/upgrade notes

- Existing data directories are chowned to UID/GID 1000 at every start.
- A root-only Docker secret may need permission adjustment before upgrading to
  the non-root image.
- The default password was removed from the image defaults; existing
  deployments that relied on `flame_password` will fail to start until a
  strong password is configured. This is intentional.
---

_Last updated: 2026-12-17（适用于 `v2.4.0-zh.4`）。_
