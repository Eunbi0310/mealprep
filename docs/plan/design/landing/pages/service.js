/* 서비스 첫 섹션: 스크롤하면 그림이 조금 떠오르며 기울어짐 */
(function () { var a = document.querySelector('[data-sv2art]'); if (!a) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; var busy = false;
  function f() { busy = false; var t = Math.max(0, Math.min(1, scrollY / (innerHeight * 0.6)));
    a.style.setProperty('--sy', (-t * 60).toFixed(1) + 'px'); a.style.setProperty('--sr', (t * 3).toFixed(2) + 'deg'); }
  addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(f); } }, { passive: true }); f(); })();

/* 한 주 이야기: 멈춘 화면에서 스크롤한 만큼 장면을 바꾸고, 도시락 다섯 통의 모습(shut 뚜껑 닫힘 · ate 먹음 · left 남음 · gone 없음)을 맞춤 */
(function () { var w = document.querySelector('[data-wk]'); if (!w) return;
  var li = w.querySelectorAll('.wk__row li'), last = -1;
  var looks = [['', '', '', '', ''], ['shut', 'shut', 'shut', 'shut', 'shut'], ['ate', 'ate', '', '', ''], ['ate', 'ate', 'ate', 'ate', 'left'], ['', '', '', '', 'gone']];
  function f() { var run = w.offsetHeight - innerHeight, t = Math.max(0, Math.min(.999, -w.getBoundingClientRect().top / run)), p = Math.floor(t * looks.length);
    if (p === last) return; last = p; w.dataset.p = p; li.forEach(function (e, i) { e.className = looks[p][i]; }); }
  addEventListener('scroll', f, { passive: true }); addEventListener('resize', f); f(); })();

/* 궁금할 만한 것: 하나를 열면 열려 있던 것은 닫음 (details의 name을 모르는 옛 브라우저용) */
document.querySelectorAll('.qa details').forEach(function (d, i, all) {
  d.addEventListener('toggle', function () { if (d.open) all.forEach(function (o) { if (o !== d) o.open = false; }); }); });
