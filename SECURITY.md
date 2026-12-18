# Security Policy

Quiet Heavens is a self-hosted application. This document describes how the project handles
secrets and what to expect when running it.

## Supported versions

Security fixes are made on the latest 1.x release line. The current release is 1.0.0.

## Reporting a vulnerability

Please report security issues privately to the repository owner (for example through the
repository host's private security advisory feature) rather than opening a public issue with
exploit details. Include the version or commit, a description of the impact, and reproduction
steps if possible. Do not include real API keys, passphrases, or private host addresses in
reports.

## Secret handling

- **No `.env` files.** The application reads only `PORT`, `DATA_DIR`, and `NODE_ENV` from the
  environment (plus the test-only `QH_TEST_DATA_DIR` when `NODE_ENV=test`). Settings and AI keys
  are entered in the browser and stored in the data volume.
- **Data directory.** `DATA_DIR` (default `/data`, or `/data` in the container) contains
  `quiet-heavens.db` (SQLite, WAL mode), `secret.key` (32 random bytes, mode 0600), and
  `setup-code.txt` (mode 0600 only while setup is pending). Protect the volume and backups as
  sensitive data: they contain encrypted provider keys and active session records.
- **Setup code and passphrase.** On first boot the server generates an 8-character setup code
  from an unambiguous alphabet, prints it to the logs, and writes it to `setup-code.txt`. It is
  compared in constant time and is regenerated each boot until setup is completed. The passphrase
  must be at least 10 characters and is stored only as a scrypt hash (N=2^15, r=8, p=1, 16-byte
  salt, 32-byte output). Login failures are rate limited (5 failures per 10 minutes per client
  address).
- **Sessions.** Successful login sets the `qh_session` cookie: 32 random bytes encoded as
  base64url, `HttpOnly`, `SameSite=Lax`, `Path=/`, 30-day lifetime, and `Secure` when HTTPS is
  detected through a trusted proxy. Reset access deletes stored auth and invalidates all
  sessions.
- **Provider API keys.** Keys are accepted only through write-only API requests, encrypted at
  rest with AES-256-GCM using a key derived from `secret.key` with HKDF-SHA256 (salt `qh`, info
  `secrets`), and never returned to the browser — settings responses expose only `hasKey` and the
  last four characters. Provider errors are scrubbed before being shown.
- **Network and browser protections.** Every state-changing HTTP request (POST, PUT, DELETE) and
  WebSocket upgrade checks the `Origin` header against the request origin or
  `settings.network.allowedOrigins`. Responses include a Content Security Policy and standard
  security headers. Behind a reverse proxy or tunnel, enable **Trust proxy** and list only
  connector addresses you control plus your public origin in **Settings → Network**.
- **Repository hygiene.** `npm run sweep` scans every git-tracked file for private LAN addresses,
  host paths, API-key/token shapes, private keys, `.env` paths, and compose interpolation in
  compose/CI files. Its self-test runs in CI. `npm audit --omit=dev` reported 0 vulnerabilities
  at the P8.1 dependency gate.

## Operational recommendations

- Serve Quiet Heavens over HTTPS, either through a reverse proxy or tunnel with **Trust proxy** and
  **Allowed origins** configured, or on a trusted private network.
- Keep the host and Docker up to date; pull new images with `docker compose pull` and read the
  changelog before upgrading.
- Back up the data volume before upgrades and keep backups private.
- Use a dedicated provider key with a spending limit, and set a daily cap in **Settings → Budget**.
- Use Eco mode when you want no external API calls or cost.
- Never commit `.env` files, `secret.key`, database files, or real setup codes/screenshots to the
  repository.

## Out of scope

- Issues in third-party AI providers, LLM output content, or the behavior of models you configure.
- Misconfiguration of an untrusted reverse proxy or exposing the unauthenticated setup/log output
  to untrusted users before setup is completed.
- Denial of service from running worlds at extreme sizes or speeds on undersized hardware beyond
  the documented settings.
