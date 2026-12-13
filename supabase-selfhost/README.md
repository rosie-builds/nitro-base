<div dir="rtl">

# سيرفر Supabase بتاعك في ٥ دقايق

الحزمة دي بتنصّب Supabase كامل (النسخة الرسمية self-hosted) على أي VPS نظيف، وتولّد كل المفاتيح، وتشغّل الـSQL bridge اللي محرر SQL في Nitro Base محتاجه.

</div>

## What is in the box

| File | Purpose |
| --- | --- |
| `supabase/` | The official Supabase docker stack (compose file, volumes, init SQL, key scripts), pinned to `supabase/supabase` commit `d8e27e1` (2026-12-10). |
| `install.sh` | One-command install on a clean Ubuntu/Debian VPS: Docker, secrets, `.env`, start, SQL bridge, credentials file. |
| `setup-exec-sql.sql` | The `exec_sql` function Nitro Base uses for the SQL editor (service_role only). |
| `backup.sh` | `pg_dump` of the database plus a tar of storage, functions and `.env`. |

## Requirements

- Ubuntu 22.04 / 24.04 (or any Debian with `apt`), root access.
- 2 GB RAM minimum, 4 GB comfortable. 2 vCPU. 20 GB disk.
- Ports 8000 (or 80/443 with a domain) open in the cloud firewall too.

## Install

```bash
# copy the folder to the server, then:
sudo bash supabase-selfhost/install.sh
```

With a domain and automatic HTTPS (Caddy + Let's Encrypt):

```bash
sudo bash supabase-selfhost/install.sh --domain api.example.com --email me@example.com
```

Useful flags: `--dir /srv/supabase`, `--port 8000`, `--no-start` (prepare only), `--no-tls`, `-y`.

The script:

1. installs Docker Engine + compose plugin if missing;
2. copies the stack to `/opt/nitro-base/supabase` (or `--dir`);
3. generates every secret with Supabase's own scripts — Postgres password, JWT secret, anon and service_role keys, asymmetric keys, opaque API keys, dashboard password;
4. writes the URLs (`SUPABASE_PUBLIC_URL`, `API_EXTERNAL_URL`, `SITE_URL`) from your IP or domain and turns on email auto-confirm;
5. pulls and starts the containers, waits for the API;
6. installs `exec_sql`;
7. saves everything to `/opt/nitro-base/credentials.txt` (mode 600) and prints the summary.

## After install

Open **Nitro Base → Settings → New project**:

- **URL** — `http://SERVER_IP:8000` or `https://api.example.com`
- **Anon key** — from the summary or `credentials.txt`
- **Service key** — same file (needed for users, writes and SQL)

Studio (Supabase's own dashboard) is on the same URL with basic auth (`DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD`).

## Day-to-day

```bash
cd /opt/nitro-base/supabase
docker compose ps                 # status
docker compose logs -f rest       # logs for one service
docker compose restart            # restart everything
docker compose down               # stop
bash update.sh                    # upgrade images (official script)
sudo bash ../backup.sh            # backup db + storage
```

## TLS without the built-in Caddy

If you already run Nginx or Traefik on the server, install without `--domain`, bind the gateway to `127.0.0.1:8000`, and reverse-proxy your domain to it. Keep the path prefixes (`/auth/v1`, `/rest/v1`, `/storage/v1`, `/realtime/v1`, `/functions/v1`, `/graphql/v1`) on the same host, because the keys and the console expect one origin.

## Security checklist

- Change nothing by hand in `.env` unless you know which service reads it; regenerate keys with `sh utils/generate-keys.sh --update-env` instead.
- The **service_role** key bypasses every RLS policy. Keep it on your machine, never in a browser app or a mobile build.
- Keep `credentials.txt` at mode 600, and do not commit `.env`.
- Open only the ports you need. Postgres (5432) and the pooler (6543) do not need to be public.
- Set up the backup script in cron: `0 3 * * * root bash /opt/nitro-base/backup.sh >/var/log/nitro-backup.log 2>&1`.

## Notes and limits

- The stack is the official one, unmodified except for the `.env` values the installer fills in. Upgrades follow Supabase's own `update.sh`.
- `install.sh` was written and dry-run tested (file layout, secret generation, JWT signing verified, `.env` patching, credentials file) but **not executed against a running Docker daemon** in the build environment. First run on a real VPS is the real test; if a step fails the script stops with the exact command to rerun.
- If you skip the SQL bridge, Nitro Base still works for tables, users, storage and functions — only the SQL editor and watchers need it.
