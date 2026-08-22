#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  echo "Run with sudo: sudo ./scripts/install.sh"
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET_USER="${HERMES_USER:-${SUDO_USER:-}}"
if [[ -z "$TARGET_USER" || "$TARGET_USER" == "root" ]]; then
  echo "Set HERMES_USER to the Linux user that owns/runs Hermes, e.g. HERMES_USER=ubuntu sudo -E ./scripts/install.sh"
  exit 1
fi
TARGET_GROUP="$(id -gn "$TARGET_USER")"
TARGET_HOME="$(getent passwd "$TARGET_USER" | cut -d: -f6)"
INSTALL_DIR="${INSTALL_DIR:-/opt/hermes-admin-console}"

for cmd in python3 npm; do
  command -v "$cmd" >/dev/null || { echo "Missing dependency: $cmd"; exit 1; }
done

# Build UI as the Hermes user so npm cache/files are not owned by root.
su -s /bin/bash "$TARGET_USER" -c "cd '$ROOT/frontend' && npm install && npm run build"
rm -rf "$ROOT/backend/static"
mkdir -p "$ROOT/backend/static"
cp -a "$ROOT/frontend/dist/." "$ROOT/backend/static/"

rm -rf "$INSTALL_DIR"
mkdir -p "$INSTALL_DIR"
cp -a "$ROOT/backend" "$INSTALL_DIR/backend"
python3 -m venv "$INSTALL_DIR/venv"
"$INSTALL_DIR/venv/bin/pip" install --upgrade pip
"$INSTALL_DIR/venv/bin/pip" install -r "$INSTALL_DIR/backend/requirements.txt"
mkdir -p "$INSTALL_DIR/backend/data"
chown -R "$TARGET_USER:$TARGET_GROUP" "$INSTALL_DIR"

ENV_FILE=/etc/hermes-admin-console.env
if [[ ! -f "$ENV_FILE" ]]; then
  ADMIN_PASSWORD="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9_-')"
  JWT_SECRET="$(openssl rand -hex 32)"
  cat > "$ENV_FILE" <<ENV
APP_HOST=0.0.0.0
APP_PORT=9180
ADMIN_USERNAME=admin
ADMIN_PASSWORD=$ADMIN_PASSWORD
JWT_SECRET=$JWT_SECRET
JWT_EXPIRE_MINUTES=720
HERMES_API_BASE_URL=http://127.0.0.1:9119
DATA_DIR=$INSTALL_DIR/backend/data
STATIC_DIR=$INSTALL_DIR/backend/static
ENV
  chown root:"$TARGET_GROUP" "$ENV_FILE"
  chmod 640 "$ENV_FILE"
  echo "Generated initial admin password: $ADMIN_PASSWORD"
  echo "Save it now, then replace ADMIN_PASSWORD with ADMIN_PASSWORD_HASH when convenient."
else
  echo "Keeping existing $ENV_FILE"
fi

sed -e "s|HERMES_USER|$TARGET_USER|g" -e "s|INSTALL_DIR|$INSTALL_DIR|g" "$ROOT/deploy/hermes-admin.service" > /etc/systemd/system/hermes-admin.service
systemctl daemon-reload
systemctl enable --now hermes-admin.service

echo
echo "Hermes Admin Console installed: http://SERVER_IP:9180"
echo "It expects Hermes Dashboard API at http://127.0.0.1:9119."
echo "If needed, start Hermes with: sudo -u $TARGET_USER hermes dashboard --host 127.0.0.1 --port 9119 --no-open"
