(() => {
  'use strict';

  // ---- Einstellungen ----------------------------------------------------
  const PIN = '1234';                 // Code für die verantwortliche Person – bitte ändern
  const STORE_KEY = 'lager.v1';
  const LOW_FACTOR = 2;               // gelb, wenn bis zum Doppelten der Bestell-Grenze
  // Mengen: 1, 2, 3, 4, 5, dann in 5er-Schritten: 10, 15, 20 …
  const qtyUp = (q) => (q < 5 ? q + 1 : q + 5);
  const qtyDown = (q) => (q <= 5 ? Math.max(1, q - 1) : q - 5);

  // Neuigkeiten-Fenster: bei jeder spürbaren Änderung Kennung und Punkte ersetzen
  const NEWS_ID = '2027-01-01-fluessig';
  const NEWS = [
    ['Flüssiger:', 'Der Hintergrund läuft beim Scrollen und Tippen weiter, ohne zu stocken.'],
    ['Oben auf einen Blick:', 'Du siehst sofort, ob etwas bestellt werden muss und wie voll das Lager ist.'],
    ['In Worten:', 'Auf den Kacheln steht jetzt „Bestellen“ oder „Wird knapp“, nicht mehr nur eine Farbe.'],
  ];

  // Startbestand – Mengen und Grenzen bitte anpassen
  const SEED = [
    { id: 'hand-desinfektion', name: 'Händedesinfektion (Flasche für unterwegs)', icon: '🧴', stock: 0, threshold: 10, group: 'Desinfektion', codes: [] },
    { id: 'flaechen', name: 'Flächendesinfektion', icon: '🧽', stock: 0, threshold: 3, group: 'Desinfektion', codes: [] },
    { id: 'hand-spender', name: 'Händedesinfektion (Spender)', icon: '🫧', stock: 0, threshold: 2, group: 'Desinfektion', codes: [] },
    { id: 'hand-s', name: 'Handschuhe S', icon: '🧤', stock: 0, threshold: 2, group: 'Handschuhe', codes: [] },
    { id: 'hand-m', name: 'Handschuhe M', icon: '🧤', stock: 0, threshold: 2, group: 'Handschuhe', codes: [] },
    { id: 'hand-l', name: 'Handschuhe L', icon: '🧤', stock: 0, threshold: 2, group: 'Handschuhe', codes: [] },
    { id: 'hand-xl', name: 'Handschuhe XL', icon: '🧤', stock: 0, threshold: 2, group: 'Handschuhe', codes: [] },
    { id: 'kuechenrolle', name: 'Küchenrolle', icon: '🧻', stock: 0, threshold: 4, group: 'Papier & Hygiene', codes: [] },
    { id: 'klopapier', name: 'Klopapier', icon: '🧻', stock: 0, threshold: 6, group: 'Papier & Hygiene', codes: [] },
    { id: 'klarspueler', name: 'Klarspüler', icon: '💧', stock: 0, threshold: 1, group: 'Spülmaschine', codes: [] },
    { id: 'spuelsalz', name: 'Geschirrspülsalz', icon: '🧂', stock: 0, threshold: 2, group: 'Spülmaschine', codes: [] },
    { id: 'gelbe-saecke', name: 'Gelbe Säcke', icon: '🟨', stock: 0, threshold: 2, group: 'Müllsäcke', codes: [] },
    { id: 'weisse-saecke', name: 'Weiße Säcke', icon: '⬜', stock: 0, threshold: 2, group: 'Müllsäcke', codes: [] }
  ];

  // ---- Speicher -------------------------------------------------------
  // Gerät (localStorage) + gemeinsamer Bestand in Supabase (Tabelle lager_bestand, Zeile 'main').
  // Öffentlicher Schlüssel ist für den Browser gedacht; die Zugriffsregeln stehen in der Datenbank.
  const CLOUD = {
    url: 'https://oyesontlhecbtqshhgtk.supabase.co',
    key: 'sb_publishable_18GRmrCwrUodSpv_-oZXGQ_VgpPFkkk',
    table: 'lager_bestand'
  };
  const Store = {
    load() {
      try {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) { /* kaputter Speicher → neu anlegen */ }
      return { products: structuredClone(SEED), log: [] };
    },
    save(data) { localStorage.setItem(STORE_KEY, JSON.stringify(data)); }
  };
  let data = Store.load();
  // „base“ = letzter Stand, den dieses Gerät mit dem Server gemeinsam hatte. Nur die Änderungen
  // seitdem werden auf den Serverstand übertragen, nie der ganze Gerätestand.
  const BASE_KEY = STORE_KEY + '.base';
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let base;
  try { base = JSON.parse(localStorage.getItem(BASE_KEY)); } catch (e) { base = null; }
  const saveBase = () => localStorage.setItem(BASE_KEY, JSON.stringify(base));
  if (!base || !Array.isArray(base.products)) { base = clone(data); saveBase(); }

  // Vergleich unabhängig von der Reihenfolge der Felder (die Datenbank sortiert um)
  const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x))
    ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x);
  const hasChanges = () => stable(data) !== stable(base);

  const logKey = (m) => `${m.t}|${m.id}|${m.delta}`;
  // Schreibversuche ohne Antwort: Das Netz kann abreißen, nachdem der Server schon gespeichert hat.
  // Ohne diesen Merker würde dieselbe Buchung beim nächsten Abgleich noch einmal abgezogen.
  const TRY_KEY = STORE_KEY + '.versuch';
  let versuche;
  try { versuche = JSON.parse(localStorage.getItem(TRY_KEY)) || []; } catch (e) { versuche = []; }
  const saveTry = () => { try { localStorage.setItem(TRY_KEY, JSON.stringify(versuche)); } catch (e) { /* nur im Arbeitsspeicher */ } };
  function angekommen(remote) {
    const da = new Set((remote.log || []).map(logKey));
    return [...versuche].reverse().find((v) => stable(v.merged) === stable(remote) || (v.neu.length && v.neu.every((k) => da.has(k))));
  }

  // Überträgt die Änderungen von „from“ nach „to“ auf den Stand „onto“
  function merge(from, to, onto) {
    const index = (list) => new Map(list.map((p) => [p.id, p]));
    const was = index(from.products), now = index(to.products), there = index(onto.products);
    const products = [];
    onto.products.forEach((r) => {
      const b = was.get(r.id), l = now.get(r.id);
      if (!l) { if (!b) products.push(r); return; }        // hier gelöscht → weg
      if (!b) return products.push(r);
      const p = { ...r };
      ['name', 'icon', 'threshold', 'codes', 'group', 'pack', 'gezaehlt'].forEach((k) => { if (stable(l[k]) !== stable(b[k])) p[k] = l[k]; });
      p.stock = Math.max(0, r.stock + l.stock - b.stock);  // Mengen werden addiert, nicht ersetzt
      products.push(p);
    });
    // neu angelegte Produkte; was auf dem Server gelöscht wurde, bleibt gelöscht
    to.products.forEach((p) => { if (!was.has(p.id) && !there.has(p.id)) products.push(p); });
    const key = logKey;
    const known = new Set([...(from.log || []), ...(onto.log || [])].map(key));
    const log = [...(to.log || []).filter((m) => !known.has(key(m))), ...(onto.log || [])]
      .sort((x, y) => String(y.t).localeCompare(String(x.t))).slice(0, 200);
    return { products, log };
  }

  const cloudHeaders = { apikey: CLOUD.key, 'Content-Type': 'application/json' };
  const cloudRow = `${CLOUD.url}/rest/v1/${CLOUD.table}?id=eq.main`;
  async function cloudFetch() {
    const r = await fetch(`${cloudRow}&select=data,updated_at`, { headers: cloudHeaders, cache: 'no-store' });
    if (!r.ok) throw new Error('lesen');
    const rows = await r.json();
    if (!rows[0]) throw new Error('keine Zeile');
    return rows[0];
  }
  // Schreibschutz (29.12.2026): Sobald supabase-lager-schreibschutz.sql gelaufen ist, prüft die Datenbank den Lager-Code.
  // Bis dahin gibt es die Funktion dort nicht (404), dann gilt der bisherige Weg.
  const CODE_KEY = STORE_KEY + '.code';
  let codeAbgelehnt = false;
  function lagerCode(fragen) {
    let c = localStorage.getItem(CODE_KEY) || '';
    if (!c && fragen && !codeAbgelehnt) {
      c = (window.prompt('Zum Speichern bitte einmal den Lager-Code eingeben (bekommst du von der verantwortlichen Person):') || '').trim();
      if (c) localStorage.setItem(CODE_KEY, c); else codeAbgelehnt = true;   // erst beim nächsten Öffnen wieder fragen
    }
    return c;
  }
  async function schreibenMitCode(value, seen, code) {
    const r = await fetch(`${CLOUD.url}/rest/v1/rpc/lager_schreiben`, {
      method: 'POST', headers: cloudHeaders,
      body: JSON.stringify({ p_code: code, p_data: value, p_seen: seen })
    });
    if (r.status === 404) return null;                       // Schutz noch nicht eingerichtet
    if (r.ok) return (await r.json()) === true;
    const m = await r.text();
    if (m.includes('lager_code_falsch')) { localStorage.removeItem(CODE_KEY); throw new Error('code'); }
    throw new Error('schreiben');
  }
  // Schreibt nur, wenn seit dem Lesen niemand anderes geschrieben hat
  async function cloudWrite(value, seen) {
    const mit = await schreibenMitCode(value, seen, lagerCode(false));
    if (mit !== null) return mit;
    const guard = seen ? `eq.${encodeURIComponent(seen)}` : 'is.null';
    const r = await fetch(`${cloudRow}&updated_at=${guard}`, {
      method: 'PATCH',
      headers: { ...cloudHeaders, Prefer: 'return=representation' },
      body: JSON.stringify({ data: value, updated_at: new Date().toISOString() })
    });
    if (!r.ok) throw new Error('schreiben');
    return (await r.json()).length > 0;
  }
  function syncStatus(msg) { const el = $('sync'); if (el) el.textContent = msg; }

  async function syncOnce() {
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await cloudFetch();
      const remote = row.data && Array.isArray(row.data.products) ? row.data : null;
      const alt = remote && angekommen(remote);
      if (alt) {   // der Versuch von vorhin war doch angekommen: nur noch Späteres senden
        data = merge(alt.sent, data, alt.merged); base = clone(alt.merged); versuche = [];
        Store.save(data); saveBase(); saveTry();
      }
      const sent = clone(data);
      const pending = !remote || stable(sent) !== stable(base);
      const merged = remote ? (pending ? merge(base, sent, remote) : remote) : sent;
      if (pending) {
        const vorher = new Set((base.log || []).map(logKey));
        versuche = [...versuche.slice(-4), { sent, merged: clone(merged), neu: (sent.log || []).map(logKey).filter((k) => !vorher.has(k)) }]; saveTry();
        if (!(await cloudWrite(merged, row.updated_at))) { versuche.pop(); saveTry(); continue; }  // jemand war schneller
      }
      data = merge(sent, data, merged);   // inzwischen Getipptes bleibt erhalten
      base = clone(merged); versuche = [];
      Store.save(data); saveBase(); saveTry();
      return;
    }
    throw new Error('zu viele gleichzeitige Änderungen');
  }

  // Immer nur ein Abgleich zur Zeit
  let syncing = null, again = false;
  function sync() {
    if (syncing) { again = true; return syncing; }
    syncing = (async () => {
      try {
        do { again = false; await syncOnce(); } while (again || hasChanges());
        syncStatus('');
        refreshOpen();
      } catch (e) {
        if (e.message === 'code') {
          versuche = []; saveTry();                          // abgelehnt heißt: sicher nicht gespeichert
          if (lagerCode(true)) { again = false; setTimeout(sync, 0); }
          syncStatus('Nicht gesendet – der Lager-Code fehlt oder ist falsch. App neu öffnen und Code eingeben.');
          return;
        }
        syncStatus(hasChanges() ? 'Nicht gesendet – wird erneut versucht' : 'Keine Verbindung – Stand nur auf diesem Gerät');
      } finally { syncing = null; }
    })();
    return syncing;
  }

  const save = () => {
    // Voller Speicher darf die Buchung nicht abbrechen, sonst tippt man noch einmal und bucht doppelt
    try { Store.save(data); } catch (e) { setTimeout(() => toast('Der Speicher auf diesem Gerät ist voll. Die Änderung wird nur online gesichert.'), 0); }
    sync();
  };
  window.addEventListener('online', sync);
  // Alle 30 Sekunden abgleichen, solange die App offen ist und nichts offen bearbeitet wird
  setInterval(() => {
    if (document.hidden || document.querySelector('.sheet:not([hidden])')) return;
    sync();
  }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

  // ---- Hilfen ---------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const norm = (s) => String(s).trim().toLowerCase();

  // Kasten-Artikel (mit „pack“, z. B. Wasser 12 Flaschen): gezählt werden volle Kästen,
  // Grenze und Anzeige in Kästen. Ohne „pack“ zählt das Stück.
  const units = (p) => (p.pack ? Math.floor(p.stock / p.pack) : p.stock);
  const unitWord = (p) => (p.pack ? 'Kästen' : 'Stück');
  function amount(p) {
    if (!p.pack) return String(p.stock);
    const full = units(p), rest = p.stock % p.pack;
    return `${full} ${full === 1 ? 'Kasten' : 'Kästen'}${rest ? ' · ' + rest + ' Fl.' : ''}`;
  }
  function status(p) {
    const n = units(p);
    if (n <= p.threshold) return 'alarm';
    if (n <= p.threshold * LOW_FACTOR) return 'low';
    return 'ok';
  }
  // ---- Reichweite aus dem Verbrauch -------------------------------------
  // Entnahmen der letzten 8 Wochen. Wurde eine Entnahme kurz danach in gleicher Menge zurückgebucht
  // („Rückgängig“), zählt sie nicht. Unter 7 Tagen oder 2 Entnahmen gibt es keine Schätzung.
  const TAG = 864e5, FENSTER = 56;
  function verbrauch(p) {
    if (!data.log.length) return 0;
    const jetzt = Date.now();
    const start = Math.max(jetzt - FENSTER * TAG, Math.min(...data.log.map((m) => Date.parse(m.t))));
    const tage = (jetzt - start) / TAG;
    if (tage < 7) return 0;
    const alle = data.log.filter((m) => m.id === p.id && Date.parse(m.t) >= start).map((m) => ({ t: Date.parse(m.t), d: m.delta }));
    const raus = alle.filter((m) => m.d < 0).sort((a, b) => a.t - b.t);
    alle.filter((m) => m.d > 0).forEach((z) => {
      const i = raus.findIndex((r) => r.d === -z.d && z.t >= r.t && z.t - r.t < 120000);
      if (i >= 0) raus.splice(i, 1);
    });
    return raus.length < 2 ? 0 : raus.reduce((a, m) => a - m.d, 0) / tage;   // Stück pro Tag
  }
  const reichtTage = (p) => { const v = verbrauch(p); return v && p.stock > 0 ? p.stock / v : null; };
  function reichtText(p) {
    const t = reichtTage(p);
    if (t === null) return '';
    if (t < 1.5) return 'reicht noch ca. 1 Tag';
    if (t < 11) return `reicht noch ca. ${Math.round(t)} Tage`;
    if (t < 84) return `reicht noch ca. ${Math.round(t / 7)} Wochen`;
    return 'reicht noch über 3 Monate';
  }
  const KNAPP = 14;   // unter zwei Wochen gilt als knapp, auch wenn die Grenze noch nicht erreicht ist
  const knapp = (p) => { const t = reichtTage(p); return t !== null && t <= KNAPP; };
  // Vorschlag: so viel, dass es wieder über der gelben Grenze liegt und etwa vier Wochen reicht
  function vorschlag(p) {
    const je = p.pack || 1, ziel = Math.max(p.threshold * LOW_FACTOR + 1, Math.ceil(verbrauch(p) * 28 / je));
    return Math.max(1, ziel - units(p));
  }
  const vorschlagText = (p) => { const n = vorschlag(p); return `${n} ${p.pack ? (n === 1 ? 'Kasten' : 'Kästen') : 'Stück'}`; };
  function bestellText() {
    const zeile = (p) => {
      return `• ${p.name}: ${vorschlagText(p)} (noch ${amount(p)} da${p.stock > 0 && reichtText(p) ? ', ' + reichtText(p) : ''})`;
    };
    const jetzt = data.products.filter((p) => status(p) === 'alarm');
    const bald = data.products.filter((p) => status(p) !== 'alarm' && (status(p) === 'low' || knapp(p)));
    const datum = new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
    return [`Bestellliste Lager, ${datum}`,
      ...(jetzt.length ? ['', 'Jetzt bestellen:', ...jetzt.map(zeile)] : []),
      ...(bald.length ? ['', 'Wird bald knapp:', ...bald.map(zeile)] : [])].join('\n');
  }
  async function bestellungTeilen() {
    const text = bestellText();
    try {
      if (navigator.share) return await navigator.share({ text });
      await navigator.clipboard.writeText(text);
      toast('Bestellliste kopiert');
    } catch (e) {
      if (e.name !== 'AbortError') toast('Teilen ging nicht. Bitte noch einmal versuchen.');
    }
  }

  const statusText = { alarm: 'Bestellen!', low: 'bald bestellen', ok: 'genug da' };

  // Hinweis unten; mit „undo“ gibt es einen Knopf „Rückgängig“ (bleibt dann etwas länger stehen)
  let toastTimer;
  function toast(msg, undo) {
    const t = $('toast');
    t.textContent = msg;
    if (undo) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'toast-undo'; b.textContent = 'Rückgängig';
      b.addEventListener('click', () => { clearTimeout(toastTimer); t.hidden = true; undo(); }, { once: true });
      t.append(b);
    }
    t.hidden = false;
    t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), undo ? 5000 : 2200);
  }
  // Kurzes Aufleuchten einer Kachel nach einer Buchung
  function flashTile(id) {
    const el = document.querySelector(`.tile[data-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }

  function logMove(p, delta) {
    data.log.unshift({ t: new Date().toISOString(), id: p.id, name: p.name, icon: p.icon, delta });
    data.log = data.log.slice(0, 200);
  }

  const byId = (id) => data.products.find((p) => p.id === id);
  // Nach einem Abgleich Anzeige und offenes Produkt auf den neuen Stand bringen
  function refreshOpen() {
    renderAll();
    if (!current || closePick) return;
    const fresh = byId(current.id);
    if (!fresh) return closeSheet();
    current = fresh;
    renderSheet();
  }

  // asCrates: bei Kasten-Artikeln wurde in Kästen gebucht (delta bleibt in Flaschen)
  // isUndo: Gegenbuchung aus „Rückgängig“ (bietet selbst kein Rückgängig an)
  function move(target, delta, asCrates, isUndo) {
    const p = byId(target.id);
    if (!p) return toast('Das Produkt gibt es nicht mehr');
    const before = p.stock;
    p.stock = Math.max(0, p.stock + delta);
    const real = p.stock - before;
    if (real === 0) return toast('Nichts mehr da zum Herausnehmen');
    logMove(p, real);
    save();
    // Häufigster Ablauf: Kachel → Buchen → fertig. Das Blatt schließt sich selbst,
    // außer ein gescannter Code soll noch verbunden werden.
    // Eingeräumtes fliegt sichtbar in sein Fach
    const fach = real > 0 && !isUndo && !$('sheet').hidden && document.querySelector(`.tile[data-id="${CSS.escape(p.id)}"]`);
    if (fach && fach.offsetParent && $('btn-in').offsetParent) {
      const r = fach.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) window.Feinschliff?.bogen($('btn-in'), fach, { inhalt: `<span class="flug">${esc(p.icon)}</span>` });
    }
    if (current && !pendingCode) closeSheet();
    else if (current) { current = p; renderSheet(); }
    renderAll();
    flashTile(p.id);
    if (navigator.vibrate) navigator.vibrate(12);
    const n = Math.abs(real);
    let what = `${n} ×`;
    if (p.pack) {
      const crates = asCrates && n % p.pack === 0;
      const c = crates ? n / p.pack : n;
      what = crates ? `${c} ${c === 1 ? 'Kasten' : 'Kästen'}` : `${c} ${c === 1 ? 'Flasche' : 'Flaschen'}`;
    }
    if (isUndo) return toast(`Zurückgenommen: ${p.name}`);
    toast(`${what} ${p.name} ${real < 0 ? 'entnommen' : 'eingeräumt'}`, () => move(p, -real, asCrates, true));
  }

  // ---- Ausgabe-Ansicht ------------------------------------------------
  let nurKnapp = false;
  // Heute entnommen: Zusammenfassung oben auf der Ausgabe-Ansicht
  function renderHeuteEntnommen() {
    const tag = heuteIso();
    const m = new Map();
    // Ortszeit statt UTC, und eine gleich wieder zurückgebuchte Entnahme zählt nicht
    const heute = data.log.filter((x) => ortsTag(new Date(x.t)) === tag).map((x) => ({ id: x.id, t: Date.parse(x.t), d: x.delta }));
    const raus = heute.filter((x) => x.d < 0).sort((a, b) => a.t - b.t);
    heute.filter((x) => x.d > 0).forEach((z) => {
      const i = raus.findIndex((r) => r.id === z.id && r.d === -z.d && z.t >= r.t && z.t - r.t < 120000);
      if (i >= 0) raus.splice(i, 1);
    });
    raus.forEach((x) => {
      const p = byId(x.id);
      if (p) m.set(p, (m.get(p) || 0) - x.d);
    });
    const el = $('heute-entnommen');
    el.hidden = !m.size;
    el.textContent = m.size ? 'Heute entnommen: ' + [...m].map(([p, c]) => `${c}× ${p.name}${p.pack ? ' (Fl.)' : ''}`).join(', ') : '';
  }
  // Lage in einem Satz: Muss bestellt werden, und wie viel vom Lager ist gut gefüllt?
  function renderLage() {
    const alle = data.products.length, rot = data.products.filter((p) => status(p) === 'alarm'), gelb = data.products.filter((p) => status(p) === 'low').length;
    const gut = alle - rot.length - gelb;
    $('lage').hidden = !alle;
    $('lage').className = 'lage' + (rot.length ? '' : ' gut');
    const namen = rot.slice(0, 2).map((p) => p.name).join(', ') + (rot.length > 2 ? ` und ${rot.length - 2} weitere` : '');
    const html = `${rot.length ? '' : '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><path d="M15 24.5l6.5 6.5L33.5 18" pathLength="1"/></svg>'}
      <div><b>${rot.length ? `${rot.length === 1 ? 'Ein Produkt' : rot.length + ' Produkte'} bestellen` : 'Alles da'}</b>
      <p>${rot.length ? esc(namen) : gelb ? `${gelb} ${gelb === 1 ? 'Produkt wird' : 'Produkte werden'} bald knapp` : 'Nichts zu bestellen'}</p>
      <div class="lage-balken" aria-hidden="true">${[['ok', gut], ['low', gelb], ['alarm', rot.length]].filter((x) => x[1]).map(([k, n]) => `<i class="${k}" style="flex-grow:${n}"></i>`).join('')}</div>
      <small>${gut} von ${alle} gut gefüllt</small></div>`;
    if ($('lage').dataset.alt !== html) { $('lage').innerHTML = html; $('lage').dataset.alt = html; }   // nur bei Änderung, sonst zeichnet sich der Haken bei jedem Tippen neu
  }
  function renderTiles() {
    renderLage();
    renderHeuteEntnommen();
    const offen = data.products.filter((p) => status(p) === 'alarm').length;
    $('nav-zahl').textContent = offen; $('nav-zahl').hidden = !offen;
    const q = norm($('search').value);
    const anzahlKnapp = data.products.filter(knapp).length;
    if (!anzahlKnapp) nurKnapp = false;
    const filter = $('b-knapp');
    filter.hidden = !anzahlKnapp;
    filter.setAttribute('aria-pressed', String(nurKnapp));
    filter.textContent = nurKnapp ? 'Alle zeigen' : `⏳ Bald leer (${anzahlKnapp})`;
    const list = data.products.filter((p) => (!nurKnapp || knapp(p)) && (!q || norm(p.name).includes(q) || norm(p.icon).includes(q)));
    // nach Gruppen sortieren, in der Reihenfolge ihres ersten Auftretens; ohne Gruppe ganz unten
    const groups = new Map();
    list.forEach((p) => {
      const g = p.group || 'Sonstiges';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(p);
    });
    const ordered = [...groups].sort(([a], [b]) => (a === 'Sonstiges') - (b === 'Sonstiges'));
    let n = 0;
    $('tiles').innerHTML = ordered.map(([g, items]) => `<section class="group">
        <h3 class="group-title"><span>${esc(g)}</span><span class="cnt">${items.length}</span></h3>
        <div class="tile-grid">${items.map((p) => {
          const s = status(p);
          return `<button class="tile ${s}" style="--i:${Math.min(n++, 14)}" data-id="${esc(p.id)}" aria-label="${esc(p.name)}">
            <span class="ico">${esc(p.icon)}</span>
            <span class="name">${esc(p.name)}</span>
            <span class="num">${esc(amount(p))}</span>
            ${s === 'alarm' ? `<span class="wort alarm">${p.stock ? 'Bestellen' : 'Leer, bestellen'}</span>` : s === 'low' && !knapp(p) ? '<span class="wort low">Wird knapp</span>' : ''}
            ${knapp(p) ? `<span class="reicht">${esc(reichtText(p).replace('reicht noch', 'noch'))}</span>` : ''}
          </button>`;
        }).join('')}</div>
      </section>`).join('') || `<div class="empty"><span class="empty-ico" aria-hidden="true">🔎</span>
        <p>Zu „${esc($('search').value.trim())}“ gibt es kein Produkt.</p>
        <button type="button" class="big-btn secondary" data-clear>Suche leeren</button></div>`;
  }

  // ---- Produkt-Blatt --------------------------------------------------
  let current = null;       // aktuell geöffnetes Produkt
  let qty = 1;
  let crateMode = true;     // nur Kasten-Artikel: Menge zählt Kästen statt Flaschen
  let pendingCode = null;   // gescannter, noch unbekannter Code
  function openSheet(p, code) {
    current = p; qty = 1; crateMode = true; pendingCode = code || null;
    renderSheet();
    $('sheet').hidden = false;
  }
  // Nachzählen: Datum je Produkt merken, ab 60 Tagen ohne Zählung gibt es einen Hinweis
  const zaehlText = (p) => {
    if (!p.gezaehlt) return '<span class="muted">Noch nie nachgezählt.</span>';
    const tage = Math.floor((Date.parse(heuteIso()) - Date.parse(p.gezaehlt)) / TAG);
    const txt = tage <= 0 ? 'heute nachgezählt' : `zuletzt vor ${tage} ${tage === 1 ? 'Tag' : 'Tagen'} nachgezählt`;
    return tage > 60 ? `<span class="alt">${txt}, bitte prüfen</span>` : `<span class="muted">${txt}</span>`;
  };
  const ortsTag = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4 || 0).toISOString().slice(0, 10);
  const heuteIso = () => ortsTag(new Date());
  function renderSheet() {
    const p = current;
    $('sheet-head').innerHTML = `<div class="product-head"><span class="ico">${esc(p.icon)}</span>
      <div class="name">${esc(p.name)}</div><div class="num">Im Lager: ${esc(amount(p))}</div>${reichtText(p) ? `<div class="reicht-zeile ${knapp(p) ? 'knapp' : ''}">${esc(reichtText(p))}</div>` : ''}
      <div class="zaehl-zeile">${zaehlText(p)} <button type="button" class="link" data-zaehlt="1">Jetzt nachgezählt</button></div></div>`;
    $('qty').textContent = qty;
    $('unit-pick').hidden = !p.pack;
    $('qty-label').textContent = !p.pack ? 'Menge' : crateMode ? 'Kästen' : 'Flaschen';
    $('unit-pick').querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String((b.dataset.unit === 'crate') === crateMode));
    });
    $('sheet-link').hidden = !pendingCode;
    renderDanach();
  }
  // Vorschau, was nach einer Entnahme in der gewählten Menge übrig bleibt
  function renderDanach() {
    const p = current, n = qty * (p.pack && crateMode ? p.pack : 1), rest = p.stock - n;
    const el = $('danach');
    el.hidden = false;
    el.className = 'danach' + (rest < 0 || status({ ...p, stock: Math.max(0, rest) }) === 'alarm' ? ' knapp' : '');
    el.textContent = rest < 0 ? (p.stock ? `So viel ist nicht da. Es werden nur ${amount(p)} entnommen.` : 'Davon ist nichts mehr da.')
      : `Nach „Entnommen“: ${amount({ ...p, stock: rest })}${status({ ...p, stock: rest }) === 'alarm' ? ', dann bitte bestellen' : ''}`;
  }
  function closeSheet() { if (closePick) closePick(); $('sheet').hidden = true; current = null; pendingCode = null; }

  function linkCode(target, code) {
    const p = byId(target.id);
    if (!code || !p) return;
    data.products.forEach((x) => (x.codes = (x.codes || []).filter((c) => c !== code)));
    p.codes = [...(p.codes || []), code];
    save();
    toast(`Code mit „${p.name}“ verbunden`);
  }

  // ---- Produkt-Auswahl (für unbekannte Codes) -------------------------
  let closePick = null;     // räumt die offene Auswahl wieder weg
  function pickProduct(title, onPick, onNew) {
    if (closePick) closePick();
    $('sheet-head').innerHTML = `<h2 class="sheet-head">${esc(title)}</h2>`;
    $('qty-minus').parentElement.hidden = true;
    $('unit-pick').hidden = true; $('danach').hidden = true;
    $('btn-out').hidden = true; $('btn-in').hidden = true; $('sheet-link').hidden = true;
    const list = document.createElement('div');
    list.id = 'pick-list';
    list.innerHTML = '<button class="big-btn" data-new><svg class="i" aria-hidden="true"><use href="#i-plus"/></svg>Neues Produkt anlegen</button>' + data.products.map((p) =>
      `<button class="big-btn secondary" data-pick="${esc(p.id)}">${esc(p.icon)} ${esc(p.name)}</button>`).join('');
    $('sheet-head').after(list);
    closePick = () => {
      closePick = null;
      list.remove();
      $('qty-minus').parentElement.hidden = false;
      $('btn-out').hidden = false; $('btn-in').hidden = false;
      $('sheet').hidden = true;
    };
    list.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      closePick();
      if ('new' in b.dataset) return onNew();
      onPick(data.products.find((x) => x.id === b.dataset.pick));
    });
    $('sheet').hidden = false;
    return list;
  }

  // Produktname zu einem Barcode in freien Datenbanken suchen (nur die Nummer wird gesendet)
  const LOOKUP_HOSTS = ['world.openfoodfacts.org', 'world.openproductsfacts.org', 'world.openbeautyfacts.org'];
  async function lookupName(code) {
    const ask = async (host) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const r = await fetch(`https://${host}/api/v2/product/${code}.json?fields=product_name,product_name_de,brands,quantity`, { signal: ctrl.signal });
        const p = (await r.json()).product || {};
        const name = (p.product_name_de || p.product_name || '').trim();
        if (!name) throw new Error('unbekannt');
        const brand = String(p.brands || '').split(',')[0].trim();
        const parts = [brand && !norm(name).includes(norm(brand)) ? brand : '', name, (p.quantity || '').replace(/\s+[e℮]$/, '').trim()];
        return parts.filter(Boolean).join(' ');
      } finally { clearTimeout(timer); }
    };
    try { return await Promise.any(LOOKUP_HOSTS.map(ask)); }
    catch (e) { return null; }
  }

  // Unbekannter Code: vorhandenem Produkt zuordnen oder neu anlegen (Name wird online gesucht)
  function unknownCode(code) {
    const isBarcode = /^\d{8,14}$/.test(code);
    let found = isBarcode ? '' : code;   // eingetippter Text ist selbst der Name
    const list = pickProduct(isBarcode ? 'Neuer Code. Suche den Namen online …' : 'Nicht gefunden. Was ist es?',
      (prod) => {
        if (!prod) return;
        if (isBarcode) linkCode(prod, code);
        openSheet(prod);
      },
      () => {
        openEdit(null);
        $('f-name').value = found;
        $('f-codes').value = isBarcode ? code : '';
      });
    if (!isBarcode) return;
    lookupName(code).then((name) => {
      if (!list.isConnected) return;     // Auswahl wurde inzwischen geschlossen
      $('sheet-head').querySelector('h2').textContent = name
        ? 'Neuer Code. Online gefunden:'
        : 'Neuer Code, online nichts gefunden. Was ist es?';
      if (name) { found = name; list.querySelector('[data-new]').textContent = `„${name}“ neu anlegen`; }
    });
  }

  // ---- Scanner --------------------------------------------------------
  let stream = null, scanTimer = null, scanSession = 0;
  // Safari (iPhone) kennt BarcodeDetector nicht – dann liest ZXing die Kamera-Bilder selbst.
  let zxingPromise = null;
  function loadZxing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    if (!zxingPromise) zxingPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
      s.integrity = 'sha384-BzBxP10ZE72aitqj5UMmUsbKFliP/DZqA8Wq+BNNhlIJDGoEd1tpkMYXOg9+n6sB'; s.crossOrigin = 'anonymous';
      s.onload = () => resolve(window.ZXing);
      s.onerror = () => { zxingPromise = null; reject(new Error('zxing')); };
      document.head.appendChild(s);
    });
    return zxingPromise;
  }
  async function makeReader() {
    if ('BarcodeDetector' in window) {
      const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'qr_code', 'upc_a', 'code_39'] });
      return async () => {
        try { const c = await det.detect($('video')); return c.length ? c[0].rawValue : null; }
        catch (e) { return null; }
      };
    }
    const Z = await loadZxing();
    const hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.CODE_128,
      Z.BarcodeFormat.QR_CODE, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.CODE_39]);
    const reader = new Z.MultiFormatReader();
    reader.setHints(hints);
    const canvas = document.createElement('canvas');
    return async () => {
      const v = $('video');
      if (!v.videoWidth) return null;
      canvas.width = v.videoWidth; canvas.height = v.videoHeight;
      canvas.getContext('2d').drawImage(v, 0, 0);
      try {
        const bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)));
        return reader.decode(bitmap).getText();
      } catch (e) { return null; }
      finally { reader.reset(); }
    };
  }
  function findByCode(code) {
    const c = norm(code);
    return data.products.find((p) => (p.codes || []).some((x) => norm(x) === c))
      || data.products.find((p) => norm(p.name) === c);
  }
  function handleCode(raw) {
    const code = String(raw).trim();
    stopScan();
    showView('view-start');
    const p = findByCode(code);
    if (p) return openSheet(p);
    unknownCode(code);
  }
  async function startScan() {
    stopScan();   // zweites Tippen auf „Scannen“ ließ sonst die erste Kamera an
    showView('view-scan');
    $('scan-manual').hidden = false;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $('scan-status').textContent = 'Kamera-Scan geht hier nicht. Bitte unten eintippen.';
      return;
    }
    const session = ++scanSession;
    $('scan-status').textContent = 'Kamera startet …';
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (session !== scanSession) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      $('video').srcObject = stream;
      await $('video').play();
    } catch (e) {
      if (session === scanSession) $('scan-status').textContent = 'Keine Kamera-Freigabe. Bitte unten eintippen.';
      return;
    }
    let readFrame;
    try {
      readFrame = await makeReader();
    } catch (e) {
      if (session === scanSession) $('scan-status').textContent = 'Scanner konnte nicht geladen werden. Bitte unten eintippen.';
      return;
    }
    if (session !== scanSession) return;
    $('scan-status').textContent = 'Halte den Code vor die Kamera.';
    scanTimer = setInterval(async () => {
      if (session !== scanSession) return;
      const code = await readFrame();
      if (code && session === scanSession) handleCode(code);
    }, 400);
  }
  function stopScan() {
    scanSession++;
    clearInterval(scanTimer); scanTimer = null;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  // ---- Verantwortliche ------------------------------------------------
  let unlocked = false;
  function renderManage() {
    if (!unlocked) return;
    const alarms = data.products.filter((p) => status(p) === 'alarm');
    $('alarm-list').innerHTML = alarms.length
      ? alarms.map((p) => `<div class="list-item alarm"><span class="ico">${esc(p.icon)}</span>
          <div class="grow"><b>${esc(p.name)}</b><div class="sub">Vorschlag: ${vorschlagText(p)}${reichtText(p) ? ' · ' + esc(reichtText(p)) : ''}</div></div>
          <span class="num">${esc(amount(p))}</span></div>`).join('')
      : '<p class="hint">Alles gut – nichts zu bestellen.</p>';
    const bald = data.products.filter((p) => status(p) !== 'alarm' && (status(p) === 'low' || knapp(p)));
    if (bald.length) $('alarm-list').innerHTML += `<h3 class="bald">Wird bald knapp</h3>` + bald.map((p) => `<div class="list-item low"><span class="ico">${esc(p.icon)}</span>
        <div class="grow"><b>${esc(p.name)}</b><div class="sub">Vorschlag: ${vorschlagText(p)}${reichtText(p) ? ' · ' + esc(reichtText(p)) : ''}</div></div><span class="num">${esc(amount(p))}</span></div>`).join('');
    $('btn-order').hidden = !alarms.length && !bald.length;
    $('stock-list').innerHTML = data.products.map((p) => {
      const s = status(p);
      return `<div class="list-item ${s}">
        <span class="ico">${esc(p.icon)}</span>
        <div class="grow"><b>${esc(p.name)}</b><div class="sub">${statusText[s]} · Grenze ${p.threshold}${reichtText(p) ? ' · ' + esc(reichtText(p)) : ''}</div></div>
        <span class="num">${esc(amount(p))}</span>
        <button data-edit="${esc(p.id)}" aria-label="${esc(p.name)} bearbeiten"><svg class="i" aria-hidden="true"><use href="#i-stift"/></svg></button></div>`;
    }).join('');
    $('history').innerHTML = data.log.length
      ? data.log.slice(0, 40).map((m) => {
          const d = new Date(m.t);
          const when = d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
          return `<div class="history-line">${when} · ${esc(m.icon)} ${esc(m.name)}: <b>${m.delta < 0 ? '−' + -m.delta : '+' + m.delta}</b></div>`;
        }).join('')
      : '<p class="hint">Noch keine Bewegungen.</p>';
  }

  // Administrator: alle angelegten Produkte mit ihren Codes, ohne Bestand
  function renderAdmin() {
    if (!unlocked) return;
    $('admin-list').innerHTML = data.products.map((p) => `<div class="list-item">
        <span class="ico">${esc(p.icon)}</span>
        <div class="grow"><b>${esc(p.name)}</b><div class="sub">${(p.codes || []).length ? 'Code: ' + esc(p.codes.join(', ')) : 'kein Code hinterlegt'}</div></div>
        <button data-del="${esc(p.id)}" aria-label="${esc(p.name)} löschen"><svg class="i" aria-hidden="true"><use href="#i-weg"/></svg></button></div>`).join('')
      || '<p class="hint">Keine Produkte vorhanden.</p>';
  }

  function deleteProduct(id) {
    const p = data.products.find((x) => x.id === id);
    if (!p || !confirm(`„${p.name}“ wirklich löschen?`)) return false;
    data.products = data.products.filter((x) => x.id !== id);
    save(); renderAll();
    toast('Gelöscht');
    return true;
  }

  // Kasten-Artikel: Kästen und einzelne Flaschen werden zusammengezählt; f-stock bleibt der gespeicherte Wert
  const formPack = () => Math.max(0, parseInt($('f-pack').value, 10) || 0);
  const num = (id) => Math.max(0, parseInt($(id).value, 10) || 0);
  function showTotal() {
    const total = num('f-stock'), pack = formPack();
    const full = Math.floor(total / pack), rest = total % pack;
    $('stock-total').textContent = `Im Lager zusammen: ${total} ${total === 1 ? 'Flasche' : 'Flaschen'} = ${full} ${full === 1 ? 'Kasten' : 'Kästen'}${rest ? ' · ' + rest + ' Fl.' : ''}`;
  }
  function showStockFields() {
    const pack = formPack();
    $('stock-single').hidden = !!pack;
    $('stock-crates').hidden = !pack;
    if (!pack) return;
    $('f-crates').value = Math.floor(num('f-stock') / pack);
    $('f-bottles').value = num('f-stock') % pack;
    showTotal();
  }
  function sumCrates() {
    $('f-stock').value = num('f-crates') * formPack() + num('f-bottles');
    showTotal();
  }

  function openEdit(p) {
    $('edit-title').textContent = p ? 'Produkt bearbeiten' : 'Neues Produkt';
    $('f-name').value = p ? p.name : '';
    $('f-icon').value = p ? p.icon : '📦';
    $('f-group').value = p ? (p.group || '') : '';
    $('group-list').innerHTML = [...new Set(data.products.map((x) => x.group).filter(Boolean))]
      .map((g) => `<option value="${esc(g)}">`).join('');
    $('f-stock').value = p ? p.stock : 0;
    $('f-threshold').value = p ? p.threshold : 2;
    $('f-pack').value = p && p.pack ? p.pack : '';
    $('f-codes').value = p ? (p.codes || []).join(', ') : '';
    showStockFields();
    $('btn-edit-del').hidden = !p;
    $('edit').hidden = false;
    $('edit').dataset.stock = $('f-stock').value;
    $('edit').dataset.id = p ? p.id : '';
  }
  let sichert = false;
  function saveEdit() {
    if (sichert) return;   // Häkchen läuft noch, sonst entstünde das Produkt doppelt
    const id = $('edit').dataset.id;
    const name = $('f-name').value.trim();
    if (!name) return toast('Bitte einen Namen eingeben');
    const vals = {
      name,
      icon: $('f-icon').value.trim() || '📦',
      group: $('f-group').value.trim() || undefined,
      stock: Math.max(0, parseInt($('f-stock').value, 10) || 0),
      threshold: Math.max(0, parseInt($('f-threshold').value, 10) || 0),
      pack: formPack() || undefined,
      codes: $('f-codes').value.split(',').map((s) => s.trim()).filter(Boolean)
    };
    if (id) {
      const p = byId(id);
      if (!p) { $('edit').hidden = true; renderAll(); return toast('Das Produkt wurde inzwischen gelöscht'); }
      // unveränderte Menge nicht zurückschreiben, falls inzwischen jemand entnommen hat
      if (String(vals.stock) === $('edit').dataset.stock) delete vals.stock;
      Object.assign(p, vals);
    } else data.products.push({ id: uid(), ...vals });
    save(); renderAll();
    const zu = () => { sichert = false; $('edit').inert = false; $('edit').hidden = true; toast('Gespeichert'); };
    if (!window.Feinschliff) return zu();
    sichert = true; $('edit').inert = true;
    Feinschliff.ring($('btn-edit-save')).haken(200);
    setTimeout(zu, 620);
  }
  function deleteEdit() {
    if (deleteProduct($('edit').dataset.id)) $('edit').hidden = true;
  }

  // ---- Ansichten ------------------------------------------------------
  function showView(id) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === id));
    document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.view === (id === 'view-admin' ? 'view-manage' : id)));
    if (id !== 'view-scan') stopScan();
    if (id === 'view-start') renderTiles();
    if (id === 'view-manage') renderManage();
    if (id === 'view-admin') renderAdmin();
    window.scrollTo(0, 0);
  }

  function renderAll() { renderTiles(); renderManage(); renderAdmin(); }

  // ---- Ereignisse -----------------------------------------------------
  $('search').addEventListener('input', renderTiles);
  $('b-knapp').addEventListener('click', () => { nurKnapp = !nurKnapp; renderTiles(); });
  $('sheet-head').addEventListener('click', (e) => {
    if (!e.target.closest('[data-zaehlt]') || !current) return;
    const p = byId(current.id);   // nach einem Abgleich kann „current“ ein alter Stand sein
    if (!p) return toast('Das Produkt gibt es nicht mehr');
    p.gezaehlt = heuteIso(); current = p;
    save();
    renderSheet();
    toast('Nachzählung gemerkt');
  });
  $('tiles').addEventListener('click', (e) => {
    if (e.target.closest('[data-clear]')) { $('search').value = ''; renderTiles(); $('search').focus(); return; }
    const b = e.target.closest('.tile'); if (!b) return;
    openSheet(data.products.find((p) => p.id === b.dataset.id));
  });
  document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  $('btn-scan').addEventListener('click', startScan);
  $('btn-scan-close').addEventListener('click', () => showView('view-start'));
  $('btn-manual').addEventListener('click', () => {
    const v = $('manual-code').value.trim(); if (!v) return;
    $('manual-code').value = '';
    handleCode(v);
  });
  $('qty-minus').addEventListener('click', () => {
    qty = qtyDown(qty); $('qty').textContent = qty; if (current) renderDanach();
  });
  $('qty-plus').addEventListener('click', () => {
    qty = qtyUp(qty); $('qty').textContent = qty; if (current) renderDanach();
  });
  $('unit-pick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-unit]'); if (!b || !current) return;
    crateMode = b.dataset.unit === 'crate'; qty = 1; renderSheet();
  });
  function book(sign) {
    if (!current) return;
    const crates = !!current.pack && crateMode;
    move(current, sign * qty * (crates ? current.pack : 1), crates);
  }
  $('btn-out').addEventListener('click', () => book(-1));
  $('btn-in').addEventListener('click', () => book(1));
  $('btn-link').addEventListener('click', () => {
    if (!current || !pendingCode) return;
    linkCode(current, pendingCode); pendingCode = null; renderSheet();
  });
  $('btn-close').addEventListener('click', closeSheet);
  // Tastatur: Enter schickt die Felder ab, Esc schließt das oberste Fenster
  $('pin-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('pin-btn').click(); });
  $('manual-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-manual').click(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('edit').hidden) $('edit').hidden = true;
    else if (!$('sheet').hidden) closeSheet();
  });
  $('sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

  $('pin-btn').addEventListener('click', () => {
    if ($('pin-input').value === PIN) {
      unlocked = true; $('pin-box').hidden = true; $('manage-content').hidden = false;
      $('pin-error').textContent = ''; $('pin-input').value = ''; renderManage();
    } else { $('pin-error').textContent = 'Falscher Code.'; }
  });
  $('btn-lock').addEventListener('click', () => {
    unlocked = false; $('pin-box').hidden = false; $('manage-content').hidden = true;
  });
  $('stock-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit]'); if (!b) return;
    openEdit(data.products.find((p) => p.id === b.dataset.edit));
  });
  $('btn-order').addEventListener('click', bestellungTeilen);
  $('btn-add').addEventListener('click', () => openEdit(null));
  $('btn-admin').addEventListener('click', () => showView('view-admin'));
  $('btn-admin-close').addEventListener('click', () => showView('view-manage'));
  $('admin-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (b) deleteProduct(b.dataset.del);
  });
  $('f-pack').addEventListener('input', showStockFields);
  ['f-crates', 'f-bottles'].forEach((id) => {
    $(id).addEventListener('input', sumCrates);
    $(id).addEventListener('focus', (e) => e.target.select()); // Tippen ersetzt die alte Zahl
  });
  $('btn-edit-save').addEventListener('click', saveEdit);
  $('btn-edit-del').addEventListener('click', deleteEdit);
  $('btn-edit-close').addEventListener('click', () => ($('edit').hidden = true));
  $('edit').addEventListener('click', (e) => { if (e.target.id === 'edit') $('edit').hidden = true; });

  $('btn-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lager-sicherung-${heuteIso()}.json`;
    a.click();
  });
  // Bestand als Tabelle (CSV, Semikolon, Excel-tauglich mit Umlauten): Name, Bestand, Einheit, Grenze, Status
  $('btn-csv').addEventListener('click', () => {
    const feld = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const zeilen = [['Name', 'Bestand', 'Einheit', 'Grenze', 'Status'].map(feld).join(';')]
      .concat(data.products.map((p) => [p.name, units(p), unitWord(p), p.threshold, statusText[status(p)]].map(feld).join(';')));
    const blob = new Blob(['﻿' + zeilen.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lager-bestand-${heuteIso()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });
  $('btn-import').addEventListener('click', () => $('file-import').click());
  $('file-import').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    e.target.value = '';   // sonst lässt sich dieselbe Datei nach „Abbrechen“ nicht noch einmal wählen
    try {
      const obj = JSON.parse(await f.text());
      if (!Array.isArray(obj.products)) throw new Error('kein Lager');
      if (!confirm('Den aktuellen Stand durch die Sicherung ersetzen?')) return;
      // Nur brauchbare Einträge übernehmen, sonst steht später „NaN“ im Bestand
      const products = obj.products.filter((p) => p && p.id && p.name).map((p) => ({ ...p, icon: p.icon || '📦', stock: Math.max(0, parseInt(p.stock, 10) || 0), threshold: Math.max(0, parseInt(p.threshold, 10) || 0) }));
      data = { products, log: Array.isArray(obj.log) ? obj.log.filter((m) => m && m.t) : [] };
      save(); renderAll(); toast('Sicherung geladen');
    } catch (err) { toast('Die Datei passt nicht.'); }
  });

  // ---- Neuigkeiten ----------------------------------------------------
  const NEWS_KEY = STORE_KEY + '.news';
  function showNews() {
    if (localStorage.getItem(NEWS_KEY) === NEWS_ID) return;
    $('news-list').innerHTML = NEWS.map(([head, text]) => `<li><b>${esc(head)}</b> ${esc(text)}</li>`).join('');
    $('news').hidden = false;
  }
  $('btn-news-close').addEventListener('click', () => {
    localStorage.setItem(NEWS_KEY, NEWS_ID);
    $('news').hidden = true;
  });

  // ---- Push-Knopf (push.js) ----------------------------------------------
  // Schwebt nicht über den Kacheln, sondern steht ruhig unter der Liste (#push-slot).
  let pushBtn = null;
  function parkPush() {
    const b = document.querySelector('[data-push-knopf]');
    if (b) pushBtn = b;
    if (!pushBtn) return;
    if (!pushBtn.isConnected && !pushBtn.parentElement) { pushBtn = null; return; }  // von push.js entfernt
    const slot = $('push-slot');
    if (slot && pushBtn.parentElement !== slot) slot.append(pushBtn);
  }
  new MutationObserver(parkPush).observe(document.body, { childList: true, subtree: true });

  // ---- Start ----------------------------------------------------------
  showNews();
  $('tiles').classList.add('intro');
  renderTiles();
  setTimeout(() => $('tiles').classList.remove('intro'), 1200);
  sync();
  // Automatische Aktualisierung: beim Öffnen nach einer neuen Version suchen und,
  // wenn eine neue übernommen wurde, die Seite einmal neu laden (nicht beim Erststart).
  if ('serviceWorker' in navigator) {
    // Beim ersten Öffnen aus Jarvis steuert dessen Service Worker die Seite, das ist kein Update dieser App
    const steuert = navigator.serviceWorker.controller;
    const hadController = !!steuert && steuert.scriptURL === new URL('sw.js', document.baseURI).href;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('sw.js')
      .then((reg) => {
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
        return reg.update();
      })
      .catch(() => {});
  }
})();
