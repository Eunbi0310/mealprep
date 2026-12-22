# syntax=docker/dockerfile:1
# 무료 서버(Render)용: 화면 + 서버 3개 + nginx를 이미지 하나로. 빌드 컨텍스트: 프로젝트 루트
# compose 배포(deployment/container·compose)와 같은 코드·같은 진입점 규칙을 씀

FROM node:22-alpine AS web
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN node_modules/.bin/tsc -b && node_modules/.bin/vite build && node scripts/check-precache.mjs && rm -f dist/runtime-env.js

FROM python:3.15-slim AS api
ENV UV_PROJECT_ENVIRONMENT=/opt/venv UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_PYTHON_DOWNLOADS=never UV_NO_PROGRESS=1
RUN pip install --no-cache-dir uv==0.13.14
WORKDIR /build
COPY . .
RUN uv sync --frozen --no-dev --no-editable --no-cache \
      --package mealprep-prep --package mealprep-recipe --package mealprep-auth-verifier

FROM python:3.15-slim
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light && rm -rf /var/lib/apt/lists/* \
    && adduser --system --group --home /home/app app \
    # python 이미지에는 기본 라이브러리의 .pyc가 없어, 켤 때마다 다시 번역하느라 느려짐 (CPU 0.1에서 큼)
    && python -m compileall -q -j 0 /usr/local/lib/python3.15 -x 'site-packages|/test/|idlelib|lib2to3'
# MALLOC_*: 비밀번호 계산에 쓴 메모리(한 번 19MB)를 스레드마다 쥐고 있지 않고 바로 돌려줌 (없으면 동시 로그인 뒤 512MB가 참)
ENV MALLOC_ARENA_MAX=2 MALLOC_MMAP_THRESHOLD_=1048576
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 TZ=UTC
COPY --from=api /opt/venv /opt/venv
COPY --from=web /app/dist /usr/share/nginx/html
COPY prep-service/ /app/prep-service/
COPY recipe-service/content/ /app/recipe-service/content/
COPY config/ /app/config/
COPY deployment/render/serve.py deployment/render/start.sh /app/
COPY deployment/compose/snippets/gateway-locations.conf deployment/compose/snippets/prep-protected.conf /etc/nginx/snippets/
COPY deployment/compose/nginx/upstreams.conf /etc/nginx/mealprep/upstreams.conf
COPY deployment/container/nginx.conf /etc/nginx/mealprep/web.conf.template
COPY deployment/render/nginx.conf /etc/nginx/mealprep/nginx.conf.template
# compose용 규칙 파일을 한 컨테이너에 맞춤: 서비스 이름 → 127.0.0.1, 바깥 방식(https), 실행 설정 자리
# 규칙 파일이 바뀌어 하나라도 안 맞으면 빌드를 멈춤 (grep)
RUN set -e; cd /etc/nginx; \
    sed -i -E 's/server (mealprep-web|prep-service|recipe-service|auth-verifier):/server 127.0.0.1:/' mealprep/upstreams.conf; \
    [ "$(grep -c 'server 127.0.0.1:' mealprep/upstreams.conf)" = 4 ]; \
    sed -i 's/\$scheme/$client_scheme/' snippets/*.conf; \
    sed -i 's#/usr/share/nginx/runtime#/tmp/runtime#' snippets/gateway-locations.conf; \
    grep -q '/tmp/runtime' snippets/gateway-locations.conf; \
    sed -i 's/listen 8080;/listen 127.0.0.1:8080;/' mealprep/web.conf.template; \
    grep -q '127.0.0.1:8080' mealprep/web.conf.template; \
    ln -s /tmp/web.conf mealprep/web.conf; \
    sed -i 's/\r$//' /app/start.sh
# 비밀이 아닌 기본값. DATABASE_URL·AUTH_TOKEN_SECRET은 Render 화면에서 넣음
# 비밀번호 해시: OWASP 권장 최소(19MiB·2번) + 동시에 2개까지 → 메모리 512MB를 넘지 않게
ENV ENVIRONMENT=local LOG_LEVEL=INFO CONFIG_BACKEND=local-file RULE_CONFIG_FILE=/app/config/rule-config.local.json \
    CONTENT_BACKEND=local-file CONTENT_FILE_PATH=/app/recipe-service/content/content.local.json \
    COGNITO_BACKEND=local FCM_BACKEND=log AUTH_VERIFIER_MODE=local-token AUTH_COOKIE_SECURE=true \
    PHOTO_STORAGE_BACKEND=database DB_POOL_SIZE=5 DB_MAX_OVERFLOW=5 DB_POOL_TIMEOUT_SECONDS=20 \
    PASSWORD_HASH_MEMORY_KIB=19456 PASSWORD_HASH_TIME_COST=2 PASSWORD_HASH_MAX_CONCURRENT=2 \
    LEGACY_TRIAL_CLAIM_ENABLED=false PRIVACY_POLICY_VERSION=2026-12-22
WORKDIR /app
USER app
CMD ["bash", "/app/start.sh"]
