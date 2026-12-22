#!/bin/bash
# 무료 서버(Render) 시작: 설정 파일 만들기 → DB 맞추기 + 서버 3개(serve.py) → nginx. 하나라도 꺼지면 컨테이너를 끝냄
set -euo pipefail

export PORT="${PORT:-10000}"
export PUBLIC_ORIGIN="${PUBLIC_URL:-${RENDER_EXTERNAL_URL:-}}"
[ -n "$PUBLIC_ORIGIN" ] || { echo "PUBLIC_URL 또는 RENDER_EXTERNAL_URL이 필요함"; exit 1; }
[[ "$PUBLIC_ORIGIN" =~ ^https?://[A-Za-z0-9.:-]+$ ]] || { echo "공개 주소 모양이 틀림"; exit 1; }
[[ "${GTM_ID:-}" =~ ^(GTM-[A-Z0-9]+)?$ ]] || { echo "GTM_ID 모양이 틀림"; exit 1; }

mkdir -p /tmp/runtime
cat > /tmp/runtime/runtime-env.js <<JS
window.__runtime_config__ = {
  APP_ENV: "demo",
  APP_VERSION: "0.1.0",
  MOCK_MODE: "false",
  PREP_HOST: "${PUBLIC_ORIGIN}",
  RECIPE_HOST: "${PUBLIC_ORIGIN}",
  AUTH_MODE: "token",
  DEV_USER_SUB: "",
  DEV_LOGIN_PROVIDER: "google",
  OAUTH_REDIRECT_URI: "${PUBLIC_ORIGIN}/auth/callback",
  COGNITO_IDP_KAKAO: "",
  COGNITO_IDP_GOOGLE: "Google",
  FIREBASE_VAPID_KEY: "",
  PRIVACY_POLICY_VERSION: "${PRIVACY_POLICY_VERSION}",
  GTM_ID: "${GTM_ID:-}",
};
JS
sed "s/\${PORT}/${PORT}/" /etc/nginx/mealprep/nginx.conf.template > /tmp/nginx.conf
sed "s#\${PUBLIC_ORIGIN}#${PUBLIC_ORIGIN}#" /etc/nginx/mealprep/web.conf.template > /tmp/web.conf

python /app/serve.py &
ready() { local p; for p in 8000 8001 8002; do (exec 3<>"/dev/tcp/127.0.0.1/$p") 2>/dev/null || return 1; done; }
until ready; do
  kill -0 $! 2>/dev/null || { echo "서버가 시작하지 못함"; exit 1; }
  sleep 1
done
nginx -c /tmp/nginx.conf -g 'daemon off;' &
trap 'kill $(jobs -p) 2>/dev/null; wait' TERM INT
wait -n
kill $(jobs -p) 2>/dev/null || true
exit 1
