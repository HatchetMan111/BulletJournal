import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Activity, ArrowRight, BookOpen, Brain, Calendar, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight,
  CirclePlus, Columns3, Compass, Dumbbell, Droplets, Flame, Home, LayoutGrid, ListTodo, LogOut, Moon,
  MoreHorizontal, RefreshCw, Save, Sparkles, Target, Trash2, TrendingUp, Wallet, X
} from 'lucide-react';
import './styles.css';

const API = '/api';

// ---- date helpers -----------------------------------------------------
function fmtISO(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
const today = fmtISO(new Date());
function addDays(dayStr, n) { const d = new Date(dayStr + 'T12:00:00'); d.setDate(d.getDate() + n); return fmtISO(d); }
// Akzeptiert 7.5 und 7,5 (deutsche Schreibweise)
function num(v) { if (v == null) return null; const s = String(v).trim().replace(',', '.'); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Anzeige mit deutschem Komma; Eingabefelder behalten beim Tippen den Rohtext
function showNum(v) { if (v == null || v === '') return ''; return String(v).replace('.', ','); }
function formatDate(v) { return new Date(v + 'T12:00:00').toLocaleDateString('de-DE', {day: '2-digit', month: 'long', year: 'numeric'}); }
function formatShort(v) { return new Date(v + 'T12:00:00').toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit'}); }
function clampPct(v) { const n = num(v); return n == null ? 0 : Math.max(0, Math.min(100, Math.round(n))); }

const moods = ['😞', '😕', '😐', '🙂', '😄', '🤩'];
const nav = [
  ['today', 'Heute', Home], ['overview', 'Übersicht', Calendar], ['review', 'Rückblick', CalendarDays],
  ['journal', 'Journal', BookOpen], ['goals', 'Ziele', Target], ['projects', 'Projekte', ListTodo],
  ['board', 'Board', Columns3], ['matrix', 'Matrix', LayoutGrid], ['vision', 'Vision', Compass],
  ['analytics', 'Auswertung', Activity], ['insights', 'Trends', TrendingUp], ['settings', 'Einstellungen', Sparkles]
];
const PAGE_IDS = new Set(nav.map(n => n[0]));
const HORIZON_LABELS = {'1y': '1 Jahr', '5y': '5 Jahre', '10y': '10 Jahre'};
const STATUS_LABELS = {planned: 'Geplant', active: 'In Arbeit', done: 'Erledigt'};
const CATEGORY_LABELS = {note: 'Notiz', idea: 'Idee', insight: 'Erkenntnis', gratitude: 'Dankbarkeit'};

function pageFromHash() {
  try {
    const h = decodeURIComponent(window.location.hash.replace(/^#\/?/, ''));
    return PAGE_IDS.has(h) ? h : 'today';
  } catch (e) { return 'today'; }
}

// ---- API helper: klare Fehlermeldungen + 401 -> Login ----------------
async function api(path, opts = {}) {
  const {headers, ...rest} = opts;
  let r;
  try {
    r = await fetch(API + path, {headers: {'Content-Type': 'application/json', ...(headers || {})}, ...rest});
  } catch (e) {
    throw new Error('Server nicht erreichbar');
  }
  if (r.status === 401) {
    if (!window.location.pathname.startsWith('/login')) window.location.href = '/login';
    throw new Error('Anmeldung abgelaufen – bitte neu anmelden');
  }
  if (!r.ok) {
    let detail = '';
    try {
      const j = await r.json();
      detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail || j);
    } catch (e) { detail = await r.text().catch(() => ''); }
    throw new Error(detail || ('Serverfehler HTTP ' + r.status));
  }
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r.text();
}

// ---- Toast-Bus (einfach, ohne Context-Boilerplate) --------------------
function toast(msg, kind = 'ok') {
  window.dispatchEvent(new CustomEvent('bj-toast', {detail: {msg, kind}}));
}

// ---- small building blocks --------------------------------------------
function Card({children, className = '', ...rest}) { return <section className={'card ' + className} {...rest}>{children}</section>; }
function Field({label, children}) { return <label className="field"><span>{label}</span>{children}</label>; }
function Toggle({label, value, onChange}) {
  return <button type="button" aria-pressed={!!value} className={'toggle ' + (value ? 'on' : '')} onClick={() => onChange(!value)}>
    <span className="tick">{value ? '✓' : '○'}</span>{label}
  </button>;
}
function Empty({children}) { return <div className="empty-inline">{children}</div>; }

// Text-Input, das erst beim Blur/Enter speichert (kein Request pro Tastendruck)
function InlineInput({value, onCommit, placeholder}) {
  const [text, setText] = useState(value || '');
  useEffect(() => { setText(value || ''); }, [value]);
  const commit = () => {
    const next = text.trim();
    if (next !== (value || '').trim()) onCommit(next);
  };
  return <input className="inline-input" value={text} placeholder={placeholder}
    onChange={e => setText(e.target.value)}
    onBlur={commit}
    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }}/>;
}

// =========================================================================
// App
// =========================================================================
function App() {
  const [page, setPageState] = useState(pageFromHash);
  const [entry, setEntry] = useState({day: today});
  const [yesterdayEntry, setYesterdayEntry] = useState(null);
  const [checksYesterday, setChecksYesterday] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [toastState, setToastState] = useState(null);
  const [editorDay, setEditorDay] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [authOn, setAuthOn] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);

  const setPage = (id) => {
    if (!PAGE_IDS.has(id)) return;
    if (window.location.hash !== '#' + id) window.history.pushState(null, '', '#' + id);
    setPageState(id);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    const onHash = () => setPageState(pageFromHash());
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('popstate', onHash); };
  }, []);

  useEffect(() => { fetch('/api/health').then(r => r.json()).then(d => setAuthOn(!!d.auth)).catch(() => {}); }, []);

  useEffect(() => {
    const onToast = e => setToastState(e.detail);
    window.addEventListener('bj-toast', onToast);
    return () => window.removeEventListener('bj-toast', onToast);
  }, []);
  useEffect(() => {
    if (!toastState) return;
    const t = setTimeout(() => setToastState(null), 3200);
    return () => clearTimeout(t);
  }, [toastState]);

  const loadDashboard = () => {
    setLoadingDashboard(true);
    return api('/dashboard?recent_days=7')
      .then(d => {
        setEntry(d.today);
        setYesterdayEntry(d.yesterday);
        setChecksYesterday(d.checks_yesterday || null);
        setRecent(d.recent);
      })
      .catch(e => toast('Dashboard konnte nicht geladen werden: ' + e.message, 'err'))
      .finally(() => setLoadingDashboard(false));
  };

  useEffect(() => { loadDashboard(); }, []);

  const update = (k, v) => setEntry(e => ({...e, [k]: v}));

  const save = async () => {
    setSaving(true);
    try {
      const savedEntry = await api('/daily', {method: 'PUT', body: JSON.stringify(entry)});
      setEntry(savedEntry);
      setSaved(true);
      toast('Tag gespeichert');
      setTimeout(() => setSaved(false), 1600);
      loadDashboard();
    } catch (e) {
      toast('Speichern fehlgeschlagen: ' + e.message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const toggleTop3Done = async (n) => {
    if (!yesterdayEntry) return;
    const key = 'tomorrow_' + n + '_done';
    const previous = yesterdayEntry;
    const updated = {...yesterdayEntry, [key]: !yesterdayEntry[key]};
    setYesterdayEntry(updated);
    try {
      await api('/daily', {method: 'PUT', body: JSON.stringify(updated)});
    } catch (e) {
      setYesterdayEntry(previous);
      toast('Konnte nicht gespeichert werden: ' + e.message, 'err');
    }
  };

  const openEditor = (day) => setEditorDay(day);
  const closeEditor = () => setEditorDay(null);
  const onEditorSaved = () => { closeEditor(); toast('Tag gespeichert'); loadDashboard(); setDataVersion(v => v + 1); };

  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="logo">BJ</div><div><b>BulletJournal</b><small>Life OS</small></div></div>
      <nav className="sidenav" aria-label="Hauptnavigation">
        {nav.map(([id, label, Icon]) => <button key={id} type="button" aria-current={page === id ? 'page' : undefined}
          className={page === id ? 'nav active' : 'nav'} onClick={() => setPage(id)}><Icon size={19}/>{label}</button>)}
      </nav>
      <div className="sidebar-foot">{authOn ? <a className="slogout" href="/logout"><LogOut size={13}/> Abmelden</a> : 'lokal · privat · PWA'}</div>
    </aside>
    <main>
      <header>
        <div>
          <span className="eyebrow">{new Date().toLocaleDateString('de-DE', {weekday: 'long'})} · {formatDate(today)}</span>
          <h1>{pageTitle(page)}</h1>
        </div>
        <div className="header-actions">
          <button type="button" className="primary newday-btn" onClick={() => openEditor(today)}><CirclePlus size={18}/> Neuer Tag</button>
          <button type="button" className="iconbtn" title="Einstellungen" aria-label="Einstellungen" onClick={() => setPage('settings')}><Sparkles size={18}/></button>
        </div>
      </header>
      {page === 'today' && <Today entry={entry} update={update} save={save} saving={saving} saved={saved} setPage={setPage}
        yesterdayEntry={yesterdayEntry} checksYesterday={checksYesterday} onToggleTop3={toggleTop3Done} recent={recent}
        loading={loadingDashboard} onOpenEditor={openEditor}/>}
      {page === 'overview' && <Overview/>}
      {page === 'review' && <Review onOpenEditor={openEditor} refreshKey={dataVersion}/>}
      {page === 'journal' && <Journal/>}
      {page === 'goals' && <Goals/>}
      {page === 'projects' && <Projects/>}
      {page === 'board' && <Board/>}
      {page === 'matrix' && <Matrix/>}
      {page === 'vision' && <Vision/>}
      {page === 'analytics' && <Analytics/>}
      {page === 'insights' && <Insights/>}
      {page === 'settings' && <Settings authOn={authOn}/>}
    </main>
    <nav className="bottom-nav" aria-label="Mobile Navigation">
      {nav.slice(0, 5).map(([id, label, Icon]) => <button key={id} type="button" className={page === id ? 'active' : ''}
        aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}><Icon size={18}/><small>{label}</small></button>)}
      <button type="button" className={nav.slice(5).some(([id]) => id === page) ? 'active' : ''} onClick={() => setMoreOpen(true)}>
        <MoreHorizontal size={18}/><small>Mehr</small>
      </button>
    </nav>
    {moreOpen && <div className="sheet-overlay" onClick={() => setMoreOpen(false)}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Weitere Bereiche" onClick={e => e.stopPropagation()}>
        <div className="shead">Weitere Bereiche</div>
        {nav.slice(5).map(([id, label, Icon]) => <button key={id} type="button" className={page === id ? 'active' : ''}
          onClick={() => { setPage(id); setMoreOpen(false); }}><Icon size={19}/>{label}</button>)}
        {authOn && <a className="sheet-logout" href="/logout"><LogOut size={19}/>Abmelden</a>}
      </div>
    </div>}
    {toastState && <div className={'toast' + (toastState.kind === 'err' ? ' toast-err' : '')} role="status" aria-live="polite">{toastState.msg}</div>}
    {editorDay && <DayEditorModal initialDay={editorDay} onClose={closeEditor} onSaved={onEditorSaved}/>}
  </div>;
}

function pageTitle(page) {
  return ({today: 'Heute', overview: 'Übersicht', review: 'Rückblick', journal: 'Journal', goals: 'Ziele', projects: 'Projekte', board: 'Board', matrix: 'Eisenhower-Matrix', vision: 'Vision', analytics: 'Auswertung', insights: 'Trends', settings: 'Einstellungen'})[page];
}

// =========================================================================
// Today dashboard
// =========================================================================
function BriefingCard({day}) {
  const [ai, setAi] = useState({enabled: null, provider: 'ollama'});
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api('/ollama/settings').then(s => setAi({enabled: !!s.enabled, provider: s.provider || 'ollama'})).catch(() => setAi({enabled: false, provider: 'ollama'}));
  }, [day]);
  const run = async () => {
    setBusy(true); setError(''); setText('');
    try {
      const r = await api('/ollama/briefing/' + day, {method: 'POST'});
      setText(r.response || 'Keine Antwort erhalten.');
    } catch (e) {
      const msg = e.message === 'No daily entry for this date'
        ? 'Speichere zuerst deinen Tag – dann kann die KI das Briefing erstellen.'
        : e.message;
      setError(msg);
    } finally { setBusy(false); }
  };
  const providerLabel = ai.provider === 'openrouter' ? 'OpenRouter' : 'Ollama (lokal)';
  return <Card className="briefing-card">
    <div className="card-head"><h3>KI-Briefing</h3><Sparkles size={18}/></div>
    {ai.enabled === false
      ? <><p className="muted">KI-Briefing ist deaktiviert. Aktiviere <b>Ollama</b> (lokal) oder <b>OpenRouter</b> (API-Key) in den Einstellungen.</p>
          <button type="button" className="secondary" onClick={() => { window.location.hash = '#settings'; }}>KI einrichten</button></>
      : <>
          <p className="muted">{ai.provider === 'openrouter' ? 'OpenRouter' : 'Lokale KI'} erzeugt ein Briefing aus deinen heutigen Daten – Muster statt Diagnosen. <span className="pill">{providerLabel}</span></p>
          <button type="button" className="primary" onClick={run} disabled={busy || ai.enabled === null}>
            <Sparkles size={16}/>{busy ? 'Erzeugt …' : 'Briefing erzeugen'}
          </button>
          {error && <p className="warnline">{error}</p>}
          {text && <pre className="ai-result">{text}</pre>}
        </>}
  </Card>;
}

function Today({entry, update, save, saving, saved, setPage, yesterdayEntry, checksYesterday, onToggleTop3, recent, loading, onOpenEditor}) {
  return <div className="content-grid">
    <div className="main-col">
      <DayStrip recent={recent} onPick={onOpenEditor}/>
      <TopPriorities yesterday={yesterdayEntry} onToggle={onToggleTop3} loading={loading}/>
      <YesterdayRecap yesterday={yesterdayEntry} checksYesterday={checksYesterday} loading={loading}/>

      <Card className="hero">
        <div className="hero-top"><div><span className="muted">{formatDate(entry.day || today)}</span><h2>Wie geht es dir?</h2></div><div className="hero-emoji">{moods[(entry.mood || 4) - 1] || '🙂'}</div></div>
        <div className="mood-row" role="group" aria-label="Stimmung">{moods.map((m, i) => <button type="button" key={m} aria-label={'Stimmung ' + (i + 1)} aria-pressed={entry.mood === i + 1}
          className={entry.mood === i + 1 ? 'mood selected' : 'mood'} onClick={() => update('mood', i + 1)}>{m}</button>)}</div>
        <div className="quick-stats">
          <Field label="Tagesrating"><input type="number" min="1" max="10" inputMode="numeric" value={entry.day_rating || ''} onChange={e => update('day_rating', num(e.target.value))}/></Field>
          <Field label="Produktivität"><input type="number" min="1" max="10" inputMode="numeric" value={entry.productivity || ''} onChange={e => update('productivity', num(e.target.value))}/></Field>
          <Field label="Energie"><input type="number" min="1" max="10" inputMode="numeric" value={entry.energy || ''} onChange={e => update('energy', num(e.target.value))}/></Field>
          <Field label="Stress"><input type="number" min="1" max="10" inputMode="numeric" value={entry.stress || ''} onChange={e => update('stress', num(e.target.value))}/></Field>
          <Field label="Schlaf (h)"><input type="text" inputMode="decimal" placeholder="z.B. 7,5" value={showNum(entry.sleep_hours)} onChange={e => update('sleep_hours', e.target.value)}/></Field>
          <Field label="Wasser (L)"><input type="text" inputMode="decimal" placeholder="z.B. 1,5" value={showNum(entry.water_liters)} onChange={e => update('water_liters', e.target.value)}/></Field>
        </div>
      </Card>

      <DailyCheckCard entry={entry} update={update} day={entry.day || today}/>

      <Card>
        <div className="card-head"><h3>Was ist heute passiert?</h3><span className="muted">kurz & ehrlich</span></div>
        <div className="text-grid">
          <Field label="🌟 Highlight"><textarea value={entry.highlight || ''} onChange={e => update('highlight', e.target.value)}/></Field>
          <Field label="🏆 Erfolg"><textarea value={entry.success || ''} onChange={e => update('success', e.target.value)}/></Field>
          <Field label="💼 Arbeit"><textarea value={entry.work_note || ''} onChange={e => update('work_note', e.target.value)}/></Field>
          <Field label="😂 Etwas Lustiges"><textarea value={entry.funny || ''} onChange={e => update('funny', e.target.value)}/></Field>
          <Field label="📚 Heute gelernt"><textarea value={entry.learned || ''} onChange={e => update('learned', e.target.value)}/></Field>
          <Field label="🙏 Dankbarkeit"><textarea value={entry.gratitude || ''} onChange={e => update('gratitude', e.target.value)}/></Field>
        </div>
      </Card>

      <Card>
        <div className="card-head"><h3>Für meine Zukunft</h3><span className="muted">Vision → heute</span></div>
        <Field label="Was habe ich heute für mein zukünftiges Leben getan?"><textarea value={entry.future_action || ''} onChange={e => update('future_action', e.target.value)} placeholder="Ein kleiner Schritt reicht …"/></Field>
        <Field label="🧠 Weisheit"><textarea value={entry.wisdom || ''} onChange={e => update('wisdom', e.target.value)}/></Field>
      </Card>

      <Card>
        <div className="card-head"><h3>Morgen · Top 3</h3><span className="muted">nur das, was wirklich zählt</span></div>
        <div className="top3">{[1, 2, 3].map(n => <Field key={n} label={'0' + n}><input value={entry['tomorrow_' + n] || ''} onChange={e => update('tomorrow_' + n, e.target.value)} placeholder="Wichtigste Aufgabe …"/></Field>)}</div>
      </Card>
    </div>

    <aside className="side-col">
      <Card className="focus">
        <div className="eyebrow">LANGFRISTIGER FOKUS</div>
        <h3>Was möchtest du in 10 Jahren über dein Leben sagen?</h3>
        <p className="muted">Deine Vision soll dich heute erreichen – nicht erst irgendwann.</p>
        <button type="button" className="primary ghost" onClick={() => setPage('vision')}>Vision ansehen <ChevronRight size={16}/></button>
      </Card>
      <Card>
        <div className="card-head"><h3>Heute für mich</h3><Sparkles size={18}/></div>
        <div className="mini-list">
          <div><Moon/> Schlaf <b>{showNum(entry.sleep_hours) || '–'} h</b></div>
          <div><Droplets/> Wasser <b>{showNum(entry.water_liters) || '–'} L</b></div>
          <div><Activity/> Energie <b>{entry.energy || '–'}/10</b></div>
          <div><Brain/> Stress <b>{entry.stress || '–'}/10</b></div>
        </div>
      </Card>
      <BriefingCard day={entry.day || today}/>
      <button type="button" className="save" onClick={save} disabled={saving}><Save size={18}/>{saved ? 'Gespeichert ✓' : saving ? 'Speichert …' : 'Tag speichern'}</button>
    </aside>
  </div>;
}

// ---- Eigene Check-Punkte: Toggles + Anlegen, ueberall wiederverwendbar ---
function CustomChecksBlock({day, allowDelete = false}) {
  const [custom, setCustom] = useState([]);
  const [done, setDone] = useState([]);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    api('/checks').then(setCustom).catch(() => {});
    api('/checks/' + day).then(d => setDone(d.done)).catch(() => {});
  }, [day]);
  const toggle = async c => {
    const wasDone = done.includes(c.id);
    const nd = wasDone ? done.filter(x => x !== c.id) : [...done, c.id];
    setDone(nd);
    try {
      await api('/checks/' + day, {method: 'PUT', body: JSON.stringify({check_id: c.id, done: !wasDone})});
    } catch (e) {
      setDone(wasDone ? [...nd, c.id] : nd.filter(x => x !== c.id));
      toast('Check konnte nicht gespeichert werden: ' + e.message, 'err');
    }
  };
  const add = async () => {
    if (!name.trim() || adding) return;
    setAdding(true);
    try {
      const x = await api('/checks', {method: 'POST', body: JSON.stringify({name: name.trim()})});
      setCustom(cs => [...cs, x]);
      setName('');
    } catch (e) { toast('Anlegen fehlgeschlagen: ' + e.message, 'err'); }
    finally { setAdding(false); }
  };
  const del = async c => {
    if (!window.confirm('Check-Punkt „' + c.name + '“ entfernen?')) return;
    const previous = custom;
    setCustom(cs => cs.filter(x => x.id !== c.id));
    try { await api('/checks/' + c.id, {method: 'DELETE'}); }
    catch (e) { setCustom(previous); toast('Entfernen fehlgeschlagen: ' + e.message, 'err'); }
  };
  return <div className="customchecks">
    {custom.map(c => <div key={c.id} className={'toggle custom' + (done.includes(c.id) ? ' on' : '')}>
      <button type="button" className="cbtn" aria-pressed={done.includes(c.id)} onClick={() => toggle(c)}>
        <span className="tick">{done.includes(c.id) ? '✓' : '○'}</span>{c.icon} {c.name}
      </button>
      {allowDelete && <button type="button" className="cdel" title="Check-Punkt entfernen" aria-label={'Check-Punkt ' + c.name + ' entfernen'} onClick={() => del(c)}><X size={13}/></button>}
    </div>)}
    <div className="addcheck">
      <input placeholder="Eigener Punkt, z.B. 🧘 Meditiert" value={name}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}/>
      <button type="button" className="secondary" onClick={add} disabled={adding}><CirclePlus size={15}/> Hinzufügen</button>
    </div>
  </div>;
}

// ---- Daily Check inkl. eigener Check-Punkte -----------------------------
function DailyCheckCard({entry, update, day}) {
  return <Card>
    <div className="card-head"><h3>Daily Check</h3><span className="muted">kleine Dinge, große Wirkung</span></div>
    <div className="checks">
      <Toggle label="🏃 Laufen" value={!!entry.running} onChange={v => update('running', v)}/>
      <Toggle label="🏋️ Krafttraining" value={!!entry.strength_training} onChange={v => update('strength_training', v)}/>
      <Toggle label="📖 30 min gelesen" value={!!entry.reading_30min} onChange={v => update('reading_30min', v)}/>
      <Toggle label="🍳 Selbst gekocht" value={!!entry.self_cooked} onChange={v => update('self_cooked', v)}/>
      <Toggle label="👤 Neues kennengelernt" value={!!entry.new_person} onChange={v => update('new_person', v)}/>
      <Toggle label="💼 Neuer Kunde" value={!!entry.new_customer} onChange={v => update('new_customer', v)}/>
    </div>
    <CustomChecksBlock day={day} allowDelete/>
  </Card>;
}

// ---- Tages-Fortschritt an Zielen & Projekten (Prozent) ------------------
function DayProgressSection({day}) {
  const [rows, setRows] = useState(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setRows(null); setSaved('');
    Promise.all([api('/goals'), api('/projects'), api('/progress/' + day)])
      .then(([g, p, cur]) => {
        const map = {};
        for (const r of (cur || [])) map[r.kind + ':' + r.ref_id] = r.percent;
        const list = [
          ...g.filter(x => x.active !== false && (x.progress || 0) < 100)
            .map(x => ({kind: 'goal', ref_id: x.id, title: '🎯 ' + x.title, initial: x.progress || 0})),
          ...p.filter(x => (x.status || 'active') !== 'done')
            .map(x => ({kind: 'project', ref_id: x.id, title: '📦 ' + x.title, initial: x.progress || 0})),
        ].map(r => ({...r, percent: map[r.kind + ':' + r.ref_id] ?? r.initial}));
        setRows(list);
      })
      .catch(() => setRows([]));
  }, [day]);
  if (rows === null) return <Empty>Lädt …</Empty>;
  if (rows.length === 0) return <p className="muted small">Keine aktiven Ziele oder Projekte – lege welche an und bewege sie hier täglich in Prozent.</p>;
  const setP = (i, v) => setRows(rs => rs.map((r, j) => j === i ? {...r, percent: clampPct(v)} : r));
  const save = async () => {
    setBusy(true);
    try {
      await api('/progress/' + day, {method: 'PUT', body: JSON.stringify(rows.map(({kind, ref_id, percent}) => ({kind, ref_id, percent})))});
      setSaved('Übernommen ✓');
      setRows(rs => rs.map(r => ({...r, initial: r.percent})));
      setTimeout(() => setSaved(''), 2000);
    } catch (e) { setSaved('Fehler beim Speichern'); toast('Fortschritt nicht gespeichert: ' + e.message, 'err'); }
    finally { setBusy(false); }
  };
  return <div className="dayprogress">
    {rows.map((r, i) => <div key={r.kind + ':' + r.ref_id} className="prow">
      <span className="ptitle">{r.title}</span>
      <div className="track"><div className="fill" style={{width: r.percent + '%'}}/></div>
      <input type="number" min="0" max="100" inputMode="numeric" aria-label={'Fortschritt ' + r.title} value={r.percent} onChange={e => setP(i, e.target.value)} onFocus={e => e.target.select()}/>
      <span className="pdelta" style={{color: r.percent > r.initial ? '#10b981' : r.percent < r.initial ? '#ef4444' : '#94a3b8'}}>
        {r.percent > r.initial ? '+' + (r.percent - r.initial) : r.percent < r.initial ? '−' + (r.initial - r.percent) : '±0'}
      </span>
    </div>)}
    <div className="button-row"><button type="button" className="primary" onClick={save} disabled={busy}>{saved || 'Fortschritt übernehmen'}</button></div>
    <p className="muted small">Der Prozentwert ist der aktuelle Gesamtstand – er wird direkt auf das Ziel/Projekt übernommen und für diesen Tag protokolliert.</p>
  </div>;
}

// ---- Uebersicht: alles fuer den Tag auf einer Seite ---------------------
function Overview() {
  const [day, setDay] = useState(today);
  const [draft, setDraft] = useState(null);
  const [flash, setFlash] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setDraft(null); setFlash('');
    api('/daily/' + day).then(d => setDraft({...d, day})).catch(() => setDraft({day}));
  }, [day]);
  const upd = (k, v) => setDraft(d => ({...d, [k]: v}));
  const save = async () => {
    setSaving(true);
    try {
      const x = await api('/daily', {method: 'PUT', body: JSON.stringify(draft)});
      setDraft({...x});
      setFlash('Gespeichert ✓');
      toast('Tag gespeichert');
      setTimeout(() => setFlash(''), 2000);
    } catch (e) {
      setFlash('Fehler beim Speichern');
      toast('Speichern fehlgeschlagen: ' + e.message, 'err');
    }
    setSaving(false);
  };
  return <div className="single">
    <Card>
      <div className="card-head overview-head">
        <div><span className="muted">{formatDate(day)}</span><h3>Alles für diesen Tag</h3></div>
        <div className="day-nav">
          <button type="button" className="iconbtn" aria-label="Vorheriger Tag" onClick={() => setDay(d => addDays(d, -1))}><ChevronLeft size={17}/></button>
          <input type="date" value={day} max={today} onChange={e => e.target.value && setDay(e.target.value)} aria-label="Tag auswählen"/>
          <button type="button" className="iconbtn" aria-label="Nächster Tag" disabled={day >= today} onClick={() => setDay(d => addDays(d, 1))}><ChevronRight size={17}/></button>
        </div>
      </div>
      {!draft ? <Empty>Lädt …</Empty> : <>
        <DayFormBody draft={draft} upd={upd}/>
        <div className="button-row overview-save">
          <button type="button" className="primary" onClick={save} disabled={saving}><Save size={16}/>{flash || (saving ? 'Speichert …' : 'Alles speichern')}</button>
        </div>
      </>}
    </Card>
  </div>;
}

// ---- Day strip: quick picker for the last 7 days -----------------------
function DayStrip({recent, onPick}) {
  const byDay = Object.fromEntries((recent || []).map(e => [e.day, e]));
  const days = [...Array(7)].map((_, i) => addDays(today, -6 + i));
  return <Card className="day-strip-card">
    <div className="card-head"><h3>Letzte 7 Tage</h3><span className="muted">antippen zum Bearbeiten</span></div>
    <div className="day-strip">
      {days.map(d => {
        const e = byDay[d];
        return <button type="button" key={d} className={'day-chip' + (d === today ? ' is-today' : '') + (e ? ' has-data' : '')} onClick={() => onPick(d)}>
          <small>{new Date(d + 'T12:00:00').toLocaleDateString('de-DE', {weekday: 'short'})}</small>
          <span className="chip-num">{formatShort(d)}</span>
          <span className="chip-mood">{e && e.mood ? moods[e.mood - 1] : '·'}</span>
        </button>;
      })}
    </div>
  </Card>;
}

// ---- Top 3 priorities: planned yesterday for today ----------------------
function TopPriorities({yesterday: y, onToggle, loading}) {
  const items = y ? [1, 2, 3].map(n => ({n, text: y['tomorrow_' + n], done: !!y['tomorrow_' + n + '_done']})).filter(it => (it.text || '').trim()) : [];
  const doneCount = items.filter(it => it.done).length;
  return <Card className="top-priorities">
    <div className="card-head">
      <h3>🎯 Deine Top 3 heute</h3>
      {items.length > 0 && <span className="muted">{doneCount}/{items.length} erledigt</span>}
    </div>
    {loading ? <Empty>Lädt …</Empty>
      : items.length === 0
        ? <Empty>Für heute wurden noch keine Top 3 geplant. Trage sie am Abend zuvor unter „Morgen · Top 3" ein.</Empty>
        : <div className="priority-list">
          {items.map(it => <button type="button" key={it.n} className={'priority-item' + (it.done ? ' done' : '')} aria-pressed={it.done} onClick={() => onToggle(it.n)}>
            <span className="priority-check">{it.done ? <Check size={14}/> : null}</span>
            <span className="priority-text">{it.text}</span>
          </button>)}
        </div>}
  </Card>;
}

// ---- Yesterday recap: how the previous day went overall ------------------
function YesterdayRecap({yesterday: y, checksYesterday, loading}) {
  const title = <div className="card-head"><h3>📊 Gestern im Rückblick</h3>{y && <span className="muted">{formatDate(y.day)}</span>}</div>;
  if (loading) return <Card className="recap-card">{title}<Empty>Lädt …</Empty></Card>;
  if (!y) return <Card className="recap-card">{title}<Empty>Für gestern liegen noch keine Daten vor.</Empty></Card>;

  const metrics = [
    {l: 'Stimmung', v: y.mood, max: 6, c: '#f59e0b'},
    {l: 'Tagesrating', v: y.day_rating, max: 10, c: '#ec4899'},
    {l: 'Produktivität', v: y.productivity, max: 10, c: '#10b981'},
    {l: 'Energie', v: y.energy, max: 10, c: '#3b82f6'},
    {l: 'Stress', v: y.stress, max: 10, c: '#ef4444', invert: true},
    {l: 'Schlaf', v: y.sleep_hours, max: 9, c: '#8b5cf6', suffix: ' h'},
  ];
  const present = metrics.filter(m => m.v != null);
  const scored = present.map(m => m.invert ? (1 - m.v / m.max) : (m.v / m.max));
  const score = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length * 100) : null;
  const scoreColor = score == null ? '#94a3b8' : score >= 70 ? '#10b981' : score >= 45 ? '#f59e0b' : '#ef4444';
  const checksDone = checksYesterday ? checksYesterday.done
    : [y.running, y.strength_training, y.reading_30min, y.self_cooked, y.new_person, y.new_customer].filter(Boolean).length;
  const checksTotal = checksYesterday ? checksYesterday.total : 6;
  const moodEmoji = y.mood ? moods[y.mood - 1] : '·';

  return <Card className="recap-card">
    {title}
    {present.length === 0
      ? <Empty>Für gestern wurden keine Kennzahlen erfasst.</Empty>
      : <div className="recap-body v2">
        <div className="recap-left">
          <div className="score-ring" style={{background: `conic-gradient(${scoreColor} ${score}%, #eef0f3 0)`}}>
            <div className="score-inner"><span className="recap-emoji">{moodEmoji}</span><b>{score}<small>%</small></b></div>
          </div>
          <span className="score-label">Gesamtbilanz</span>
          <span className="chip-checks"><Check size={13}/> {checksDone}/{checksTotal} Checks</span>
        </div>
        <div className="recap-bars">
          {present.map(m => <div className="recap-row" key={m.l}>
            <span className="row-lbl">{m.l}</span>
            <div className="track"><div className="fill" style={{width: Math.min(100, m.v / m.max * 100) + '%', background: `linear-gradient(90deg, ${m.c}88, ${m.c})`}}/></div>
            <span className="val">{showNum(m.v)}{m.suffix || ''}</span>
          </div>)}
        </div>
      </div>}
    {y.highlight && <div className="recap-highlight"><span>🌟</span><p>{y.highlight}</p></div>}
  </Card>;
}

// ---- Gemeinsames Formular: alle Felder eines Tages (Modal + Uebersicht) --
function DayFormBody({draft, upd}) {
  const [advanced, setAdvanced] = useState(false);
  return <>
    <section className="modal-section">
      <h4>Stimmung &amp; Werte</h4>
      <div className="mood-row" role="group" aria-label="Stimmung">{moods.map((m, i) => <button key={m} type="button" aria-label={'Stimmung ' + (i + 1)} aria-pressed={draft.mood === i + 1}
        className={draft.mood === i + 1 ? 'mood selected' : 'mood'} onClick={() => upd('mood', i + 1)}>{m}</button>)}</div>
      <div className="quick-stats modal-grid">
        <Field label="Tagesrating (1-10)"><input type="number" min="1" max="10" inputMode="numeric" value={draft.day_rating || ''} onChange={e => upd('day_rating', num(e.target.value))}/></Field>
        <Field label="Produktivität (1-10)"><input type="number" min="1" max="10" inputMode="numeric" value={draft.productivity || ''} onChange={e => upd('productivity', num(e.target.value))}/></Field>
        <Field label="Energie (1-10)"><input type="number" min="1" max="10" inputMode="numeric" value={draft.energy || ''} onChange={e => upd('energy', num(e.target.value))}/></Field>
        <Field label="Stress (1-10)"><input type="number" min="1" max="10" inputMode="numeric" value={draft.stress || ''} onChange={e => upd('stress', num(e.target.value))}/></Field>
        <Field label="Schlaf (h)"><input type="text" inputMode="decimal" placeholder="7,5" value={showNum(draft.sleep_hours)} onChange={e => upd('sleep_hours', e.target.value)}/></Field>
        <Field label="Wasser (L)"><input type="text" inputMode="decimal" placeholder="1,5" value={showNum(draft.water_liters)} onChange={e => upd('water_liters', e.target.value)}/></Field>
      </div>
    </section>

    <section className="modal-section">
      <h4>Daily Check</h4>
      <div className="checks">
        <Toggle label="🏃 Laufen" value={!!draft.running} onChange={v => upd('running', v)}/>
        <Toggle label="🏋️ Krafttraining" value={!!draft.strength_training} onChange={v => upd('strength_training', v)}/>
        <Toggle label="📖 30 min gelesen" value={!!draft.reading_30min} onChange={v => upd('reading_30min', v)}/>
        <Toggle label="🍳 Selbst gekocht" value={!!draft.self_cooked} onChange={v => upd('self_cooked', v)}/>
        <Toggle label="👤 Neues kennengelernt" value={!!draft.new_person} onChange={v => upd('new_person', v)}/>
        <Toggle label="💼 Neuer Kunde" value={!!draft.new_customer} onChange={v => upd('new_customer', v)}/>
      </div>
      <CustomChecksBlock day={draft.day || today}/>
    </section>

    <section className="modal-section">
      <h4>Reflexion</h4>
      <div className="text-grid">
        <Field label="🌟 Highlight"><textarea value={draft.highlight || ''} onChange={e => upd('highlight', e.target.value)}/></Field>
        <Field label="🏆 Erfolg"><textarea value={draft.success || ''} onChange={e => upd('success', e.target.value)}/></Field>
        <Field label="💼 Arbeit"><textarea value={draft.work_note || ''} onChange={e => upd('work_note', e.target.value)}/></Field>
        <Field label="😂 Etwas Lustiges"><textarea value={draft.funny || ''} onChange={e => upd('funny', e.target.value)}/></Field>
        <Field label="📚 Gelernt"><textarea value={draft.learned || ''} onChange={e => upd('learned', e.target.value)}/></Field>
        <Field label="🙏 Dankbarkeit"><textarea value={draft.gratitude || ''} onChange={e => upd('gratitude', e.target.value)}/></Field>
        <Field label="🧠 Weisheit"><textarea value={draft.wisdom || ''} onChange={e => upd('wisdom', e.target.value)}/></Field>
        <Field label="🔮 Für meine Zukunft"><textarea value={draft.future_action || ''} onChange={e => upd('future_action', e.target.value)}/></Field>
      </div>
    </section>

    <section className="modal-section">
      <h4>Morgen · Top 3</h4>
      <div className="top3">{[1, 2, 3].map(n => <Field key={n} label={'0' + n}><input value={draft['tomorrow_' + n] || ''} onChange={e => upd('tomorrow_' + n, e.target.value)} placeholder="Wichtigste Aufgabe …"/></Field>)}</div>
    </section>

    <section className="modal-section">
      <h4>Ziele &amp; Projekte heute bewegt</h4>
      <DayProgressSection day={draft.day || today}/>
    </section>

    <button type="button" className="advanced-toggle" aria-expanded={advanced} onClick={() => setAdvanced(a => !a)}>
      <ChevronDown size={16} className={advanced ? 'rot' : ''}/> Weitere Felder (Ernährung, Finanzen, Notizen)
    </button>
    {advanced && <section className="modal-section">
      <div className="quick-stats modal-grid">
        <Field label="Protein (g)"><input type="text" inputMode="decimal" value={showNum(draft.protein_grams)} onChange={e => upd('protein_grams', e.target.value)}/></Field>
        <Field label="Gespart (€)"><input type="text" inputMode="decimal" value={showNum(draft.money_saved)} onChange={e => upd('money_saved', e.target.value)}/></Field>
        <Field label="Verdient (€)"><input type="text" inputMode="decimal" value={showNum(draft.money_earned)} onChange={e => upd('money_earned', e.target.value)}/></Field>
        <Field label="Ausgaben (€)"><input type="text" inputMode="decimal" value={showNum(draft.expenses)} onChange={e => upd('expenses', e.target.value)}/></Field>
      </div>
      <div className="text-grid">
        <Field label="🍽️ Essensnotiz"><textarea value={draft.food_note || ''} onChange={e => upd('food_note', e.target.value)}/></Field>
        <Field label="🎧 Album des Tages"><input value={draft.album || ''} onChange={e => upd('album', e.target.value)}/></Field>
        <Field label="🛠️ Tool des Tages"><input value={draft.tool_of_day || ''} onChange={e => upd('tool_of_day', e.target.value)}/></Field>
        <Field label="📈 Trading-Notiz"><textarea value={draft.trade_note || ''} onChange={e => upd('trade_note', e.target.value)}/></Field>
        <Field label="👁️ Watchlist"><textarea value={draft.watchlist || ''} onChange={e => upd('watchlist', e.target.value)}/></Field>
      </div>
    </section>}
  </>;
}

// =========================================================================
// Day editor modal — create a new day or edit any existing day
// =========================================================================
function DayEditorModal({initialDay, onClose, onSaved}) {
  const [day, setDay] = useState(initialDay);
  const [draft, setDraft] = useState(null); // null while loading
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  useEffect(() => {
    setDraft(null);
    setError('');
    api('/daily/' + day).then(d => setDraft({...d, day})).catch(() => setDraft({day}));
  }, [day]);

  const upd = (k, v) => setDraft(d => ({...d, [k]: v}));

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const savedEntry = await api('/daily', {method: 'PUT', body: JSON.stringify(draft)});
      onSaved(savedEntry);
    } catch (e) {
      setError('Speichern fehlgeschlagen: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const isExisting = draft && draft.id;

  return <div className="modal-overlay" onClick={onClose}>
    <div className="modal" role="dialog" aria-modal="true" aria-label="Tag bearbeiten" onClick={e => e.stopPropagation()}>
      <div className="modal-header">
        <div>
          <div className="eyebrow">{isExisting ? 'Tag bearbeiten' : 'Neuer Tag'}</div>
          <div className="modal-date"><Calendar size={16}/><input type="date" value={day} max={today} aria-label="Tag auswählen" onChange={e => e.target.value && setDay(e.target.value)}/></div>
        </div>
        <button type="button" className="iconbtn" title="Schließen" aria-label="Schließen" onClick={onClose}><X size={18}/></button>
      </div>

      {!draft ? <div className="modal-body"><Empty>Lädt …</Empty></div> : <>
        <div className="modal-body">
          <DayFormBody draft={draft} upd={upd}/>
        </div>
        <div className="modal-footer">
          {error && <span className="modal-error">{error}</span>}
          <button type="button" className="secondary" onClick={onClose}>Abbrechen</button>
          <button type="button" className="primary" onClick={submit} disabled={saving}><Save size={16}/>{saving ? 'Speichert …' : 'Tag speichern'}</button>
        </div>
      </>}
    </div>
  </div>;
}

// ---- Eigene Daily-Check-Punkte verwalten (Einstellungen) ----------------
function CheckManager() {
  const [items, setItems] = useState(null);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const load = () => { api('/checks').then(setItems).catch(() => setItems([])); };
  useEffect(() => { load(); }, []);
  const add = async () => {
    if (!name.trim() || adding) return;
    setAdding(true);
    try {
      const x = await api('/checks', {method: 'POST', body: JSON.stringify({name: name.trim()})});
      setItems(xs => [...(xs || []), x]);
      setName('');
    } catch (e) { toast('Anlegen fehlgeschlagen: ' + e.message, 'err'); }
    finally { setAdding(false); }
  };
  const del = async c => {
    const previous = items;
    setItems(xs => (xs || []).filter(x => x.id !== c.id));
    try { await api('/checks/' + c.id, {method: 'DELETE'}); }
    catch (e) { setItems(previous); toast('Entfernen fehlgeschlagen: ' + e.message, 'err'); }
  };
  return <div>
    <p className="muted">Deine eigenen Gewohnheiten für den täglichen Daily Check – zusätzlich zu den sechs festen Punkten.</p>
    <div className="chklist">
      {(items || []).map(c => <div key={c.id} className="chkrow"><span>{c.icon} {c.name}</span>
        <button type="button" title="Entfernen" aria-label={'Check-Punkt ' + c.name + ' entfernen'} onClick={() => del(c)}><X size={14}/></button></div>)}
      {items === null && <p className="muted small">Lädt …</p>}
      {items !== null && items.length === 0 && <p className="muted small">Noch keine eigenen Punkte angelegt.</p>}
    </div>
    <div className="addcheck">
      <input placeholder="Neuer Punkt, z.B. 🧘 Meditiert" value={name}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}/>
      <button type="button" className="secondary" onClick={add} disabled={adding}><CirclePlus size={15}/> Hinzufügen</button>
    </div>
  </div>;
}

// =========================================================================
// Other pages (Journal, Goals, Projects, Vision, Analytics, Insights, Settings)
// =========================================================================
function Journal() {
  const [items, setItems] = useState(null);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('note');
  const [day, setDay] = useState(today);
  const [saving, setSaving] = useState(false);
  useEffect(() => { api('/journal?limit=200').then(setItems).catch(() => setItems([])); }, []);
  const add = async () => {
    if (!content.trim() || saving) return;
    setSaving(true);
    try {
      const x = await api('/journal', {method: 'POST', body: JSON.stringify({day, category, content: content.trim()})});
      setItems(xs => [x, ...(xs || [])]);
      setContent('');
      toast('Eintrag gespeichert');
    } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message, 'err'); }
    finally { setSaving(false); }
  };
  const del = async item => {
    if (!window.confirm('Eintrag löschen?')) return;
    const previous = items;
    setItems(xs => (xs || []).filter(x => x.id !== item.id));
    try { await api('/journal/' + item.id, {method: 'DELETE'}); toast('Eintrag gelöscht'); }
    catch (e) { setItems(previous); toast('Löschen fehlgeschlagen: ' + e.message, 'err'); }
  };
  return <div className="single">
    <Card>
      <div className="card-head"><h3>Schneller Eintrag</h3><CirclePlus/></div>
      <div className="journal-meta">
        <Field label="Tag"><input type="date" value={day} max={today} onChange={e => e.target.value && setDay(e.target.value)}/></Field>
        <Field label="Kategorie">
          <select value={category} onChange={e => setCategory(e.target.value)}>
            {Object.entries(CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
      <textarea className="bigtext" value={content} onChange={e => setContent(e.target.value)} placeholder="Gedanke, Idee, Beobachtung …"/>
      <button type="button" className="primary" onClick={add} disabled={saving || !content.trim()}>{saving ? 'Speichert …' : 'Eintrag speichern'}</button>
    </Card>
    {items === null && <Card><Empty>Lädt …</Empty></Card>}
    {items !== null && items.length === 0 && <Card><Empty>Noch keine Journal-Einträge. Der erste Gedanke zählt.</Empty></Card>}
    {(items || []).map(x => <Card key={x.id} className="journal-card">
      <div className="journal-head">
        <div className="muted">{formatDate(x.day)} · <span className="pill">{CATEGORY_LABELS[x.category] || x.category}</span></div>
        <button type="button" className="iconbtn subtle" title="Eintrag löschen" aria-label="Eintrag löschen" onClick={() => del(x)}><Trash2 size={15}/></button>
      </div>
      <p className="journal-text">{x.content}</p>
    </Card>)}
  </div>;
}

function areaName(areas, id) { const a = areas.find(x => x.id === id); return a ? a.name : id; }

function Goals() {
  const [items, setItems] = useState(null);
  const [areas, setAreas] = useState([]);
  const [form, setForm] = useState({title: '', horizon: '1y', area: 'meaning', progress: 0});
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const load = () => { api('/goals').then(setItems).catch(() => setItems([])); };
  useEffect(() => { load(); api('/meta').then(m => setAreas(m.areas || [])).catch(() => {}); }, []);
  const add = async () => {
    if (!form.title.trim() || adding) return;
    setAdding(true);
    try {
      const x = await api('/goals', {method: 'POST', body: JSON.stringify({...form, title: form.title.trim(), progress: clampPct(form.progress), year: form.horizon === '1y' ? new Date().getFullYear() : null})});
      setItems(xs => [x, ...(xs || [])]);
      setForm({...form, title: ''});
      toast('Ziel angelegt');
    } catch (e) { toast('Anlegen fehlgeschlagen: ' + e.message, 'err'); }
    finally { setAdding(false); }
  };
  const patch = async (g, pu) => {
    setItems(xs => (xs || []).map(x => x.id === g.id ? {...x, ...pu} : x));
    try { await api('/goals/' + g.id, {method: 'PUT', body: JSON.stringify(pu)}); }
    catch (e) { load(); toast('Speichern fehlgeschlagen: ' + e.message, 'err'); }
  };
  const del = async g => {
    if (!window.confirm('Ziel „' + g.title + '“ endgültig löschen?')) return;
    const previous = items;
    setItems(xs => (xs || []).filter(x => x.id !== g.id));
    try { await api('/goals/' + g.id, {method: 'DELETE'}); toast('Ziel gelöscht'); }
    catch (e) { setItems(previous); toast('Löschen fehlgeschlagen: ' + e.message, 'err'); }
  };
  const step = (g, d) => patch(g, {progress: Math.max(0, Math.min(100, (g.progress || 0) + d))});
  const all = items || [];
  const aktive = all.filter(g => g.active !== false && (g.progress || 0) < 100);
  const fertig = all.filter(g => g.active === false || (g.progress || 0) >= 100);
  return <div className="content-grid">
    <div className="main-col">
      <Card><div className="card-head"><h3>Neues Ziel</h3><Target/></div>
        <div className="form-row goal-form">
          <input placeholder="Ziel, z.B. 10 kg abnehmen" value={form.title} onChange={e => setForm({...form, title: e.target.value})}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}/>
          <select value={form.horizon} aria-label="Horizont" onChange={e => setForm({...form, horizon: e.target.value})}>
            {Object.entries(HORIZON_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={form.area} aria-label="Lebensbereich" onChange={e => setForm({...form, area: e.target.value})}>
            {areas.length === 0 && <option value={form.area}>{form.area}</option>}
            {areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <button type="button" className="primary" onClick={add} disabled={adding || !form.title.trim()}>{adding ? '…' : 'Hinzufügen'}</button>
        </div>
      </Card>
      {items === null && <Card><Empty>Lädt …</Empty></Card>}
      {items !== null && aktive.length === 0 && <Card><Empty>Noch keine aktiven Ziele. Formuliere ein Ziel mit Horizont und Lebensbereich.</Empty></Card>}
      {aktive.map(g => <Card key={g.id}>
        <div className="item-title"><div><b>{g.title}</b><span className="pill">{HORIZON_LABELS[g.horizon] || g.horizon}</span></div><span className="pct">{g.progress || 0}%</span></div>
        <div className="progress"><i style={{width: (g.progress || 0) + '%'}}/></div>
        <div className="goalctl">
          <button type="button" onClick={() => step(g, -10)}>−10</button>
          <button type="button" onClick={() => step(g, -1)}>−1</button>
          <input type="number" min="0" max="100" inputMode="numeric" aria-label="Fortschritt" value={g.progress || 0}
            onFocus={e => e.target.select()} onChange={e => patch(g, {progress: clampPct(e.target.value)})}/>
          <button type="button" onClick={() => step(g, +1)}>+1</button>
          <button type="button" onClick={() => step(g, +10)}>+10</button>
          <button type="button" className="donebtn" onClick={() => patch(g, {active: false, progress: 100})}>✓ Abschließen</button>
          <button type="button" className="dangerbtn" title="Ziel löschen" aria-label="Ziel löschen" onClick={() => del(g)}><Trash2 size={14}/></button>
        </div>
        <p className="muted">{areaName(areas, g.area)}{g.year ? ' · ' + g.year : ''}</p>
      </Card>)}
      {fertig.length > 0 && <Card>
        <button type="button" className="card-toggle" aria-expanded={showDone} onClick={() => setShowDone(v => !v)}>
          <span className="card-head" style={{margin: 0}}><h3>Abgeschlossene Ziele ({fertig.length})</h3><ChevronDown size={17} className={showDone ? 'rot' : ''}/></span>
        </button>
        {showDone && fertig.map(g => <div className="goal-item done-item" key={g.id}>
          <div className="gi-head"><b>{g.title}</b>
            <span className="gi-actions">
              <button type="button" className="mini" onClick={() => patch(g, {active: true, progress: (g.progress || 0) >= 100 ? 90 : g.progress})}>Wieder öffnen</button>
              <button type="button" className="mini danger" title="Ziel löschen" aria-label="Ziel löschen" onClick={() => del(g)}><Trash2 size={12}/></button>
            </span>
          </div>
          <p className="muted">{g.progress || 100}% · {HORIZON_LABELS[g.horizon] || g.horizon}</p>
        </div>)}
      </Card>}
    </div>
    <aside className="side-col"><Card><h3>Die Verbindung</h3><p>Vision → Jahresziel → Projekt → nächste Aktion → heute.</p><p className="muted">Ein Ziel ist erst hilfreich, wenn daraus ein nächster konkreter Schritt entsteht.</p></Card></aside>
  </div>;
}

function Projects() {
  const [items, setItems] = useState(null);
  const [areas, setAreas] = useState([]);
  const [form, setForm] = useState({title: '', next_action: ''});
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const load = () => { api('/projects').then(setItems).catch(() => setItems([])); };
  useEffect(() => { load(); api('/meta').then(m => setAreas(m.areas || [])).catch(() => {}); }, []);
  const add = async () => {
    if (!form.title.trim() || adding) return;
    setAdding(true);
    try {
      const x = await api('/projects', {method: 'POST', body: JSON.stringify({title: form.title.trim(), next_action: form.next_action.trim(), area: 'work', progress: 0, status: 'active'})});
      setItems(xs => [x, ...(xs || [])]);
      setForm({title: '', next_action: ''});
      toast('Projekt angelegt');
    } catch (e) { toast('Anlegen fehlgeschlagen: ' + e.message, 'err'); }
    finally { setAdding(false); }
  };
  const patch = async (p, pu) => {
    setItems(xs => (xs || []).map(x => x.id === p.id ? {...x, ...pu} : x));
    try { await api('/projects/' + p.id, {method: 'PUT', body: JSON.stringify(pu)}); }
    catch (e) { load(); toast('Speichern fehlgeschlagen: ' + e.message, 'err'); }
  };
  const del = async p => {
    if (!window.confirm('Projekt „' + p.title + '“ endgültig löschen?')) return;
    const previous = items;
    setItems(xs => (xs || []).filter(x => x.id !== p.id));
    try { await api('/projects/' + p.id, {method: 'DELETE'}); toast('Projekt gelöscht'); }
    catch (e) { setItems(previous); toast('Löschen fehlgeschlagen: ' + e.message, 'err'); }
  };
  const step = (p, d) => patch(p, {progress: Math.max(0, Math.min(100, (p.progress || 0) + d))});
  const pushTop3 = async p => {
    const text = (p.next_action || '').trim();
    if (!text) { toast('Dieses Projekt hat keine nächste Aktion – trage zuerst eine ein.', 'err'); return; }
    try {
      const cur = await api('/daily/' + today);
      const slot = [1, 2, 3].find(n => !(cur['tomorrow_' + n] || '').trim());
      if (!slot) { toast('Top 3 für morgen sind bereits gefüllt.', 'err'); return; }
      await api('/daily', {method: 'PUT', body: JSON.stringify({...cur, day: today, ['tomorrow_' + slot]: text})});
      toast('Als Top ' + slot + ' für morgen übernommen ✓');
    } catch (e) { toast('Übernehmen fehlgeschlagen: ' + e.message, 'err'); }
  };
  const all = items || [];
  const aktive = all.filter(p => (p.status || 'active') !== 'done');
  const fertig = all.filter(p => p.status === 'done');
  return <div className="content-grid">
    <div className="main-col">
      <Card><div className="card-head"><h3>Neues Projekt</h3><ListTodo/></div>
        <div className="form-row project-form">
          <input placeholder="Projektname" value={form.title} onChange={e => setForm({...form, title: e.target.value})}/>
          <input placeholder="Nächste konkrete Aktion" value={form.next_action} onChange={e => setForm({...form, next_action: e.target.value})}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}/>
          <button type="button" className="primary" onClick={add} disabled={adding || !form.title.trim()}>{adding ? '…' : 'Anlegen'}</button>
        </div>
      </Card>
      {items === null && <Card><Empty>Lädt …</Empty></Card>}
      {items !== null && aktive.length === 0 && <Card><Empty>Noch keine aktiven Projekte.</Empty></Card>}
      {aktive.map(p => <Card key={p.id}>
        <div className="item-title">
          <div><b>{p.title}</b><span className="pill">{STATUS_LABELS[p.status || 'active'] || p.status}</span></div>
          <span className="pct">{p.progress || 0}%</span>
        </div>
        <div className="progress"><i style={{width: (p.progress || 0) + '%'}}/></div>
        <div className="goalctl">
          <button type="button" onClick={() => step(p, -10)}>−10</button>
          <input type="number" min="0" max="100" inputMode="numeric" aria-label="Fortschritt" value={p.progress || 0}
            onFocus={e => e.target.select()} onChange={e => patch(p, {progress: clampPct(e.target.value)})}/>
          <button type="button" onClick={() => step(p, +10)}>+10</button>
          <select value={p.status || 'active'} aria-label="Status" onChange={e => {
            const status = e.target.value;
            patch(p, status === 'done' ? {status, progress: 100} : {status, progress: status === 'active' && (p.progress || 0) >= 100 ? 90 : p.progress});
          }}>
            {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button type="button" className="donebtn" onClick={() => patch(p, {status: 'done', progress: 100})}>✓ Abschließen</button>
          <button type="button" className="dangerbtn" title="Projekt löschen" aria-label="Projekt löschen" onClick={() => del(p)}><Trash2 size={14}/></button>
        </div>
        <div className="next-action">
          <span className="muted small">Nächste Aktion</span>
          <InlineInput value={p.next_action || ''} placeholder="Was ist der nächste konkrete Schritt?" onCommit={v => patch(p, {next_action: v})}/>
          <button type="button" className="secondary mini-btn" title="Als Top-3-Aufgabe für morgen übernehmen" onClick={() => pushTop3(p)}>
            <ArrowRight size={14}/> Morgen Top 3
          </button>
        </div>
        <p className="muted small">{areaName(areas, p.area)}</p>
      </Card>)}
      {fertig.length > 0 && <Card>
        <button type="button" className="card-toggle" aria-expanded={showDone} onClick={() => setShowDone(v => !v)}>
          <span className="card-head" style={{margin: 0}}><h3>Abgeschlossene Projekte ({fertig.length})</h3><ChevronDown size={17} className={showDone ? 'rot' : ''}/></span>
        </button>
        {showDone && fertig.map(p => <div className="goal-item done-item" key={p.id}>
          <div className="gi-head"><b>{p.title}</b>
            <span className="gi-actions">
              <button type="button" className="mini" onClick={() => patch(p, {status: 'active', progress: 90})}>Wieder öffnen</button>
              <button type="button" className="mini danger" title="Projekt löschen" aria-label="Projekt löschen" onClick={() => del(p)}><Trash2 size={12}/></button>
            </span>
          </div>
          <p className="muted">100%</p>
        </div>)}
      </Card>}
    </div>
    <aside className="side-col"><Card><h3>Roadmap</h3><p>Jedes Projekt bekommt einen nächsten Schritt. Mit „Morgen Top 3“ landet er direkt in deiner Tagesplanung.</p><p className="muted">Fortschritt und Status kannst du auch im Board verschieben.</p></Card></aside>
  </div>;
}

// =========================================================================
// Kanban-Board: Projekte & Ziele per Drag & Drop (oder Pfeile) verschieben
// =========================================================================
const BOARD_COLS = {
  projects: [['planned', 'Geplant'], ['active', 'In Arbeit'], ['done', 'Erledigt']],
  goals: [['open', 'Offen'], ['done', 'Erledigt']]
};

function Board() {
  const [lane, setLane] = useState('projects');
  const [items, setItems] = useState(null);
  const [title, setTitle] = useState('');
  const [dragId, setDragId] = useState(null);
  const [adding, setAdding] = useState(false);
  const isProj = lane === 'projects';
  const endpoint = isProj ? '/projects' : '/goals';

  const load = () => { api(endpoint).then(setItems).catch(() => setItems([])); };
  useEffect(() => { setItems(null); setTitle(''); load(); }, [lane]);

  const colOf = it => isProj
    ? (it.status || 'active')
    : ((it.active === false || (it.progress || 0) >= 100) ? 'done' : 'open');

  const patch = async (it, pu) => {
    setItems(xs => (xs || []).map(x => x.id === it.id ? {...x, ...pu} : x));
    try { await api(endpoint + '/' + it.id, {method: 'PUT', body: JSON.stringify(pu)}); }
    catch (e) { load(); toast('Verschieben fehlgeschlagen: ' + e.message, 'err'); }
  };

  const moveTo = (it, col) => {
    if (colOf(it) === col) return;
    if (isProj) patch(it, {status: col, progress: col === 'done' ? 100 : (col === 'active' && (it.progress || 0) >= 100 ? 90 : it.progress)});
    else patch(it, {active: col === 'open', progress: col === 'done' ? 100 : (it.progress || 0) >= 100 ? 90 : it.progress});
  };

  const shift = it => {
    const cols = BOARD_COLS[lane].map(c => c[0]);
    const i = cols.indexOf(colOf(it));
    if (i < cols.length - 1) moveTo(it, cols[i + 1]);
  };

  const add = async () => {
    if (!title.trim() || adding) return;
    setAdding(true);
    const firstCol = BOARD_COLS[lane][0][0];
    const body = isProj
      ? {title: title.trim(), status: firstCol, progress: 0, area: 'work'}
      : {title: title.trim(), progress: 0};
    try {
      const x = await api(endpoint, {method: 'POST', body: JSON.stringify(body)});
      setItems(xs => [x, ...(xs || [])]);
      setTitle('');
    } catch (e) { toast('Anlegen fehlgeschlagen: ' + e.message, 'err'); }
    finally { setAdding(false); }
  };

  const cols = BOARD_COLS[lane];
  return <div className="single board-single">
    <div className="ana-top">
      <div className="seg">
        <button type="button" className={isProj ? 'on' : ''} onClick={() => setLane('projects')}>Projekte</button>
        <button type="button" className={!isProj ? 'on' : ''} onClick={() => setLane('goals')}>Ziele</button>
      </div>
      <div className="form-row board-add">
        <input placeholder={isProj ? 'Neues Projekt …' : 'Neues Ziel …'} value={title}
          onChange={e => setTitle(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}/>
        <button type="button" className="primary" onClick={add} disabled={adding}><CirclePlus size={16}/> Hinzufügen</button>
      </div>
    </div>
    <div className="kanban">
      {cols.map(([col, label]) => {
        const inCol = (items || []).filter(it => colOf(it) === col);
        return <div key={col} className="kcol"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); const it = (items || []).find(x => x.id === +id); if (it) moveTo(it, col); setDragId(null); }}>
          <div className="kcol-head"><b>{label}</b><span className="pill">{inCol.length}</span></div>
          {items === null && <Empty>Lädt …</Empty>}
          {items !== null && inCol.map(it => <div key={it.id} className={'kcard' + (dragId === it.id ? ' drag' : '')}
              draggable onDragStart={e => { e.dataTransfer.setData('text/plain', it.id); setDragId(it.id); }} onDragEnd={() => setDragId(null)}>
            <b>{it.title}</b>
            <div className="progress"><i style={{width: (it.progress || 0) + '%'}}/></div>
            {isProj && it.next_action && <p className="muted small">▸ {it.next_action}</p>}
            <div className="kctl">
              <span className="muted small">{it.progress || 0}%</span>
              <span className="kctl-btns">
                <button type="button" title="Zurück" aria-label="Karte zurückschieben" onClick={() => { const c = cols.map(x => x[0]); const i = c.indexOf(colOf(it)); if (i > 0) moveTo(it, c[i - 1]); }}>‹</button>
                <button type="button" title="Weiter" aria-label="Karte weiterschieben" onClick={() => shift(it)}>›</button>
              </span>
            </div>
          </div>)}
          {items !== null && inCol.length === 0 && <Empty>Karte hierher ziehen</Empty>}
        </div>;
      })}
    </div>
    <p className="muted small center">Karten mit der Maus ziehen – auf dem Handy die ‹ › Pfeile nutzen.</p>
  </div>;
}

// =========================================================================
// Eisenhower-Matrix: Ziele/Projekte/To-dos nach wichtig & dringend sortieren
// =========================================================================
const QUADS = [
  [1, 'Erledigen', 'wichtig & dringend', '#ef4444'],
  [2, 'Planen', 'wichtig, nicht dringend', '#3b82f6'],
  [3, 'Delegieren', 'nicht wichtig, dringend', '#f59e0b'],
  [4, 'Streichen', 'weder noch', '#94a3b8']
];

function Matrix() {
  const [items, setItems] = useState(null);
  const [title, setTitle] = useState('');
  const [quad, setQuad] = useState(2);
  const [info, setInfo] = useState('');
  const [adding, setAdding] = useState(false);
  const load = () => { api('/matrix').then(setItems).catch(() => setItems([])); };
  useEffect(() => { load(); }, []);

  const add = async () => {
    if (!title.trim() || adding) return;
    setAdding(true);
    try {
      const x = await api('/matrix', {method: 'POST', body: JSON.stringify({title: title.trim(), quadrant: quad, kind: 'todo'})});
      setItems(xs => [...(xs || []), x]);
      setTitle('');
    } catch (e) { toast('Anlegen fehlgeschlagen: ' + e.message, 'err'); }
    finally { setAdding(false); }
  };
  const patch = async (it, pu) => {
    setItems(xs => (xs || []).map(x => x.id === it.id ? {...x, ...pu} : x));
    try { await api('/matrix/' + it.id, {method: 'PUT', body: JSON.stringify(pu)}); }
    catch (e) { load(); toast('Speichern fehlgeschlagen: ' + e.message, 'err'); }
  };
  const del = async it => {
    const previous = items;
    setItems(xs => (xs || []).filter(x => x.id !== it.id));
    try { await api('/matrix/' + it.id, {method: 'DELETE'}); }
    catch (e) { setItems(previous); toast('Löschen fehlgeschlagen: ' + e.message, 'err'); }
  };
  const importFrom = async kind => {
    setInfo('Importiere …');
    try {
      const [src, existingItems] = await Promise.all([api(kind === 'goals' ? '/goals' : '/projects'), api('/matrix')]);
      const seen = new Set((existingItems || []).map(x => (x.title || '').trim().toLowerCase()));
      const offen = src.filter(s => kind === 'goals' ? s.active !== false && (s.progress || 0) < 100 : (s.status || 'active') !== 'done');
      let added = 0, skipped = 0;
      for (const s of offen) {
        const t = (kind === 'goals' ? '🎯 ' : '📦 ') + s.title;
        if (seen.has(t.trim().toLowerCase())) { skipped++; continue; }
        await api('/matrix', {method: 'POST', body: JSON.stringify({title: t, kind, quadrant: 2})});
        seen.add(t.trim().toLowerCase());
        added++;
      }
      setInfo(added + ' übernommen' + (skipped ? ', ' + skipped + ' bereits vorhanden' : ''));
      load();
    } catch (e) { setInfo('Import fehlgeschlagen'); toast('Import fehlgeschlagen: ' + e.message, 'err'); }
    setTimeout(() => setInfo(''), 3000);
  };

  return <div className="single board-single">
    <Card><div className="card-head"><h3>Neu einsortieren</h3><LayoutGrid/></div>
      <div className="form-row matrix-add">
        <input placeholder="Aufgabe, Ziel oder Projekt …" value={title}
          onChange={e => setTitle(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}/>
        <select value={quad} aria-label="Quadrant" onChange={e => setQuad(+e.target.value)}>
          {QUADS.map(([q, l]) => <option key={q} value={q}>Q{q} · {l}</option>)}
        </select>
        <button type="button" className="primary" onClick={add} disabled={adding || !title.trim()}>Hinzufügen</button>
      </div>
      <div className="button-row">
        <button type="button" className="secondary" onClick={() => importFrom('goals')}>Ziele importieren</button>
        <button type="button" className="secondary" onClick={() => importFrom('projects')}>Projekte importieren</button>
        {info && <span className="muted small">{info}</span>}
      </div>
    </Card>
    <div className="quads">
      {QUADS.map(([q, label, desc, color]) => {
        const inQ = (items || []).filter(it => it.quadrant === q);
        return <Card key={q} className="quad" style={{'--qc': color}}>
          <div className="quad-head">
            <span className="quad-badge" style={{background: color}}>Q{q}</span>
            <div><b>{label}</b><small className="muted">{desc}</small></div>
          </div>
          {items === null && <Empty>Lädt …</Empty>}
          {items !== null && inQ.length === 0 && <Empty>leer</Empty>}
          {inQ.map(it => <div key={it.id} className={'mitem' + (it.done ? ' done' : '')}>
            <button type="button" className="mcheck" aria-label={it.done ? 'Als offen markieren' : 'Als erledigt markieren'} onClick={() => patch(it, {done: !it.done})}>{it.done ? '✓' : ''}</button>
            <span className="mtitle" onClick={() => patch(it, {done: !it.done})}>{it.title}</span>
            <select value={it.quadrant} aria-label="Quadrant verschieben" onChange={e => patch(it, {quadrant: +e.target.value})}>
              {QUADS.map(([q2]) => <option key={q2} value={q2}>Q{q2}</option>)}
            </select>
            <button type="button" className="mdel" title="Löschen" aria-label="Aufgabe löschen" onClick={() => del(it)}><X size={14}/></button>
          </div>)}
        </Card>;
      })}
    </div>
    <p className="muted small center">Q1 sofort erledigen · Q2 mit Termin planen · Q3 abgeben · Q4 weglassen</p>
  </div>;
}

function Vision() {
  const [items, setItems] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyH, setBusyH] = useState('');
  useEffect(() => {
    api('/visions').then(xs => setItems(Object.fromEntries(xs.map(x => [x.horizon, x.content]))))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  const save = async h => {
    setBusyH(h);
    try {
      await api('/visions', {method: 'PUT', body: JSON.stringify({horizon: h, content: items[h] || ''})});
      toast((HORIZON_LABELS[h] || h) + '-Vision gespeichert');
    } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message, 'err'); }
    finally { setBusyH(''); }
  };
  return <div className="vision-grid">
    {[['10y', '10 Jahre', 'Wie möchtest du leben?'], ['5y', '5 Jahre', 'Welche Richtung soll dein Leben haben?'], ['1y', 'Dieses Jahr', 'Was muss dieses Jahr konkret passieren?']].map(([h, t, p]) =>
      <Card key={h} className="vision-card">
        <div className="eyebrow">{h}</div><h2>{t}</h2><p className="muted">{p}</p>
        <textarea className="visiontext" value={items[h] || ''} disabled={loading} onChange={e => setItems({...items, [h]: e.target.value})} placeholder="Schreibe deine Vision …"/>
        <button type="button" className="primary" onClick={() => save(h)} disabled={loading || busyH === h}>{busyH === h ? 'Speichert …' : 'Speichern'}</button>
      </Card>)}
  </div>;
}

// ---- SVG-Liniendiagramm ohne externe Abhängigkeit ----------------------
function LineChart({points, color}) {
  const W = 640, H = 200, P = 12;
  const gradId = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  if (!points || points.length === 0) return <Empty>Keine Daten in diesem Zeitraum.</Empty>;
  const vs = points.map(p => p.v);
  const min = Math.min(...vs), max = Math.max(...vs);
  const span = (max - min) || 1;
  const x = i => points.length === 1 ? W / 2 : P + i * (W - 2 * P) / (points.length - 1);
  const y = v => H - P - ((v - min) / span) * (H - 2 * P - 4) - 2;
  const pts = points.map((p, i) => x(i) + ',' + y(p.v)).join(' ');
  const avg = vs.reduce((a, b) => a + b, 0) / vs.length;
  const avgY = y(avg);
  const bottom = H - P;
  return <div className="linechart">
    <svg viewBox={'0 0 ' + W + ' ' + H} preserveAspectRatio="none" className="lc-svg" role="img" aria-label="Liniendiagramm">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28"/>
          <stop offset="100%" stopColor={color} stopOpacity="0.02"/>
        </linearGradient>
      </defs>
      <line x1={P} x2={W - P} y1={avgY} y2={avgY} stroke="#94a3b8" strokeDasharray="6 6" strokeWidth="1.5" opacity="0.7"/>
      <polygon points={P + ',' + bottom + ' ' + pts + ' ' + (W - P) + ',' + bottom} fill={'url(#' + gradId + ')'} opacity="0.9"/>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
      {points.length <= 45 && points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.v)} r="3" fill={color}/>)}
    </svg>
    <div className="lc-meta">
      <span>min <b>{min.toLocaleString('de-DE')}</b></span>
      <span>Ø <b>{avg.toLocaleString('de-DE', {maximumFractionDigits: 1})}</b></span>
      <span>max <b>{max.toLocaleString('de-DE')}</b></span>
      <span className="muted">{points.length} Einträge · {formatShort(points[0].d)} → {formatShort(points[points.length - 1].d)}</span>
    </div>
  </div>;
}

function Insights() {
  const [range, setRange] = useState(90);
  const [metric, setMetric] = useState('mood');
  const [rows, setRows] = useState(null);
  const [base, setBase] = useState(null);
  useEffect(() => { api('/insights?days=30').then(setBase).catch(() => setBase(null)); }, []);
  useEffect(() => { setRows(null); api('/daily?days=' + range).then(setRows).catch(() => setRows([])); }, [range]);
  const METRICS = [
    ['mood', 'Stimmung', '#f59e0b'], ['day_rating', 'Tagesrating', '#ec4899'],
    ['productivity', 'Produktivität', '#10b981'], ['energy', 'Energie', '#3b82f6'],
    ['stress', 'Stress', '#ef4444'], ['sleep_hours', 'Schlaf (h)', '#8b5cf6'],
    ['water_liters', 'Wasser (L)', '#06b6d4']
  ];
  const cur = METRICS.find(m => m[0] === metric) || METRICS[0];
  const points = (rows || []).filter(r => r[metric] != null).map(r => ({d: r.day, v: r[metric]}));
  return <div className="single trend-single">
    <Card>
      <div className="card-head"><h3>Langfristiger Trend</h3><TrendingUp/></div>
      <div className="trend-controls">
        <div className="seg" role="group" aria-label="Kennzahl">
          {METRICS.map(([m, l]) =>
            <button type="button" key={m} className={metric === m ? 'on' : ''} onClick={() => setMetric(m)}>{l}</button>)}
        </div>
        <div className="seg" role="group" aria-label="Zeitraum">
          {[30, 90, 180, 365].map(r => <button type="button" key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r} Tage</button>)}
        </div>
      </div>
      {rows === null ? <Empty>Lädt …</Empty> : <LineChart points={points} color={cur[2]}/>}
    </Card>
    {!base
      ? <Card><Empty>Basislinie wird geladen …</Empty></Card>
      : <>
      <Card><div className="card-head"><h3>30-Tage-Basislinie</h3><TrendingUp/></div>
        <div className="metric-grid">{[['Mood', base.mood_avg], ['Rating', base.rating_avg], ['Produktivität', base.productivity_avg], ['Schlaf', base.sleep_avg ? showNum(base.sleep_avg) + ' h' : '–'], ['Wasser', base.water_avg ? showNum(base.water_avg) + ' L' : '–'], ['Stress', base.stress_avg], ['Energie', base.energy_avg]].map(([k, v]) => <div className="metric" key={k}><span>{k}</span><b>{v ?? '–'}</b></div>)}
        </div>
      </Card>
      <Card><h3>Gewohnheiten · 30 Tage</h3>
        <div className="metric-grid">{[['🏃 Laufen', base.running_days], ['🏋️ Kraft', base.strength_days], ['📖 Lesen', base.reading_days], ['💼 Kunden', base.customer_days], ['👥 Sozial', base.social_days]].map(([k, v]) => <div className="metric" key={k}><span>{k}</span><b>{v} Tage</b></div>)}</div>
      </Card></>}
  </div>;
}

function Settings({authOn}) {
  const [s, setS] = useState({
    enabled: false, provider: 'ollama', url: 'http://127.0.0.1:11434', model: 'llama3.2:3b',
    include_sensitive: false, openrouter_model: 'openai/gpt-4o-mini', openrouter_key_set: false, openrouter_key_hint: '',
  });
  const [orKey, setOrKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [result, setResult] = useState('');
  const [models, setModels] = useState(undefined); // undefined = noch nicht geladen
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const loadModels = (prov = s.provider) => {
    setBusy(true);
    api('/ollama/models?provider=' + encodeURIComponent(prov))
      .then(d => setModels(d.models || []))
      .catch(() => setModels([]))
      .finally(() => setBusy(false));
  };
  useEffect(() => {
    api('/ollama/settings').then(d => { setS(d); loadModels(d.provider); }).catch(() => {});
  }, []);

  const switchProvider = (p) => {
    if (s.provider === p) return;
    setS(x => ({...x, provider: p}));
    setModels(undefined);
    setTest('');
    loadModels(p);
  };

  const buildPayload = () => {
    const payload = {
      enabled: s.enabled, provider: s.provider, url: s.url, model: s.model, include_sensitive: s.include_sensitive,
      openrouter_model: s.openrouter_model,
    };
    if (clearKey) payload.clear_openrouter_key = true;
    else if (orKey.trim()) payload.openrouter_api_key = orKey.trim();
    return payload;
  };

  const persist = async () => {
    const saved = await api('/ollama/settings', {method: 'PUT', body: JSON.stringify(buildPayload())});
    setS(saved);
    setOrKey('');
    setClearKey(false);
    setResult('Einstellungen gespeichert');
    return saved;
  };

  const save = async () => {
    if (s.provider === 'ollama' && !s.model.trim()) { toast('Bitte ein Ollama-Modell auswählen oder eintragen.', 'err'); return; }
    if (s.provider === 'openrouter' && !s.openrouter_model.trim()) { toast('Bitte ein OpenRouter-Modell eintragen.', 'err'); return; }
    setSavingSettings(true);
    try {
      await persist();
      toast('KI-Einstellungen gespeichert');
      loadModels(s.provider);
    } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message, 'err'); }
    finally { setSavingSettings(false); }
  };

  const testModel = async () => {
    const model = s.provider === 'openrouter' ? s.openrouter_model.trim() : s.model.trim();
    setTest('Teste "' + model + '" …');
    try {
      if (s.provider === 'openrouter' && (orKey.trim() || clearKey)) {
        try { await persist(); } catch (e) { setTest('✗ Speichern fehlgeschlagen: ' + e.message); return; }
      }
      const r = await api('/ollama/check-model', {method: 'POST', body: JSON.stringify({model})});
      if (r.ok) setTest('✓ ' + (r.provider === 'openrouter' ? 'OpenRouter' : 'Ollama') + ' · Modell "' + r.model + '" antwortet.');
      else {
        let hint = '';
        if (r.provider === 'openrouter') {
          if (r.status === 401) hint = ' → API-Key ungültig oder widerrufen.';
          else if (r.status === 402) hint = ' → OpenRouter-Guthaben aufgebraucht.';
          else if (r.status === 404) hint = ' → Modell nicht gefunden – Schreibweise (z.B. openai/gpt-4o-mini) prüfen.';
          else if (r.status === 429) hint = ' → Rate-Limit erreicht, kurz warten.';
        } else if (r.status === 404 || r.status === 410) {
          hint = ' → Modell ist veraltet oder nicht geladen, bitte ein anderes wählen.';
        }
        setTest('✗ Nicht nutzbar' + (r.status ? ' (HTTP ' + r.status + ')' : '') + ': ' + (r.detail || 'unbekannt') + hint);
      }
    } catch (e) { setTest('✗ Verbindung fehlgeschlagen: ' + e.message); }
  };

  const isOR = s.provider === 'openrouter';
  return <div className="single settings-single">
    <Card><div className="card-head"><h3>KI-Briefing · Anbieter</h3><Sparkles/></div>
      <Toggle label="KI-Briefing aktivieren" value={s.enabled} onChange={v => setS({...s, enabled: v})}/>
      <div className="seg provider-seg" role="group" aria-label="KI-Anbieter">
        <button type="button" className={!isOR ? 'on' : ''} onClick={() => switchProvider('ollama')}>Ollama (lokal)</button>
        <button type="button" className={isOR ? 'on' : ''} onClick={() => switchProvider('openrouter')}>OpenRouter (API-Key)</button>
      </div>
      {!isOR ? <>
        <div className="settings-fields">
          <Field label="Ollama-URL"><input value={s.url} onChange={e => setS({...s, url: e.target.value})} placeholder="http://127.0.0.1:11434"/></Field>
          <Field label="Ollama-Modell">
            {models && models.length > 0
              ? <select value={models.includes(s.model) ? s.model : ''} onChange={e => e.target.value && setS({...s, model: e.target.value})}>
                  {!models.includes(s.model) && <option value="">{s.model ? s.model + ' (nicht geladen)' : 'Modell wählen …'}</option>}
                  {models.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              : <input value={s.model} onChange={e => setS({...s, model: e.target.value})} placeholder="Modellname, z.B. llama3.2:3b"/>}
          </Field>
        </div>
        <div className="button-row">
          <button type="button" className="secondary" onClick={() => loadModels('ollama')} disabled={busy}><RefreshCw size={15}/>{busy ? 'Lade …' : 'Modelle laden'}</button>
        </div>
        {models && models.length === 0 && <p className="warnline">Ollama nicht erreichbar oder keine Modelle geladen. URL prüfen, dann im Container: <code>ollama pull llama3.2:3b</code></p>}
        {models && models.length > 0 && !models.includes(s.model) && <p className="warnline">Aktuell gewähltes Modell „{s.model}" ist auf dem Ollama-Server nicht geladen – bitte oben wählen.</p>}
      </> : <>
        <div className="settings-fields">
          <Field label="OpenRouter API-Key">
            <input type="password" value={orKey} autoComplete="off" spellCheck={false}
              onChange={e => { setOrKey(e.target.value); setClearKey(false); }}
              placeholder={clearKey ? 'Key wird beim Speichern entfernt' : (s.openrouter_key_set ? 'gespeichert (' + s.openrouter_key_hint + ') – leer lassen zum Behalten' : 'sk-or-v1-…')}/>
          </Field>
          <Field label="OpenRouter-Modell">
            <input list="or-model-list" value={s.openrouter_model} onChange={e => setS({...s, openrouter_model: e.target.value})} placeholder="z.B. openai/gpt-4o-mini" spellCheck={false}/>
          </Field>
        </div>
        {models && models.length > 0 && <datalist id="or-model-list">{models.map(m => <option key={m} value={m}/>)}</datalist>}
        <div className="button-row">
          <button type="button" className="secondary" onClick={() => loadModels('openrouter')} disabled={busy}><RefreshCw size={15}/>{busy ? 'Lade …' : 'OpenRouter-Modelle laden'}</button>
          {s.openrouter_key_set && !clearKey && <button type="button" className="secondary" onClick={() => { setClearKey(true); setOrKey(''); }}>Key löschen</button>}
        </div>
        {models && models.length === 0 && <p className="warnline">OpenRouter-Modellliste konnte nicht geladen werden (Internet/URL prüfen) – du kannst den Modellnamen trotzdem manuell eintragen.</p>}
        <p className="muted small">Der API-Key wird nur lokal in deiner SQLite-Datenbank gespeichert und ausschließlich für Anfragen an <code>openrouter.ai</code> verwendet. In der Oberfläche und im JSON-Export wird er nie angezeigt. Modelle: z.B. <code>openai/gpt-4o-mini</code>, <code>anthropic/claude-3.5-haiku</code>, <code>google/gemini-2.0-flash-001</code>.</p>
        {clearKey && <p className="warnline">Der gespeicherte OpenRouter-Key wird beim nächsten Speichern entfernt.</p>}
      </>}
      <Toggle label="Sensible Daten (z.B. Trading-Notizen) an KI senden" value={s.include_sensitive} onChange={v => setS({...s, include_sensitive: v})}/>
      <div className="button-row">
        <button type="button" className="primary" onClick={save} disabled={savingSettings}>{savingSettings ? 'Speichert …' : 'Einstellungen speichern'}</button>
        <button type="button" className="secondary" onClick={testModel}>Modell testen</button>
      </div>
      {test && <pre className={'ai-result' + (test.startsWith('✓') ? ' okline' : '')}>{test}</pre>}
      {result && <pre className="ai-result">{result}</pre>}
      <p className="muted small">Ein Tagesbriefing erzeugst du direkt auf der Heute-Seite.</p>
    </Card>
    <Card><div className="card-head"><h3>Eigene Check-Punkte</h3><Check/></div><CheckManager/></Card>
    <Card><div className="card-head"><h3>Daten</h3><Wallet/></div><p className="muted">Deine Daten bleiben lokal. Exportiere regelmäßig ein Backup (JSON mit allen Einträgen, Zielen, Projekten, Journal, Matrix und Checks – ohne API-Keys).</p><a className="primary linkbtn" href={API + '/export'}>JSON-Export herunterladen</a></Card>
    {authOn && <Card><div className="card-head"><h3>Zugang</h3><LogOut size={18}/></div><p className="muted">Der Passwortschutz ist aktiv. Beende deine Sitzung auf diesem Gerät.</p><a className="secondary linkbtn" href="/logout">Abmelden</a></Card>}
  </div>;
}

// =========================================================================
// Rückblick: Monats-/Jahreskalender mit Check-Tagen, Streaks & Highlights
// =========================================================================
const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function Review({onOpenEditor, refreshKey}) {
  const now = new Date();
  const [view, setView] = useState('month');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const pad2 = n => String(n).padStart(2, '0');
  const isoOf = (y, m, d) => y + '-' + pad2(m + 1) + '-' + pad2(d);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const start = view === 'month' ? isoOf(year, month, 1) : year + '-01-01';
  const end = view === 'month' ? isoOf(year, month, daysInMonth) : year + '-12-31';

  useEffect(() => {
    setLoading(true); setError('');
    api('/review?start=' + start + '&end=' + end)
      .then(d => setData(d))
      .catch(e => { setError(e.message); setData(null); })
      .finally(() => setLoading(false));
  }, [start, end, refreshKey, reloadTick]);

  const canNext = view === 'month'
    ? (year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth()))
    : year < now.getFullYear();
  const shift = dir => {
    if (view === 'month') {
      let m = month + dir, y = year;
      if (m < 0) { m = 11; y -= 1; }
      if (m > 11) { m = 0; y += 1; }
      if (dir > 0 && !canNext) return;
      setYear(y); setMonth(m);
    } else {
      const y = year + dir;
      if (dir > 0 && y > now.getFullYear()) return;
      setYear(y);
    }
  };

  const byDay = Object.fromEntries((data?.days || []).map(d => [d.day, d]));
  const totals = data?.totals;
  const streaks = data?.streaks;
  const checkDays = (data?.days || []).filter(d => d.checks_done > 0).length;
  const daysUntilToday = (data?.days || []).filter(d => d.day <= today).length;
  const periodLabel = view === 'month' ? MONTH_NAMES[month] + ' ' + year : String(year);

  const dayStyle = item => {
    if (!item || item.checks_done <= 0) return undefined;
    const ratio = item.checks_total ? item.checks_done / item.checks_total : 0;
    return {background: 'rgba(21,128,61,' + (0.10 + Math.min(1, ratio) * 0.34).toFixed(2) + ')', borderColor: ratio >= 0.5 ? '#7fb07f' : '#cfe3cf'};
  };

  const monthGrid = () => {
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const cells = [...Array(offset).fill(null), ...Array.from({length: daysInMonth}, (_, i) => i + 1)];
    return <Card>
      <div className="cal-grid">
        {WEEKDAYS.map(w => <div key={w} className="cal-wd">{w}</div>)}
        {cells.map((d, idx) => {
          if (d == null) return <div key={'empty' + idx} className="cal-cell empty" aria-hidden="true"/>;
          const iso = isoOf(year, month, d);
          const item = byDay[iso];
          const future = iso > today;
          const done = !!(item && item.checks_done > 0);
          const title = formatDate(iso) + ' · ' + (!item || !item.has_entry ? 'kein Eintrag' : (done ? item.checks_done + '/' + item.checks_total + ' Checks erledigt' : 'Eintrag ohne Check'));
          return <button key={iso} type="button" disabled={future} onClick={() => onOpenEditor(iso)}
            className={'cal-cell' + (done ? ' done' : '') + (iso === today ? ' is-today' : '') + (future ? ' future' : '') + (item?.has_entry ? ' has-entry' : '')}
            style={dayStyle(item)} title={title} aria-label={title}>
            <span className="cal-num">{d}</span>
            {done && <span className="cal-check" title="Check-Tag"><Check size={12}/></span>}
            {item?.mood ? <span className="cal-mood">{moods[item.mood - 1]}</span> : null}
            {item?.journal_count > 0 && <span className="cal-jdot" title={item.journal_count + ' Journal-Eintrag/Einträge'}/>}
          </button>;
        })}
      </div>
      <div className="cal-legend">
        <span><i className="lg-dot"/> ✓ = mind. 1 Daily-Check erledigt (max. {data?.total_checks || 6} Punkte/Tag)</span>
        <span>Farbe = Anteil erledigter Checks</span>
        <span>● Journal-Eintrag</span>
        <span>Tag antippen zum Bearbeiten</span>
      </div>
    </Card>;
  };

  const yearGrid = () => {
    return <div className="year-grid">
      {MONTH_NAMES.map((name, m) => {
        const offset = (new Date(year, m, 1).getDay() + 6) % 7;
        const dim = new Date(year, m + 1, 0).getDate();
        const cells = [...Array(offset).fill(null), ...Array.from({length: dim}, (_, i) => i + 1)];
        const doneCount = cells.filter(d => d != null && (byDay[isoOf(year, m, d)]?.checks_done || 0) > 0).length;
        return <Card key={m} className="ymonth">
          <button type="button" className="ymonth-head" title={name + ' als Monatsansicht öffnen'}
            onClick={() => { setMonth(m); setView('month'); }}>
            <b>{name}</b><span className="muted small">{doneCount > 0 ? doneCount + ' Check-Tage' : year}</span>
          </button>
          <div className="mini-cal">
            {WEEKDAYS.map(w => <span key={w} className="mini-wd">{w[0]}</span>)}
            {cells.map((d, idx) => {
              if (d == null) return <span key={'e' + idx} className="mini-cell empty" aria-hidden="true"/>;
              const iso = isoOf(year, m, d);
              const item = byDay[iso];
              const done = !!(item && item.checks_done > 0);
              const ratio = item && item.checks_total ? item.checks_done / item.checks_total : 0;
              const future = iso > today;
              const title = formatDate(iso) + (item ? ' · ' + item.checks_done + '/' + item.checks_total + ' Checks' : ' · kein Eintrag');
              return <button key={iso} type="button" disabled={future} title={title} aria-label={title}
                onClick={() => { setMonth(m); setView('month'); }}
                className={'mini-cell' + (done ? ' done' : '') + (iso === today ? ' is-today' : '') + (future ? ' future' : '')}
                style={done ? {background: 'rgba(21,128,61,' + (0.2 + Math.min(1, ratio) * 0.65).toFixed(2) + ')'} : undefined}/>;
            })}
          </div>
        </Card>;
      })}
    </div>;
  };

  return <div className="single review-single">
    <div className="review-toolbar">
      <div className="seg" role="group" aria-label="Ansicht">
        <button type="button" className={view === 'month' ? 'on' : ''} onClick={() => setView('month')}>Monat</button>
        <button type="button" className={view === 'year' ? 'on' : ''} onClick={() => setView('year')}>Jahr</button>
      </div>
      <div className="review-period">
        <button type="button" className="iconbtn" aria-label="Zurück" onClick={() => shift(-1)}><ChevronLeft size={17}/></button>
        <b>{periodLabel}</b>
        <button type="button" className="iconbtn" aria-label="Weiter" disabled={!canNext} onClick={() => shift(1)}><ChevronRight size={17}/></button>
      </div>
    </div>

    {loading && !data && <Card><Empty>Rückblick wird geladen …</Empty></Card>}
    {error && <Card><p className="warnline">Rückblick konnte nicht geladen werden: {error}</p>
      <button type="button" className="secondary" onClick={() => setReloadTick(t => t + 1)}>Erneut versuchen</button></Card>}
    {data && <>
      <div className="review-kpis">
        <div className="review-kpi"><div className="rk-top"><CalendarDays size={15}/> Erfasste Tage</div><div className="rk-val">{totals.entries}<small>von {daysUntilToday}</small></div></div>
        <div className="review-kpi ok"><div className="rk-top"><Check size={15}/> Tage mit Check ✓</div><div className="rk-val">{checkDays}<small>von {daysUntilToday}</small></div></div>
        <div className="review-kpi"><div className="rk-top"><TrendingUp size={15}/> Bester Streak</div><div className="rk-val">{streaks.best}<small>Tage</small></div></div>
        <div className="review-kpi"><div className="rk-top"><Flame size={15}/> Aktueller Streak</div><div className="rk-val">{streaks.current}<small>Tage</small></div></div>
      </div>

      {view === 'month' ? monthGrid() : yearGrid()}

      <Card>
        <div className="card-head"><h3>Was du geschafft hast</h3><span className="muted">{periodLabel}</span></div>
        <div className="metric-grid">
          <div className="metric"><span>🏃 Laufen</span><b>{totals.running_days} Tage</b></div>
          <div className="metric"><span>🏋️ Krafttraining</span><b>{totals.strength_days} Tage</b></div>
          <div className="metric"><span>📖 Lesen</span><b>{totals.reading_days} Tage</b></div>
          <div className="metric"><span>✅ Checks gesamt</span><b>{totals.checks_done}×</b></div>
          <div className="metric"><span>✍️ Eigene Checks</span><b>{totals.custom_done}×</b></div>
          <div className="metric"><span>📓 Journal</span><b>{totals.journal_entries} Einträge</b></div>
        </div>
      </Card>

      {data.highlights.length > 0 && <Card>
        <div className="card-head"><h3>🌟 Highlights</h3><span className="muted">{data.highlights.length}</span></div>
        <div className="review-highlights">
          {data.highlights.slice(0, 12).map(h =>
            <button type="button" key={h.day} className="review-hl" onClick={() => onOpenEditor(h.day)} title="Tag öffnen">
              <span>{formatShort(h.day)}</span><p>{h.text}</p>
            </button>)}
        </div>
      </Card>}
    </>}
  </div>;
}

function Analytics() {
  const [period, setPeriod] = useState('month');
  const [metric, setMetric] = useState('mood');
  const [data, setData] = useState(null);
  useEffect(() => {
    Promise.all([api('/daily?days=730'), api('/journal?limit=500'), api('/goals'), api('/projects')])
      .then(([d, j, g, p]) => setData({d, j, g, p}))
      .catch(() => setData({d: [], j: [], g: [], p: []}));
  }, []);
  if (!data) return <div className="single"><Card><Empty>Auswertung wird geladen …</Empty></Card></div>;
  const avr = a => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null;
  const hx = (hex, a) => { const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; };
  const monthNames = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const emptyBucket = () => ({sleep: [], mood: [], rating: [], prod: [], water: [], run: 0, read: 0, work: 0, write: 0});
  const group = () => {
    const g = {};
    for (const e of data.d) {
      const k = period === 'day' ? e.day : period === 'month' ? e.day.slice(0, 7) : e.day.slice(0, 4);
      const o = g[k] = g[k] || emptyBucket();
      if (e.sleep_hours != null) o.sleep.push(e.sleep_hours);
      if (e.mood != null) o.mood.push(e.mood);
      if (e.day_rating != null) o.rating.push(e.day_rating);
      if (e.productivity != null) o.prod.push(e.productivity);
      if (e.water_liters != null) o.water.push(e.water_liters);
      if (e.running) o.run++;
      if (e.reading_30min) o.read++;
      if ((e.work_note || '').trim()) o.work++;
    }
    for (const en of data.j) {
      const k = period === 'day' ? en.day : period === 'month' ? en.day.slice(0, 7) : en.day.slice(0, 4);
      (g[k] = g[k] || emptyBucket()).write++;
    }
    return g;
  };
  const g = group();
  const allKeys = Object.keys(g).sort();
  const PERIOD_LIMIT = {day: 30, month: 12, year: 100};
  const keys = allKeys.slice(-PERIOD_LIMIT[period]);
  const last = allKeys.length ? allKeys[allKeys.length - 1] : null;
  const prev = allKeys.length > 1 ? allKeys[allKeys.length - 2] : null;
  const vl = (key, field) => { const o = g[key]; if (field === 'mood') return avr(o.mood); if (field === 'sleep') return avr(o.sleep); if (field === 'rating') return avr(o.rating); if (field === 'prod') return avr(o.prod); if (field === 'water') return avr(o.water); return o[field] || 0; };
  const dint = (c, p) => { if (c == null || p == null) return null; const D = +(c - p).toFixed(1); return D > 0 ? ['up', '▲ +' + showNum(D)] : D < 0 ? ['down', '▼ ' + showNum(D)] : ['flat', '—']; };
  const mk = (label, color, ic, cval, pval, suf = '') => { const x = dint(cval, pval); return <div className="kpi" style={{'--c': color}}><div className="ic">{ic}</div><b>{cval != null ? showNum(cval) : '–'}{suf}</b><div className="lbl">{label}</div>{x ? <span className={'delta ' + x[0]}>{x[1]}</span> : <span className="delta flat">—</span>}</div>; };
  const moodC = last ? avr(g[last].mood) : null, moodP = prev ? avr(g[prev].mood) : null;
  const sleepC = last ? avr(g[last].sleep) : null, sleepP = prev ? avr(g[prev].sleep) : null;
  const runC = last ? g[last].run : 0, runP = prev ? g[prev].run : null;
  const readC = last ? g[last].read : 0, readP = prev ? g[prev].read : null;
  const writeC = last ? g[last].write || 0 : 0, writeP = prev ? g[prev].write || 0 : null;
  const activeProjects = data.p.filter(x => (x.status || 'active') === 'active');
  const plabel = k => period === 'day' ? k.slice(8, 10) + '.' + k.slice(5, 7) : period === 'month' ? monthNames[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4) : k;
  const cfg = {mood: {l: 'Stimmung', c: '#f59e0b'}, sleep: {l: 'Schlaf', c: '#8b5cf6'}, prod: {l: 'Produktivität', c: '#10b981'}, run: {l: 'Laufen', c: '#ef4444'}, read: {l: 'Lesen', c: '#3b82f6'}, write: {l: 'Schreiben', c: '#f97316'}};
  const chartMax = Math.max(...keys.map(k => vl(k, metric) || 0), 1);
  const cut = (() => { const d = new Date(); d.setDate(d.getDate() - 28); return fmtISO(d); })();
  const recent = data.d.filter(e => e.day >= cut);
  const habits = [{l: 'Laufen', have: recent.filter(e => e.running).length, need: 12, c: '#ef4444'}, {l: 'Lesen 30 min', have: recent.filter(e => e.reading_30min).length, need: 20, c: '#3b82f6'}, {l: 'Krafttraining', have: recent.filter(e => e.strength_training).length, need: 8, c: '#a855f7'}, {l: 'Stimmung ≥ 4', have: recent.filter(e => e.mood >= 4).length, need: 28, c: '#f59e0b'}, {l: 'Wasser ≥ 1,5 L', have: recent.filter(e => e.water_liters >= 1.5).length, need: 28, c: '#06b6d4'}];
  const actGoals = data.g.filter(x => x.active !== false);
  const cell = (v, color, suf, max) => (v == null ? <td><span className="cellval">–</span></td> : <td><span className="cellval" style={{background: hx(color, max ? Math.min(.14 + v / max * .3, .42) : .14)}}>{showNum(v)}{suf}</span></td>);
  if (allKeys.length === 0) return <div className="ana"><Card><Empty>Noch keine Daten – trage deinen ersten Tag unter „Heute" ein.</Empty></Card></div>;
  return <div className="ana">
    <div className="ana-top"><h2>Auswertung</h2>
      <div className="seg" role="group" aria-label="Periode">{[['day', 'Tag'], ['month', 'Monat'], ['year', 'Jahr']].map(([p, l]) => <button type="button" key={p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{l}</button>)}</div>
    </div>
    <div className="ana-kpis">{mk('Stimmung', '#f59e0b', <Brain size={17}/>, moodC, moodP)}{mk('Schlaf', '#8b5cf6', <Moon size={17}/>, sleepC, sleepP, ' h')}{mk('Laufen', '#ef4444', <Dumbbell size={17}/>, runC, runP, ' Tage')}{mk('Lesen', '#3b82f6', <BookOpen size={17}/>, readC, readP, ' Tage')}{mk('Schreiben', '#f97316', <CirclePlus size={17}/>, writeC, writeP, ' Einträge')}{mk('Projekte aktiv', '#6366f1', <Target size={17}/>, activeProjects.length, null)}</div>
    <Card><div className="card-head"><h3>Trend · {period === 'day' ? 'letzte 30 Tage' : period === 'month' ? 'letzte 12 Monate' : 'Jahre'}</h3>
      <div className="seg" role="group" aria-label="Kennzahl">{Object.keys(cfg).map(m => <button type="button" key={m} className={metric === m ? 'on' : ''} onClick={() => setMetric(m)}>{cfg[m].l}</button>)}</div></div>
      <div className="bars-scroll"><div className="bars" style={{minWidth: Math.max(keys.length * 22, 260) + 'px'}}>{keys.map(k =>
        <div key={k} className="col" title={plabel(k) + ': ' + (vl(k, metric) ?? '–')}><span className="top">{vl(k, metric) != null ? vl(k, metric) : ''}</span><i style={{height: (Math.max(vl(k, metric) || 0, 0) / chartMax * 100) + '%', '--bc': cfg[metric].c}}/><small>{plabel(k)}</small></div>)}
      </div></div>
    </Card>
    <Card className="ana-table"><div className="card-head"><h3>Übersicht</h3></div><table><thead><tr><th>Periode</th><th>Stimmung</th><th>Schlaf</th><th>Wasser</th><th>Laufen</th><th>Lesen</th><th>Arbeit</th><th>Schreiben</th><th>Rating</th><th>Produktivität</th></tr></thead><tbody>{keys.slice().reverse().map(k => { const o = g[k]; return <tr key={k}><td><b>{plabel(k)}</b></td>{cell(avr(o.mood), '#f59e0b', '', 6)}{cell(avr(o.sleep), '#8b5cf6', 'h', 12)}{cell(avr(o.water), '#06b6d4', ' L', 5)}{cell(o.run ? o.run : null, '#ef4444', ' ×')}{cell(o.read ? o.read : null, '#3b82f6', ' ×')}{cell(o.work ? o.work : null, '#64748b', ' ×')}{cell(o.write || null, '#f97316', ' ×')}{cell(avr(o.rating), '#ec4899', '', 10)}{cell(avr(o.prod), '#10b981', '', 10)}</tr>; })}</tbody></table></Card>
    <Card><div className="card-head"><h3>Zieltreue · letzte 4 Wochen</h3><TrendingUp size={18}/></div>{habits.map(h => { const pct = Math.min(100, Math.round(h.have / h.need * 100)); const col = pct >= 70 ? '#10b981' : pct >= 40 ? '#f59e0b' : '#ef4444'; return <div className="habit-rate" key={h.l}><span className="row-lbl">{h.l}</span><div className="track"><div className="fill" style={{width: pct + '%', '--hbc': col}}/></div><span className="val">{h.have}/{h.need} · {pct}%</span></div>; })}</Card>
    <div className="ana-cols">
      <Card><div className="card-head"><h3>Ziele</h3><Target size={18}/></div>{actGoals.length ? actGoals.map(gl => <div className="goal-item" key={gl.id}><div className="gi-head"><b>{gl.title}</b><span>{gl.progress}%</span></div><div className="progress"><i style={{width: gl.progress + '%'}}/></div><p className="muted">{HORIZON_LABELS[gl.horizon] || gl.horizon} · {gl.area}</p></div>) : <p className="muted">Noch keine Ziele angelegt.</p>}</Card>
      <Card><div className="card-head"><h3>Aktive Projekte</h3><ListTodo size={18}/></div>{activeProjects.length ? activeProjects.map(p => <div className="goal-item" key={p.id}><div className="gi-head"><b>{p.title}</b><span>{p.progress}%</span></div><div className="progress"><i style={{width: p.progress + '%'}}/></div><p className="muted">Nächster Schritt: {p.next_action || '–'}</p></div>) : <p className="muted">Noch keine Projekte angelegt.</p>}</Card>
    </div>
  </div>;
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
createRoot(document.getElementById('root')).render(<App/>);
