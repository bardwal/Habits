'use strict';

// ---------------------------------------------------------------------------
// Nawyki: śledzenie nawyków. Wszystkie dane zostają na telefonie (localStorage).
// Model: lista trackerów + lista zdarzeń (każde kliknięcie = zdarzenie z czasem).
//
// Typy trackerów:
//   quit    – rzucam (papierosy): zdarzenia 'smoke' (z sytuacją) i 'craving'
//   track   – śledzę (alkohol, marihuana): zdarzenia 'use' z rodzajem i jednostkami
//   counter – zwykły licznik: zdarzenia 'count'
// ---------------------------------------------------------------------------

const APP_VERSION = '0.2.0';
const STORE_KEY = 'nawyki.v1';
const LINK_WINDOW_MS = 4 * 3600000; // „po alkoholu” = w ciągu 4 godzin
const DEFAULT_SMOKE_TAGS = [
  'Kawa', 'Stres', 'Po jedzeniu', 'Alkohol', 'Nuda',
  'Towarzystwo', 'Poczęstunek', 'Przerwa w pracy', 'Samochód', 'Rano', 'Inne',
];
const TOBACCO_LINK_TAG = 'W joincie';

const PRESETS = {
  alcohol: {
    name: 'Alkohol', emoji: '🍺', type: 'track', action: 'Piję', unitLabel: 'jedn.',
    options: [
      { name: 'Piwo 0,5 l', units: 2 },
      { name: 'Piwo 0,33 l', units: 1.3 },
      { name: 'Wino (kieliszek)', units: 1.4 },
      { name: 'Wódka / shot 50 ml', units: 1.6 },
      { name: 'Drink', units: 1.5 },
      { name: 'Inne', units: 1 },
    ],
  },
  cannabis: {
    name: 'Marihuana', emoji: '🌿', type: 'track', action: 'Palę / używam',
    options: [
      { name: 'Joint' },
      { name: 'Joint z tytoniem' },
      { name: 'Bongo / fajka' },
      { name: 'Waporyzator' },
      { name: 'Jadalne' },
    ],
  },
};

const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const $toast = document.getElementById('toast');

// ---------- dane ----------

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function fromPreset(key) {
  const p = JSON.parse(JSON.stringify(PRESETS[key]));
  return { id: uid(), preset: key, createdAt: Date.now(), ...p };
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

// Uzupełnia dane zapisane przez starsze wersje aplikacji.
function migrate(s) {
  s.settings = Object.assign({ dayStartHour: 5 }, s.settings || {});
  s.presetsAdded = s.presetsAdded || [];
  ['alcohol', 'cannabis'].forEach(key => {
    if (!s.presetsAdded.includes(key)) {
      s.presetsAdded.push(key);
      if (!s.trackers.some(t => t.preset === key)) s.trackers.push(fromPreset(key));
    }
  });
  const smoke = s.trackers.find(t => t.type === 'quit');
  if (smoke && smoke.tags && !smoke.tags.includes('Poczęstunek')) {
    smoke.tags.splice(Math.max(0, smoke.tags.indexOf('Towarzystwo') + 1), 0, 'Poczęstunek');
  }
  return s;
}

let state = migrate(loadState() || seedState());
save();

function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
}

function tracker(id) {
  return state.trackers.find(t => t.id === id);
}

function tobaccoTracker() {
  return state.trackers.find(t => t.type === 'quit' && /papieros|tyto/i.test(t.name)) ||
    state.trackers.find(t => t.type === 'quit');
}

function mainKind(t) {
  return t.type === 'quit' ? 'smoke' : t.type === 'track' ? 'use' : 'count';
}

function eventsOf(trackerId, kind) {
  return state.events.filter(e => e.trackerId === trackerId && (!kind || e.kind === kind));
}

function mainEvents(t) {
  return eventsOf(t.id, mainKind(t));
}

function sortEvents() {
  state.events.sort((a, b) => a.ts - b.ts);
}

function addEvent(trackerId, kind, ts, extra) {
  const ev = Object.assign({ id: uid(), trackerId, kind, ts: ts || Date.now() }, extra || {});
  state.events.push(ev);
  sortEvents();
  save();
  return ev;
}

// Usuwa zdarzenie razem z powiązanymi (np. papieros z jointa). Zwraca usunięte – do cofnięcia.
function removeEvent(id) {
  const removed = state.events.filter(e => e.id === id || e.linkedTo === id);
  state.events = state.events.filter(e => e.id !== id && e.linkedTo !== id);
  save();
  return removed;
}

function restoreEvents(list) {
  state.events.push(...list);
  sortEvents();
  save();
}

function hasUnits(t) {
  return t.type === 'track' && (t.options || []).some(o => o.units);
}

function isTobaccoOption(name) {
  return /tyto/i.test(name || '');
}

// ---------- czas ----------
// „Doba” zaczyna się o godzinie dayStartHour (domyślnie 5:00), żeby nocne wyjścia
// liczyły się do wieczoru, w którym się zaczęły.

function dayShiftMs() {
  return (state.settings.dayStartHour || 0) * 3600000;
}

function calKey(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function dayKey(ts) {
  return calKey(ts - dayShiftMs());
}

function startOfDay(ts) {
  const d = new Date(ts - dayShiftMs());
  d.setHours(state.settings.dayStartHour || 0, 0, 0, 0);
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

// Moment rzucenia: dzień rzucenia o godzinie początku doby (domyślnie 1 stycznia 5:00).
function quitStart(t) {
  return t.quitDate ? parseLocalDate(t.quitDate) + dayShiftMs() : null;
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
  const d = new Date(s);
  return WEEKDAYS[d.getDay()] + ', ' + niceDate(s);
}

// ---------- statystyki ----------

function inDay(list, dayStart) {
  const end = addDays(dayStart, 1);
  return list.filter(e => e.ts >= dayStart && e.ts < end);
}

function countOnDay(list, dayStart) {
  return inDay(list, dayStart).length;
}

function unitsOf(list) {
  return list.reduce((s, e) => s + (e.units || 0), 0);
}

function avgLastDays(list, days, valueFn) {
  // średnia dzienna z pełnych ostatnich `days` dni (bez dzisiaj), liczona od dnia pierwszego wpisu
  if (!list.length) return null;
  const today = startOfDay(Date.now());
  const first = startOfDay(list[0].ts);
  const from = Math.max(addDays(today, -days), first);
  const n = Math.round((today - from) / 86400000);
  if (n <= 0) return null;
  const sel = list.filter(e => e.ts >= from && e.ts < today);
  return (valueFn ? valueFn(sel) : sel.length) / n;
}

function fmtNum(v) {
  if (v === null || v === undefined) return '–';
  return (Math.round(v * 10) / 10).toString().replace('.', ',');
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

// Co z innych używek było w ostatnich 4 h – podpowiedź przy zapisywaniu.
function recentOthersHtml(exceptId, ts) {
  const lines = [];
  state.trackers.filter(t => t.type === 'track' && t.id !== exceptId).forEach(t => {
    const recent = mainEvents(t).filter(e => e.ts <= ts && ts - e.ts <= LINK_WINDOW_MS);
    if (!recent.length) return;
    const last = recent[recent.length - 1];
    lines.push(esc(t.emoji) + ' ' + esc(t.name) + ': ' + recent.length + ' · ostatnio ' + duration(ts - last.ts) + ' temu');
  });
  return lines.length ? '<p class="muted" style="margin:-4px 0 8px">W ostatnich 4 h: ' + lines.join(' · ') + '</p>' : '';
}

// ---------- akcje ----------

function logSmoke(t) {
  const ev = addEvent(t.id, 'smoke');
  vibrate();
  render();
  openSheet(
    '<h3>Zapisano ' + hhmm(ev.ts) + '. W jakiej sytuacji?</h3>' + recentOthersHtml(null, ev.ts) +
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

// Zapis użycia (alkohol, marihuana). Joint z tytoniem dopisuje też papierosa.
function recordUse(t, opt, ts) {
  const extra = { option: opt.name };
  if (opt.units) extra.units = opt.units;
  const ev = addEvent(t.id, 'use', ts, extra);
  let linked = false;
  const tob = tobaccoTracker();
  if (tob && isTobaccoOption(opt.name)) {
    addEvent(tob.id, 'smoke', ev.ts, { tag: TOBACCO_LINK_TAG, linkedTo: ev.id });
    linked = true;
  }
  return { ev, linked };
}

function logUse(t) {
  const ts = Date.now();
  const opts = t.options || [];
  openSheet(
    '<h3>' + esc(t.emoji) + ' ' + esc(t.action || t.name) + ' – co?</h3>' + recentOthersHtml(t.id, ts) +
    '<div class="chips">' + opts.map((o, i) =>
      '<button class="chip" data-i="' + i + '">' + esc(o.name) + (o.units ? ' <span class="muted">' + fmtNum(o.units) + '</span>' : '') + '</button>').join('') + '</div>' +
    (hasUnits(t) ? '<p class="muted" style="margin:4px 0 0">Liczby = jednostki (1 jedn. = 10 g czystego alkoholu).</p>' : '') +
    '<button class="btn btn-ghost" data-cancel>Anuluj</button>',
    body => {
      body.querySelectorAll('.chip').forEach(b => b.onclick = () => {
        const opt = opts[Number(b.dataset.i)];
        const { ev, linked } = recordUse(t, opt, ts);
        vibrate();
        closeSheet();
        render();
        const today = inDay(mainEvents(t), startOfDay(Date.now()));
        let msg = t.emoji + ' ' + opt.name + ' · dziś ' + (hasUnits(t) ? fmtNum(unitsOf(today)) + ' jedn.' : today.length);
        if (linked) msg += ' · 🚬 też jako papieros';
        toast(msg, () => removeEvent(ev.id));
      });
      body.querySelector('[data-cancel]').onclick = () => closeSheet();
    }
  );
}

// ---------- widoki: karty ----------

function cardHead(t, detailed) {
  return '<div class="card-head"><a class="card-title" href="#/t/' + t.id + '"><span class="emoji">' + esc(t.emoji) + '</span>' + esc(t.name) + '</a>' +
    (detailed ? '' : '<a class="more" href="#/t/' + t.id + '">Szczegóły ›</a>') + '</div>';
}

function statsHtml(stats) {
  return '<div class="stats">' + stats.map(([v, l]) => '<div class="stat"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>').join('') + '</div>';
}

function quitCardHtml(t, detailed) {
  const now = Date.now();
  const smokes = eventsOf(t.id, 'smoke');
  const last = smokes.length ? smokes[smokes.length - 1].ts : null;
  const quitTs = quitStart(t);
  const before = quitTs !== null && now < quitTs;
  const today = startOfDay(now);
  const cravings = eventsOf(t.id, 'craving');
  let banner = '';
  if (before) {
    const daysLeft = Math.ceil((quitTs - startOfDay(now)) / 86400000);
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
      [fmtNum(avgLastDays(smokes, 7)), 'średnio / dzień'],
    ]
    : [
      [countOnDay(smokes, today), 'zapalone dziś'],
      [countOnDay(cravings, today), 'wygrane dziś'],
      [cravings.filter(e => e.ts >= quitTs).length, 'wygrane razem'],
    ];

  return (
    '<div class="card">' + cardHead(t, detailed) + banner + statsHtml(stats) +
    (last && (before || quitTs === null) ? '<div class="muted" style="margin:-4px 4px 12px">Ostatni: <span data-ago="' + last + '">' + duration(now - last) + '</span> temu (' + hhmm(last) + ')</div>' : '') +
    '<button class="btn btn-smoke" data-act="smoke" data-id="' + t.id + '">Zapaliłem</button>' +
    '<button class="btn btn-craving" data-act="craving" data-id="' + t.id + '">Mam ochotę, ale nie palę 💪</button>' +
    '</div>'
  );
}

function trackCardHtml(t, detailed) {
  const now = Date.now();
  const list = mainEvents(t);
  const today = startOfDay(now);
  const todayList = inDay(list, today);
  const week = list.filter(e => e.ts >= addDays(today, -6));
  const from30 = addDays(today, -29);
  const days30 = new Set(list.filter(e => e.ts >= from30).map(e => dayKey(e.ts))).size;
  const u = hasUnits(t);
  const stats = [
    u ? [fmtNum(unitsOf(todayList)), 'jedn. dziś (' + todayList.length + ' szt.)'] : [todayList.length, 'dziś'],
    u ? [fmtNum(unitsOf(week)), 'jedn. – 7 dni'] : [week.length, 'ostatnie 7 dni'],
    [days30 + '<small style="font-size:13px;color:var(--muted)">/30</small>', 'dni z użyciem'],
  ];
  const last = list.length ? list[list.length - 1] : null;
  return (
    '<div class="card">' + cardHead(t, detailed) + statsHtml(stats) +
    (last ? '<div class="muted" style="margin:-4px 4px 12px">Ostatnio: <span data-ago="' + last.ts + '">' + duration(now - last.ts) + '</span> temu · ' + esc(last.option || '') + '</div>' : '') +
    '<button class="btn btn-track" data-act="use" data-id="' + t.id + '">' + esc(t.action || '+ Dodaj') + '</button>' +
    '</div>'
  );
}

function counterCardHtml(t, detailed) {
  const list = eventsOf(t.id);
  const today = startOfDay(Date.now());
  return (
    '<div class="card">' + cardHead(t, detailed) +
    '<div class="counter-row">' +
    '<div class="count">' + countOnDay(list, today) + '<small>dziś</small></div>' +
    '<button class="btn btn-main" data-act="count" data-id="' + t.id + '">+1</button>' +
    '</div>' +
    '<div class="muted" style="margin-top:10px">Wczoraj: ' + countOnDay(list, addDays(today, -1)) +
    ' · średnio: ' + fmtNum(avgLastDays(list, 7)) + ' / dzień</div>' +
    '</div>'
  );
}

function cardHtml(t, detailed) {
  if (t.type === 'quit') return quitCardHtml(t, detailed);
  if (t.type === 'track') return trackCardHtml(t, detailed);
  return counterCardHtml(t, detailed);
}

function bindCardButtons(root) {
  root.querySelectorAll('[data-act]').forEach(b => {
    b.onclick = () => {
      const t = tracker(b.dataset.id);
      if (!t) return;
      const a = b.dataset.act;
      if (a === 'smoke') logSmoke(t);
      else if (a === 'craving') logCraving(t);
      else if (a === 'use') logUse(t);
      else logCount(t);
    };
  });
}

function viewHome() {
  let html = state.trackers.map(t => cardHtml(t, false)).join('');
  html += '<a class="btn btn-ghost" style="text-align:center" href="#/insights">📊 Powiązania między używkami</a>';
  html += '<a class="btn btn-ghost" style="text-align:center" href="#/new">+ Dodaj licznik</a>';
  html += '<p class="footer-note">Dane są tylko na tym telefonie. Rób kopię w Ustawieniach.</p>';
  $app.innerHTML = html;
  bindCardButtons($app);
}

// ---------- widoki: szczegóły ----------

function chartHtml(t) {
  const today = startOfDay(Date.now());
  const days = [];
  for (let i = 13; i >= 0; i--) days.push(addDays(today, -i));
  const main = mainEvents(t);
  const crav = t.type === 'quit' ? eventsOf(t.id, 'craving') : [];
  const u = hasUnits(t);
  const rows = days.map(d => {
    const sel = inDay(main, d);
    return { d, a: u ? unitsOf(sel) : sel.length, c: countOnDay(crav, d) };
  });
  const max = Math.max(1, ...rows.map(r => r.a + r.c));
  const cls = t.type === 'quit' ? 'smoke' : t.type === 'track' ? 'track' : 'count';
  return (
    '<div class="chart">' + rows.map(r =>
      '<div class="col"><div class="num">' + (r.a ? fmtNum(r.a) : '') + '</div>' +
      (r.c ? '<div class="bar craving" style="height:' + (r.c / max * 85) + '%"></div>' : '') +
      '<div class="bar ' + cls + '" style="height:' + (r.a / max * 85) + '%"></div></div>'
    ).join('') + '</div>' +
    '<div class="chart-labels">' + rows.map(r => '<span>' + new Date(r.d).getDate() + '</span>').join('') + '</div>' +
    (t.type === 'quit' ? '<div class="legend"><span><i class="dot smoke"></i>zapalone</span><span><i class="dot craving"></i>wygrane z ochotą</span></div>' : '') +
    (u ? '<div class="legend"><span>Słupki = jednostki alkoholu dziennie</span></div>' : '')
  );
}

function hoursHtml(list, cls) {
  const h = new Array(24).fill(0);
  list.forEach(e => h[new Date(e.ts).getHours()]++);
  const max = Math.max(1, ...h);
  return (
    '<div class="chart" style="height:80px">' + h.map(n =>
      '<div class="col"><div class="bar ' + cls + '" style="height:' + (n / max * 100) + '%"></div></div>').join('') + '</div>' +
    '<div class="chart-labels">' + h.map((_, i) => '<span>' + (i % 3 === 0 ? i : '') + '</span>').join('') + '</div>'
  );
}

function weekdaysHtml(list, valueFn, cls) {
  // średnio na dzień tygodnia (doba logiczna), z ostatnich 8 tygodni
  const today = startOfDay(Date.now());
  const sums = new Array(7).fill(0), n = new Array(7).fill(0);
  const first = list.length ? startOfDay(list[0].ts) : today;
  for (let i = 0; i < 56; i++) {
    const d = addDays(today, -i);
    if (d < first) break;
    const wd = new Date(d).getDay();
    n[wd]++;
    sums[wd] += valueFn(inDay(list, d));
  }
  const order = [1, 2, 3, 4, 5, 6, 0];
  const avg = order.map(wd => (n[wd] ? sums[wd] / n[wd] : 0));
  const max = Math.max(0.0001, ...avg);
  return (
    '<div class="chart" style="height:80px">' + avg.map(v =>
      '<div class="col"><div class="num">' + (v ? fmtNum(v) : '') + '</div><div class="bar ' + cls + '" style="height:' + (v / max * 80) + '%"></div></div>').join('') + '</div>' +
    '<div class="chart-labels">' + order.map(wd => '<span>' + WEEKDAYS[wd] + '</span>').join('') + '</div>'
  );
}

function breakdownHtml(list, keyFn, cls) {
  const counts = {};
  list.forEach(e => { const k = keyFn(e) || 'bez opisu'; counts[k] = (counts[k] || 0) + 1; });
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '<p class="muted">Brak danych.</p>';
  const max = rows[0][1];
  return rows.map(([k, n]) =>
    '<div class="hbar"><span class="name">' + esc(k) + '</span><span class="track"><span class="fill ' + cls + '" style="display:block;width:' + (n / max * 100) + '%"></span></span><span class="n">' + n + '</span></div>'
  ).join('');
}

function eventLabel(e) {
  if (e.kind === 'smoke') return 'zapalony' + (e.tag ? ' · ' + esc(e.tag) : '');
  if (e.kind === 'craving') return 'ochota pokonana 💪';
  if (e.kind === 'use') return esc(e.option || '') + (e.units ? ' · ' + fmtNum(e.units) + ' jedn.' : '');
  return '+1';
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
    html += '<li><i class="dot ' + e.kind + '"></i><span class="time">' + hhmm(e.ts) + '</span><span class="what">' + eventLabel(e) + '</span>' +
      '<button class="del" data-del="' + e.id + '" aria-label="Usuń">×</button></li>';
  });
  html += '</ul></div>';
  return html;
}

function optionsToText(opts) {
  return (opts || []).map(o => o.name + (o.units ? ' = ' + fmtNum(o.units) : '')).join('\n');
}

function parseOptions(text) {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const m = line.match(/^(.*?)\s*=\s*([\d.,]+)\s*$/);
    if (m) return { name: m[1].trim(), units: parseFloat(m[2].replace(',', '.')) || undefined };
    return { name: line };
  }).filter(o => o.name);
}

function viewTracker(id) {
  const t = tracker(id);
  if (!t) { location.hash = '#/'; return; }
  const isQuit = t.type === 'quit';
  const isTrack = t.type === 'track';
  const u = hasUnits(t);
  const main = mainEvents(t);
  const cls = isQuit ? 'smoke' : isTrack ? 'track' : 'count';
  let html = '<a href="#/" class="muted">‹ Wróć</a><div style="height:8px"></div>';
  html += cardHtml(t, true);
  html += '<h2>Ostatnie 14 dni</h2><div class="card">' + chartHtml(t) + '</div>';
  html += '<h2>O której godzinie</h2><div class="card">' + hoursHtml(main, cls) +
    '<p class="muted" style="margin:8px 0 0">Wszystkie wpisy, według godziny.</p></div>';
  html += '<h2>Dni tygodnia</h2><div class="card">' + weekdaysHtml(main, u ? unitsOf : l => l.length, cls) +
    '<p class="muted" style="margin:8px 0 0">Średnio ' + (u ? 'jednostek' : 'razy') + ' w dany dzień (ostatnie 8 tygodni).</p></div>';
  if (isQuit) html += '<h2>W jakich sytuacjach</h2><div class="card">' + breakdownHtml(main, e => e.tag, cls) + '</div>';
  if (isTrack) html += '<h2>Rodzaje</h2><div class="card">' + breakdownHtml(main, e => e.option, cls) + '</div>';

  html += '<h2>Zapomniałeś kliknąć?</h2><div class="card">' +
    '<div class="row"><label class="field">Dzień<input type="date" id="addDate" value="' + calKey(Date.now()) + '"></label>' +
    '<label class="field">Godzina<input type="time" id="addTime" value="' + hhmm(Date.now()) + '"></label></div>' +
    (isTrack ? '<label class="field">Rodzaj<select id="addOpt">' + t.options.map((o, i) => '<option value="' + i + '">' + esc(o.name) + '</option>').join('') + '</select></label>' : '') +
    '<button class="btn btn-ghost" id="addPast">Dodaj wpis' + (isQuit ? ' (zapalony)' : '') + '</button></div>';
  html += '<h2>Historia (7 dni)</h2>' + historyHtml(t);

  html += '<h2>Ustawienia licznika</h2><div class="card">' +
    '<div class="row"><label class="field" style="flex:0 0 80px">Ikona<input id="tEmoji" value="' + esc(t.emoji) + '" maxlength="4"></label>' +
    '<label class="field">Nazwa<input id="tName" value="' + esc(t.name) + '" maxlength="40"></label></div>' +
    (isQuit ? '<label class="field">Dzień rzucenia<input type="date" id="tQuit" value="' + esc(t.quitDate || '') + '"></label>' +
      '<label class="field">Sytuacje (oddzielone przecinkami)<input id="tTags" value="' + esc(t.tags.join(', ')) + '"></label>' : '') +
    (isTrack ? '<label class="field">Napis na przycisku<input id="tAction" value="' + esc(t.action || '') + '" maxlength="30"></label>' +
      '<label class="field">Rodzaje – jeden w linii' + (u ? ', „= liczba” to jednostki' : '') + '<textarea id="tOpts" rows="6">' + esc(optionsToText(t.options)) + '</textarea></label>' +
      '<p class="muted" style="margin-top:-4px">Rodzaj ze słowem „tytoń/tytoniem” liczy się też jako papieros.</p>' : '') +
    '<button class="btn btn-main" id="tSave">Zapisz</button>' +
    '<button class="btn btn-danger" id="tDelete">Usuń licznik i jego historię</button></div>';

  $app.innerHTML = html;
  bindCardButtons($app);

  $app.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    const ev = state.events.find(e => e.id === b.dataset.del);
    if (!ev) return;
    const removed = removeEvent(ev.id);
    render();
    toast('Usunięto wpis ' + hhmm(ev.ts) + (removed.length > 1 ? ' (z powiązanym)' : ''), () => restoreEvents(removed));
  });

  document.getElementById('addPast').onclick = () => {
    const d = document.getElementById('addDate').value;
    const tm = document.getElementById('addTime').value;
    if (!d || !tm) return;
    const [hh, mm] = tm.split(':').map(Number);
    const ts = parseLocalDate(d) + (hh * 60 + mm) * 60000;
    if (ts > Date.now()) { toast('Nie można dodać wpisu z przyszłości'); return; }
    let ev;
    if (isTrack) ev = recordUse(t, t.options[Number(document.getElementById('addOpt').value)], ts).ev;
    else ev = addEvent(t.id, mainKind(t), ts);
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
    if (isTrack) {
      t.action = document.getElementById('tAction').value.trim() || t.action;
      const opts = parseOptions(document.getElementById('tOpts').value);
      if (opts.length) t.options = opts;
    }
    save(); render(); toast('Zapisano');
  };

  document.getElementById('tDelete').onclick = () => {
    if (!confirm('Na pewno usunąć „' + t.name + '” razem z całą historią?')) return;
    const ids = new Set(eventsOf(t.id).map(e => e.id));
    state.trackers = state.trackers.filter(x => x.id !== t.id);
    state.events = state.events.filter(e => e.trackerId !== t.id && !ids.has(e.linkedTo));
    save();
    location.hash = '#/';
  };
}

// ---------- widok: powiązania ----------

function insightsFor(a, b) {
  // a: tracker „wyzwalacz” (np. alkohol), b: inny tracker (np. papierosy)
  const aList = mainEvents(a);
  const bAll = mainEvents(b);
  if (!aList.length || !bAll.length) return null;
  const aIds = new Set(aList.map(e => e.id));
  const linked = bAll.filter(e => e.linkedTo && aIds.has(e.linkedTo));
  const bList = bAll.filter(e => !(e.linkedTo && aIds.has(e.linkedTo)));

  // ile wpisów B było w ciągu 4 h po A
  let j = 0, after = 0;
  bList.forEach(e => {
    while (j < aList.length && aList[j].ts <= e.ts) j++;
    if (j > 0 && e.ts - aList[j - 1].ts <= LINK_WINDOW_MS) after++;
  });

  // porównanie dni z A i bez A (doba logiczna), od pierwszego wpisu którejkolwiek z nich
  const today = startOfDay(Date.now());
  const first = Math.min(startOfDay(aList[0].ts), startOfDay(bAll[0].ts));
  const aDays = new Set(aList.map(e => dayKey(e.ts)));
  const bVal = hasUnits(b) ? unitsOf : l => l.length;
  let withN = 0, withSum = 0, withoutN = 0, withoutSum = 0;
  for (let d = today; d >= first; d = addDays(d, -1)) {
    const v = bVal(inDay(bAll, d));
    if (aDays.has(dayKey(d))) { withN++; withSum += v; } else { withoutN++; withoutSum += v; }
  }
  return {
    total: bAll.length, linked: linked.length, after, afterBase: bList.length,
    withN, withoutN, withAvg: withN ? withSum / withN : null, withoutAvg: withoutN ? withoutSum / withoutN : null,
  };
}

function pct(n, total) {
  return total ? Math.round(n / total * 100) + '%' : '–';
}

function viewInsights() {
  const triggers = state.trackers.filter(t => t.type === 'track');
  let html = '<a href="#/" class="muted">‹ Wróć</a><h2>Powiązania</h2>' +
    '<p class="muted" style="margin:0 4px 14px">„Po” = w ciągu 4 godzin od wpisu. Dzień liczony od ' + state.settings.dayStartHour + ':00. ' +
    'Im więcej danych, tym bardziej wiarygodne liczby.</p>';
  let any = false;
  state.trackers.forEach(b => {
    const blocks = [];
    triggers.filter(a => a.id !== b.id).forEach(a => {
      const r = insightsFor(a, b);
      if (!r) return;
      const unit = hasUnits(b) ? ' jedn.' : '';
      let s = '<div class="insight"><div class="insight-title">' + esc(a.emoji) + ' ' + esc(a.name) + ' → ' + esc(b.emoji) + ' ' + esc(b.name) + '</div>';
      if (r.linked) s += '<p><strong>' + r.linked + '</strong> z ' + r.total + ' (' + pct(r.linked, r.total) + ') to tytoń w jointach.</p>';
      s += '<p><strong>' + r.after + '</strong> z ' + r.afterBase + (r.linked ? ' pozostałych' : '') + ' (' + pct(r.after, r.afterBase) + ') w ciągu 4 h po: ' + esc(a.name.toLowerCase()) + '.</p>';
      s += '<div class="compare"><div><div class="v">' + fmtNum(r.withAvg) + unit + '</div><div class="l">średnio w dni z: ' + esc(a.name.toLowerCase()) + ' (' + r.withN + ' ' + plural(r.withN, 'dzień', 'dni', 'dni') + ')</div></div>' +
        '<div><div class="v">' + fmtNum(r.withoutAvg) + unit + '</div><div class="l">w pozostałe dni (' + r.withoutN + ')</div></div></div>';
      s += '</div>';
      blocks.push(s);
    });
    if (blocks.length) {
      any = true;
      html += '<div class="card">' + blocks.join('') + '</div>';
    }
  });
  if (!any) html += '<div class="card"><p class="muted" style="margin:0">Jeszcze za mało danych. Zapisuj papierosy, alkohol i marihuanę – powiązania pojawią się tutaj.</p></div>';
  $app.innerHTML = html;
}

// ---------- widok: nowy licznik ----------

function viewNew() {
  const missing = Object.keys(PRESETS).filter(k => !state.trackers.some(t => t.preset === k));
  $app.innerHTML =
    '<a href="#/" class="muted">‹ Wróć</a>' +
    (missing.length ? '<h2>Gotowe</h2><div class="card">' + missing.map(k =>
      '<button class="btn btn-ghost" data-preset="' + k + '">' + PRESETS[k].emoji + ' ' + PRESETS[k].name + '</button>').join('') + '</div>' : '') +
    '<h2>Nowy licznik</h2><div class="card">' +
    '<div class="row"><label class="field" style="flex:0 0 80px">Ikona<input id="nEmoji" value="💧" maxlength="4"></label>' +
    '<label class="field">Nazwa<input id="nName" placeholder="np. Szklanka wody" maxlength="40"></label></div>' +
    '<label class="field">Rodzaje (opcjonalnie, jeden w linii) – wtedy przy zapisie wybierasz rodzaj<textarea id="nOpts" rows="3" placeholder="np.\nEspresso\nLatte"></textarea></label>' +
    '<button class="btn btn-main" id="nSave">Dodaj</button>' +
    '<p class="muted">Chcesz coś rzucić (licznik czasu bez, przycisk „mam ochotę”)?</p>' +
    '<button class="btn btn-ghost" id="nQuit">Dodaj w trybie „rzucam”</button></div>';
  $app.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
    state.trackers.push(fromPreset(b.dataset.preset));
    save();
    location.hash = '#/';
  });
  const create = quit => {
    const name = document.getElementById('nName').value.trim();
    if (!name) { toast('Wpisz nazwę'); return; }
    const emoji = document.getElementById('nEmoji').value.trim() || '✅';
    const opts = parseOptions(document.getElementById('nOpts').value);
    const t = { id: uid(), name, emoji, createdAt: Date.now() };
    if (quit) Object.assign(t, { type: 'quit', quitDate: calKey(Date.now()), tags: ['Stres', 'Nuda', 'Towarzystwo', 'Inne'] });
    else if (opts.length) Object.assign(t, { type: 'track', action: '+ Dodaj', options: opts });
    else t.type = 'counter';
    state.trackers.push(t);
    save();
    location.hash = '#/';
  };
  document.getElementById('nSave').onclick = () => create(false);
  document.getElementById('nQuit').onclick = () => create(true);
}

// ---------- widok: ustawienia i kopia ----------

function exportFileName() {
  return 'nawyki-kopia-' + calKey(Date.now()) + '.json';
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
      state = migrate({
        version: 1, trackers: s.trackers, events: s.events.sort((a, b) => a.ts - b.ts),
        lastBackup: s.lastBackup, settings: s.settings, presetsAdded: s.presetsAdded,
      });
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
  const h = state.settings.dayStartHour;
  $app.innerHTML =
    '<a href="#/" class="muted">‹ Wróć</a>' +
    '<h2>Kopia zapasowa</h2><div class="card">' +
    '<p class="muted" style="margin-top:0">Dane są zapisane tylko w tym telefonie. Zrób kopię raz w tygodniu i wyślij ją np. na Dysk Google.</p>' +
    '<p>Wpisów: <strong>' + total + '</strong><br>Ostatnia kopia: <strong>' + (state.lastBackup ? dayLabel(state.lastBackup).toLowerCase() + ' ' + hhmm(state.lastBackup) : 'jeszcze nie było') + '</strong></p>' +
    '<button class="btn btn-main" id="exp">Zrób kopię (plik)</button>' +
    '<label class="btn btn-ghost" style="text-align:center">Wczytaj kopię<input type="file" id="imp" accept="application/json,.json" hidden></label>' +
    '</div>' +
    '<h2>Początek doby</h2><div class="card">' +
    '<p class="muted" style="margin-top:0">Wpisy przed tą godziną liczą się do poprzedniego dnia – np. piwo o 1:00 w nocy należy do wieczoru, w którym wyszedłeś.</p>' +
    '<label class="field">Doba zaczyna się o<select id="dayStart">' +
    [0, 1, 2, 3, 4, 5, 6, 7, 8].map(x => '<option value="' + x + '"' + (x === h ? ' selected' : '') + '>' + x + ':00</option>').join('') +
    '</select></label></div>' +
    '<h2>Instalacja</h2><div class="card"><p class="muted" style="margin:0">W Chrome: menu ⋮ → „Dodaj do ekranu głównego” / „Zainstaluj aplikację”.' +
    (persisted === true ? '<br>✅ Przeglądarka nie usunie tych danych samoczynnie.' :
      persisted === false ? '<br>⚠️ Zainstaluj aplikację na ekranie głównym – wtedy dane są lepiej chronione.' : '') +
    '</p></div>' +
    '<p class="footer-note">Nawyki · wersja ' + APP_VERSION + '</p>';
  document.getElementById('exp').onclick = exportData;
  document.getElementById('imp').onchange = e => { if (e.target.files[0]) importData(e.target.files[0]); };
  document.getElementById('dayStart').onchange = e => {
    state.settings.dayStartHour = Number(e.target.value);
    save();
    toast('Doba zaczyna się o ' + e.target.value + ':00');
  };
}

// ---------- routing ----------

function render() {
  const h = location.hash || '#/';
  if (h.startsWith('#/t/')) viewTracker(h.slice(4));
  else if (h === '#/new') viewNew();
  else if (h === '#/insights') viewInsights();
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
