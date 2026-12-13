#!/usr/bin/env bash
# ============================================================
# Nitro Base · Supabase self-host installer
# Installs a full Supabase stack (official docker compose) on a clean VPS,
# generates every secret, starts it, and installs the SQL bridge Nitro Base uses.
#
#   sudo bash install.sh                     # http://<server-ip>:8000
#   sudo bash install.sh --domain db.example.com --email me@example.com
#   sudo bash install.sh --dir /srv/supabase --port 8000 --no-start
# ============================================================
set -Eeuo pipefail

VERSION="1.0.0"
PINNED_COMMIT="d8e27e1e10e14aa6d6505dc28f98064cc162b92a"   # supabase/supabase docker/ snapshot
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="/opt/nitro-base/supabase"
DOMAIN=""
EMAIL=""
PORT="8000"
NO_TLS=0
NO_START=0
ASSUME_YES=0

C_OK=$'\033[1;32m'; C_WARN=$'\033[1;33m'; C_ERR=$'\033[1;31m'; C_DIM=$'\033[2m'; C_OFF=$'\033[0m'
log()  { printf '%s▸%s %s\n' "$C_OK" "$C_OFF" "$*"; }
warn() { printf '%s!%s %s\n' "$C_WARN" "$C_OFF" "$*"; }
die()  { printf '%s✗%s %s\n' "$C_ERR" "$C_OFF" "$*" >&2; exit 1; }
dim()  { printf '%s%s%s\n' "$C_DIM" "$*" "$C_OFF"; }

usage() {
  cat <<EOF
Nitro Base — Supabase self-host installer v$VERSION

  sudo bash install.sh [options]

Options:
  --domain <name>   Public domain for TLS (Caddy + Let's Encrypt). Needs --email.
  --email <addr>    Email for Let's Encrypt.
  --dir <path>      Install directory (default: $INSTALL_DIR)
  --port <n>        Host port for the API gateway when no domain is used (default: 8000)
  --no-tls          Ignore --domain and serve plain HTTP on the port
  --no-start        Prepare files, secrets and .env only; do not start containers
  -y, --yes         Do not ask for confirmation
  -h, --help        This help
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --email) EMAIL="${2:-}"; shift 2 ;;
    --dir) INSTALL_DIR="${2:-}"; shift 2 ;;
    --port) PORT="${2:-}"; shift 2 ;;
    --no-tls) NO_TLS=1; shift ;;
    --no-start) NO_START=1; shift ;;
    -y|--yes) ASSUME_YES=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "Run as root: sudo bash install.sh"
command -v openssl >/dev/null 2>&1 || die "openssl is required (apt-get install -y openssl)"

if [ -n "$DOMAIN" ] && [ -z "$EMAIL" ]; then
  die "--domain needs --email for Let's Encrypt certificates"
fi
if [ -n "$DOMAIN" ]; then NO_TLS=0; fi

# ---------- docker ----------
install_docker() {
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    log "Docker and the compose plugin are already installed"
    return
  fi
  log "Installing Docker Engine…"
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y
    apt-get install -y ca-certificates curl gnupg
    if [ ! -f /etc/apt/keyrings/docker.asc ]; then
      install -m 0755 -d /etc/apt/keyrings
      if curl -fsSL "https://download.docker.com/linux/$(. /etc/os-release && echo "$ID")/gpg" -o /etc/apt/keyrings/docker.asc; then
        chmod a+r /etc/apt/keyrings/docker.asc
        printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/%s %s stable\n' \
          "$(dpkg --print-architecture)" "$(. /etc/os-release && echo "$ID")" "$(. /etc/os-release && echo "$VERSION_CODENAME")" \
          > /etc/apt/sources.list.d/docker.list
        apt-get update -y || true
      fi
    fi
    apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin \
      || apt-get install -y docker.io docker-compose-plugin \
      || apt-get install -y docker.io docker-compose
  else
    die "Unsupported OS for automatic install. Install Docker + the compose plugin, then rerun."
  fi
  systemctl enable --now docker >/dev/null 2>&1 || service docker start || true
  command -v docker >/dev/null 2>&1 || die "Docker installation failed"
  docker compose version >/dev/null 2>&1 || die "The docker compose plugin is missing"
}

# ---------- files ----------
copy_stack() {
  if [ -f "$INSTALL_DIR/.env" ]; then
    log "Existing install found in $INSTALL_DIR — keeping its .env and compose"
    return
  fi
  log "Copying the Supabase stack into $INSTALL_DIR"
  mkdir -p "$INSTALL_DIR"
  if [ -d "$SCRIPT_DIR/supabase" ]; then
    cp -a "$SCRIPT_DIR/supabase/." "$INSTALL_DIR/"
  else
    warn "Bundled stack not found next to this script; fetching the official one"
    local tmp; tmp="$(mktemp -d)"
    if command -v git >/dev/null 2>&1; then
      # sparse checkout pulls only the docker/ directory (~1 MB) instead of the whole repo
      git clone --quiet --depth 1 --filter=blob:none --sparse \
        "https://github.com/supabase/supabase.git" "$tmp/supabase" \
        && ( cd "$tmp/supabase" && git sparse-checkout set docker && git checkout --quiet "$PINNED_COMMIT" ) \
        && cp -a "$tmp/supabase/docker/." "$INSTALL_DIR/"
    fi
    if [ ! -f "$INSTALL_DIR/docker-compose.yml" ]; then
      warn "git fallback failed; downloading the release tarball"
      curl -fsSL "https://codeload.github.com/supabase/supabase/tar.gz/$PINNED_COMMIT" -o "$tmp/sb.tgz" \
        || die "Download failed. Copy the 'supabase' folder next to install.sh and rerun."
      tar -xzf "$tmp/sb.tgz" -C "$tmp" "supabase-$PINNED_COMMIT/docker"
      cp -a "$tmp/supabase-$PINNED_COMMIT/docker/." "$INSTALL_DIR/"
    fi
    rm -rf "$tmp"
  fi
  [ -f "$INSTALL_DIR/docker-compose.yml" ] || die "docker-compose.yml is missing from the stack"
}

# ---------- .env ----------
set_env() {
  python3 - "$1" "$2" <<'PY'
import sys
key, val = sys.argv[1], sys.argv[2]
path = '.env'
lines = open(path).read().splitlines()
out, found = [], False
for line in lines:
    if line.startswith(key + '='):
        out.append(f'{key}={val}'); found = True
    else:
        out.append(line)
if not found:
    out.append(f'{key}={val}')
open(path, 'w').write('\n'.join(out) + '\n')
PY
}

get_env() { grep -E "^$1=" .env | head -1 | cut -d= -f2- ; }

generate_secrets() {
  log "Generating secrets and API keys (official Supabase scripts)"
  cp .env.example .env
  sh utils/generate-keys.sh --update-env >/dev/null
  if sh utils/add-new-auth-keys.sh --update-env >/dev/null 2>&1; then
    log "Asymmetric keys + opaque API keys generated"
  else
    warn "Asymmetric keys skipped (needs node >= 16 or docker); the legacy HS256 keys are installed and work fine"
  fi
}

# ---------- main ----------
echo
log "Nitro Base · Supabase self-host installer v$VERSION"
dim  "target: $INSTALL_DIR"
echo

if [ "$ASSUME_YES" -eq 0 ]; then
  printf 'Continue? [Y/n] '
  read -r REPLY
  case "${REPLY:-Y}" in [Nn]*) die "Cancelled" ;; esac
fi

install_docker
copy_stack
cd "$INSTALL_DIR"

if [ ! -f .env ]; then
  generate_secrets
else
  log "Reusing the existing .env"
fi

[ -n "$(get_env JWT_SECRET)" ] || generate_secrets

PUBLIC_IP="$(curl -fsS --max-time 6 https://api.ipify.org 2>/dev/null || true)"
[ -n "$PUBLIC_IP" ] || PUBLIC_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
[ -n "$PUBLIC_IP" ] || PUBLIC_IP="YOUR_SERVER_IP"

if [ -n "$DOMAIN" ] && [ "$NO_TLS" -eq 0 ]; then
  BASE_URL="https://$DOMAIN"
  set_env PROXY_DOMAIN "$DOMAIN"
  set_env COMPOSE_FILE "docker-compose.yml:docker-compose.caddy.yml"
  log "TLS enabled for $DOMAIN (Caddy + Let's Encrypt)"
else
  BASE_URL="http://$PUBLIC_IP:$PORT"
  set_env COMPOSE_FILE "docker-compose.yml"
fi

log "Configuring URLs: $BASE_URL"
set_env SUPABASE_PUBLIC_URL "$BASE_URL"
set_env API_EXTERNAL_URL "$BASE_URL/auth/v1"
set_env SITE_URL "$BASE_URL"
set_env ENABLE_EMAIL_AUTOCONFIRM "true"
set_env POSTGRES_PORT "5432"
set_env POOLER_PROXY_PORT_TRANSACTION "6543"
[ -n "$DOMAIN" ] && set_env API_GW_HTTP_PORT "8000" || set_env API_GW_HTTP_PORT "$PORT"

ANON_KEY="$(get_env ANON_KEY)"
SERVICE_KEY="$(get_env SERVICE_ROLE_KEY)"
DASH_USER="$(get_env DASHBOARD_USERNAME)"
DASH_PASS="$(get_env DASHBOARD_PASSWORD)"
PG_PASS="$(get_env POSTGRES_PASSWORD)"

if [ "$NO_START" -eq 1 ]; then
  log "Prepared only (--no-start). Start later with: cd $INSTALL_DIR && docker compose up -d"
else
  log "Pulling images (this can take a few minutes)…"
  docker compose pull -q || warn "Some images could not be pulled; continuing"
  log "Starting containers…"
  docker compose up -d

  log "Waiting for the API gateway…"
  for i in $(seq 1 60); do
    if curl -fsS -o /dev/null -H "apikey: $ANON_KEY" "http://localhost:8000/rest/v1/" 2>/dev/null; then
      log "API is up (${i}0s max wait)"
      break
    fi
    sleep 5
    [ "$i" -eq 60 ] && warn "API did not answer yet. Check: cd $INSTALL_DIR && docker compose logs api-gw rest"
  done

  log "Installing the SQL bridge (exec_sql)…"
  if docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < "$SCRIPT_DIR/setup-exec-sql.sql" >/dev/null 2>&1; then
    log "SQL bridge installed"
  else
    warn "Could not install exec_sql automatically. Run it from the Studio SQL editor: $SCRIPT_DIR/setup-exec-sql.sql"
  fi

  if command -v ufw >/dev/null 2>&1; then
    if [ -n "$DOMAIN" ] && [ "$NO_TLS" -eq 0 ]; then
      ufw allow 80/tcp >/dev/null 2>&1 || true
      ufw allow 443/tcp >/dev/null 2>&1 || true
    else
      ufw allow "$PORT"/tcp >/dev/null 2>&1 || true
    fi
    dim "ufw rules updated"
  fi
fi

CRED_FILE="${CRED_DIR:-/opt/nitro-base}/credentials.txt"
mkdir -p "$(dirname "$CRED_FILE")"
umask 077
cat > "$CRED_FILE" <<EOF
# Nitro Base · Supabase self-host credentials
# Generated $(date -u +"%Y-%m-%d %H:%M UTC") by install.sh v$VERSION
# Keep this file private. Anyone with the service key owns the database.

API_URL=$BASE_URL
REST_URL=$BASE_URL/rest/v1
STUDIO_URL=$BASE_URL
DASHBOARD_USER=$DASH_USER
DASHBOARD_PASSWORD=$DASH_PASS

ANON_KEY=$ANON_KEY
SERVICE_ROLE_KEY=$SERVICE_KEY
SUPABASE_PUBLISHABLE_KEY=$(get_env SUPABASE_PUBLISHABLE_KEY)
SUPABASE_SECRET_KEY=$(get_env SUPABASE_SECRET_KEY)

POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432
POSTGRES_DB=postgres
POSTGRES_USER=postgres
POSTGRES_PASSWORD=$PG_PASS

INSTALL_DIR=$INSTALL_DIR
EOF
chmod 600 "$CRED_FILE"

echo
printf '%s────────────────────────────────────────────%s\n' "$C_OK" "$C_OFF"
printf ' %sSupabase is ready%s\n' "$C_OK" "$C_OFF"
printf '%s────────────────────────────────────────────%s\n' "$C_OK" "$C_OFF"
cat <<EOF
 API URL      $BASE_URL
 Studio       $BASE_URL  (user: $DASH_USER)
 REST         $BASE_URL/rest/v1

 Open Nitro Base → Settings → New project and paste:
   URL           $BASE_URL
   Anon key      ${ANON_KEY:0:28}…
   Service key   ${SERVICE_KEY:0:28}…

 Full credentials: $CRED_FILE   (chmod 600)

 Next steps
   logs      cd $INSTALL_DIR && docker compose logs -f
   restart   cd $INSTALL_DIR && docker compose restart
   stop      cd $INSTALL_DIR && docker compose down
   backup    sudo bash $(printf '%q' "$SCRIPT_DIR/backup.sh")
   upgrade   cd $INSTALL_DIR && bash update.sh
EOF
printf '%s────────────────────────────────────────────%s\n' "$C_OK" "$C_OFF"
echo
dim "If you use a cloud firewall (Hetzner/OVH/AWS), open port $([ -n "$DOMAIN" ] && [ "$NO_TLS" -eq 0 ] && echo 443 || echo "$PORT") there too."
