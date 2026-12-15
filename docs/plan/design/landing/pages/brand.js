/* 브랜드 기호: 여덟 칸이 하나씩 채워지는 움직임 */
(function () { var m = document.querySelector('[data-mark]'); if (!m) return; var c = m.querySelectorAll('i'), n = 0;
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(k) { c.forEach(function (e, i) { e.className = i < k - 1 ? 'on' : (i === k - 1 ? 'now' : ''); }); }
  if (still) { draw(7); return; }
  setInterval(function () { n = n >= 8 ? 0 : n + 1; draw(n); }, 700); })();
