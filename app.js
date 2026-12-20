'use strict';

// ---------------------------------------------------------------------------
// Nawyki: śledzenie nawyków. Wszystkie dane zostają na telefonie (localStorage).
// Model: lista trackerów + lista zdarzeń (każde kliknięcie = zdarzenie z czasem).
// ---------------------------------------------------------------------------

const APP_VERSION = '0.1.0';
const STORE_KEY = 'nawyki.v1';
const DEFAULT_SMOKE_TAGS = [
  'Kawa', 'Stres', 'Po jedzeniu', 'Alkohol', 'Nuda',
  'Towarzystwo', 'Przerwa w pracy', 'Samochód', 'Rano', 'Inne',
];

const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const $toast = document.getElementById('toast');

// ---------- dane ----------

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function seedState() {
  return {
    version: 1,
    trackers: [{
      id: uid(),
      name: 'Papierosy',
      emoji: '🚬',
      type: 'quit',
      quitDate: '2027-01-01',
      tags: DEFAULT_SMOKE_TAGS.slice(),
      createdAt: Date.now(),
    }],
    events: [],
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.trackers) || !Array.isArray(s.events)) return null;
    return s;
  } catch (e) {
    return null;
  }
}

let state = loadState() || seedState();
save();

function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
}

function tracker(id) {
  return state.trackers.find(t => t.id === id);
}

function eventsOf(trackerId, kind) {
  return state.events.filter(e => e.trackerId === trackerId && (!kind || e.kind === kind));
}

function addEvent(trackerId, kind, ts) {
  const ev = { id: uid(), trackerId, kind, ts: ts || Date.now() };
  state.events.push(ev);
  state.events.sort((a, b) => a.ts - b.ts);
  save();
  return ev;
}

function removeEvent(id) {
  state.events = state.events.filter(e => e.id !== id);
  save();
}

// ---------- czas ----------

function dayKey(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function addDays(ts, n) {
  const d = new Date(ts);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

function parseLocalDate(str) {
  // "2027-01-01" -> północ czasu lokalnego
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

function hhmm(ts) {
  const d = new Date(ts);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function plural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10, dd = n % 100;
  if (d >= 2 && d <= 4 && !(dd >= 12 && dd <= 14)) return few;
  return many;
}

function duration(ms) {
  const min = Math.floor(ms / 60000);
  const days = Math.floor(min / 1440);
  const hours = Math.floor((min % 1440) / 60);
  const mins = min % 60;
  if (days > 0) return days + ' ' + plural(days, 'dzień', 'dni', 'dni') + ' ' + hours + ' h';
  if (hours > 0) return hours + ' h ' + mins + ' min';
  return mins + ' min';
}

const WEEKDAYS = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

function niceDate(ts) {
  const d = new Date(ts);
  return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()];
}

function dayLabel(ts) {
  const today = startOfDay(Date.now());
  const s = startOfDay(ts);
  if (s === today) return 'Dziś';
  if (s === addDays(today, -1)) return 'Wczoraj';
  const d = new Date(ts);
  return WEEKDAYS[d.getDay()] + ', ' + niceDate(ts);
}

// ---------- statystyki ----------

function countOnDay(list, dayStart) {
  const end = addDays(dayStart, 1);
  return list.filter(e => e.ts >= dayStart && e.ts < end).length;
}

function avgLastDays(list, days) {
  // średnia z pełnych ostatnich `days` dni (bez dzisiaj), liczona tylko od dnia pierwszego wpisu
  if (!list.length) return null;
  const today = startOfDay(Date.now());
  const first = startOfDay(list[0].ts);
  const from = Math.max(addDays(today, -days), first);
  const n = Math.round((today - from) / 86400000);
  if (n <= 0) return null;
  const c = list.filter(e => e.ts >= from && e.ts < today).length;
  return c / n;
}

function fmtAvg(v) {
  return v === null ? '–' : v.toFixed(1).replace('.', ',');
}

// ---------- UI pomocnicze ----------

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer = null;
function toast(msg, undoFn) {
  $toast.innerHTML = '<span>' + esc(msg) + '</span>' + (undoFn ? '<button type="button">Cofnij</button>' : '');
  $toast.classList.remove('hidden');
  if (undoFn) {
    $toast.querySelector('button').onclick = () => { undoFn(); hideToast(); render(); };
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 5000);
}
function hideToast() { $toast.classList.add('hidden'); }

function openSheet(html, bind) {
  $sheet.innerHTML = '<div class="sheet-body">' + html + '</div>';
  $sheet.classList.remove('hidden');
  $sheet.onclick = e => { if (e.target === $sheet) closeSheet(); };
  if (bind) bind($sheet.querySelector('.sheet-body'));
}
function closeSheet() {
  $sheet.classList.add('hidden');
  $sheet.innerHTML = '';
}

function vibrate() {
  if (navigator.vibrate) navigator.vibrate(30);
}

// ---------- akcje ----------

function logSmoke(t) {
  const ev = addEvent(t.id, 'smoke');
  vibrate();
  render();
  openSheet(
    '<h3>Zapisano ' + hhmm(ev.ts) + '. W jakiej sytuacji?</h3>' +
    '<div class="chips">' + t.tags.map((tag, i) => '<button class="chip" data-i="' + i + '">' + esc(tag) + '</button>').join('') + '</div>' +
    '<button class="btn btn-ghost" data-skip>Pomiń</button>' +
    '<button class="btn btn-danger" data-undo>Cofnij – kliknąłem przez pomyłkę</button>',
    body => {
      body.querySelectorAll('.chip').forEach(b => b.onclick = () => {
        ev.tag = t.tags[Number(b.dataset.i)];
        save(); closeSheet(); render();
      });
      body.querySelector('[data-skip]').onclick = () => closeSheet();
      body.querySelector('[data-undo]').onclick = () => { removeEvent(ev.id); closeSheet(); render(); };
    }
  );
}

function logCraving(t) {
  const ev = addEvent(t.id, 'craving');
  vibrate();
  const total = eventsOf(t.id, 'craving').length;
  render();
  toast('💪 Wygrana nr ' + total + '! Ochota mija po kilku minutach.', () => removeEvent(ev.id));
}

function logCount(t) {
  const ev = addEvent(t.id, 'count');
  vibrate();
  render();
  toast(t.emoji + ' +1 · dziś ' + countOnDay(eventsOf(t.id), startOfDay(Date.now())), () => removeEvent(ev.id));
}

// ---------- widoki ----------

function quitStatus(t) {
  const now = Date.now();
  const smokes = eventsOf(t.id, 'smoke');
  const last = smokes.length ? smokes[smokes.length - 1].ts : null;
  const quitTs = t.quitDate ? parseLocalDate(t.quitDate) : null;
  const before = quitTs !== null && now < quitTs;
  return { now, smokes, last, quitTs, before };
}

function quitCardHtml(t, detailed) {
  const { now, smokes, last, quitTs, before } = quitStatus(t);
  const today = startOfDay(now);
  const cravings = eventsOf(t.id, 'craving');
  let banner = '';
  if (before) {
    const daysLeft = Math.ceil((quitTs - today) / 86400000);
    banner = '<div class="banner">Do rzucenia (' + niceDate(quitTs) + '): <strong>' + daysLeft + ' ' + plural(daysLeft, 'dzień', 'dni', 'dni') +
      '</strong>. Na razie nie ograniczaj się – po prostu zapisuj każdego papierosa i sytuację.</div>';
  } else if (quitTs !== null) {
    const since = Math.max(quitTs, last || 0);
    banner = '<div class="big-timer" data-since="' + since + '">' + duration(now - since) + '</div>' +
      '<div class="muted">bez papierosa' + (last && last > quitTs ? ' (od ostatniego)' : ' (od ' + niceDate(quitTs) + ')') + '</div>';
  }

  const stats = before || quitTs === null
    ? [
      [countOnDay(smokes, today), 'dziś'],
      [countOnDay(smokes, addDays(today, -1)), 'wczoraj'],
      [fmtAvg(avgLastDays(smokes, 7)), 'średnio / dzień'],
    ]
    : [
      [countOnDay(smokes, today), 'zapalone dziś'],
      [countOnDay(cravings, today), 'wygrane dziś'],
      [cravings.filter(e => e.ts >= quitTs).length, 'wygrane razem'],
    ];

  return (
    '<div class="card">' +
    '<div class="card-head"><a class="card-title" href="#/t/' + t.id + '"><span class="emoji">' + esc(t.emoji) + '</span>' + esc(t.name) + '</a>' +
    (detailed ? '' : '<a class="more" href="#/t/' + t.id + '">Szczegóły ›</a>') + '</div>' +
    banner +
    '<div class="stats">' + stats.map(([v, l]) => '<div class="stat"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>').join('') + '</div>' +
    (last && (before || quitTs === null) ? '<div class="muted" style="margin:-4px 4px 12px">Ostatni: <span data-ago="' + last + '">' + duration(now - last) + '</span> temu (' + hhmm(last) + ')</div>' : '') +
    '<button class="btn btn-smoke" data-act="smoke" data-id="' + t.id + '">Zapaliłem</button>' +
    '<button class="btn btn-craving" data-act="craving" data-id="' + t.id + '">Mam ochotę, ale nie palę 💪</button>' +
    '</div>'
  );
}

function counterCardHtml(t, detailed) {
  const list = eventsOf(t.id);
  const today = startOfDay(Date.now());
  return (
    '<div class="card">' +
    '<div class="card-head"><a class="card-title" href="#/t/' + t.id + '"><span class="emoji">' + esc(t.emoji) + '</span>' + esc(t.name) + '</a>' +
    (detailed ? '' : '<a class="more" href="#/t/' + t.id + '">Szczegóły ›</a>') + '</div>' +
    '<div class="counter-row">' +
    '<div class="count">' + countOnDay(list, today) + '<small>dziś</small></div>' +
    '<button class="btn btn-main" data-act="count" data-id="' + t.id + '">+1</button>' +
    '</div>' +
    '<div class="muted" style="margin-top:10px">Wczoraj: ' + countOnDay(list, addDays(today, -1)) +
    ' · średnio: ' + fmtAvg(avgLastDays(list, 7)) + ' / dzień</div>' +
    '</div>'
  );
}

function cardHtml(t, detailed) {
  return t.type === 'quit' ? quitCardHtml(t, detailed) : counterCardHtml(t, detailed);
}

function bindCardButtons(root) {
  root.querySelectorAll('[data-act]').forEach(b => {
    b.onclick = () => {
      const t = tracker(b.dataset.id);
      if (!t) return;
      if (b.dataset.act === 'smoke') logSmoke(t);
      else if (b.dataset.act === 'craving') logCraving(t);
      else logCount(t);
    };
  });
}

function viewHome() {
  let html = state.trackers.map(t => cardHtml(t, false)).join('');
  html += '<a class="btn btn-ghost" style="text-align:center" href="#/new">+ Dodaj licznik</a>';
  html += '<p class="footer-note">Dane są tylko na tym telefonie. Rób kopię w Ustawieniach.</p>';
  $app.innerHTML = html;
  bindCardButtons($app);
}

function chartHtml(t) {
  const today = startOfDay(Date.now());
  const days = [];
  for (let i = 13; i >= 0; i--) days.push(addDays(today, -i));
  const main = t.type === 'quit' ? eventsOf(t.id, 'smoke') : eventsOf(t.id);
  const crav = t.type === 'quit' ? eventsOf(t.id, 'craving') : [];
  const rows = days.map(d => ({ d, a: countOnDay(main, d), c: countOnDay(crav, d) }));
  const max = Math.max(1, ...rows.map(r => r.a + r.c));
  const cls = t.type === 'quit' ? 'smoke' : 'count';
  return (
    '<div class="chart">' + rows.map(r =>
      '<div class="col"><div class="num">' + (r.a || '') + '</div>' +
      (r.c ? '<div class="bar craving" style="height:' + (r.c / max * 85) + '%"></div>' : '') +
      '<div class="bar ' + cls + '" style="height:' + (r.a / max * 85) + '%"></div></div>'
    ).join('') + '</div>' +
    '<div class="chart-labels">' + rows.map(r => '<span>' + new Date(r.d).getDate() + '</span>').join('') + '</div>' +
    (t.type === 'quit' ? '<div class="legend"><span><i class="dot smoke"></i>zapalone</span><span><i class="dot craving"></i>wygrane z ochotą</span></div>' : '')
  );
}

function hoursHtml(list) {
  const h = new Array(24).fill(0);
  list.forEach(e => h[new Date(e.ts).getHours()]++);
  const max = Math.max(1, ...h);
  return (
    '<div class="chart" style="height:80px">' + h.map(n =>
      '<div class="col"><div class="bar smoke" style="height:' + (n / max * 100) + '%"></div></div>').join('') + '</div>' +
    '<div class="chart-labels">' + h.map((_, i) => '<span>' + (i % 3 === 0 ? i : '') + '</span>').join('') + '</div>'
  );
}

function tagsHtml(list) {
  const counts = {};
  list.forEach(e => { const k = e.tag || 'bez opisu'; counts[k] = (counts[k] || 0) + 1; });
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '<p class="muted">Brak danych.</p>';
  const max = rows[0][1];
  return rows.map(([k, n]) =>
    '<div class="hbar"><span class="name">' + esc(k) + '</span><span class="track"><span class="fill" style="display:block;width:' + (n / max * 100) + '%"></span></span><span class="n">' + n + '</span></div>'
  ).join('');
}

function historyHtml(t) {
  const list = eventsOf(t.id).slice().reverse();
  const since = addDays(startOfDay(Date.now()), -6);
  const recent = list.filter(e => e.ts >= since);
  if (!recent.length) return '<p class="muted">Brak wpisów z ostatnich 7 dni.</p>';
  let html = '';
  let currentDay = null;
  recent.forEach(e => {
    const dk = dayKey(e.ts);
    if (dk !== currentDay) {
      if (currentDay !== null) html += '</ul></div>';
      currentDay = dk;
      html += '<h3>' + dayLabel(e.ts) + '</h3><div class="card" style="padding:6px 12px"><ul class="list">';
    }
    const what = e.kind === 'smoke' ? 'zapalony' + (e.tag ? ' · ' + esc(e.tag) : '')
      : e.kind === 'craving' ? 'ochota pokonana 💪' : '+1';
    html += '<li><i class="dot ' + e.kind + '"></i><span class="time">' + hhmm(e.ts) + '</span><span class="what">' + what + '</span>' +
      '<button class="del" data-del="' + e.id + '" aria-label="Usuń">×</button></li>';
  });
  html += '</ul></div>';
  return html;
}

function viewTracker(id) {
  const t = tracker(id);
  if (!t) { location.hash = '#/'; return; }
  const isQuit = t.type === 'quit';
  const main = isQuit ? eventsOf(t.id, 'smoke') : eventsOf(t.id);
  let html = '<a href="#/" class="muted">‹ Wróć</a><div style="height:8px"></div>';
  html += cardHtml(t, true);
  html += '<h2>Ostatnie 14 dni</h2><div class="card">' + chartHtml(t) + '</div>';
  html += '<h2>O której godzinie' + (isQuit ? ' palisz' : '') + '</h2><div class="card">' + hoursHtml(main) +
    '<p class="muted" style="margin:8px 0 0">Wszystkie wpisy, według godziny.</p></div>';
  if (isQuit) {
    html += '<h2>W jakich sytuacjach</h2><div class="card">' + tagsHtml(main) + '</div>';
  }
  html += '<h2>Zapomniałeś kliknąć?</h2><div class="card">' +
    '<div class="row"><label class="field">Dzień<input type="date" id="addDate" value="' + dayKey(Date.now()) + '"></label>' +
    '<label class="field">Godzina<input type="time" id="addTime" value="' + hhmm(Date.now()) + '"></label></div>' +
    '<button class="btn btn-ghost" id="addPast">Dodaj wpis' + (isQuit ? ' (zapalony)' : '') + '</button></div>';
  html += '<h2>Historia (7 dni)</h2>' + historyHtml(t);

  html += '<h2>Ustawienia licznika</h2><div class="card">' +
    '<div class="row"><label class="field" style="flex:0 0 80px">Ikona<input id="tEmoji" value="' + esc(t.emoji) + '" maxlength="4"></label>' +
    '<label class="field">Nazwa<input id="tName" value="' + esc(t.name) + '" maxlength="40"></label></div>' +
    (isQuit ? '<label class="field">Dzień rzucenia<input type="date" id="tQuit" value="' + esc(t.quitDate || '') + '"></label>' +
      '<label class="field">Sytuacje (oddzielone przecinkami)<input id="tTags" value="' + esc(t.tags.join(', ')) + '"></label>' : '') +
    '<button class="btn btn-main" id="tSave">Zapisz</button>' +
    '<button class="btn btn-danger" id="tDelete">Usuń licznik i jego historię</button></div>';

  $app.innerHTML = html;
  bindCardButtons($app);

  $app.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    const ev = state.events.find(e => e.id === b.dataset.del);
    if (!ev) return;
    removeEvent(ev.id);
    render();
    toast('Usunięto wpis ' + hhmm(ev.ts), () => { state.events.push(ev); state.events.sort((a, b) => a.ts - b.ts); save(); });
  });

  document.getElementById('addPast').onclick = () => {
    const d = document.getElementById('addDate').value;
    const tm = document.getElementById('addTime').value;
    if (!d || !tm) return;
    const [hh, mm] = tm.split(':').map(Number);
    const ts = parseLocalDate(d) + (hh * 60 + mm) * 60000;
    if (ts > Date.now()) { toast('Nie można dodać wpisu z przyszłości'); return; }
    const ev = addEvent(t.id, isQuit ? 'smoke' : 'count', ts);
    render();
    toast('Dodano wpis ' + dayLabel(ts).toLowerCase() + ' ' + hhmm(ts), () => removeEvent(ev.id));
  };

  document.getElementById('tSave').onclick = () => {
    t.name = document.getElementById('tName').value.trim() || t.name;
    t.emoji = document.getElementById('tEmoji').value.trim() || t.emoji;
    if (isQuit) {
      t.quitDate = document.getElementById('tQuit').value || null;
      const tags = document.getElementById('tTags').value.split(',').map(s => s.trim()).filter(Boolean);
      if (tags.length) t.tags = tags;
    }
    save(); render(); toast('Zapisano');
  };

  document.getElementById('tDelete').onclick = () => {
    if (!confirm('Na pewno usunąć „' + t.name + '” razem z całą historią?')) return;
    state.trackers = state.trackers.filter(x => x.id !== t.id);
    state.events = state.events.filter(e => e.trackerId !== t.id);
    save();
    location.hash = '#/';
  };
}

function viewNew() {
  $app.innerHTML =
    '<a href="#/" class="muted">‹ Wróć</a>' +
    '<h2>Nowy licznik</h2><div class="card">' +
    '<p class="muted" style="margin-top:0">Liczy, ile razy dziennie coś robisz, np. szklanki wody, pompki, spacery.</p>' +
    '<div class="row"><label class="field" style="flex:0 0 80px">Ikona<input id="nEmoji" value="💧" maxlength="4"></label>' +
    '<label class="field">Nazwa<input id="nName" placeholder="np. Szklanka wody" maxlength="40"></label></div>' +
    '<button class="btn btn-main" id="nSave">Dodaj</button>' +
    '<p class="muted">Chcesz śledzić rzucanie czegoś innego niż papierosy?</p>' +
    '<button class="btn btn-ghost" id="nQuit">Dodaj licznik w trybie „rzucam”</button></div>';
  const create = type => {
    const name = document.getElementById('nName').value.trim();
    if (!name) { toast('Wpisz nazwę'); return; }
    const t = { id: uid(), name, emoji: document.getElementById('nEmoji').value.trim() || '✅', type, createdAt: Date.now() };
    if (type === 'quit') { t.quitDate = dayKey(Date.now()); t.tags = ['Stres', 'Nuda', 'Towarzystwo', 'Inne']; }
    state.trackers.push(t);
    save();
    location.hash = '#/';
  };
  document.getElementById('nSave').onclick = () => create('counter');
  document.getElementById('nQuit').onclick = () => create('quit');
}

function exportFileName() {
  return 'nawyki-kopia-' + dayKey(Date.now()) + '.json';
}

async function exportData() {
  const json = JSON.stringify({ app: 'nawyki', exportedAt: new Date().toISOString(), ...state }, null, 2);
  const file = new File([json], exportFileName(), { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Kopia Nawyki' });
      state.lastBackup = Date.now(); save(); render();
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  state.lastBackup = Date.now(); save(); render();
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const s = JSON.parse(reader.result);
      if (!Array.isArray(s.trackers) || !Array.isArray(s.events)) throw new Error('format');
      if (!confirm('Zastąpić obecne dane danymi z kopii (' + s.events.length + ' wpisów)?')) return;
      state = { version: 1, trackers: s.trackers, events: s.events.sort((a, b) => a.ts - b.ts), lastBackup: s.lastBackup };
      save();
      toast('Wczytano kopię');
      location.hash = '#/';
    } catch (e) {
      toast('To nie jest poprawny plik kopii');
    }
  };
  reader.readAsText(file);
}

async function viewSettings() {
  let persisted = null;
  if (navigator.storage && navigator.storage.persisted) {
    try { persisted = await navigator.storage.persisted(); } catch (e) { /* ignore */ }
  }
  const total = state.events.length;
  $app.innerHTML =
    '<a href="#/" class="muted">‹ Wróć</a>' +
    '<h2>Kopia zapasowa</h2><div class="card">' +
    '<p class="muted" style="margin-top:0">Dane są zapisane tylko w tym telefonie. Zrób kopię raz w tygodniu i wyślij ją np. na Dysk Google.</p>' +
    '<p>Wpisów: <strong>' + total + '</strong><br>Ostatnia kopia: <strong>' + (state.lastBackup ? dayLabel(state.lastBackup).toLowerCase() + ' ' + hhmm(state.lastBackup) : 'jeszcze nie było') + '</strong></p>' +
    '<button class="btn btn-main" id="exp">Zrób kopię (plik)</button>' +
    '<label class="btn btn-ghost" style="text-align:center">Wczytaj kopię<input type="file" id="imp" accept="application/json,.json" hidden></label>' +
    '</div>' +
    '<h2>Instalacja</h2><div class="card"><p class="muted" style="margin:0">W Chrome: menu ⋮ → „Dodaj do ekranu głównego” / „Zainstaluj aplikację”.' +
    (persisted === true ? '<br>✅ Przeglądarka nie usunie tych danych samoczynnie.' :
      persisted === false ? '<br>⚠️ Zainstaluj aplikację na ekranie głównym – wtedy dane są lepiej chronione.' : '') +
    '</p></div>' +
    '<p class="footer-note">Nawyki · wersja ' + APP_VERSION + '</p>';
  document.getElementById('exp').onclick = exportData;
  document.getElementById('imp').onchange = e => { if (e.target.files[0]) importData(e.target.files[0]); };
}

// ---------- routing ----------

function render() {
  const h = location.hash || '#/';
  if (h.startsWith('#/t/')) viewTracker(h.slice(4));
  else if (h === '#/new') viewNew();
  else if (h === '#/settings') viewSettings();
  else viewHome();
}

window.addEventListener('hashchange', () => { closeSheet(); render(); window.scrollTo(0, 0); });

// Odświeżanie liczników czasu co 30 s (bez przebudowy całej strony).
setInterval(() => {
  const now = Date.now();
  document.querySelectorAll('[data-ago]').forEach(el => { el.textContent = duration(now - Number(el.dataset.ago)); });
  document.querySelectorAll('[data-since]').forEach(el => { el.textContent = duration(now - Number(el.dataset.since)); });
}, 30000);

// Po powrocie do aplikacji (np. następnego dnia) przelicz wszystko.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && $sheet.classList.contains('hidden')) render();
});

render();

// Ochrona danych przed automatycznym czyszczeniem i tryb offline.
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
