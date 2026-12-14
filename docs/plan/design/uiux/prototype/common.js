/* ==========================================================================
   MealRoutine 프로토타입 - 공통 JavaScript
   - 빌드 도구 없음. file:// 경로에서 바로 동작. 바깥 인터넷 파일 0개
   - 불러오기: <script src="common.js" defer></script>  (화면 스크립트는 DOMContentLoaded 안에서 MP 사용)
   - 모든 공통 기능은 window.MP 하나에 모음. 공통 부품은 Web Components(app-*, mp-*)
   - 사용법: _공통사용법.md
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     1. 상수: 저장 키, 화면 파일, 탭, 그림, 통 상태
     ------------------------------------------------------------------------ */
  var KEYS = {
    version: 'mp.version',     // 샘플 데이터 판(버전)
    scenario: 'mp.scenario',   // 지금 깔린 샘플 장면 id
    today: 'mp.today',         // 프로토타입의 "오늘" (YYYY-MM-DD 고정 값)
    user: 'mp.user',           // 가입·알림 상태
    draft: 'mp.draft',         // 가입 전 둘러보기에서 고른 값 {먹을날, 통수}
    plan: 'mp.plan',           // 지금 판 (진행 중 또는 막 끝난 판)
    result: 'mp.result',       // 가장 최근에 마친 판 결과
    standard: 'mp.standard',   // 나만의 기준 {통수, 까닭, 메뉴짝}
    myMenus: 'mp.myMenus',     // 내 메뉴 이름 목록 (최대 20자)
    history: 'mp.history',     // [v1.1] 지난 판 목록
    firstStart: 'mp.firstStart', // 첫 판을 시작한 날 (YYYY-MM-DD). 달력은 이 날이 든 주부터 보임 (2026-12-09)
    pageData: 'mp.pageData',   // navigateTo로 넘긴 값
    formPrefix: 'mp.form.',    // saveFormData 저장 앞머리
    photoPrefix: 'mp.photo.',  // 먹음 사진 (선택). mp.photo.{판번호}.{통번호} = 작게 줄인 JPG 글자(dataURL). 기기 안에만 둠
    eatenDays: 'mp.eatenDays'  // [v1.1 미리 보기] 지난 판들의 "먹음 통이 있는 날" 모음 (새 판을 시작할 때 앞 판 것을 옮겨 둠, 2026-12-09)
  };
  var PHOTO_MAX = 320;          // 사진 긴 쪽 픽셀
  var PHOTO_QUALITY = 0.8;      // JPG 품질
  var SAMPLE_VERSION = '2'; // 2: 첫 판 시작일(mp.firstStart) 더함

  // uiux.md 2-3 화면 목록 그대로 (파일 이름 규칙: {2자리번호}-{한글화면명}.html)
  var SCREENS = {
    '01': { file: '01-첫화면.html', name: '첫 화면', release: 'v1.0' },
    '02': { file: '02-먹을날고르기.html', name: '먹을 날 고르기', release: 'v1.0' },
    '03': { file: '03-통수정하기.html', name: '통 수 정하기', release: 'v1.0' },
    '04': { file: '04-가입안내.html', name: '가입 안내', release: 'v1.0', sheet: true },
    '05': { file: '05-개인정보처리방침.html', name: '개인정보 처리방침', release: 'v1.0' },
    '06': { file: '06-레시피고르기.html', name: '레시피 고르기', release: '조건부' },
    '07': { file: '07-레시피보관방법.html', name: '레시피 보관 방법', release: '조건부' },
    '08': { file: '08-만든통기록.html', name: '만든 통 기록', release: 'v1.0' },
    '09': { file: '09-내메뉴이름적기.html', name: '내 메뉴 이름 적기', release: 'v1.0', sheet: true },
    '10': { file: '10-오늘.html', name: '오늘', release: 'v1.0', tab: 'today' },
    '11': { file: '11-못먹음고르기.html', name: '못 먹음 고르기', release: 'v1.0', sheet: true },
    '12': { file: '12-통더만들었나요.html', name: '통을 더 만들었나요', release: 'v1.0', sheet: true },
    '13': { file: '13-이번판.html', name: '이번 판', release: 'v1.0', tab: 'plan' },
    '14': { file: '14-보관안내다시보기.html', name: '보관 안내 다시 보기', release: 'v1.0' },
    '15': { file: '15-빈칸메우기.html', name: '빈칸 메우기', release: 'v1.0' },
    '16': { file: '16-까닭과양.html', name: '까닭과 양', release: 'v1.0' },
    '17': { file: '17-판결과.html', name: '판 결과', release: 'v1.0' },
    '18': { file: '18-다음판날짜.html', name: '다음 판 날짜', release: 'v1.0', sheet: true },
    '19': { file: '19-알림동의.html', name: '알림 동의', release: 'v1.0', sheet: true },
    '20': { file: '20-돌아보기.html', name: '돌아보기', release: 'v1.0', tab: 'review' },
    '21': { file: '21-내정보.html', name: '내 정보', release: 'v1.0', tab: 'me' },
    '22': { file: '22-탈퇴확인.html', name: '탈퇴 확인', release: 'v1.0' },
    '23': { file: '23-맛바꾸기.html', name: '맛 바꾸기', release: 'v1.1' },
    '24': { file: '24-반챌린지.html', name: '반 챌린지', release: 'v1.1' }
  };

  var TABS = [
    { id: 'today', label: '오늘', screen: '10', icon: 'sun' },
    { id: 'plan', label: '이번 판', screen: '13', icon: 'calendar' },
    { id: 'review', label: '돌아보기', screen: '20', icon: 'history' },
    { id: 'me', label: '내 정보', screen: '21', icon: 'user' }
  ];

  // 그림 자리 (uiux 10장). 모두 꾸밈 그림 → alt="" 로 넣음
  // 2026-12-14: AI 3D 그림 → 평면 단색 그림(flat_art.py가 만듦, 그림자 · 광택 없음)
  var IMAGES = {
    G1: 'images/flat/g1-first.svg',   // 01 첫 화면 (350 × 200)
    G2: 'images/flat/g2-rest.svg',    // 10 상태 C · 13 판 없음 (200 × 160)
    G3: 'images/flat/g3-empty.svg',   // 20 돌아보기 빈 화면 (200 × 160)
    G4: 'images/flat/g4-result.svg',  // 17 판 결과 (350 × 120)
    G5: 'images/flat/g5-class.svg'    // 24 반 챌린지 (350 × 160)
  };

  // 메뉴 작은 그림 M1 ~ M6 (uiux 10장, 2026-12-09). 레시피 목록 이름 그대로를 열쇠로 씀 (06 RECIPES 이름과 같음)
  // - 레시피에서 고른 메뉴(내메뉴 아님)에만 붙임. 내 메뉴는 이름이 같아도 그림 없이 첫 글자 (12장 31번)
  var MENU_IMAGES = {
    '제육볶음': 'images/flat/m-jeyuk.svg',               // M1
    '데리야끼 닭다리살': 'images/flat/m-teriyaki.svg',    // M2 (협찬 레시피, 그림에 상표 없음)
    '두부조림': 'images/flat/m-dubu.svg',                // M3
    '닭가슴살 브로콜리볶음': 'images/flat/m-broccoli.svg', // M4
    '감자조림': 'images/flat/m-gamja.svg',               // M5
    '양배추 달걀볶음': 'images/flat/m-cabbage.svg'        // M6
  };

  var STATUS = { NONE: '안 정함', EATEN: '먹음', MISSED: '못 먹음', SPOILED: '상해서 버림' };
  var STATUS_CLASS = { '안 정함': 'none', '먹음': 'eaten', '못 먹음': 'missed', '상해서 버림': 'spoiled' };
  var STATUS_ICON = { '안 정함': 'circleDashed', '먹음': 'check', '못 먹음': 'minus', '상해서 버림': 'squareSlash' };
  var REASONS = ['양이 많아 남음', '일정·약속', '먹어도 되는지 애매함', '질림', '상함이 보임', '기타'];
  var BOX_MIN = 1, BOX_MAX = 28, DAY_MAX = 14, NEXT_MIN = 1, NEXT_MAX = 60, NEXT_DEFAULT = 7, MENU_MAX = 20;

  /* ------------------------------------------------------------------------
     2. 아이콘 (Lucide 모양을 옮긴 선 아이콘, ISC 라이선스. 외부 파일 없이 글자로 넣음)
     ------------------------------------------------------------------------ */
  var ICON_PATHS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    squareSlash: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 15 15 9"/>',
    circleDashed: '<circle cx="12" cy="12" r="9" stroke-dasharray="3.2 3.2"/>',
    circle: '<circle cx="12" cy="12" r="9"/>',
    circleCheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    swap: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
    // 2026-12-09 더한 그림 아이콘 (style-guide 5장 표). 도시락 통만 같은 규칙(24칸, 선 2px, 끝 둥글게)으로 직접 그림
    refrigerator: '<path d="M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6Z"/><path d="M5 10h14"/><path d="M15 7v6"/>',
    calendarCheck: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>',
    utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    lunchbox: '<rect width="20" height="14" x="2" y="6" rx="2"/><path d="M2 10h20"/><path d="M12 10v10"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    calendarPlus: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M10 16h4"/><path d="M12 14v4"/>',
    calendarClock: '<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h5"/><path d="M17.5 17.5 16 16.3V14"/><circle cx="16" cy="16" r="6"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    fileText: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    userX: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5"/><path d="m22 8-5 5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'
  };
  function icon(name, cls) {
    var p = ICON_PATHS[name] || '';
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + p + '</svg>';
  }

  /* ------------------------------------------------------------------------
     3. localStorage 저장·읽기 (막히면 메모리로 대신함)
     ------------------------------------------------------------------------ */
  var memory = {};
  var canStore = (function () {
    try { var k = 'mp.__t'; window.localStorage.setItem(k, '1'); window.localStorage.removeItem(k); return true; }
    catch (e) { return false; }
  })();
  var store = {
    get: function (key, fallback) {
      var raw = canStore ? window.localStorage.getItem(key) : memory[key];
      if (raw === null || raw === undefined) return fallback === undefined ? null : fallback;
      try { return JSON.parse(raw); } catch (e) { return raw; }
    },
    set: function (key, value) {
      var raw = JSON.stringify(value);
      if (canStore) window.localStorage.setItem(key, raw); else memory[key] = raw;
      return value;
    },
    remove: function (key) { if (canStore) window.localStorage.removeItem(key); else delete memory[key]; }
  };
  function clone(v) { return v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)); }

  /* ------------------------------------------------------------------------
     4. 날짜 도구 (모두 "YYYY-MM-DD" 글자로 주고받음)
     ------------------------------------------------------------------------ */
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  function parseDate(iso) { var p = String(iso).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function toISO(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(iso, n) { var d = parseDate(iso); d.setDate(d.getDate() + n); return toISO(d); }
  function diffDays(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
  function weekday(iso) { return WEEK[parseDate(iso).getDay()]; }
  // "12월 12일 (토)" / weekday:false → "12월 12일"
  function formatDate(iso, opts) {
    var d = parseDate(iso);
    var s = (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
    return (opts && opts.weekday === false) ? s : s + ' (' + WEEK[d.getDay()] + ')';
  }
  function formatShort(iso) { var d = parseDate(iso); return (d.getMonth() + 1) + '/' + d.getDate(); }
  function rangeText(days) {
    if (!days || !days.length) return '';
    var s = days.slice().sort();
    return formatDate(s[0], { weekday: false }) + ' ~ ' + formatDate(s[s.length - 1], { weekday: false });
  }
  function today() { return store.get(KEYS.today) || toISO(new Date()); }
  function setToday(iso) { store.set(KEYS.today, iso); }

  /* ------------------------------------------------------------------------
     5. 샘플 데이터 (모든 화면이 같은 이야기: 첫 판 12월 9일 ~ 12월 13일, 5통)
     - 장면(scenario)마다 오늘 날짜와 판 상태가 다름. URL ?scenario=active 처럼 바꿀 수 있음
     ------------------------------------------------------------------------ */
  var PLAN_DAYS = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
  function box(번호, 메뉴, 상태, 체크한날, extra) {
    var b = { 번호: 번호, 메뉴: 메뉴, 내메뉴: false, 상태: 상태, 체크한날: 체크한날 || null, 까닭: null, 보내기대기: false };
    if (extra) Object.keys(extra).forEach(function (k) { b[k] = extra[k]; });
    return b;
  }
  function basePlan() {
    return {
      판번호: 1,
      먹을날: PLAN_DAYS.slice(),
      안내통수: 5, 안내규칙: 1,
      통수: 5,
      통기록: true,
      상태: '진행 중',            // '진행 중' | '돌아보기 전' | '끝남'
      양: null,                   // '딱 맞음' | '모자랐음' | null
      까닭건너뜀: false,
      통들: [
        box(1, '제육볶음', '먹음', '2026-12-09'),
        box(2, '제육볶음', '먹음', '2026-12-10'),
        box(3, '엄마표 제육', '먹음', '2026-12-11', { 내메뉴: true }),
        box(4, '제육볶음', '안 정함'),
        box(5, null, '안 정함')
      ],
      이력: []
    };
  }
  var JOINED_USER = { 가입: true, 로그인회사: '카카오', 만14세: true, 알림동의: null, 예정일알림: false, 저녁알림: false };

  var SCENARIOS = {
    first: {
      name: '첫 방문 (가입 전, 판 없음)', today: '2026-12-08',
      build: function () { return { user: { 가입: false }, plan: null, result: null, standard: null, myMenus: [], draft: null, history: [] }; }
    },
    'before-record': {
      name: '판 시작, 통 기록 전 (10 상태 B)', today: '2026-12-09',
      build: function () {
        var p = basePlan(); p.통기록 = false; p.통들 = [];
        return { user: clone(JOINED_USER), plan: p, result: null, standard: null, myMenus: [], draft: null, history: [] };
      }
    },
    active: {
      name: '판 진행 중, 5통 중 3통 먹음 (기본)', today: '2026-12-12',
      build: function () {
        return { user: clone(JOINED_USER), plan: basePlan(), result: null, standard: null, myMenus: ['엄마표 제육'], draft: null, history: [] };
      }
    },
    offline: {
      name: '진행 중 + 아직 보내지 못한 체크 1개 (10 상태 D)', today: '2026-12-12',
      build: function () {
        var p = basePlan(); p.통들[2].보내기대기 = true;
        return { user: clone(JOINED_USER), plan: p, result: null, standard: null, myMenus: ['엄마표 제육'], draft: null, history: [] };
      }
    },
    'all-checked': {
      name: '5통 모두 체크했는데 아직 판 기간 (12 통 더 만들었나요)', today: '2026-12-13',
      build: function () {
        var p = basePlan();
        p.통들[3].상태 = '먹음'; p.통들[3].체크한날 = '2026-12-12';
        p.통들[4].상태 = '먹음'; p.통들[4].체크한날 = '2026-12-13';
        return { user: clone(JOINED_USER), plan: p, result: null, standard: null, myMenus: ['엄마표 제육'], draft: null, history: [] };
      }
    },
    ended: {
      name: '판 끝, 빈칸 2개 (15 → 16 → 17)', today: '2026-12-14',
      build: function () {
        var p = basePlan(); p.상태 = '돌아보기 전';
        return { user: clone(JOINED_USER), plan: p, result: null, standard: null, myMenus: ['엄마표 제육'], draft: null, history: [] };
      }
    },
    rest: {
      name: '판 결과 확인 뒤 다음 판 전 (10 상태 C, 20 돌아보기)', today: '2026-12-14',
      build: function () {
        var p = basePlan();
        p.통들[3].상태 = '먹음'; p.통들[3].체크한날 = '2026-12-12';
        p.통들[4].상태 = '못 먹음'; p.통들[4].체크한날 = '2026-12-13'; p.통들[4].까닭 = '양이 많아 남음';
        p.상태 = '끝남';
        var r = computeResult(p);
        var u = clone(JOINED_USER); u.알림동의 = true; u.예정일알림 = true;
        return { user: u, plan: p, result: r, standard: r.기준, myMenus: ['엄마표 제육'], draft: null, history: [summaryOf(r)] };
      }
    },
    // 03 안내 규칙 3 · 4 · 5를 보기 위한 장면 (같은 첫 판 12월 9일 ~ 13일 5통, 판 끝 답만 다름)
    'rest-short': {
      name: '판 결과 확인 뒤, 5통 모두 먹고 양이 모자랐음 (03 규칙 3)', today: '2026-12-14',
      build: function () {
        var p = basePlan();
        p.통들[3].상태 = '먹음'; p.통들[3].체크한날 = '2026-12-12';
        p.통들[4].상태 = '먹음'; p.통들[4].체크한날 = '2026-12-13';
        p.양 = '모자랐음'; p.상태 = '끝남';
        var r = computeResult(p);
        return { user: clone(JOINED_USER), plan: p, result: r, standard: r.기준, myMenus: ['엄마표 제육'], draft: null, history: [summaryOf(r)] };
      }
    },
    'rest-skipped': {
      name: '판 결과 확인 뒤, 까닭을 모두 넘어감 (03 규칙 5)', today: '2026-12-14',
      build: function () {
        var p = basePlan();
        p.통들[3].상태 = '먹음'; p.통들[3].체크한날 = '2026-12-12';
        p.통들[4].상태 = '못 먹음'; p.통들[4].체크한날 = '2026-12-13';
        p.까닭건너뜀 = true; p.상태 = '끝남';
        var r = computeResult(p);
        return { user: clone(JOINED_USER), plan: p, result: r, standard: r.기준, myMenus: ['엄마표 제육'], draft: null, history: [summaryOf(r)] };
      }
    },
    'rest-fail': {
      name: '지난 판은 있으나 결과를 불러오지 못함 (03 규칙 4)', today: '2026-12-14',
      build: function () {
        var p = basePlan();
        p.통들[3].상태 = '먹음'; p.통들[3].체크한날 = '2026-12-12';
        p.통들[4].상태 = '못 먹음'; p.통들[4].체크한날 = '2026-12-13'; p.통들[4].까닭 = '양이 많아 남음';
        p.상태 = '끝남';
        var r = computeResult(p);
        // 지난 판 목록에는 남아 있지만 결과·기준은 읽지 못한 상태
        return { user: clone(JOINED_USER), plan: null, result: null, standard: null, myMenus: ['엄마표 제육'], draft: null, history: [summaryOf(r)] };
      }
    }
  };
  var DEFAULT_SCENARIO = 'active';

  function resetSample(id) {
    var key = SCENARIOS[id] ? id : DEFAULT_SCENARIO;
    var s = SCENARIOS[key];
    // mp. 로 시작하는 키 모두 지우고 오늘 날짜부터 깐 뒤 장면을 만듦 (computeResult가 오늘·기준을 읽음)
    if (canStore) {
      Object.keys(window.localStorage).forEach(function (k) { if (k.indexOf('mp.') === 0) window.localStorage.removeItem(k); });
    } else { memory = {}; }
    store.set(KEYS.today, s.today);
    var d = s.build();
    store.set(KEYS.version, SAMPLE_VERSION);
    store.set(KEYS.scenario, key);
    store.set(KEYS.user, d.user);
    store.set(KEYS.plan, d.plan);
    store.set(KEYS.result, d.result);
    store.set(KEYS.standard, d.standard);
    store.set(KEYS.myMenus, d.myMenus);
    store.set(KEYS.draft, d.draft);
    store.set(KEYS.history, d.history);
    // 첫 판 시작일: 가입 전(first)은 아직 없음, 그 밖의 장면은 첫 판 첫날 12월 9일
    store.set(KEYS.firstStart, d.firstStart !== undefined ? d.firstStart : (key === 'first' ? null : PLAN_DAYS[0]));
    return key;
  }
  function ensureSample() {
    var q = new URLSearchParams(window.location.search).get('scenario');
    if (q && SCENARIOS[q]) { resetSample(q); return; }
    if (store.get(KEYS.version) !== SAMPLE_VERSION) resetSample(DEFAULT_SCENARIO);
  }

  /* ------------------------------------------------------------------------
     6. 데이터 읽기·쓰기와 셈 (화면끼리 같은 숫자를 쓰도록 여기서만 셈)
     ------------------------------------------------------------------------ */
  function emit(name, detail) { document.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); }

  function getUser() { return store.get(KEYS.user, { 가입: false }); }
  function saveUser(u) { store.set(KEYS.user, u); emit('mp:user-change', u); return u; }
  function getPlan() { return store.get(KEYS.plan); }
  function savePlan(p) { store.set(KEYS.plan, p); emit('mp:plan-change', { plan: p }); return p; }
  function getResult() { return store.get(KEYS.result); }
  function getStandard() { return store.get(KEYS.standard); }
  function getDraft() { return store.get(KEYS.draft); }
  function saveDraft(d) { return store.set(KEYS.draft, d); }
  function getMyMenus() { return store.get(KEYS.myMenus, []); }
  function getHistory() { return store.get(KEYS.history, []); }

  // 내 메뉴 이름 저장. 돌려줌: {ok, error}
  function addMyMenu(name) {
    var n = String(name || '').trim();
    if (!n) return { ok: false, error: '메뉴 이름을 한 글자 이상 적어 주세요' };
    if (n.length > MENU_MAX) return { ok: false, error: MENU_MAX + '자까지 적을 수 있어요' };
    var list = getMyMenus();
    if (list.indexOf(n) < 0) list.push(n);
    store.set(KEYS.myMenus, list);
    return { ok: true, name: n };
  }

  // 판 숫자 모음. 완료율 = 먹은 통 ÷ 만든 통, 소수 첫째 자리에서 반올림 (NFR-C4). 만든 통 0이면 null
  function stats(plan) {
    plan = plan || getPlan();
    var s = { 통수: 0, 먹음: 0, 못먹음: 0, 버림: 0, 안정함: 0, 남은통: 0, 완료율: null, 체크한통: 0 };
    if (!plan || !plan.통기록) return s;
    s.통수 = plan.통들.length;
    plan.통들.forEach(function (b) {
      if (b.상태 === STATUS.EATEN) s.먹음++;
      else if (b.상태 === STATUS.MISSED) s.못먹음++;
      else if (b.상태 === STATUS.SPOILED) s.버림++;
      else s.안정함++;
    });
    s.남은통 = s.안정함;
    s.체크한통 = s.통수 - s.안정함;
    s.완료율 = s.통수 ? Math.round((s.먹음 / s.통수) * 100) : null;
    return s;
  }
  function states(plan) { plan = plan || getPlan(); return plan && plan.통기록 ? plan.통들.map(function (b) { return b.상태; }) : []; }
  // 오늘의 통: 번호가 가장 작은 "안 정함" 통 (NFR-P3)
  function todayBox(plan) {
    plan = plan || getPlan();
    if (!plan || !plan.통기록) return null;
    for (var i = 0; i < plan.통들.length; i++) if (plan.통들[i].상태 === STATUS.NONE) return plan.통들[i];
    return null;
  }
  function menuName(b) { return (b && b.메뉴) || '메뉴 안 붙임'; }
  function isAllChecked(plan) { var s = stats(plan); return s.통수 > 0 && s.안정함 === 0; }
  function pendingCount(plan) {
    plan = plan || getPlan();
    return plan && plan.통기록 ? plan.통들.filter(function (b) { return b.보내기대기; }).length : 0;
  }
  // 판 단계: 'none' 판 없음 | 'before-record' 통 기록 전 | 'active' 진행 중 | 'review' 판 끝 돌아보기 전 | 'done' 끝남
  function planPhase(plan) {
    plan = plan === undefined ? getPlan() : plan;
    if (!plan) return 'none';
    if (plan.상태 === '끝남') return 'done';
    if (plan.상태 === '돌아보기 전') return 'review';
    if (!plan.통기록) return 'before-record';
    return 'active';
  }
  // 앱을 열 때 첫 화면 (uiux 2-2)
  function entryScreen() {
    if (!getUser().가입) return '01';
    var ph = planPhase();
    if (ph === 'review') return stats().안정함 > 0 ? '15' : '16';
    return '10';
  }

  // 통 상태 남기기. 돌려줌: {ok, undo(되돌리기 표), error}
  function checkBox(번호, 상태, opts) {
    var plan = getPlan();
    if (!plan || !plan.통기록) return { ok: false, error: 'no-boxes' };
    if (plan.상태 === '끝남') return { ok: false, error: 'plan-ended' };
    var b = plan.통들.filter(function (x) { return x.번호 === 번호; })[0];
    if (!b) return { ok: false, error: 'no-box' };
    var prev = clone(b);
    b.상태 = 상태;
    b.체크한날 = 상태 === STATUS.NONE ? null : (opts && opts.date) || today();
    if (opts && opts.까닭 !== undefined) b.까닭 = opts.까닭;
    if (opts && opts.offline) b.보내기대기 = true;
    plan.이력.push({ 번호: 번호, 전: prev.상태, 후: 상태, 때: new Date().toISOString() });
    store.set(KEYS.plan, plan);
    emit('mp:plan-change', { plan: plan, 번호: 번호, 상태: 상태, 전: prev.상태 });
    return { ok: true, undo: { 번호: 번호, prev: prev }, box: clone(b) };
  }
  // 오늘의 통을 먹음으로. 모든 통이 이미 체크됐으면 error 'all-checked' → 12 아래 창
  function eatToday(opts) {
    var b = todayBox();
    if (!b) return { ok: false, error: isAllChecked() ? 'all-checked' : 'no-boxes' };
    return checkBox(b.번호, STATUS.EATEN, opts);
  }
  function undoCheck(token) {
    if (!token) return false;
    var plan = getPlan();
    var i = plan.통들.findIndex(function (x) { return x.번호 === token.번호; });
    if (i < 0) return false;
    var cur = plan.통들[i].상태;
    plan.통들[i] = token.prev;
    plan.이력.push({ 번호: token.번호, 전: cur, 후: token.prev.상태, 때: new Date().toISOString(), 되돌림: true });
    store.set(KEYS.plan, plan);
    emit('mp:plan-change', { plan: plan, 번호: token.번호, 상태: token.prev.상태, 전: cur, undo: true });
    return true;
  }
  // 만든 통 수 기록·고치기. 체크한 통 수보다 적게 못 줄임 (UFR-PREP-160)
  function validateBoxCount(n) {
    var v = Number(n);
    if (!Number.isInteger(v) || v < BOX_MIN || v > BOX_MAX) return BOX_MIN + '통부터 ' + BOX_MAX + '통까지 넣을 수 있어요';
    var s = stats();
    if (s.체크한통 > v) return '이미 체크한 ' + s.체크한통 + '통보다 적게는 못 줄여요';
    return null;
  }
  function setBoxCount(n) {
    var err = validateBoxCount(n);
    if (err) return { ok: false, error: err };
    var plan = getPlan();
    var list = plan.통기록 ? plan.통들 : [];
    if (n > list.length) {
      for (var i = list.length + 1; i <= n; i++) list.push(box(i, null, STATUS.NONE));
    } else {
      // 뒤쪽 "안 정함" 통부터 빼고 번호를 다시 매김
      while (list.length > n) {
        var idx = -1;
        for (var j = list.length - 1; j >= 0; j--) if (list[j].상태 === STATUS.NONE) { idx = j; break; }
        list.splice(idx, 1);
      }
      list.forEach(function (b, k) { b.번호 = k + 1; });
    }
    plan.통들 = list; plan.통수 = n; plan.통기록 = true;
    savePlan(plan);
    return { ok: true, plan: plan };
  }
  // 통마다 메뉴 붙이기. 번호들: [1,2,3]
  function assignMenu(번호들, 메뉴, 내메뉴) {
    var plan = getPlan();
    plan.통들.forEach(function (b) { if (번호들.indexOf(b.번호) >= 0) { b.메뉴 = 메뉴 || null; b.내메뉴 = !!내메뉴; } });
    savePlan(plan);
    return plan;
  }

  // 먹을 날 고르기 검사 (02)
  function validateDays(days) {
    if (!days || !days.length) return '먹을 날을 하루 이상 골라 주세요';
    if (days.length > DAY_MAX) return '먹을 날은 최대 ' + DAY_MAX + '일이에요';
    return null;
  }
  function defaultDays() { var t = today(), out = []; for (var i = 1; i <= 7; i++) out.push(addDays(t, i)); return out; }

  // 통 수 안내 (03, UFR-PREP-070 · 075 · 340). 규칙 1 · 2 · 3 · 4 · 5. 가정: 프로토타입 단순 규칙
  function guideCount(dayCount) {
    var r = getResult(), st = getStandard();
    var clamp = function (v) { return Math.max(BOX_MIN, Math.min(BOX_MAX, v)); };
    if (!r || !st) {
      // 지난 판 기록은 있는데 결과를 읽지 못하면 규칙 4, 정말 첫 판이면 규칙 1
      if (getHistory().length) return { 통수: clamp(dayCount), 규칙: 4, 문구: '지난 판 결과를 불러오지 못해 고른 날 수만큼 안내해요.' };
      return { 통수: clamp(dayCount), 규칙: 1, 문구: '첫 판이라 고른 날 수만큼 안내해요.' };
    }
    if (r.모두건너뜀) return { 통수: clamp(st.통수), 규칙: 5, 문구: '지난 기준 ' + st.통수 + '통을 그대로 안내해요.' };
    if (r.양 === '모자랐음') return { 통수: clamp(st.통수 + 1), 규칙: 3, 문구: '지난번 양이 모자랐다고 했어요. 이번엔 ' + clamp(st.통수 + 1) + '통 어때요?' };
    return { 통수: clamp(st.통수), 규칙: 2, 문구: '지난번 ' + r.먹음 + '통 먹었어요. 이번엔 ' + clamp(st.통수) + '통 어때요?' };
  }

  // 판 시작 (03 → 08). 진행 중인 판이 있으면 error
  function startPlan(먹을날, 통수, guide) {
    var ph = planPhase();
    if (ph === 'active' || ph === 'before-record') return { ok: false, error: '진행 중인 판이 있어요' };
    var r = getResult();
    var plan = {
      판번호: (r ? r.판번호 : getHistory().reduce(function (m, h) { return Math.max(m, h.판번호 || 0); }, 0)) + 1, 먹을날: 먹을날.slice().sort(),
      안내통수: guide ? guide.통수 : 통수, 안내규칙: guide ? guide.규칙 : 1,
      통수: 통수, 통기록: false, 상태: '진행 중', 양: null, 까닭건너뜀: false, 통들: [], 이력: []
    };
    saveDraft(null);
    archiveEatenDays(getPlan()); // [v1.1 미리 보기] 이어 간 날 수: 앞 판의 먹은 날을 모아 둠 (새 판이 덮어쓰기 전에)
    savePlan(plan);
    // 첫 판이면 시작한 날을 남김 (먹을 날이 오늘보다 앞일 수는 없으므로 오늘)
    if (!store.get(KEYS.firstStart)) store.set(KEYS.firstStart, today());
    return { ok: true, plan: plan };
  }
  // 판 끝 돌아보기로 넘김 (모든 통 체크 또는 마지막 먹을 날 다음 날)
  function markReview() { var p = getPlan(); if (p) { p.상태 = '돌아보기 전'; savePlan(p); } return p; }

  // 판 결과와 나만의 기준 셈 (17). 가정: 다음 판 통 수 = 만든 통 − "양이 많아 남음" 통 (최소 1)
  function computeResult(plan) {
    plan = plan || getPlan();
    var s = stats(plan);
    var notEaten = plan.통들.filter(function (b) { return b.상태 === STATUS.MISSED || b.상태 === STATUS.SPOILED; });
    var tooMuch = plan.통들.filter(function (b) { return b.까닭 === '양이 많아 남음'; }).length;
    var allSkipped = plan.까닭건너뜀 && notEaten.length > 0 && notEaten.every(function (b) { return !b.까닭; });
    var prev = getStandard && store.get(KEYS.standard);
    var next, why;
    if (allSkipped) {
      next = prev ? prev.통수 : s.통수;
      why = '까닭을 남기지 않아 지난 기준 ' + next + '통을 그대로 둬요';
    } else if (tooMuch > 0) {
      next = Math.max(BOX_MIN, s.통수 - tooMuch);
      why = '양이 많아 남은 통 ' + tooMuch + '개 → ' + next + '통';
    } else {
      next = s.통수;
      // 못 먹은 통 없이 빈칸(안 정함)만 남은 판은 "모두 먹어서"라고 하지 않음
      why = notEaten.length ? '남은 까닭이 양 때문은 아니라 ' + next + '통 그대로'
        : s.안정함 > 0 ? '정하지 않은 통 ' + s.안정함 + '개가 있어 ' + next + '통 그대로'
        : '모두 먹어서 ' + next + '통 그대로';
    }
    var hasChoring = plan.통들.some(function (b) { return b.까닭 === '질림'; });
    // 가정: 다음 판 날짜는 마지막 먹을 날에서 일수만큼 뒤 (12월 13일 + 7일 = 12월 20일)
    var base = plan.먹을날[plan.먹을날.length - 1];
    return {
      판번호: plan.판번호, 먹을날: plan.먹을날.slice(), 통수: s.통수,
      먹음: s.먹음, 못먹음: s.못먹음, 버림: s.버림, 안정함: s.안정함, 완료율: s.완료율,
      통기록없음: !plan.통기록, 양: plan.양, 모두건너뜀: allSkipped,
      메뉴: (plan.통들.filter(function (b) { return b.메뉴; })[0] || {}).메뉴 || null,
      메뉴들: plan.통들.filter(function (b) { return b.메뉴; }).map(function (b) { return { 메뉴: b.메뉴, 내메뉴: !!b.내메뉴 }; }),
      통상태: states(plan),
      기준: { 통수: next, 까닭: why, 첫판: !prev, 메뉴짝: hasChoring ? '두 가지로 나누기' : null },
      다음판: { 일수: NEXT_DEFAULT, 예정일: addDays(base, NEXT_DEFAULT) }
    };
  }
  function summaryOf(r) {
    return { 판번호: r.판번호, 시작일: r.먹을날[0], 메뉴: r.메뉴, 통수: r.통수, 먹음: r.먹음, 완주: r.통수 > 0 && r.안정함 === 0 && r.먹음 === r.통수 };
  }
  // 판 끝 확정: 결과·기준·지난 판 목록 저장, 판 상태 "끝남"
  function finishPlan() {
    var plan = getPlan();
    var r = computeResult(plan);
    store.set(KEYS.result, r);
    store.set(KEYS.standard, r.기준);
    var h = getHistory().filter(function (x) { return x.판번호 !== r.판번호; });
    h.unshift(summaryOf(r));
    store.set(KEYS.history, h);
    plan.상태 = '끝남';
    savePlan(plan);
    return r;
  }
  // 다음 판까지 일수 (18). 1 ~ 60일
  function setNextDays(n) {
    var v = Number(n);
    if (!Number.isInteger(v) || v < NEXT_MIN || v > NEXT_MAX) return { ok: false, error: NEXT_MIN + '일부터 ' + NEXT_MAX + '일 사이로 정해 주세요' };
    var r = getResult();
    var base = r.먹을날[r.먹을날.length - 1];
    r.다음판 = { 일수: v, 예정일: addDays(base, v) };
    store.set(KEYS.result, r);
    return { ok: true, 다음판: r.다음판 };
  }
  /* ------------------------------------------------------------------------
     6-1. 판 끝 돌아보기로 가는 길 (2026-12-09 사용자 팀 피드백: 마지막 통 뒤 새 판으로 이어지게)
     - 마지막 통을 남기면 저절로 넘어가지 않고 10 오늘에 "다 먹었어요" 상태 + "판 돌아보기" 단추
     - 판 기간이 끝났는데 남은 통이 있어도 같은 길 (15 빈칸 메우기부터)
     ------------------------------------------------------------------------ */
  // 돌릴 수 있으면 {kind, 통수, 먹음, 빈칸, 제목, 설명}, 아니면 null
  function reviewReady(plan) {
    plan = plan || getPlan();
    var ph = planPhase(plan);
    if (ph !== 'review' && ph !== 'active') return null;
    var s = stats(plan);
    var lastDay = plan.먹을날 && plan.먹을날.length ? plan.먹을날[plan.먹을날.length - 1] : null;
    var periodOver = !!lastDay && diffDays(lastDay, today()) > 0;
    var all = isAllChecked(plan);
    if (ph === 'active' && !all && !periodOver) return null;
    var kind = all ? (s.먹음 === s.통수 ? 'all-eaten' : 'all-checked') : 'period-over';
    var title = kind === 'all-eaten' ? '이번 판 다 먹었어요' : kind === 'all-checked' ? '이번 판 통을 다 정했어요' : '이번 판 기간이 끝났어요';
    var desc = kind === 'period-over' && s.안정함 > 0
      ? '체크 안 된 통 ' + s.안정함 + '개는 돌아보기에서 정해요.'
      : '돌아보면 다음 판에 몇 통 만들지 알려 드려요.';
    return { kind: kind, 통수: s.통수, 먹음: s.먹음, 빈칸: s.안정함, 제목: title, 설명: desc, 기간안: ph === 'active' && !periodOver };
  }
  // "판 돌아보기" 단추: 판을 돌아보기 전으로 넘기고 빈칸이 있으면 15, 없으면 16
  function startReview() {
    if (planPhase() === 'active') markReview();
    if (planPhase() !== 'review') return false;
    if (stats().안정함 > 0) navigateTo('15');
    else navigateTo('16', { from: '10' });
    return true;
  }

  /* ------------------------------------------------------------------------
     6-2. 먹음 사진 (선택). 먹음은 사진 없이 끝남. 사진은 기기 안(localStorage)에만 두고 바깥으로 보내지 않음
     ------------------------------------------------------------------------ */
  function photoKey(no, planNo) {
    if (planNo === undefined) { var p = getPlan(); planNo = p ? p.판번호 : 0; }
    return KEYS.photoPrefix + planNo + '.' + no;
  }
  function getPhoto(no, planNo) {
    var v = store.get(photoKey(no, planNo));
    return typeof v === 'string' && v.indexOf('data:image/') === 0 ? v : null;
  }
  function removePhoto(no, planNo) { store.remove(photoKey(no, planNo)); emit('mp:photo-change', { 번호: no }); }
  // 사진 파일 → 긴 쪽 320px JPG로 줄여 저장. 돌려줌: Promise {ok, error}
  function savePhotoFile(no, file) {
    return new Promise(function (resolve) {
      if (!file || !/^image\//.test(file.type || '')) { resolve({ ok: false, error: '사진 파일만 넣을 수 있어요' }); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, PHOTO_MAX / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var data = c.toDataURL('image/jpeg', PHOTO_QUALITY);
        try {
          if (!canStore) throw new Error('no-storage');
          window.localStorage.setItem(photoKey(no), JSON.stringify(data));
        } catch (e) {
          // 용량이 넘쳐도 먹음 기록은 그대로 (사진만 못 남김)
          resolve({ ok: false, error: '사진을 저장하지 못했어요' }); return;
        }
        emit('mp:photo-change', { 번호: no });
        resolve({ ok: true, data: data });
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve({ ok: false, error: '사진을 열지 못했어요' }); };
      img.src = url;
    });
  }
  // 휴대폰 사진 고르기·찍기 창을 열고 고르면 저장. done({ok, error}) / 고르지 않으면 부르지 않음
  function pickPhoto(no, done) {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true;
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      input.remove();
      if (!f) return;
      savePhotoFile(no, f).then(function (r) { if (done) done(r); });
    });
    document.body.appendChild(input);
    input.click();
  }

  // 화면 읽기용 한 줄: "5통 중 3통 먹음, 60퍼센트, 남은 통 2개"
  function speakStats(s) {
    s = s || stats();
    var t = s.통수 + '통 중 ' + s.먹음 + '통 먹음';
    if (s.완료율 !== null) t += ', ' + s.완료율 + '퍼센트';
    if (s.남은통) t += ', 남은 통 ' + s.남은통 + '개';
    return t;
  }

  /* ------------------------------------------------------------------------
     6-3. 화면 전체 개선 셈 (2026-12-09): 메뉴 그림 · 이어 간 날 수 · 다음 통
     ------------------------------------------------------------------------ */
  function firstChar(s) { var a = Array.from(String(s || '').trim()); return a.length ? a[0] : ''; }
  // 메뉴 그림 모습: image(레시피 그림) | mine(내 메뉴 · 그림 없는 이름 → 첫 글자) | none(메뉴 안 붙임 → 도시락 통)
  function menuThumbKind(menu, mine) {
    if (!menu) return { kind: 'none', ch: '' };
    if (!mine && MENU_IMAGES[menu]) return { kind: 'image', src: MENU_IMAGES[menu], ch: firstChar(menu) };
    return { kind: 'mine', ch: firstChar(menu) };
  }
  function menuImage(menu, mine) { var k = menuThumbKind(menu, mine); return k.kind === 'image' ? k.src : null; }
  // HTML 글자로 만듦 (innerHTML로 줄을 그리는 화면용). 꾸밈 그림이라 화면 읽기는 건너뜀 (uiux 7-1)
  function menuThumbHTML(menu, mine, size) {
    var sz = Number(size) === 40 ? 40 : 64;
    var k = menuThumbKind(menu, mine);
    var inner = k.kind === 'image'
      ? '<img src="' + esc(k.src) + '" alt="" width="' + sz + '" height="' + sz + '" decoding="async">'
      : k.kind === 'mine' ? '<span>' + esc(k.ch) + '</span>' : icon('lunchbox');
    return '<span class="menu-thumb is-' + sz + ' menu-thumb--' + k.kind + '" data-ch="' + esc(k.ch) + '" aria-hidden="true">' + inner + '</span>';
  }
  // 그림 파일을 못 불러오면 내 메뉴 모습(첫 글자)으로 바꿈. 빈 네모 · 깨진 그림 표시 없음 (uiux 10장)
  function onThumbError(e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.parentNode || !img.parentNode.classList || !img.parentNode.classList.contains('menu-thumb')) return;
    var box = img.parentNode;
    box.classList.remove('menu-thumb--image'); box.classList.add('menu-thumb--mine');
    box.innerHTML = '<span>' + esc(box.getAttribute('data-ch') || '') + '</span>';
  }

  // 이어 간 날 수 [v1.1 미리 보기]: "먹음" 통이 하나라도 있는 날을 모든 판에 걸쳐 셈. 0으로 돌리지 않음, 연속은 보지 않음
  // (가정, ES 05 · uiux 4-10). 지난 판 날은 mp.eatenDays, 지금 판 날은 통 기록에서 셈
  function eatenDayList() {
    var set = {};
    (store.get(KEYS.eatenDays, []) || []).forEach(function (d) { set[d] = 1; });
    var p = getPlan();
    if (p && p.통기록) p.통들.forEach(function (b) { if (b.상태 === STATUS.EATEN && b.체크한날) set[b.체크한날] = 1; });
    return Object.keys(set).sort();
  }
  function archiveEatenDays(oldPlan) {
    if (!oldPlan || !oldPlan.통기록) return;
    var arch = store.get(KEYS.eatenDays, []) || [];
    oldPlan.통들.forEach(function (b) { if (b.상태 === STATUS.EATEN && b.체크한날 && arch.indexOf(b.체크한날) < 0) arch.push(b.체크한날); });
    store.set(KEYS.eatenDays, arch);
  }
  // {일수, 판째}. 판째 = 지금 판 번호 (판이 없으면 지난 판 중 가장 큰 번호)
  function streakInfo() {
    var p = getPlan();
    var n = p ? p.판번호 : getHistory().reduce(function (m, h) { return Math.max(m, h.판번호 || 0); }, 0);
    return { 일수: eatenDayList().length, 판째: n || 0 };
  }
  // 다음 통: 오늘의 통 다음 "안 정함" 통. {today, next} (next가 null이면 오늘의 통이 이번 판 마지막 통)
  function nextBox(plan) {
    plan = plan || getPlan();
    var tb = todayBox(plan);
    if (!tb) return { today: null, next: null };
    var nx = plan.통들.filter(function (b) { return b.상태 === STATUS.NONE && b.번호 > tb.번호; })[0] || null;
    return { today: clone(tb), next: clone(nx) };
  }
  // 카드 나타남을 스크립트로 붙일 때 (HTML은 data-appear 속성만 붙이면 됨). 0.8초 뒤 속성을 뗌
  function appear(el) {
    el = typeof el === 'string' ? document.getElementById(el) : el;
    if (!el || reducedMotion()) return;
    el.setAttribute('data-appear', '');
    setTimeout(function () { el.removeAttribute('data-appear'); }, 800);
  }
  // 먹음 체크 톡: 버튼에 .is-tok 을 붙였다 뗌 (250ms)
  function tok(el) {
    if (!el || reducedMotion()) return;
    el.classList.remove('is-tok'); void el.offsetWidth; el.classList.add('is-tok');
    setTimeout(function () { el.classList.remove('is-tok'); }, 300);
  }

  /* ------------------------------------------------------------------------
     7. 화면 이동과 데이터 넘기기
     ------------------------------------------------------------------------ */
  // '10' · '10-오늘.html' · '07?r=jeyuk' · '07-레시피보관방법.html?r=jeyuk' 모두 받음. ? · # 뒤는 그대로 붙여 둠
  function fileOf(target) {
    var t = String(target);
    var cut = t.search(/[?#]/);
    var base = cut < 0 ? t : t.slice(0, cut), tail = cut < 0 ? '' : t.slice(cut);
    if (SCREENS[base]) return SCREENS[base].file + tail;
    if (/\.html$/.test(base)) return base + tail;
    var two = base.slice(0, 2);
    return (SCREENS[two] ? SCREENS[two].file : base) + tail;
  }
  // navigateTo('10', {from:'08'}) 또는 navigateTo('10-오늘.html'). opts.dir: 'forward' | 'back' | 'fade'
  function navigateTo(target, data, opts) {
    if (data !== undefined && data !== null) store.set(KEYS.pageData, data);
    try { window.sessionStorage.setItem('mp.navDir', (opts && opts.dir) || 'forward'); } catch (e) { /* 무시 */ }
    window.location.href = fileOf(target);
  }
  function goBack(fallback) {
    try { window.sessionStorage.setItem('mp.navDir', 'back'); } catch (e) { /* 무시 */ }
    if (window.history.length > 1) window.history.back();
    else if (fallback) window.location.href = fileOf(fallback);
  }
  // 바로 앞 화면(document.referrer)이 target 화면인지 (? 뒤 값은 보지 않음)
  function cameFrom(target) {
    if (!document.referrer || window.history.length < 2) return false;
    try {
      var prev = decodeURIComponent(new URL(document.referrer).pathname.split('/').pop());
      return prev === fileOf(target).split(/[?#]/)[0];
    } catch (e) { return false; }
  }
  function getPageData() { return store.get(KEYS.pageData); }
  function clearPageData() { store.remove(KEYS.pageData); }

  // 폼 자동 저장·복원 (name이 있는 입력만)
  function saveFormData(formId) {
    var f = document.getElementById(formId); if (!f) return null;
    var data = {};
    Array.prototype.forEach.call(f.elements, function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') data[el.name] = el.checked;
      else if (el.type === 'radio') { if (el.checked) data[el.name] = el.value; }
      else data[el.name] = el.value;
    });
    store.set(KEYS.formPrefix + formId, data);
    return data;
  }
  function restoreFormData(formId) {
    var f = document.getElementById(formId); var data = store.get(KEYS.formPrefix + formId);
    if (!f || !data) return null;
    Array.prototype.forEach.call(f.elements, function (el) {
      if (!el.name || !(el.name in data)) return;
      if (el.type === 'checkbox') el.checked = !!data[el.name];
      else if (el.type === 'radio') el.checked = el.value === data[el.name];
      else el.value = data[el.name];
    });
    return data;
  }
  function clearFormData(formId) { store.remove(KEYS.formPrefix + formId); }

  /* ------------------------------------------------------------------------
     8. 화면 읽기 알림 · 알림 띠 · 완료 확인 · 진동
     ------------------------------------------------------------------------ */
  var liveEl = null;
  function announce(text) {
    if (!liveEl) {
      liveEl = document.createElement('div');
      liveEl.className = 'sr-only'; liveEl.setAttribute('aria-live', 'polite'); liveEl.setAttribute('role', 'status');
      document.body.appendChild(liveEl);
    }
    liveEl.textContent = '';
    setTimeout(function () { liveEl.textContent = text; }, 50);
  }

  var toastWrap = null, toastTimer = null;
  // toast('4번째 통을 먹음으로 남겼어요', {actionText:'되돌리기', onAction: fn, duration: 5000})
  function toast(message, opts) {
    opts = opts || {};
    if (!toastWrap) {
      toastWrap = document.createElement('div');
      toastWrap.className = 'toast-wrap'; toastWrap.setAttribute('role', 'status'); toastWrap.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastWrap);
    }
    hideToast(true);
    var el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<span class="toast__msg"></span>';
    el.querySelector('.toast__msg').textContent = message;
    if (opts.actionText) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'toast__action'; b.textContent = opts.actionText;
      b.addEventListener('click', function () { hideToast(); if (opts.onAction) opts.onAction(); });
      el.appendChild(b);
    }
    // 손가락으로 아래로 밀면 바로 닫힘
    var y0 = null;
    el.addEventListener('pointerdown', function (e) { y0 = e.clientY; });
    el.addEventListener('pointerup', function (e) { if (y0 !== null && e.clientY - y0 > 24) hideToast(); y0 = null; });
    toastWrap.appendChild(el);
    var dur = opts.duration || (opts.actionText ? 5000 : 3000);
    toastTimer = setTimeout(function () { hideToast(); }, dur);
    return el;
  }
  function hideToast(now) {
    clearTimeout(toastTimer);
    if (!toastWrap) return;
    Array.prototype.forEach.call(toastWrap.querySelectorAll('.toast'), function (t) {
      if (now) { t.remove(); return; }
      t.classList.add('is-leaving');
      setTimeout(function () { t.remove(); }, reducedMotion() ? 0 : 200);
    });
  }

  // 완료 확인: 원 안 체크 0.8초 → then (함수 또는 화면 번호)
  function showDone(text, then) {
    var o = document.createElement('div');
    o.className = 'done-overlay'; o.setAttribute('role', 'status'); o.setAttribute('aria-live', 'assertive');
    o.innerHTML = '<svg viewBox="0 0 80 80" aria-hidden="true"><circle class="done-circle" cx="40" cy="40" r="36"/>' +
      '<path class="done-check" d="M24 41 35 52 57 29"/></svg><p></p>';
    o.querySelector('p').textContent = text;
    document.body.appendChild(o);
    setTimeout(function () {
      if (typeof then === 'function') { o.remove(); then(); }
      else if (then) navigateTo(then);
      else o.remove();
    }, 800);
    return o;
  }
  // 사용자가 아직 화면을 누르지 않았으면 부르지 않음 (크롬이 막힘 기록을 남김)
  // 공식 자료 확인 전 자리표시 글 아래에 붙이는 표시 (보관 안내 · 레시피 보관 방법 · 맛 바꾸기)
  function draftNote() { return '<p class="draft-note">' + icon('info') + '공식 자료 확인 뒤 채움</p>'; }
  function vibrate() {
    try {
      if (!navigator.vibrate) return;
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      navigator.vibrate(10);
    } catch (e) { /* 무시 */ }
  }
  function reducedMotion() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function shake(el) { if (!el) return; el.classList.remove('is-shake'); void el.offsetWidth; el.classList.add('is-shake'); }

  /* ------------------------------------------------------------------------
     9. 아래 창 (dialog.sheet) 열기·닫기
     - HTML: <dialog class="sheet" id="sheet-miss" aria-labelledby="sheet-miss-title">...</dialog>
     - 열기 버튼: data-sheet-open="sheet-miss" / 닫기 버튼: data-sheet-close
     - 밖을 누르거나, Esc, 손잡이를 아래로 밀면 닫힘
     ------------------------------------------------------------------------ */
  function enhanceSheet(d) {
    if (d.__mpSheet) return;
    d.__mpSheet = true;
    if (!d.querySelector('.sheet__handle')) {
      var h = document.createElement('div'); h.className = 'sheet__handle'; h.setAttribute('aria-hidden', 'true');
      d.insertBefore(h, d.firstChild);
    }
    d.addEventListener('cancel', function (e) { e.preventDefault(); closeSheet(d); });
    d.addEventListener('click', function (e) {
      if (e.target !== d) return;
      var r = d.getBoundingClientRect();
      var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) closeSheet(d);
    });
    var y0 = null;
    d.addEventListener('pointerdown', function (e) { if (e.target.classList.contains('sheet__handle') || d.scrollTop === 0) y0 = e.clientY; });
    d.addEventListener('pointerup', function (e) { if (y0 !== null && e.clientY - y0 > 60) closeSheet(d); y0 = null; });
  }
  function openSheet(idOrEl) {
    var d = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (!d) return null;
    enhanceSheet(d);
    d.classList.remove('is-closing');
    if (!d.open) d.showModal();
    d.dispatchEvent(new CustomEvent('mp:sheet-open'));
    return d;
  }
  function closeSheet(idOrEl, value) {
    var d = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (!d || !d.open || d.classList.contains('is-closing')) return;
    d.classList.add('is-closing');
    setTimeout(function () {
      d.classList.remove('is-closing');
      d.close(value || '');
      d.dispatchEvent(new CustomEvent('mp:sheet-close', { detail: { value: value } }));
    }, reducedMotion() ? 0 : 250);
  }

  /* ------------------------------------------------------------------------
     9-1. 달력 지난 날 규칙 (2026-12-09 사용자 팀 결정, 02 · 13 같은 규칙)
     - 달력은 첫 판을 시작한 날이 든 주부터 보임. 그 전 날은 빈칸(hidden)
     - 지난 날: 기록 있음(record) = 눌러서 그날 기록 아래 창, 기록 없음(empty-past) = 흐리게 + 누를 수 없음
     - 오늘부터(future) = 화면마다 지금 규칙 그대로 (02는 고르기)
     ------------------------------------------------------------------------ */
  function firstStart() { return store.get(KEYS.firstStart) || null; }
  // 달력 첫 칸(일요일). 첫 판 전이면 오늘이 든 주
  function calendarStart() {
    var base = firstStart() || today();
    if (base > today()) base = today();
    return addDays(base, -parseDate(base).getDay());
  }
  // 그날 체크한 통 (지금 판 기준. 안 정함은 기록이 아님)
  function dayRecords(day) {
    var plan = getPlan();
    if (!plan || !plan.통기록) return [];
    return plan.통들.filter(function (b) { return b.체크한날 === day && b.상태 !== STATUS.NONE; }).map(clone);
  }
  function calendarDay(day) {
    var fs = firstStart() || today();
    if (fs > today()) fs = today();
    if (day < fs) return { kind: 'hidden', records: [] };
    var rec = dayRecords(day);
    if (day < today()) return { kind: rec.length ? 'record' : 'empty-past', records: rec };
    return { kind: 'future', records: rec };
  }
  // 그날 기록 아래 창 (새 화면 파일 없이 지금 화면 위에 띄움). opts.onJump 있으면 "통 목록에서 보기" 버튼
  function openDayRecord(day, opts) {
    var rec = dayRecords(day);
    if (!rec.length) return false;
    opts = opts || {};
    var d = document.getElementById('sheet-day-record');
    if (!d) {
      d = document.createElement('dialog');
      d.className = 'sheet day-record'; d.id = 'sheet-day-record';
      d.setAttribute('aria-labelledby', 'sheet-day-record-title');
      d.innerHTML = '<h2 class="sheet__title" id="sheet-day-record-title"></h2>' +
        '<p class="t-body2 t-sub">그날 체크한 통이에요.</p>' +
        '<div class="day-record__list" role="list"></div>' +
        '<div class="sheet__actions"><button type="button" class="btn btn-secondary day-record__jump" hidden>통 목록에서 보기</button>' +
        '<button type="button" class="btn btn-text" data-sheet-close>닫기</button></div>';
      document.body.appendChild(d);
      d.querySelector('.day-record__jump').addEventListener('click', function () {
        var fn = d._onJump, dd = d._day;
        closeSheet(d);
        if (fn) fn(dd);
      });
    }
    d._onJump = opts.onJump || null; d._day = day;
    d.querySelector('#sheet-day-record-title').textContent = formatDate(day) + ' 기록';
    d.querySelector('.day-record__list').innerHTML = rec.map(function (b) {
      return '<div class="day-record__row" role="listitem"><span class="day-record__name">' + b.번호 + '번째 통 · ' + esc(menuName(b)) + '</span>' +
        '<mp-status-chip status="' + esc(b.상태) + '"' + (b.바꿔먹음 ? ' swapped' : '') + '></mp-status-chip></div>';
    }).join('');
    var jump = d.querySelector('.day-record__jump');
    jump.hidden = !opts.onJump;
    openSheet(d);
    return true;
  }

  /* ------------------------------------------------------------------------
     10. Web Components (공통 부품)
     ------------------------------------------------------------------------ */
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // <app-header title="보관 안내" back="10" step="1 / 2" show-date show-pending big right-text="넘어가기" right-href="16">
  // 속성이 바뀌면 저절로 다시 그림 (화면에서 render()를 따로 부르지 않아도 됨)
  function reRender(el) {
    if (!el._drawn || !el.isConnected || el._rendering) return;
    el._rendering = true;
    try { el.render(); } finally { el._rendering = false; }
  }
  var HEADER_ATTRS = ['title', 'back', 'step', 'big', 'show-date', 'show-pending', 'right-text', 'right-href'];
  class AppHeader extends HTMLElement {
    static get observedAttributes() { return HEADER_ATTRS; }
    connectedCallback() {
      this._rendering = true; try { this.render(); } finally { this._rendering = false; }
      this._drawn = true;
      if (!this._onPlan) { this._onPlan = this.render.bind(this); }
      document.addEventListener('mp:plan-change', this._onPlan);
    }
    disconnectedCallback() { document.removeEventListener('mp:plan-change', this._onPlan); }
    attributeChangedCallback(name, oldV, newV) {
      if (oldV === newV) return;
      if (name === 'title' && newV === null) return; // render()가 title을 data-title로 옮길 때
      reRender(this);
    }
    render() {
      // title 속성이 마우스 말풍선으로 뜨지 않게 처음 한 번 data-title로 옮김
      if (this.hasAttribute('title')) { this.setAttribute('data-title', this.getAttribute('title')); this.removeAttribute('title'); }
      var title = this.getAttribute('data-title');
      var back = this.getAttribute('back');
      var step = this.getAttribute('step');
      var html = '<header class="app-header">';
      if (back !== null) {
        html += '<button type="button" class="app-header__back" aria-label="뒤로">' + icon('chevronLeft') + '</button>';
      }
      if (title) {
        html += '<h1 class="app-header__title' + (this.hasAttribute('big') ? ' app-header__title--big' : '') + '">' + esc(title) + '</h1>';
      } else {
        html += '<span class="app-header__spacer"></span>';
      }
      html += '<div class="app-header__right">';
      if (this.hasAttribute('show-pending')) {
        var n = pendingCount();
        if (n > 0) html += '<span class="pending-chip">' + icon('cloud') + '아직 보내지 못한 체크 ' + n + '개</span>';
      }
      if (this.hasAttribute('show-date')) {
        html += '<span><span class="sr-only">오늘 날짜 </span>' + esc(formatDate(today())) + '</span>';
      }
      if (step) {
        var sp = step.split('/').map(function (x) { return x.trim(); });
        var spoken = sp.length === 2 ? sp[1] + '단계 중 ' + sp[0] + '단계' : step;
        html += '<span class="step-indicator"><span aria-hidden="true">' + esc(step) + '</span><span class="sr-only">' + esc(spoken) + '</span></span>';
      }
      var rt = this.getAttribute('right-text');
      if (rt) html += '<a class="btn-text is-sub" href="' + esc(fileOf(this.getAttribute('right-href') || '#')) + '">' + esc(rt) + '</a>';
      html += '</div></header>';
      this.innerHTML = html;
      var bb = this.querySelector('.app-header__back');
      if (bb) bb.addEventListener('click', function () {
        if (back === '' || back === 'history') goBack('10');
        // 바로 앞 화면이 그 화면이면 기록을 되감음 (02 → 03 → 뒤로 → 02 → 뒤로가 03으로 돌아가는 고리 막음)
        else if (cameFrom(back)) goBack(back);
        else navigateTo(back, null, { dir: 'back' });
      });
    }
  }

  // <app-tabbar active="today|plan|review|me">  컴퓨터 화면에서는 왼쪽 세로 메뉴로 바뀜 (CSS)
  class AppTabbar extends HTMLElement {
    connectedCallback() {
      var active = this.getAttribute('active');
      document.body.classList.add('has-tabbar');
      var html = '<nav class="app-tabbar" aria-label="주 메뉴"><ul>';
      TABS.forEach(function (t, i) {
        var cur = t.id === active;
        html += '<li><a href="' + SCREENS[t.screen].file + '" data-tab="' + t.id + '"' + (cur ? ' aria-current="page"' : '') +
          ' aria-label="' + t.label + (cur ? ', 고름' : '') + ', ' + (i + 1) + ' / ' + TABS.length + '">' +
          icon(t.icon) + '<span aria-hidden="true">' + t.label + '</span></a></li>';
      });
      html += '</ul></nav>';
      this.innerHTML = html;
      this.addEventListener('click', function (e) {
        if (e.target.closest('a[data-tab]')) { try { window.sessionStorage.setItem('mp.navDir', 'fade'); } catch (er) { /* 무시 */ } }
      });
    }
  }

  // <mp-box-strip states="먹음,먹음,안 정함"> 또는 <mp-box-strip source="plan|result">
  class MpBoxStrip extends HTMLElement {
    static get observedAttributes() { return ['states', 'source']; }
    attributeChangedCallback(n, o, v) { if (o !== v) reRender(this); }
    connectedCallback() {
      this.render(); this._drawn = true;
      if (this.getAttribute('source') === 'plan') {
        this._on = this.onChange.bind(this); document.addEventListener('mp:plan-change', this._on);
      }
    }
    disconnectedCallback() { if (this._on) document.removeEventListener('mp:plan-change', this._on); }
    list() {
      var a = this.getAttribute('states');
      if (a) return a.split(',').map(function (x) { return x.trim(); });
      if (this.getAttribute('source') === 'result') { var r = getResult(); return r ? r.통상태 : []; }
      return states();
    }
    render(changed) {
      var list = this.list();
      var n = list.length;
      var cols = n > 14 ? Math.ceil(n / 2) : Math.max(n, 1);
      var html = '<div class="box-strip" style="--cols:' + cols + '" aria-hidden="true">';
      list.forEach(function (st, i) {
        var cls = 'box box--' + (STATUS_CLASS[st] || 'none');
        if (changed && changed.번호 === i + 1) {
          if (st === STATUS.EATEN && changed.전 !== STATUS.EATEN) cls += ' is-filling';
          if (changed.전 === STATUS.EATEN && st !== STATUS.EATEN) cls += ' is-draining';
        }
        var ic = st === STATUS.EATEN ? icon('check') : st === STATUS.MISSED ? icon('minus') : '';
        html += '<span class="' + cls + '">' + ic + '</span>';
      });
      html += '</div>';
      this.innerHTML = html;
    }
    onChange(e) { this.render(e.detail); }
  }

  // <mp-summary-card source="plan|result" size="l|xl|m" heading="..." unit="total" count-up>
  // ring="64" (2026-12-09): % 글자 자리에 판 진행 원 그래프 (88 · 64 · 40). 다시 그려도 원은 앞 값에서 새 값으로 차오름
  class MpSummaryCard extends HTMLElement {
    static get observedAttributes() { return ['source', 'size', 'heading', 'unit', 'ring']; }
    attributeChangedCallback(n, o, v) { if (o !== v) reRender(this); }
    connectedCallback() {
      this.render(); this._drawn = true;
      if (this.getAttribute('source') !== 'result') { this._on = this.onChange.bind(this); document.addEventListener('mp:plan-change', this._on); }
    }
    disconnectedCallback() { if (this._on) document.removeEventListener('mp:plan-change', this._on); }
    data() {
      if (this.getAttribute('source') === 'result') {
        var r = getResult(); if (!r) return null;
        return { 통수: r.통수, 먹음: r.먹음, 못먹음: r.못먹음, 버림: r.버림, 안정함: r.안정함, 남은통: 0, 완료율: r.완료율, 먹을날: r.먹을날, result: true };
      }
      var p = getPlan(); if (!p) return null;
      var s = stats(p); s.먹을날 = p.먹을날; return s;
    }
    render(changed) {
      var d = this.data();
      if (!d) { this.innerHTML = ''; return; }
      var isResult = !!d.result;
      // 2026-12-14 카드 반복 정리: 짙은 초록 큰 카드 + 원 그래프를 없애고 화면마다 주인공을 다르게 둠
      // look="line"(계획 기본: 오늘 · 11 · 12, 한 줄 요약 + 통 칸) · "row"(결과 기본: 20 · 18 · 19, 흰 목록 카드)
      // · "boxes"(17 판 결과, 통 그림을 줄 세운 주인공). ring · size 속성은 더 쓰지 않음 (옛 화면 호환으로 남김)
      var look = this.getAttribute('look') || (isResult ? 'row' : 'line');
      var heading = this.getAttribute('heading') || '이번 판 · ' + rangeText(d.먹을날);
      var counts = isResult
        ? '먹음 ' + d.먹음 + ' · 못 먹음 ' + d.못먹음 + (d.안정함 ? ' · 안 정함 ' + d.안정함 : '')
        : '먹음 ' + d.먹음 + ' · 못 먹음 ' + d.못먹음 + ' · 남은 통 ' + d.남은통 + '개';
      var speak = (isResult ? '이번 판 결과, ' : '이번 판, ') + speakStats(d) + (d.버림 ? ', 상해서 버림 ' + d.버림 + '통' : '');
      var startNum = this.hasAttribute('count-up') && !this._counted && !reducedMotion() ? 0 : d.먹음;
      var sts = isResult ? (getResult().통상태 || []) : states();
      var strip = '<mp-box-strip states="' + esc(sts.join(',')) + '"></mp-box-strip>';
      var pct = d.완료율 === null || d.완료율 === undefined ? '' : ' · ' + d.완료율 + '%';
      var inner;
      if (look === 'boxes') {
        var cols = Math.min(Math.max(sts.length, 1), 7);
        var boxes = sts.map(function (st) {
          var k = STATUS_CLASS[st] || 'none';
          var mark = st === STATUS.EATEN || k === 'swapped' ? '<span class="rbox__mark">' + icon('check') + '</span>'
            : st === STATUS.MISSED ? '<span class="rbox__mark is-miss">' + icon('minus') + '</span>' : '';
          return '<span class="rbox rbox--' + k + '">' + mark + '</span>';
        }).join('');
        inner = '<div class="rboxes" style="--cols:' + cols + '">' + boxes + '</div>' +
          '<p class="summary-boxes__nums"><span class="summary__big">' + startNum + '</span>' +
          '<span class="summary-boxes__unit">통 먹음</span><span class="summary-boxes__of">' + d.통수 + '통 중' + pct + '</span></p>' +
          '<p class="summary__counts">' + esc(counts) + '</p>';
      } else {
        inner = '<div class="summary-head"><p class="summary__title">' + esc(heading) + '</p>' +
          '<p class="summary-head__count"><span class="summary__big">' + startNum + '</span> / ' + d.통수 + '통' +
          (isResult ? pct : ' 먹음') + '</p></div>' + strip +
          (look === 'line' ? '' : '<p class="summary__counts">' + esc(counts) + '</p>');
      }
      this.innerHTML = '<section class="summary-host summary--' + look + '" aria-label="' + esc(isResult ? '이번 판 결과' : '이번 판 요약') + '">' +
        '<p class="sr-only">' + esc(speak) + '</p><div aria-hidden="true">' + inner +
        (d.버림 ? '<p class="summary__counts">안전한 버림 ' + d.버림 + '통</p>' : '') + '</div></section>';
      // 바뀐 칸 움직임과 숫자 바뀜
      if (changed && changed.번호) {
        var strip = this.querySelector('mp-box-strip'); if (strip) strip.render(changed);
        var big = this.querySelector('.summary__big'); if (big) big.classList.add('is-pop');
      }
      if (this.hasAttribute('count-up') && !this._counted) { this._counted = true; this.countUp(d.먹음); }
    }
    countUp(target) {
      var el = this.querySelector('.summary__big');
      if (!el || reducedMotion()) { if (el) el.textContent = target; return; }
      var t0 = null;
      var step = function (t) {
        if (t0 === null) t0 = t;
        var k = Math.min(1, (t - t0) / 600);
        el.textContent = Math.round(target * k);
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    onChange(e) { this.render(e.detail); }
  }

  // <mp-status-chip status="먹음"> → 아이콘 + 글자 (색만으로 구분하지 않음)
  class MpStatusChip extends HTMLElement {
    static get observedAttributes() { return ['status']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.isConnected) this.render(); }
    render() {
      var st = this.getAttribute('status') || STATUS.NONE;
      var swapped = this.hasAttribute('swapped');
      this.innerHTML = '<span class="status-chip status-chip--' + (STATUS_CLASS[st] || 'none') + '">' +
        icon(swapped ? 'swap' : STATUS_ICON[st]) + esc(st + (swapped ? ' · 바꿔 먹음' : '')) + '</span>';
    }
  }

  // <mp-storage-chip ok> → "보관 방법 확인됨" / 없으면 "보관 방법 확인 안 됨"
  class MpStorageChip extends HTMLElement {
    static get observedAttributes() { return ['ok']; }
    attributeChangedCallback() { if (this.isConnected) this.connectedCallback(); }
    connectedCallback() {
      var ok = this.hasAttribute('ok');
      this.innerHTML = '<span class="storage-chip storage-chip--' + (ok ? 'ok' : 'unknown') + '">' +
        icon(ok ? 'circleCheck' : 'circle') + (ok ? '보관 방법 확인됨' : '보관 방법 확인 안 됨') + '</span>';
    }
  }

  // <mp-stepper id="boxCount" label="만든 통 수" min="1" max="28" value="5" unit="통" range-text="1통부터 28통까지" error-text="...">
  // 이벤트: 'mp:change' (detail.value). 속성: .value, .valid, .validate(extraFn)
  var stepperSeq = 0;
  class MpStepper extends HTMLElement {
    connectedCallback() {
      if (this._ready) return; this._ready = true;
      var id = this.id || ('stepper-' + (++stepperSeq));
      var min = this.min(), max = this.max(), unit = this.getAttribute('unit') || '';
      var label = this.getAttribute('label') || '수';
      var range = this.getAttribute('range-text');
      this.innerHTML =
        '<div class="stepper" role="group" aria-label="' + esc(label) + '">' +
        '<button type="button" class="btn btn-round" data-step="-1" aria-label="' + esc(label) + ' 1 줄이기">' + icon('minus') + '</button>' +
        '<div class="stepper__value"><input class="stepper__input" id="' + id + '-input" type="text" inputmode="numeric" ' +
        'aria-label="' + esc(label) + (unit ? ', 단위 ' + esc(unit) : '') + '" aria-describedby="' + id + '-range ' + id + '-err" autocomplete="off">' +
        '<span class="stepper__unit" aria-hidden="true">' + esc(unit) + '</span></div>' +
        '<button type="button" class="btn btn-round" data-step="1" aria-label="' + esc(label) + ' 1 늘리기">' + icon('plus') + '</button>' +
        '</div>' +
        (range ? '<p class="stepper__range" id="' + id + '-range">' + esc(range) + '</p>' : '<span id="' + id + '-range" hidden></span>') +
        '<p class="error-text" id="' + id + '-err" role="alert"></p>';
      this.input = this.querySelector('input');
      this.err = this.querySelector('.error-text');
      this._value = this.clamp(Number(this.getAttribute('value') || min));
      this.sync();
      var self = this;
      Array.prototype.forEach.call(this.querySelectorAll('[data-step]'), function (b) {
        b.addEventListener('click', function () {
          // 끝이면 흐리게 보이고, 누르면 오류 글자로 범위를 알려 줌
          if (b.getAttribute('aria-disabled') === 'true') { self.showError(self.rangeError()); return; }
          self.set(self._value + Number(b.getAttribute('data-step')));
        });
      });
      this.input.addEventListener('input', function () { self.input.value = self.input.value.replace(/[^0-9.\-]/g, '').slice(0, 3); });
      this.input.addEventListener('change', function () { self.set(self.input.value, true); });
      this.input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowUp') { e.preventDefault(); self.set(self._value + 1); }
        if (e.key === 'ArrowDown') { e.preventDefault(); self.set(self._value - 1); }
        if (e.key === 'Enter') { e.preventDefault(); self.set(self.input.value, true); }
      });
      this.input.style.width = Math.max(2, String(max).length) + 0.6 + 'ch';
    }
    min() { return Number(this.getAttribute('min') || 1); }
    max() { return Number(this.getAttribute('max') || 28); }
    clamp(v) { return Math.max(this.min(), Math.min(this.max(), v)); }
    rangeError() { return this.getAttribute('error-text') || (this.min() + (this.getAttribute('unit') || '') + '부터 ' + this.max() + (this.getAttribute('unit') || '') + '까지 넣을 수 있어요'); }
    // 범위 밖 값은 받지 않고 오류 글자 + 흔들림. typed=true면 숫자 자판 입력
    set(v, typed) {
      var n = Number(v);
      if (String(v).trim() === '' || !Number.isInteger(n) || n < this.min() || n > this.max()) {
        this.showError(this.rangeError());
        if (typed) this.input.value = this._value;
        return false;
      }
      var extra = this._extra ? this._extra(n) : null;
      if (extra) { this.showError(extra); this.input.value = this._value; return false; }
      this.clearError();
      this._value = n; this.sync();
      this.dispatchEvent(new CustomEvent('mp:change', { bubbles: true, detail: { value: n } }));
      return true;
    }
    sync() {
      this.input.value = this._value;
      var minus = this.querySelector('[data-step="-1"]'), plus = this.querySelector('[data-step="1"]');
      var atMin = this._value <= this.min(), atMax = this._value >= this.max();
      // 끝이면 흐리게 (누르면 오류 글자로 알려 주도록 aria-disabled만 씀)
      minus.setAttribute('aria-disabled', String(atMin)); plus.setAttribute('aria-disabled', String(atMax));
    }
    showError(msg) { this.err.innerHTML = icon('alert') + '<span>' + esc(msg) + '</span>'; this.input.setAttribute('aria-invalid', 'true'); shake(this.querySelector('.stepper__value')); }
    clearError() { this.err.innerHTML = ''; this.input.removeAttribute('aria-invalid'); }
    // 화면별 추가 검사 (예: 체크한 통보다 적게 못 줄임). fn(n) → 오류 글자 또는 null
    setValidator(fn) { this._extra = fn; }
    get value() { return this._value; }
    set value(v) { this._value = this.clamp(Number(v)); if (this.input) this.sync(); }
  }

  // <mp-review-entry> 판이 끝난 상태(다 정함 · 기간 끝남)일 때만 "판 돌아보기" 입구를 보임 (13 · 20 · 21)
  class MpReviewEntry extends HTMLElement {
    connectedCallback() {
      this.render();
      if (!this._on) { this._on = this.render.bind(this); }
      document.addEventListener('mp:plan-change', this._on);
    }
    disconnectedCallback() { document.removeEventListener('mp:plan-change', this._on); }
    render() {
      var r = reviewReady();
      if (!r) { this.innerHTML = ''; this.hidden = true; return; }
      this.hidden = false;
      this.innerHTML = '<section class="card review-entry" aria-labelledby="review-entry-title">' +
        '<p class="t-h3" id="review-entry-title">' + esc(r.제목) + '</p>' +
        '<p class="t-body2 t-sub">' + esc(r.설명) + '</p>' +
        '<button type="button" class="btn btn-primary review-entry__btn">판 돌아보기</button></section>';
      this.querySelector('.review-entry__btn').addEventListener('click', startReview);
    }
  }

  /* ------------------------------------------------------------------------
     10-1. 화면 전체 개선 부품 (2026-12-09, uiux 14-4 · style-guide 4-4). 태그 한 줄로 씀. 사용법: _공통사용법.md 12장
     ------------------------------------------------------------------------ */

  // <mp-icon name="refrigerator" size="20"> · 바탕 원: badge="40|32" tone="soft(기본)|done|neutral"
  // 꾸밈 아이콘이라 화면 읽기는 건너뜀. 글자 없이 아이콘만 쓰지 않음 (style-guide 5장)
  class MpIcon extends HTMLElement {
    static get observedAttributes() { return ['name', 'size', 'badge', 'tone']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.isConnected) this.render(); }
    render() {
      var size = this.getAttribute('size') || '24', badge = this.getAttribute('badge');
      var cls = { '16': 'icon-16', '20': 'icon-20', '28': 'icon-28', '32': 'icon-32' }[size] || '';
      var svg = icon(this.getAttribute('name'), cls);
      this.setAttribute('aria-hidden', 'true');
      this.innerHTML = badge
        ? '<span class="icon-badge is-' + (badge === '32' ? '32' : '40') + ' is-' + (this.getAttribute('tone') || 'soft') + '">' + svg + '</span>'
        : svg;
    }
  }

  // <mp-menu-thumb menu="제육볶음" size="64|40" [my]>  또는 <mp-menu-thumb box="4" size="40"> (지금 판 4번 통, 바뀌면 다시 그림)
  // menu 없음 = 메뉴 안 붙임(도시락 통), my = 내 메뉴(첫 글자), 그 밖은 레시피 그림 M1 ~ M6
  class MpMenuThumb extends HTMLElement {
    static get observedAttributes() { return ['menu', 'my', 'size', 'box']; }
    connectedCallback() {
      this.render(); this._drawn = true;
      if (this.hasAttribute('box') && !this._on) { this._on = this.render.bind(this); document.addEventListener('mp:plan-change', this._on); }
    }
    disconnectedCallback() { if (this._on) { document.removeEventListener('mp:plan-change', this._on); this._on = null; } }
    attributeChangedCallback(n, o, v) { if (o !== v) reRender(this); }
    render() {
      var menu = this.getAttribute('menu'), mine = this.hasAttribute('my');
      var no = this.getAttribute('box');
      if (no) {
        var p = getPlan();
        var b = p && p.통들 ? p.통들.filter(function (x) { return x.번호 === Number(no); })[0] : null;
        menu = b ? b.메뉴 : null; mine = b ? !!b.내메뉴 : false;
      }
      var key = [menu || '', mine, this.getAttribute('size')].join('|');
      if (key === this._key) return;
      this._key = key;
      this.setAttribute('aria-hidden', 'true');
      this.innerHTML = menuThumbHTML(menu, mine, this.getAttribute('size'));
    }
  }

  // <mp-menu-stack source="plan"> 또는 <mp-menu-stack menus="제육볶음,엄마표 제육|my"> 작은 그림 40px를 12px씩 겹쳐 최대 4개 + "+n"
  // 같은 메뉴는 1번. 메뉴를 하나도 안 붙인 판이면 숨김 (12장 33번). 꾸밈이라 화면 읽기는 건너뜀
  class MpMenuStack extends HTMLElement {
    static get observedAttributes() { return ['menus', 'source']; }
    connectedCallback() {
      this.render(); this._drawn = true;
      if (!this.hasAttribute('menus') && !this._on) { this._on = this.render.bind(this); document.addEventListener('mp:plan-change', this._on); }
    }
    disconnectedCallback() { if (this._on) { document.removeEventListener('mp:plan-change', this._on); this._on = null; } }
    attributeChangedCallback(n, o, v) { if (o !== v) reRender(this); }
    list() {
      var a = this.getAttribute('menus'), out = [], seen = {};
      var push = function (name, mine) { if (!name) return; var k = name + '|' + (mine ? 1 : 0); if (seen[k]) return; seen[k] = 1; out.push({ 메뉴: name, 내메뉴: mine }); };
      if (a !== null) {
        a.split(',').forEach(function (x) { var p = x.trim().split('|'); push(p[0].trim(), p[1] === 'my'); });
      } else {
        var p = getPlan();
        if (p && p.통기록) p.통들.forEach(function (b) { push(b.메뉴, !!b.내메뉴); });
      }
      return out;
    }
    render() {
      var list = this.list();
      this.setAttribute('aria-hidden', 'true');
      if (!list.length) { this.hidden = true; this.innerHTML = ''; return; }
      this.hidden = false;
      var shown = list.slice(0, 4), more = list.length - shown.length;
      this.innerHTML = '<span class="menu-stack">' + shown.map(function (m) { return menuThumbHTML(m.메뉴, m.내메뉴, 40); }).join('') +
        (more > 0 ? '<span class="menu-stack__more">+' + more + '</span>' : '') + '</span>';
    }
  }

  // <mp-progress-ring eaten="3" total="5" size="88|64|40" tone="dark|light" [label] [silent] [source="plan|result"]>
  // - 먹은 통 ÷ 만든 통, 12시에서 시계 방향. 88 · 64는 가운데 %, 40은 가운데 글자 없음
  // - label: 옆에 "5통 중 3통 먹음" 글자를 보임. silent: 화면 읽기 글자를 넣지 않음 (곁 글자가 이미 같은 숫자를 말할 때)
  // - 처음 600ms(data-appear 안이면 카드 나타남 뒤 300ms 늦게) · 늘면 400ms · 줄면 300ms. 움직임 줄이기 때는 바로
  // - 스크립트: el.setValues(먹음, 통수)로 두 값을 한 번에 바꿈
  var RING_SPEC = { 88: 8, 64: 6, 40: 4 };
  class MpProgressRing extends HTMLElement {
    static get observedAttributes() { return ['eaten', 'total', 'size', 'tone', 'label', 'silent', 'source']; }
    connectedCallback() {
      if (!this._built) this.build();
      if (this.getAttribute('source') && !this._on) { this._on = this.update.bind(this); document.addEventListener('mp:plan-change', this._on); }
      this.update();
    }
    disconnectedCallback() { if (this._on) { document.removeEventListener('mp:plan-change', this._on); this._on = null; } }
    attributeChangedCallback(n, o, v) {
      if (o === v || !this._built || this._mute) return;
      if (n === 'size' || n === 'tone' || n === 'label' || n === 'silent') { this.build(); }
      this.update();
    }
    setValues(e, t) {
      this._mute = true;
      this.setAttribute('eaten', e); this.setAttribute('total', t);
      this._mute = false;
      if (this._built) this.update();
    }
    values() {
      var src = this.getAttribute('source');
      if (src === 'plan') { var s = stats(); return { e: s.먹음, t: s.통수 }; }
      if (src === 'result') { var r = getResult(); return r ? { e: r.먹음, t: r.통수 } : { e: 0, t: 0 }; }
      return { e: Math.max(0, Number(this.getAttribute('eaten')) || 0), t: Math.max(0, Number(this.getAttribute('total')) || 0) };
    }
    build() {
      var size = Number(this.getAttribute('size'));
      if (!RING_SPEC[size]) size = 64;
      var w = RING_SPEC[size], r = (size - w) / 2, c = 2 * Math.PI * r, h = size / 2;
      var tone = this.getAttribute('tone') === 'light' ? 'light' : 'dark';
      this._c = c; this._frac = null; this._built = true;
      this.innerHTML = '<span class="ring ring--' + tone + ' is-' + size + '" style="width:' + size + 'px;height:' + size + 'px" aria-hidden="true">' +
        '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '" focusable="false">' +
        '<circle class="ring__track" cx="' + h + '" cy="' + h + '" r="' + r + '" stroke-width="' + w + '"/>' +
        '<circle class="ring__arc" cx="' + h + '" cy="' + h + '" r="' + r + '" stroke-width="' + w + '" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + c.toFixed(2) + '" style="opacity:0"/>' +
        '</svg>' + (size >= 64 ? '<span class="ring__pct"></span>' : '') + '</span>' +
        (this.hasAttribute('label') ? '<span class="ring__label"></span>' : '') +
        (this.hasAttribute('silent') ? '' : '<span class="sr-only ring__sr"></span>');
    }
    update() {
      if (!this._built) return;
      var v = this.values();
      var frac = v.t > 0 ? Math.min(1, v.e / v.t) : 0;
      var rate = v.t > 0 ? Math.round((v.e / v.t) * 100) : null;
      var text = v.t + '통 중 ' + v.e + '통 먹음';
      var pct = this.querySelector('.ring__pct'); if (pct) pct.textContent = rate === null ? '' : rate + '%';
      var lab = this.querySelector('.ring__label'); if (lab) lab.textContent = text;
      var sr = this.querySelector('.ring__sr');
      if (sr) sr.textContent = (lab ? '' : text) + (rate === null ? '' : (lab ? '' : ', ') + rate + '퍼센트');
      var arc = this.querySelector('.ring__arc'), c = this._c;
      var opening = this._frac === null;
      // 숨은 자리(hidden 안)에서는 차오름이 보이지 않으므로 화면에 보일 때 시작
      if (opening && !this.getClientRects().length && !reducedMotion() && 'IntersectionObserver' in window) {
        if (!this._io) {
          var me = this;
          this._io = new IntersectionObserver(function (en) {
            if (en.some(function (x) { return x.isIntersecting; })) { me._io.disconnect(); me._io = null; me.update(); }
          });
          this._io.observe(this);
        }
        return;
      }
      var from = opening ? 0 : this._frac;
      if (!opening && from === frac) return;
      this._frac = frac;
      var self = this;
      clearTimeout(this._hideT);
      if (reducedMotion() || from === frac) {
        arc.style.transition = 'none';
        arc.style.strokeDashoffset = (c * (1 - frac)).toFixed(2);
        arc.style.opacity = frac > 0 ? '1' : '0';
        return;
      }
      var dur = opening ? 600 : frac > from ? 400 : 300;
      var delay = opening && this.closest('[data-appear]') ? 300 : 0;
      arc.style.transition = 'none';
      arc.style.strokeDashoffset = (c * (1 - from)).toFixed(2);
      arc.style.opacity = '1';
      void arc.getBoundingClientRect();
      arc.style.transition = 'stroke-dashoffset ' + dur + 'ms cubic-bezier(.22, 1, .36, 1) ' + delay + 'ms';
      arc.style.strokeDashoffset = (c * (1 - frac)).toFixed(2);
      // 0으로 빠지면 둥근 끝 점이 남지 않게 숨김
      if (frac === 0) this._hideT = setTimeout(function () { if (self._frac === 0) arc.style.opacity = '0'; }, dur + delay);
    }
  }

  // <mp-streak-pill> 이어 간 날 수 알약 [v1.1 미리 보기]. "도시락 싼 날 모두 n일 · n판째" + "다음 버전". 0일이면 숨김
  // 오늘 첫 먹음 때 숫자가 위로 밀리며 바뀌고 앞 아이콘이 톡. 바뀌어도 화면 읽기로 알리지 않음 (uiux 7-1)
  class MpStreakPill extends HTMLElement {
    connectedCallback() {
      this.render();
      if (!this._on) { this._on = this.render.bind(this); document.addEventListener('mp:plan-change', this._on); }
    }
    disconnectedCallback() { if (this._on) { document.removeEventListener('mp:plan-change', this._on); this._on = null; } }
    render() {
      var s = streakInfo();
      if (!s.일수) { this.hidden = true; this.innerHTML = ''; this._n = 0; return; }
      var grew = this._n !== undefined && s.일수 > this._n && !reducedMotion();
      if (this._n === s.일수 && this._p === s.판째 && this.innerHTML) return;
      this._n = s.일수; this._p = s.판째; this.hidden = false;
      var plan = s.판째 ? ' · ' + s.판째 + '판째' : '';
      this.innerHTML = '<p class="streak"><span class="streak-pill' + (grew ? ' is-tok' : '') + '" aria-hidden="true">' + icon('calendarCheck') +
        '<span>도시락 싼 날 모두 <span class="streak__num' + (grew ? ' is-roll' : '') + '">' + s.일수 + '</span>일' + plan + '</span></span>' +
        '<span class="next-ver-tag" aria-hidden="true">다음 버전</span>' +
        '<span class="sr-only">도시락 싼 날 모두 ' + s.일수 + '일' + (s.판째 ? ', ' + s.판째 + '판째' : '') + ', 다음 버전 미리 보기</span></p>';
    }
  }

  // <mp-next-box> 다음 통 미리 보기 카드 (10 상태 A · A-2). 누를 수 없음 · Tab 초점 없음. 오늘의 통이 없으면 숨김
  // 오늘의 통이 마지막 안 정함 통이면 도시락 통 + "이번 판 마지막 통이에요" (12장 33번)
  class MpNextBox extends HTMLElement {
    connectedCallback() {
      this.render();
      if (!this._on) { this._on = this.render.bind(this); document.addEventListener('mp:plan-change', this._on); }
    }
    disconnectedCallback() { if (this._on) { document.removeEventListener('mp:plan-change', this._on); this._on = null; } }
    render() {
      var ph = planPhase();
      var info = ph === 'active' ? nextBox() : { today: null };
      if (!info.today) { this.hidden = true; this.innerHTML = ''; this._key = null; return; }
      var nx = info.next;
      var key = nx ? nx.번호 + '|' + (nx.메뉴 || '') + '|' + !!nx.내메뉴 : 'last';
      if (key === this._key) { this.hidden = false; return; }
      var swap = this._key !== undefined && this._key !== null && !reducedMotion();
      this._key = key; this.hidden = false;
      var visual = nx
        ? menuThumbHTML(nx.메뉴, nx.내메뉴, 40) + '<div class="next-box__body"><p class="next-box__sub">다음 통 · ' + nx.번호 + '번째 통</p>' +
          '<p class="next-box__menu">' + esc(menuName(nx)) + '</p></div>'
        : menuThumbHTML(null, false, 40) + '<div class="next-box__body"><p class="next-box__menu">이번 판 마지막 통이에요</p></div>';
      var spoken = nx ? '다음 통, ' + nx.번호 + '번째 통, ' + menuName(nx) : '이번 판 마지막 통이에요';
      this.innerHTML = '<div class="next-box' + (swap ? ' is-swap' : '') + '" aria-hidden="true">' + visual + '</div><p class="sr-only">' + esc(spoken) + '</p>';
    }
  }

  // <mp-box-icons count="5"> 통 수 그림 줄 (03). 도시락 통 24px × 통 수. 바뀌면 하나씩 생기거나 빠짐 (200ms). 화면 읽기는 건너뜀
  class MpBoxIcons extends HTMLElement {
    static get observedAttributes() { return ['count']; }
    connectedCallback() { this.render(); this._drawn = true; }
    attributeChangedCallback(n, o, v) { if (o !== v) reRender(this); }
    render() {
      var n = Math.max(0, Math.min(BOX_MAX, Number(this.getAttribute('count')) || 0));
      this.setAttribute('aria-hidden', 'true');
      var wrap = this.querySelector('.box-icons');
      if (!wrap || this._n === undefined) {
        this.innerHTML = '<span class="box-icons">' + new Array(n + 1).join('<span class="box-icons__one">' + icon('lunchbox') + '</span>') + '</span>';
        this._n = n; return;
      }
      wrap.querySelectorAll('.is-out').forEach(function (x) { x.remove(); });
      var cur = wrap.children.length;
      for (var i = cur; i < n; i++) {
        var s = document.createElement('span'); s.className = 'box-icons__one is-in'; s.innerHTML = icon('lunchbox'); wrap.appendChild(s);
      }
      for (var j = cur - 1; j >= n; j--) {
        var el = wrap.children[j];
        if (reducedMotion()) el.remove();
        else { el.classList.add('is-out'); (function (x) { setTimeout(function () { x.remove(); }, 200); })(el); }
      }
      this._n = n;
    }
  }

  // 장면(?scenario=)을 먼저 깔고 나서 부품을 정의함. 정의하는 순간 이미 있는 부품이 그려지므로 순서가 중요함
  ensureSample();
  function define(name, cls) { if (!customElements.get(name)) customElements.define(name, cls); }
  // 2026-12-09 새 부품: mp-summary-card가 원 그래프를 안에 만들므로 먼저 정의
  define('mp-icon', MpIcon);
  define('mp-menu-thumb', MpMenuThumb);
  define('mp-menu-stack', MpMenuStack);
  define('mp-progress-ring', MpProgressRing);
  define('mp-streak-pill', MpStreakPill);
  define('mp-next-box', MpNextBox);
  define('mp-box-icons', MpBoxIcons);
  define('app-header', AppHeader);
  define('app-tabbar', AppTabbar);
  define('mp-box-strip', MpBoxStrip);
  define('mp-summary-card', MpSummaryCard);
  define('mp-status-chip', MpStatusChip);
  define('mp-storage-chip', MpStorageChip);
  define('mp-stepper', MpStepper);
  define('mp-review-entry', MpReviewEntry);

  /* ------------------------------------------------------------------------
     11. 화면이 열릴 때 공통 처리
     ------------------------------------------------------------------------ */
  function onReady() {
    // 화면 넘김 움직임
    var dir = null;
    try { dir = window.sessionStorage.getItem('mp.navDir'); window.sessionStorage.removeItem('mp.navDir'); } catch (e) { /* 무시 */ }
    if (dir) document.body.classList.add('nav-' + dir);
    // 카드 나타남(data-appear)은 화면을 처음 열 때만: 0.8초 뒤 속성을 뗌 (먹음 · 되돌리기 때 다시 나타나지 않게)
    var appearing = document.querySelectorAll('[data-appear]');
    if (appearing.length) setTimeout(function () { Array.prototype.forEach.call(appearing, function (el) { el.removeAttribute('data-appear'); }); }, reducedMotion() ? 0 : 800);
    // 아래 고정 버튼이 있으면 본문 아래 여백
    var cta = document.querySelector('.bottom-cta');
    if (cta) { document.body.classList.add('has-cta'); if (cta.children.length > 1) document.body.classList.add('has-cta-2'); }
    // 아래 창 꾸미기 + 선언형 열기·닫기·이동
    Array.prototype.forEach.call(document.querySelectorAll('dialog.sheet'), enhanceSheet);
    document.addEventListener('click', function (e) {
      var o = e.target.closest('[data-sheet-open]');
      if (o) { e.preventDefault(); openSheet(o.getAttribute('data-sheet-open')); return; }
      var c = e.target.closest('[data-sheet-close]');
      if (c) { e.preventDefault(); closeSheet(c.closest('dialog')); return; }
      var g = e.target.closest('[data-go]');
      if (g && !g.disabled && g.getAttribute('aria-disabled') !== 'true') {
        e.preventDefault(); navigateTo(g.getAttribute('data-go'), null, { dir: g.getAttribute('data-dir') || 'forward' });
      }
    });
  }

  // 메뉴 그림 파일을 못 불러오면 첫 글자 모습으로 (error는 거품이 일지 않아 잡는 쪽에서 받음)
  document.addEventListener('error', onThumbError, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady); else onReady();

  /* ------------------------------------------------------------------------
     12. 밖으로 내놓는 것 (window.MP)
     ------------------------------------------------------------------------ */
  window.MP = {
    KEYS: KEYS, SCREENS: SCREENS, TABS: TABS, IMAGES: IMAGES, STATUS: STATUS, REASONS: REASONS, SCENARIOS: SCENARIOS,
    LIMITS: { BOX_MIN: BOX_MIN, BOX_MAX: BOX_MAX, DAY_MAX: DAY_MAX, NEXT_MIN: NEXT_MIN, NEXT_MAX: NEXT_MAX, NEXT_DEFAULT: NEXT_DEFAULT, MENU_MAX: MENU_MAX },
    icon: icon, esc: esc, store: store,
    // 날짜
    today: today, setToday: setToday, parseDate: parseDate, toISO: toISO, addDays: addDays, diffDays: diffDays,
    weekday: weekday, formatDate: formatDate, formatShort: formatShort, rangeText: rangeText,
    // 샘플
    resetSample: resetSample, ensureSample: ensureSample,
    // 데이터
    getUser: getUser, saveUser: saveUser, getPlan: getPlan, savePlan: savePlan, getResult: getResult,
    getStandard: getStandard, getDraft: getDraft, saveDraft: saveDraft, getMyMenus: getMyMenus, addMyMenu: addMyMenu,
    getHistory: getHistory,
    stats: stats, states: states, todayBox: todayBox, menuName: menuName, isAllChecked: isAllChecked,
    pendingCount: pendingCount, planPhase: planPhase, entryScreen: entryScreen,
    checkBox: checkBox, eatToday: eatToday, undoCheck: undoCheck,
    validateBoxCount: validateBoxCount, setBoxCount: setBoxCount, assignMenu: assignMenu,
    validateDays: validateDays, defaultDays: defaultDays, guideCount: guideCount,
    startPlan: startPlan, markReview: markReview, computeResult: computeResult, finishPlan: finishPlan,
    setNextDays: setNextDays, speakStats: speakStats,
    // 판 끝 돌아보기로 가는 길 · 먹음 사진 (2026-12-09)
    reviewReady: reviewReady, startReview: startReview,
    getPhoto: getPhoto, removePhoto: removePhoto, savePhotoFile: savePhotoFile, pickPhoto: pickPhoto,
    // 화면 전체 개선 (2026-12-09)
    MENU_IMAGES: MENU_IMAGES, menuImage: menuImage, menuThumbHTML: menuThumbHTML,
    eatenDayList: eatenDayList, streakInfo: streakInfo, nextBox: nextBox, appear: appear, tok: tok,
    // 이동
    fileOf: fileOf, navigateTo: navigateTo, goBack: goBack, getPageData: getPageData, clearPageData: clearPageData,
    saveFormData: saveFormData, restoreFormData: restoreFormData, clearFormData: clearFormData,
    // 피드백
    announce: announce, draftNote: draftNote, toast: toast, hideToast: hideToast, showDone: showDone, vibrate: vibrate, shake: shake,
    reducedMotion: reducedMotion, openSheet: openSheet, closeSheet: closeSheet,
    // 달력 지난 날 규칙
    firstStart: firstStart, calendarStart: calendarStart, calendarDay: calendarDay, dayRecords: dayRecords, openDayRecord: openDayRecord
  };
  // 가이드 이름 그대로도 씀
  window.navigateTo = navigateTo;
  window.getPageData = getPageData;
  window.clearPageData = clearPageData;
  window.saveFormData = saveFormData;
  window.restoreFormData = restoreFormData;
})();
