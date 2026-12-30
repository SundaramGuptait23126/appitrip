#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-dev}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ "$MODE" != "dev" && "$MODE" != "backend" ]]; then
  echo "Usage: $0 [dev|backend]"
  exit 1
fi

for env_file in \
  "$ROOT_DIR/services/auth-service/.env" \
  "$ROOT_DIR/services/product-service/.env" \
  "$ROOT_DIR/services/hotel-service/.env" \
  "$ROOT_DIR/services/booking-service/.env" \
  "$ROOT_DIR/services/review-service/.env" \
  "$ROOT_DIR/services/api-gateway/.env" \
  "$ROOT_DIR/frontend/.env"; do
  if [[ ! -f "$env_file" ]]; then
    echo "[ERROR] Missing env file: $env_file"
    exit 1
  fi
done

for port in 4000 4001 4002 4003 4004 4005; do
  if ss -ltn 2>/dev/null | grep -q ":${port} "; then
    echo "[ERROR] Port $port is already in use by an old run."
    echo "Run: pkill -f 'laptop-microservices/(services|frontend)' && npm start"
    exit 1
  fi
done

cleanup() {
  trap - INT TERM EXIT
  echo ""
  echo "=== Stopping All Services (Node + Nginx + Tailscale + MySQL) ==="
  kill "${VITE_PID:-}" "${AUTH_PID:-}" "${PROD_PID:-}" "${HOTEL_PID:-}" "${BOOKING_PID:-}" "${REVIEW_PID:-}" "${GW_PID:-}" 2>/dev/null || true
  wait "${VITE_PID:-}" "${AUTH_PID:-}" "${PROD_PID:-}" "${HOTEL_PID:-}" "${BOOKING_PID:-}" "${REVIEW_PID:-}" "${GW_PID:-}" 2>/dev/null || true

  if sudo systemctl stop nginx tailscaled mysql; then
    echo "[OK] Stopped nginx, tailscaled, and mysql. Nothing is running in background."
  else
    echo "[WARN] Run 'sudo systemctl stop nginx tailscaled mysql' if any system service stayed active."
  fi
}
trap cleanup INT TERM EXIT

echo "=== 1. Starting System Services (MySQL, Nginx, Tailscale) ==="
sudo systemctl start mysql nginx tailscaled

# Wait briefly for tailscaled to reach Running state before checking Funnel status
for _ in {1..20}; do
  TS_STATE="$(tailscale status --json 2>/dev/null | node -e "let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{try{console.log(JSON.parse(s).BackendState||'');}catch{}})" || true)"
  if [[ "$TS_STATE" == "Running" ]]; then
    break
  fi
  sleep 0.5
done

if ! tailscale funnel status 2>/dev/null | grep -q "127.0.0.1:8080"; then
  sudo tailscale funnel --bg 8080 >/dev/null 2>&1 || true
fi

echo "=== 2. Starting Node Microservices (Auth, Product, Hotel, Booking, Review, API Gateway) ==="
node "$ROOT_DIR/services/auth-service/src/server.js" &
AUTH_PID=$!

node "$ROOT_DIR/services/product-service/src/server.js" &
PROD_PID=$!

node "$ROOT_DIR/services/hotel-service/src/server.js" &
HOTEL_PID=$!

node "$ROOT_DIR/services/booking-service/src/server.js" &
BOOKING_PID=$!

node "$ROOT_DIR/services/review-service/src/server.js" &
REVIEW_PID=$!

node "$ROOT_DIR/services/api-gateway/src/server.js" &
GW_PID=$!

for _ in {1..15}; do
  if curl -sf http://127.0.0.1:4000/health >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

echo "=== 3. Health Checks ==="
if curl -sf http://127.0.0.1:4000/health >/dev/null; then
  echo "[OK] API Gateway ready on http://127.0.0.1:4000"
else
  echo "[ERROR] API Gateway (:4000) failed to start."
  exit 1
fi

if curl -sf http://127.0.0.1:8080/health >/dev/null; then
  echo "[OK] Nginx Reverse Proxy ready on http://127.0.0.1:8080"
else
  echo "[ERROR] Nginx (:8080) not responding."
  exit 1
fi

TS_URL="$(tailscale status --json 2>/dev/null | node -e "let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{try{const d=JSON.parse(s);if(d.Self&&d.Self.DNSName)console.log('https://'+d.Self.DNSName.replace(/\.$/,''));}catch{}})" || true)"
if [[ -n "$TS_URL" ]]; then
  if curl -sf --max-time 8 "$TS_URL/health" >/dev/null 2>&1; then
    echo "[OK] Tailscale Funnel live: $TS_URL"
  else
    echo "[WARN] Tailscale URL ($TS_URL) still warming up or check 'tailscale funnel status'"
  fi
fi

if [[ "$MODE" == "dev" ]]; then
  echo "=== 4. Starting React Frontend + Local BFF (:5173) ==="
  echo "Local UI: http://localhost:5173  (Press Ctrl+C to shut down the entire stack)"
  (cd "$ROOT_DIR/frontend" && npm run dev) &
  VITE_PID=$!
  wait "$VITE_PID"
else
  echo "=== All Backend + Tailscale Funnel Services Live ==="
  echo "Vercel frontend can connect now. Press Ctrl+C to shut down the entire stack."
  wait "$AUTH_PID" "$PROD_PID" "$HOTEL_PID" "$BOOKING_PID" "$REVIEW_PID" "$GW_PID"
fi
