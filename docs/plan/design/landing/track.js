/* MealRoutine 랜딩 — 버튼 누른 수 기록 (공유용 dist/index.html에만 들어감)
   - 누가 눌렀는지는 남기지 않음: 버튼 이름·자리·페이지·시각만 Supabase button_clicks 표에 쌓음
   - 기록에 실패해도 화면 움직임과 버튼 이동은 막지 않음
   - __SUPABASE_URL__·__SUPABASE_KEY__는 build.py가 supabase.json 값으로 바꿈 */
(function () {
  var URL = "__SUPABASE_URL__/rest/v1/button_clicks";
  var KEY = "__SUPABASE_KEY__";
  // 자리: top 맨 위 메뉴 줄, hero 첫 화면, bottom 맨 아래 시작 구역, try 미리 써 보기, 그 밖은 구역 id
  function place(btn) {
    if (btn.closest("header")) return "top";
    if (btn.closest(".lp-hero")) return "hero";
    if (btn.closest("#start, #together")) return "bottom";
    var sec = btn.closest("section[id]");
    return sec ? sec.id.slice(0, 20) : "etc";
  }

  function send(btn) {
    var body = JSON.stringify({
      button: (btn.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40) || "(이름 없음)",
      place: place(btn),
      page: "landing"
    });
    try {
      fetch(URL, {
        method: "POST",
        keepalive: true,
        headers: { "apikey": KEY, "Content-Type": "application/json", "Prefer": "return=minimal" },
        body: body
      }).catch(function () {});
    } catch (e) { /* 기록 실패는 무시 */ }
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest(".lp-btn");
    if (btn) send(btn);
  }, true);
})();
