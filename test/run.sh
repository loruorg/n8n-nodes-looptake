#!/bin/sh
# Installs the build in a real n8n and runs each operation against a real Looptake. Needs Docker on
# Linux. Usage: run.sh N8N_VERSION [PORT], with LOOPTAKE_URL (the API URL) and LOOPTAKE_KEY.
# IMAGE_MODEL, VIDEO_MODEL and SPEECH_MODEL choose the models. PUBLIC_URL is an https address that
# reaches n8n, for the trigger. Without it, the trigger is not tested.
set -eu
cd "$(dirname "$0")/.."
version=$1 port=${2:-5678} name=looptake-n8n-${2:-5678}
folder=$(mktemp -d)
package=$folder/nodes/node_modules/n8n-nodes-looptake
mkdir -p "$package"
cp -r dist package.json "$package/"
echo '{"name":"installed-nodes","private":true,"dependencies":{"n8n-nodes-looptake":"*"}}' >"$folder/nodes/package.json"
chmod -R a+rwX "$folder"
docker rm -f "$name" >/dev/null 2>&1 || true
trap 'docker rm -f "$name" >/dev/null 2>&1; rm -rf "$folder"' EXIT
docker run -d --network host --name "$name" -u "$(id -u):$(id -g)" -e HOME=/home/node -e N8N_PORT="$port" \
  -e N8N_LISTEN_ADDRESS=127.0.0.1 -e WEBHOOK_URL="${PUBLIC_URL:-http://127.0.0.1:$port}/" \
  -e N8N_RUNNERS_BROKER_PORT="$((port + 1000))" -e N8N_UNVERIFIED_PACKAGES_ENABLED=true \
  -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_VERSION_NOTIFICATIONS_ENABLED=false -e N8N_SECURE_COOKIE=false \
  -v "$folder:/home/node/.n8n" "docker.n8n.io/n8nio/n8n:$version" >/dev/null
for _ in $(seq 90); do
  curl -s -m 2 "http://127.0.0.1:$port/healthz/readiness" | grep -q '"ok"' &&
    curl -s -m 2 "http://127.0.0.1:$port/rest/settings" | grep -q '"data"' && break
  sleep 1
done
node test/e2e.mjs "http://127.0.0.1:$port" || { docker logs "$name" 2>&1 | tail -15 | cut -c1-300; exit 1; }
[ -z "${KEEP:-}" ] || { echo "n8n stays at http://127.0.0.1:$port. Press Enter to stop it."; read -r _; }
