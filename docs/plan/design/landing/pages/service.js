/* 서비스 첫 섹션: 스크롤하면 그림이 조금 떠오르며 기울어짐 */
(function () { var a = document.querySelector('[data-sv2art]'); if (!a) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; var busy = false;
  function f() { busy = false; var t = Math.max(0, Math.min(1, scrollY / (innerHeight * 0.6)));
    a.style.setProperty('--sy', (-t * 60).toFixed(1) + 'px'); a.style.setProperty('--sr', (t * 3).toFixed(2) + 'deg'); }
  addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(f); } }, { passive: true }); f(); })();
