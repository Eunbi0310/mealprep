/* MealRoutine 랜딩 — 행동 태그 (공유용 dist/에만 들어감. 이벤트 목록: docs/develop/분석-이벤트목록.md)
   - 누른 단추 · 본 섹션을 GTM(dataLayer)에 넣기만 함. 어디로 보낼지(GA4 · Amplitude)는 GTM이 정함
   - 이메일처럼 사람을 알아볼 값은 넣지 않음
   - event_params를 먼저 비우는 까닭: GTM은 앞 사건의 값을 기억해서, 비우지 않으면 다음 사건에 섞임
   - __APP_URL__은 build.py가 앱 주소로 바꿈 */
(function () {
  var APP = "__APP_URL__";
  var layer = (window.dataLayer = window.dataLayer || []);

  function track(name, params) {
    var p = { site: "landing" };
    for (var k in params) p[k] = params[k];
    layer.push({ event_params: null });
    layer.push({ event: name, event_params: p });
  }
  window.mrTrack = track;  // signup.js가 씀

  function sectionName(s) {
    return s.id || (s.getAttribute("aria-labelledby") || "").replace(/-title$/, "") || s.classList[0] || "etc";
  }
  // 단추가 있는 자리: 위 줄(nav) · 아래 줄(footer) · 신청 창(signup_dialog) · 섹션 이름
  function placeOf(el) {
    if (el.closest("dialog")) return "signup_dialog";
    if (el.closest("header")) return "nav";
    if (el.closest("footer")) return "footer";
    var s = el.closest("section");
    return s ? sectionName(s) : "etc";
  }

  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("a, button");
    if (!el) return;
    var href = el.href || "";
    var cta = el.getAttribute("data-preview") === "flow" ? "open_demo"
      : el.getAttribute("aria-controls") === "notify-dialog" ? "open_signup"
      : href.split(/[?#]/)[0] === APP ? "open_app" : "";
    if (cta) track("landing_cta_click", { cta: cta, place: placeOf(el) });
    else if (el.hasAttribute("download")) track("brand_download", { file_name: href.split("/").pop() });
  }, true);

  // 궁금할 만한 것: 사람이 눌러 연 것만 셈 (처음부터 열려 있거나, 다른 것을 열어 닫히는 것은 빼고)
  document.querySelectorAll(".qa summary").forEach(function (s, i) {
    s.addEventListener("click", function () {
      if (!s.parentNode.open) track("landing_faq_open", { question_no: i + 1 });
    });
  });

  // 섹션이 화면 가운데에 오면 한 번
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (list) {
      list.forEach(function (x) {
        if (!x.isIntersecting) return;
        io.unobserve(x.target);
        track("landing_section_view", { section: sectionName(x.target) });
      });
    }, { rootMargin: "-50% 0px -50% 0px" });
    document.querySelectorAll("main > section").forEach(function (s) { io.observe(s); });
  }
})();
