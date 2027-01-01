#!/usr/bin/env bash
# Usage: bash setup-nat-mini.sh [IMAGE_TAG]. Uses the existing server .env.
set -euo pipefail
cd "${INSTALL_DIR:-/opt/hquizlet}"
test -f .env || { echo "Missing server .env" >&2; exit 1; }
docker compose version >/dev/null
compose=(docker compose -p docker -f infra/docker/docker-compose.app.yml)
for override in infra/docker/docker-compose.data-hosts.yml infra/docker/docker-compose.quicktunnel.yml; do
  if [[ -f "$override" ]]; then compose+=(-f "$override"); fi
done
compose+=(--env-file .env)
if [[ -f .image_tag.env ]]; then compose+=(--env-file .image_tag.env); fi
if [[ -n "${1:-}" ]]; then
  [[ "$1" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$ ]] || { echo "Invalid image tag" >&2; exit 1; }
  export IMAGE_TAG="$1"
  # An explicit release tag selects registry images for every service. Keep
  # Service overrides apply only to manual deployments without a release tag.
  export CLASS_IMAGE=
  export GATEWAY_IMAGE=
fi
"${compose[@]}" config --quiet
for attempt in 1 2 3; do
  if "${compose[@]}" pull nginx gateway auth study quiz class payment file; then break; fi
  if (( attempt == 3 )); then
    echo "Image pull failed for ${IMAGE_TAG:-default}; running containers unchanged" >&2
    exit 1
  fi
  sleep "$((attempt * 10))"
done
if ! "${compose[@]}" up -d --wait --wait-timeout 180 nginx gateway auth study quiz class payment file; then
  echo "Deployment failed; Nginx startup and healthcheck diagnostics:" >&2
  "${compose[@]}" ps || true
  "${compose[@]}" logs --tail=60 nginx || true
  nginx_id=$("${compose[@]}" ps -a -q nginx) || nginx_id=""
  if [[ -n "$nginx_id" ]]; then
    docker inspect "$nginx_id" --format '{{json .State.Health}}' || true
  fi
  "${compose[@]}" exec -T nginx nginx -t || true
  exit 1
fi
"${compose[@]}" exec -T nginx nginx -t
"${compose[@]}" exec -T nginx nginx -s reload
# Keep the existing Quick Tunnel and its URL.
if [[ -f infra/docker/docker-compose.quicktunnel.yml ]]; then
  "${compose[@]}" up -d --no-recreate cloudflared-quick
fi
if [[ -n "${1:-}" ]]; then printf 'IMAGE_TAG=%s\n' "$1" > .image_tag.env; fi
"${compose[@]}" ps
# Query gateway inside Docker so the public Nginx secret gate stays enforced.
"${compose[@]}" exec -T gateway wget -T 10 -qO- http://127.0.0.1:8080/healthz/services
echo
if [[ "${1:-}" =~ ^[0-9a-f]{40}$ && -f retain-app-images.py ]]; then
  python3 retain-app-images.py "$1" --apply || echo "Image cleanup incomplete" >&2
fi
