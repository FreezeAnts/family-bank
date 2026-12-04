#!/usr/bin/env bash
# Safe in-container deploy from a GitHub Release asset (flat family-bank-*.tar.gz).
set -euo pipefail

TAG="${1:?Usage: $0 <tag e.g. v0.1.1>}"
OWNER="${GITHUB_OWNER:-FreezeAnts}"
REPO="${GITHUB_REPO:-family-bank}"
APP_DIR="${APP_DIR:-/opt/family-bank}"

if [[ -f /etc/family-bank/env ]]; then
  set -a
  # shellcheck disable=SC1091
  source /etc/family-bank/env
  set +a
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

ASSET="family-bank-${TAG#v}.tar.gz"
URL="https://github.com/${OWNER}/${REPO}/releases/download/${TAG}/${ASSET}"
STAGE="$WORK/stage"

echo "Downloading ${URL}"
curl -fsSL -o "$WORK/pkg.tgz" "$URL"
mkdir -p "$STAGE"
tar -xzf "$WORK/pkg.tgz" -C "$STAGE"
[[ -f "$STAGE/package.json" ]] || { echo "Invalid release archive" >&2; exit 1; }

systemctl stop family-bank
cp -a "$STAGE/src" "$STAGE/public" "$STAGE/package.json" "$STAGE/package-lock.json" "$STAGE/deploy" "$APP_DIR/"
cd "$APP_DIR"
npm ci --omit=dev
node --experimental-sqlite src/db/migrate.js
systemctl start family-bank
systemctl is-active family-bank
node -p "require('./package.json').version"