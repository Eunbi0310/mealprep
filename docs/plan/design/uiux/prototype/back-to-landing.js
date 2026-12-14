/* MealRoutine 프로토타입 — 랜딩에서 들어온 사람에게 '소개 페이지로' 띠를 보임 (올리는 판 dist/에만 들어감)
   - 랜딩 단추 주소에 from=landing이 붙어 오면 이 탭이 열려 있는 동안 기억하고, 화면을 옮겨도 띠를 계속 보임
   - 프로토타입을 바로 연 사람에게는 보이지 않음. 화면 파일은 고치지 않음
   - 2026-12-14 흰 띠로 바꿈 (랜딩과 같은 흰 바탕) */
(function () {
  var LANDING = "https://mealroutine.16.176.230.108.nip.io/#try";
  var KEY = "mp.fromLanding";
  var on = false;
  try {
    if (new URLSearchParams(location.search).get("from") === "landing") sessionStorage.setItem(KEY, "1");
    on = sessionStorage.getItem(KEY) === "1";
  } catch (e) { on = /[?&]from=landing\b/.test(location.search); }
  if (!on) return;

  var css = ".mp-back{display:flex;align-items:center;gap:12px;height:44px;padding:0 16px;background:#fff;color:#1F4D3A;border-bottom:1px solid #EDEDED;" +
    "font:600 14px/1 Pretendard,system-ui,sans-serif;position:relative;z-index:16}" +
    ".mp-back a{display:inline-flex;align-items:center;gap:6px;min-height:44px;color:#1F4D3A;text-decoration:none}" +
    ".mp-back a:hover{text-decoration:underline;text-underline-offset:3px}" +
    ".mp-back a:focus-visible{outline:2px solid #1F4D3A;outline-offset:2px}" +
    ".mp-back svg{width:18px;height:18px;flex:none}" +
    ".mp-back span{margin-left:auto;font-weight:500;color:#6E6E6E;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}";
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  function add() {
    var bar = document.createElement("div");
    bar.className = "mp-back";
    bar.setAttribute("role", "navigation");
    bar.setAttribute("aria-label", "소개 페이지로 돌아가기");
    bar.innerHTML = '<a href="' + LANDING + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" ' +
      'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>소개 페이지로</a>' +
      "<span>미리 써 보는 중</span>";
    document.body.insertBefore(bar, document.body.firstChild);
  }
  if (document.body) add(); else document.addEventListener("DOMContentLoaded", add);
})();
