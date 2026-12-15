#!/usr/bin/env bash
# 화면 런타임 설정 만들기: 뿌리 .env → frontend/public/runtime-env.js
# - 쓰임: frontend의 predev·prebuild가 저절로 부름. 손으로는 `bash tools/generate-runtime-env.sh [.env 경로]`
# - 근거: docs/develop/dev-plan.md 10-6 "화면" 표 (공개 값만 넘김. 비밀 값은 넘기지 않음)
# - 값 찾는 차례: 셸 환경 변수 → .env → 아래 기본값 (D-06 포트)
# - MOCK_MODE=true  : PREP_HOST → Prism prep(MOCK_PORT), RECIPE_HOST → Prism recipe(MOCK_RECIPE_PORT)
#   MOCK_MODE=false : 두 HOST 모두 로컬 진입점 흉내(GATEWAY_PORT, D-01)
# - API 경로는 yaml에 /api/prep/·/api/recipes/까지 들어 있어 HOST에는 경로를 붙이지 않음
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="${1:-$PROJECT_ROOT/.env}"
FRONTEND_DIR="$PROJECT_ROOT/frontend"
OUTPUT_FILE="$FRONTEND_DIR/public/runtime-env.js"

if [ ! -f "$ENV_FILE" ]; then
  echo "WARN: .env not found ($ENV_FILE), using defaults"
fi

# 셸 환경 변수 → .env → 기본값
get_env() {
  local key="$1" default="$2" value=""
  if [ -n "${!key:-}" ]; then
    value="${!key}"
  elif [ -f "$ENV_FILE" ]; then
    value=$(grep -E "^${key}=" "$ENV_FILE" 2>/dev/null | head -1 | cut -d'=' -f2- | tr -d '\r' || true)
    # 앞뒤 따옴표 벗김
    value="${value%\"}"; value="${value#\"}"
    value="${value%\'}"; value="${value#\'}"
  fi
  printf '%s' "${value:-$default}"
}

# JS 문자열 안에 넣을 값 이스케이프 (\ 와 ")
js_str() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '"%s"' "$s"
}

package_version() {
  if [ -f "$FRONTEND_DIR/package.json" ]; then
    grep -m1 -E '"version"[[:space:]]*:' "$FRONTEND_DIR/package.json" | sed -E 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]*)".*/\1/'
  fi
}

MOCK_MODE=$(get_env "MOCK_MODE" "true")
MOCK_PORT=$(get_env "MOCK_PORT" "4010")
MOCK_RECIPE_PORT=$(get_env "MOCK_RECIPE_PORT" "4011")
GATEWAY_PORT=$(get_env "GATEWAY_PORT" "8080")
FRONTEND_PORT=$(get_env "FRONTEND_PORT" "3000")

if [ "$MOCK_MODE" = "true" ]; then
  PREP_HOST="http://localhost:${MOCK_PORT}"
  RECIPE_HOST="http://localhost:${MOCK_RECIPE_PORT}"
else
  PREP_HOST="http://localhost:${GATEWAY_PORT}"
  RECIPE_HOST="http://localhost:${GATEWAY_PORT}"
fi

APP_ENV=$(get_env "APP_ENV" "local")
APP_VERSION=$(get_env "APP_VERSION" "$(package_version)")
# token: 서버가 주는 토큰 / dev: Prism 목업만 쓸 때 (v1.1, dev-plan 15-7)
AUTH_MODE=$(get_env "AUTH_MODE" "token")
# AUTH_MODE=dev일 때만 쓰는 시험 사용자 sub
DEV_USER_SUB=$(get_env "DEV_USER_SUB" "local-tester")

mkdir -p "$(dirname "$OUTPUT_FILE")"
cat > "$OUTPUT_FILE" <<EOF
// tools/generate-runtime-env.sh가 만든 파일. 손으로 고치지 않음 (다시 만들면 덮어씀)
// 공개 값만 있음 (dev-plan 10-6 화면 표). 배포 때는 이 파일만 바꿔 끼움
window.__runtime_config__ = {
  APP_ENV: $(js_str "$APP_ENV"),
  APP_VERSION: $(js_str "$APP_VERSION"),
  MOCK_MODE: $(js_str "$MOCK_MODE"), // ALLOW: Prism↔실제 API 전환 스위치
  PREP_HOST: $(js_str "$PREP_HOST"),
  RECIPE_HOST: $(js_str "$RECIPE_HOST"),
  AUTH_MODE: $(js_str "$AUTH_MODE"),
  DEV_USER_SUB: $(js_str "$DEV_USER_SUB"),
  FIREBASE_API_KEY: $(js_str "$(get_env FIREBASE_API_KEY "")"),
  FIREBASE_PROJECT_ID: $(js_str "$(get_env FIREBASE_PROJECT_ID "")"),
  FIREBASE_APP_ID: $(js_str "$(get_env FIREBASE_APP_ID "")"),
  FIREBASE_MESSAGING_SENDER_ID: $(js_str "$(get_env FIREBASE_MESSAGING_SENDER_ID "")"),
  FIREBASE_VAPID_KEY: $(js_str "$(get_env FIREBASE_VAPID_KEY "")"),
  PRIVACY_POLICY_VERSION: $(js_str "$(get_env PRIVACY_POLICY_VERSION "2026-12-15-2")"),
  GTM_ID: $(js_str "$(get_env GTM_ID "")"),
};
EOF

echo "OK: $OUTPUT_FILE generated (MOCK_MODE=$MOCK_MODE, PREP_HOST=$PREP_HOST, RECIPE_HOST=$RECIPE_HOST)"
