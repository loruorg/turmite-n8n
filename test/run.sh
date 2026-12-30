#!/bin/sh
# Runs the end-to-end test in one version of n8n. Needs Docker on Linux, a build of the package, and
# the variables that test/e2e.mjs names.
# Usage: run.sh VERSION PORT [keep]
set -eu
cd "$(dirname "$0")/.."
version=$1 port=$2 name=turmite-n8n-$2
folder=$(mktemp -d)
package=$folder/nodes/node_modules/n8n-nodes-turmite
mkdir -p "$package"
cp -r dist package.json "$package/"
echo '{"name":"installed-nodes","private":true,"dependencies":{"n8n-nodes-turmite":"*"}}' >"$folder/nodes/package.json"
docker rm -f "$name" >/dev/null 2>&1 || true
# The process runs as the owner of the folder.
docker run -d --label fleet=1 --network host --name "$name" -u "$(id -u):$(id -g)" \
  -e HOME=/home/node -e N8N_PORT="$port" -e N8N_LISTEN_ADDRESS=127.0.0.1 -e N8N_RUNNERS_BROKER_PORT="$((port + 1))" \
  -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_VERSION_NOTIFICATIONS_ENABLED=false -e N8N_SECURE_COOKIE=false \
  -v "$folder:/home/node/.n8n" "docker.n8n.io/n8nio/n8n:$version" >/dev/null
[ "${3:-}" = keep ] || trap 'docker rm -f "$name" >/dev/null; rm -rf "$folder"' EXIT
for _ in $(seq 180); do
  curl -s -m 2 "http://127.0.0.1:$port/rest/settings" | grep -q '"data"' && break
  sleep 1
done
node test/e2e.mjs "http://127.0.0.1:$port" || { docker logs "$name" 2>&1 | tail -40; exit 1; }
