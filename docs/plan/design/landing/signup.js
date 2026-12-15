/* MealRoutine 랜딩 — 출시 알림 신청 창의 보내기 (공유용 dist/index.html에만 들어감. 창 열고 닫기는 본문에 있음)
   - 이메일 + 동의만 Supabase prelaunch_signups 표에 넣음. 공개 키로는 넣기만 되고 읽을 수 없음
   - 같은 이메일을 다시 넣어도(409) 똑같이 완료 화면을 보여 줌 → 누가 신청했는지 알아낼 수 없게
   - 성공하면 GTM에 prelaunch_signup 사건만 보냄 (이메일은 보내지 않음)
   - 봇 막기: 화면에 안 보이는 website 칸이 채워지면 보내지 않음
   - __SUPABASE_URL__·__SUPABASE_KEY__는 build.py가 supabase.json 값으로 바꿈 */
(function () {
  var URL = "__SUPABASE_URL__/rest/v1/prelaunch_signups";
  var KEY = "__SUPABASE_KEY__";
  var CONSENT = "2026-12-14";
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  document.querySelectorAll("form[data-signup]").forEach(function (form) {
    var input = form.querySelector("input[name=email]");
    var agree = form.querySelector("input[name=agree]");
    var trap = form.querySelector("input[name=website]");
    var btn = form.querySelector("button[type=submit]");
    var msg = form.querySelector(".lp-notify__msg");
    var place = form.getAttribute("data-place") || "etc";

    var dlg = form.closest("dialog");
    var panel = dlg.querySelector("[data-done]");
    var title = panel.querySelector("h3");
    var boxes = panel.querySelectorAll(".lp-box");

    // 신청 칸을 완료 화면으로 바꾸고 도시락에 체크를 채움
    function showDone() {
      form.reset(); say("");
      form.hidden = true; panel.hidden = false;
      dlg.setAttribute("aria-labelledby", "done-title");
      dlg.removeAttribute("aria-describedby");
      title.focus();
      panel.getBoundingClientRect();  // 체크 없는 모습을 먼저 그려야 움직임이 보임
      boxes.forEach(function (b) { b.classList.add("is-eat"); });
    }
    // 창을 닫으면 다음에 열 때 신청 칸부터
    dlg.addEventListener("close", function () {
      form.hidden = false; panel.hidden = true;
      dlg.setAttribute("aria-labelledby", "notify-title");
      dlg.setAttribute("aria-describedby", "notify-desc");
      boxes.forEach(function (b) { b.classList.remove("is-eat"); });
      say(""); input.removeAttribute("aria-invalid");
    });

    function say(text, isError) {
      msg.textContent = text;
      msg.classList.toggle("is-error", !!isError);
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = (input.value || "").trim();
      input.removeAttribute("aria-invalid");
      if (!EMAIL.test(email) || email.length > 254) {
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return say("이메일 주소를 다시 확인해 주세요", true);
      }
      if (!agree.checked) { agree.focus(); return say("동의에 체크해야 신청돼요", true); }
      if (trap && trap.value) return showDone();

      btn.disabled = true;
      say("보내는 중이에요…");
      fetch(URL, {
        method: "POST",
        headers: { "apikey": KEY, "Content-Type": "application/json", "Prefer": "return=minimal" },
        body: JSON.stringify({ email: email, agreed: true, consent_version: CONSENT, place: place, page: "landing" })
      }).then(function (r) {
        if (r.status === 201 || r.status === 409) {
          if (dlg.open) showDone(); else form.reset();
          (window.dataLayer = window.dataLayer || []).push({ event: "prelaunch_signup", signup_place: place });
        } else {
          say("지금은 신청이 안 돼요. 잠시 뒤 다시 눌러 주세요", true);
        }
      }).catch(function () {
        say("인터넷 연결을 확인하고 다시 눌러 주세요", true);
      }).then(function () { btn.disabled = false; });
    });
  });
})();
