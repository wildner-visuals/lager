/* Passwort-Auge: Jedes Passwortfeld (input type=password) bekommt ein Auge, mit dem man den Text zum Gegenprüfen
   ein- und ausblenden kann. Einbau: <script src="passwort-auge.js" defer></script>
   Greift auch bei Feldern, die erst später von der App eingefügt werden. Ändert das Layout nicht:
   das Auge liegt absolut über dem rechten Rand des Feldes. */
(function () {
  'use strict';
  var SVG = function (zu) {
    return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (zu ? '<path d="M3 3l18 18"/><path d="M10.6 6.2A10.7 10.7 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3.1 3.9"/><path d="M6.6 7.6A16.6 16.6 0 0 0 2.5 12S6 18 12 18c1.5 0 2.8-.4 4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'
        : '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>') + '</svg>';
  };

  function bauen(inp) {
    if (inp.dataset.auge) return;
    inp.dataset.auge = '1';
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'pw-auge';
    b.setAttribute('aria-label', 'Passwort anzeigen');
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = SVG(false);
    b.style.cssText = 'position:absolute;width:36px;height:36px;padding:0;margin:0;border:0;border-radius:8px;background:transparent;color:inherit;opacity:.7;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:5;-webkit-tap-highlight-color:transparent;touch-action:manipulation';
    inp.insertAdjacentElement('afterend', b);
    inp.style.paddingRight = '44px';

    function platz() {
      if (!inp.isConnected) { b.remove(); return; }
      if (!inp.offsetWidth || !inp.offsetHeight) { b.style.display = 'none'; return; }
      b.style.display = 'flex';
      b.style.left = (inp.offsetLeft + inp.offsetWidth - 40) + 'px';
      b.style.top = (inp.offsetTop + (inp.offsetHeight - 36) / 2) + 'px';
    }
    b.addEventListener('click', function (e) {
      e.preventDefault();
      var sichtbar = inp.type === 'password';
      inp.type = sichtbar ? 'text' : 'password';
      b.innerHTML = SVG(sichtbar);
      b.setAttribute('aria-label', sichtbar ? 'Passwort verbergen' : 'Passwort anzeigen');
      b.setAttribute('aria-pressed', sichtbar ? 'true' : 'false');
      inp.focus();
    });
    // Beim Absenden wieder verbergen, damit nichts offen stehen bleibt
    if (inp.form) inp.form.addEventListener('submit', function () { if (inp.type === 'text') { inp.type = 'password'; b.innerHTML = SVG(false); b.setAttribute('aria-pressed', 'false'); } });
    platz();
    window.addEventListener('resize', platz);
    inp.addEventListener('focus', platz);
    if (window.ResizeObserver) new ResizeObserver(platz).observe(inp);
    setTimeout(platz, 300);
    setTimeout(platz, 1200);
  }

  function suchen(wurzel) {
    var felder = (wurzel.querySelectorAll ? wurzel.querySelectorAll('input[type=password]') : []);
    for (var i = 0; i < felder.length; i++) bauen(felder[i]);
  }
  function start() {
    suchen(document);
    new MutationObserver(function (liste) {
      for (var i = 0; i < liste.length; i++) {
        var neu = liste[i].addedNodes;
        for (var j = 0; j < neu.length; j++) if (neu[j].nodeType === 1) { if (neu[j].matches && neu[j].matches('input[type=password]')) bauen(neu[j]); suchen(neu[j]); }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
