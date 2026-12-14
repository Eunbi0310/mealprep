// 배포용 런타임 설정 (게이트웨이가 /runtime-env.js 로 직접 제공). 공개 값만, 시크릿 없음
// 원본 키 구조: tools/generate-runtime-env.sh. API 경로는 yaml에 /api/prep/·/api/recipes/ 까지 들어 있어 HOST에는 경로를 붙이지 않음
// 같은 출처(게이트웨이 하나)라 HOST = PUBLIC_URL. HTTPS 전환(Phase 3 / Step 3) 때 PUBLIC_URL 값은 그대로(이미 https)
window.__runtime_config__ = {
  APP_ENV: "production",
  APP_VERSION: "1.0.0",
  MOCK_MODE: "false",
  PREP_HOST: "https://54-180-24-14.nip.io",
  RECIPE_HOST: "https://54-180-24-14.nip.io",
  AUTH_MODE: "dev",
  DEV_USER_SUB: "local-tester-01",
  DEV_LOGIN_PROVIDER: "kakao",
  COGNITO_REGION: "",
  COGNITO_USER_POOL_ID: "",
  COGNITO_APP_CLIENT_ID: "",
  COGNITO_DOMAIN: "",
  OAUTH_REDIRECT_URI: "https://54-180-24-14.nip.io/auth/callback",
  COGNITO_IDP_KAKAO: "",
  COGNITO_IDP_GOOGLE: "Google",
  FIREBASE_API_KEY: "",
  FIREBASE_PROJECT_ID: "",
  FIREBASE_APP_ID: "",
  FIREBASE_MESSAGING_SENDER_ID: "",
  FIREBASE_VAPID_KEY: "",
  PRIVACY_POLICY_VERSION: "2026-12-01",
};
