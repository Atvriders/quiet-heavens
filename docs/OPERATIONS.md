# Quiet Heavens — Operations

This guide is for the person hosting Quiet Heavens. The container is a single service named
`quiet-heavens` using the image `ghcr.io/atvriders/quiet-heavens:latest`, listening on port 3060,
with all persistent state in the named volume `quiet-heavens-data` mounted at `/data`.

**No `.env` file is used or needed.** Configuration happens in the browser after setup; settings,
sessions, and encrypted AI keys are kept in the data volume.

## Install

1. Put `docker-compose.yml` in a folder on the host.
2. Start the stack:

```sh
docker compose up -d
```

3. Read the one-time setup code from the logs:

```sh
docker compose logs quiet-heavens | grep "setup code"
```

The log line looks like `Quiet Heavens setup code: XXXX-XXXX  (open http://<this-host>:3060 to
finish setup)`. The code is also written to `/data/setup-code.txt` (mode 0600). It is regenerated
on each boot until setup is completed and deleted once setup succeeds.

4. Open `http://<host>:3060` in a browser, enter the setup code, choose a passphrase of at least
   10 characters, choose how minds should think, and finish setup.
5. To change the published port, edit the left-hand number in the `ports` mapping of
   `docker-compose.yml` (for example `"8080:3060"`), then bring the stack back up.

Check the container's health with `curl http://<host>:3060/api/health` from the host, or rely on
the image's built-in `HEALTHCHECK`. Logs go to stdout; use `docker compose logs quiet-heavens` to
read them.

## Upgrade

From the folder containing `docker-compose.yml`, stop the game and back up the volume before
pulling the new image. Move any previous `qh-backup.tgz` somewhere safe first.

```sh
docker compose stop
docker run --rm -v quiet-heavens-data:/data -v "$PWD":/b busybox tar czf /b/qh-backup.tgz -C /data .
docker compose pull && docker compose up -d
```

Database migrations run automatically on boot. Running worlds resume paused; start time again in
the browser when ready.

If 1.2.0 stopped each time a certain world was played (this could happen after a power cut), upgrade
to 1.3.0 or later to play on from its last save.
If a world from 1.0.0 stopped with an error, even in 1.3.0, use 2.0.0 or later to open it and play on.

## Backup

The whole state is in the `quiet-heavens-data` volume: the SQLite database
(`/data/quiet-heavens.db`), the server secret key (`/data/secret.key`), and settings including
encrypted provider keys. Stop the game first because SQLite can write to three files that must
be copied together, and a live copy can mix changes from different moments.

Run these commands from the folder containing `docker-compose.yml`. Move any previous
`qh-backup.tgz` somewhere safe first.

```sh
docker compose stop
docker run --rm -v quiet-heavens-data:/data -v "$PWD":/b busybox tar czf /b/qh-backup.tgz -C /data .
docker compose start
```

This writes `qh-backup.tgz` in the current directory. Keep the backup private: it contains the
encryption key for stored provider keys and your session database. You can also export a single
world from the game UI as a portable file.

## Restore

Restoring replaces the worlds in the volume. Put the backup in the current folder. After a
crash, SQLite can leave two files behind that belong to the old database. The command below
clears those files while the game is stopped, then extracts the backup.

```sh
docker compose down
docker run --rm -v quiet-heavens-data:/data -v "$PWD":/b busybox sh -c 'rm -f /data/quiet-heavens.db-wal /data/quiet-heavens.db-shm && tar xzf /b/qh-backup.tgz -C /data'
docker compose up -d
```

Restore while the stack is stopped so the database is not being written during extraction. The
restored database is migrated on the next boot if needed.

## Forgotten passphrase

Reset access from the host:

```sh
docker compose exec quiet-heavens node packages/server/dist/cli.js reset-access
```

This removes the stored passphrase and all sessions, then prints a new setup code (and writes it to
`/data/setup-code.txt`). Open the game and run setup again with the new code. Worlds, people,
chronicles, settings, and AI keys are preserved.

## Reverse proxy or tunnel

Terminate HTTPS at a reverse proxy or tunnel and forward it to the container's port 3060. Then, in
the game's **Settings → Network**:

1. Turn on **Trust proxy**.
2. Under **Trusted proxy addresses**, enter the address your proxy or tunnel connects from — for
   example the documentation placeholder `203.0.113.10` (use your actual connector address).
3. Under **Allowed origins**, enter the public origin you use in the browser, for example
   `https://your-domain.example` (use your real HTTPS origin).

Save settings. Multiple addresses or origins can be separated by commas or new lines. Only trust
proxies you control; the server uses trusted proxy forwarding for HTTPS detection and client
addresses, and requires the browser's origin to match the request origin or an allowed origin for
state-changing requests and WebSocket upgrades.

## Exported files and the CLI

The container ships a small maintenance CLI at `packages/server/dist/cli.js`. Run it inside the
running container:

```sh
docker compose exec quiet-heavens node packages/server/dist/cli.js list-worlds
docker compose exec quiet-heavens node packages/server/dist/cli.js export-world <id> <file>
```

`list-worlds` prints each world's id, name, and tick. `export-world` writes the same portable world
file the UI exports; use a path inside the container such as `/data/<name>.json`, then copy it out
of the volume, or run the CLI against an exported data directory on a machine with the built
packages. The access-reset command is:

```sh
docker compose exec quiet-heavens node packages/server/dist/cli.js reset-access
```

## Costs

Open **Settings → AI presets** to see the estimated cost per hour next to each preset, and
**Settings → Budget** to set the daily cap, the reserve kept for your conversations, and the
maximum focal and active minds. Model prices are defaults: verify them with your provider. DeepSeek
charges double at peak hours, which the estimate does not model. Eco makes no API calls and costs
nothing. See the README for the preset table and the cost formula.

## Data directory and security notes

- The server needs a writable `DATA_DIR` (`/data` in the container); it exits with an error if the
  directory cannot be used.
- `/data/quiet-heavens.db` is SQLite in WAL mode with a 5 second busy timeout and
  `synchronous = NORMAL`: a power cut may lose the last moments, but never damages the database.
- A world is saved at every pause, after every answer that comes while it is paused, and once every game
  day (every ten game days at 100× and Max). After a crash or a power cut it goes on, paused, from its
  last save. What you wrote since then is kept and answered again.
- `/data/secret.key` is 32 random bytes, created on first boot with mode 0600, and used to protect
  stored secrets and sessions. Losing it makes stored provider keys unreadable; keep it with your
  backups and never commit it.
- Passphrases are hashed with scrypt (N=2^15, r=8, p=1, 16-byte salt, 32-byte output). Login
  failures are rate limited.
- Provider keys are encrypted with AES-256-GCM using a key derived from `secret.key` with
  HKDF-SHA256, are write-only in the API, and are scrubbed from provider error messages.
- The session cookie is `qh_session` (HttpOnly, SameSite=Lax, Path=/, 30-day lifetime, Secure
  behind trusted HTTPS).
- Every state-changing HTTP request and WebSocket upgrade is checked against the request origin
  or configured allowed origins; responses carry CSP and standard security headers.

See [SECURITY.md](../SECURITY.md) for the full security policy and the repository's secret sweep.
