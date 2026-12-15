// 배포용 런타임 설정 예시 (git 추적, placeholder). v1.1은 AUTH_MODE token (서버가 준 로그인 토큰). COGNITO_*는 지금 안 씀
// 게이트웨이가 /runtime-env.js 로 제공. 브라우저에 노출되므로 비밀 값 금지
window.__runtime_config__ = {
  APP_ENV: "demo",
  APP_VERSION: "0.1.0",
  MOCK_MODE: "false", // ALLOW: Prism↔실제 API 전환 스위치
  PREP_HOST: "<PUBLIC_URL>",
  RECIPE_HOST: "<PUBLIC_URL>",
  AUTH_MODE: "token",
  DEV_USER_SUB: "",
  DEV_LOGIN_PROVIDER: "google",
  COGNITO_REGION: "<COGNITO_REGION>",
  COGNITO_USER_POOL_ID: "<COGNITO_USER_POOL_ID>",
  COGNITO_APP_CLIENT_ID: "<COGNITO_APP_CLIENT_ID>",
  COGNITO_DOMAIN: "<COGNITO_DOMAIN>",
  OAUTH_REDIRECT_URI: "<PUBLIC_URL>/auth/callback",
  COGNITO_IDP_KAKAO: "",
  COGNITO_IDP_GOOGLE: "Google",
  FIREBASE_API_KEY: "",
  FIREBASE_PROJECT_ID: "",
  FIREBASE_APP_ID: "",
  FIREBASE_MESSAGING_SENDER_ID: "",
  FIREBASE_VAPID_KEY: "",
  PRIVACY_POLICY_VERSION: "2026-12-15-2",
  GTM_ID: "", // 구글 태그 관리자 번호 (GTM-…). 비우면 분석을 켜지 않음
};
