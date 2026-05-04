// ═══════════════════════════════════════════
//  TODO APP LOGIC
// ═══════════════════════════════════════════

const $ = id => document.getElementById(id);

const openAppBtn      = $("openAppBtn");
const welcomeScreen   = $("welcomeScreen");
const mainApp         = $("mainApp");
const taskTitleInput  = $("taskTitle");
const taskAssignedInput = $("taskAssigned");
const taskDeadlineInput = $("taskDeadline");
const addTaskBtn      = $("addTaskBtn");
const quickInput      = $("quickInput");
const analyzeBtn      = $("analyzeBtn");
const clearAllBtn     = $("clearAllBtn");
const allTasksList    = $("allTasksList");
const sessionStatus   = $("sessionStatus");
const delayCountdown  = $("delayCountdown");
const trackedWorkTime = $("trackedWorkTime");
const completeTaskBtn = $("completeTaskBtn");
const pillDot         = $("pillDot");
const pieCanvas       = $("timePieChart");
const pieCtx          = pieCanvas.getContext("2d");
const chartLegend     = $("chartLegend");

const CHART_COLORS = [
  "#7c6af7","#22d3ee","#34d399","#fbbf24",
  "#f472b6","#f87171","#a78bfa","#38bdf8","#4ade80","#fb923c"
];

// ─── TOAST NOTIFICATION ────────────────────
function toast(msg, type = "error") {
  // Remove any existing toast
  const existing = document.getElementById("appToast");
  if (existing) existing.remove();

  const el = document.createElement("div");
  el.id = "appToast";
  const colors = {
    error:   { bg: "rgba(248,113,113,0.12)", border: "rgba(248,113,113,0.35)", icon: "✕", iconColor: "#f87171" },
    success: { bg: "rgba(52,211,153,0.12)",  border: "rgba(52,211,153,0.35)",  icon: "✓", iconColor: "#34d399" },
    info:    { bg: "rgba(124,106,247,0.12)", border: "rgba(124,106,247,0.35)", icon: "·", iconColor: "#7c6af7" },
  };
  const c = colors[type] || colors.error;

  el.style.cssText = `
    position: fixed;
    top: 24px;
    left: 50%;
    transform: translateX(-50%) translateY(-8px);
    z-index: 9999;
    display: flex;
    align-items: center;
    gap: 10px;
    background: ${c.bg};
    border: 1px solid ${c.border};
    border-radius: 12px;
    padding: 12px 18px;
    font-family: 'Syne', sans-serif;
    font-size: 0.88rem;
    font-weight: 600;
    color: #dde1ea;
    backdrop-filter: blur(12px);
    box-shadow: 0 8px 32px rgba(0,0,0,0.4);
    opacity: 0;
    transition: opacity 0.2s ease, transform 0.2s ease;
    pointer-events: none;
    white-space: nowrap;
  `;
  el.innerHTML = `<span style="color:${c.iconColor};font-size:1rem;font-weight:700">${c.icon}</span>${msg}`;
  document.body.appendChild(el);

  // Animate in
  requestAnimationFrame(() => {
    el.style.opacity = "1";
    el.style.transform = "translateX(-50%) translateY(0)";
  });

  // Auto remove
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(-50%) translateY(-8px)";
    setTimeout(() => el.remove(), 200);
  }, 2800);
}

const START_DELAY = 5 * 60 * 1000;

let tasks = [], tid = 1;
let appOpenedAt = null, tracking = false, lastTick = null, timer = null;

// ─── EVENT LISTENERS ───────────────────────
openAppBtn.addEventListener("click", () => {
  welcomeScreen.classList.add("hidden");
  mainApp.classList.remove("hidden");
  appOpenedAt = Date.now();
  tracking = false;
  lastTick = Date.now();
  updateUI();
  if (timer) clearInterval(timer);
  timer = setInterval(tick, 1000);
  initAmbient();
});

addTaskBtn.addEventListener("click", addManual);
analyzeBtn.addEventListener("click", analyzeAdd);
clearAllBtn.addEventListener("click", () => { tasks = []; tid = 1; updateUI(); });
completeTaskBtn.addEventListener("click", () => { const c = getCur(); if (c) { c.completed = true; updateUI(); } });
quickInput.addEventListener("keydown", e => { if (e.key === "Enter") analyzeAdd(); });
taskTitleInput.addEventListener("keydown", e => { if (e.key === "Enter") addManual(); });

// ─── TASK CRUD ─────────────────────────────
function addManual() {
  const t = taskTitleInput.value.trim();
  if (!t) { toast("Please enter a task title."); return; }
  insertSorted({
    id: tid++, title: t,
    assignedAt: taskAssignedInput.value ? new Date(taskAssignedInput.value).toISOString() : null,
    deadline: taskDeadlineInput.value ? new Date(taskDeadlineInput.value).toISOString() : null,
    completed: false, trackedMs: 0
  });
  taskTitleInput.value = "";
  taskAssignedInput.value = "";
  taskDeadlineInput.value = "";
  updateUI();
  toast("Task added!", "success");
}

function analyzeAdd() {
  const text = quickInput.value.trim();
  if (!text) { toast("Please enter some text."); return; }
  const p = text.split(/,|;|\n| and /i).map(s => s.trim()).filter(Boolean).map(parsePhrase).filter(Boolean);
  if (!p.length) insertSorted({ id: tid++, title: text, assignedAt: null, deadline: null, completed: false, trackedMs: 0 });
  else p.forEach(t => insertSorted(t));
  quickInput.value = "";
  updateUI();
  toast("Tasks added!", "success");
}

function parsePhrase(phrase) {
  const lo = phrase.toLowerCase(), now = new Date();
  let dl = null, title = phrase, m;

  if ((m = lo.match(/(.+?)\s+by\s+tomorrow\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i)))
    { title = m[1]; dl = rel(now, 1, +m[2], +(m[3]||0), m[4]); }
  if (!dl && (m = lo.match(/(.+?)\s+by\s+(today|tonight)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i)))
    { title = m[1]; dl = rel(now, 0, +m[3], +(m[4]||0), m[5]); }
  if (!dl && (m = lo.match(/(.+?)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i)))
    { title = m[1]; dl = rel(now, 0, +m[2], +(m[3]||0), m[4]); if (dl < now) dl.setDate(dl.getDate()+1); }
  if (!dl && (m = lo.match(/(.+?)\s+by\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i)))
    { title = m[1]; dl = nextWD(now, m[2], 17, 0); }
  if (!dl && (m = lo.match(/(.+?)\s+by\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i)))
    { title = m[1]; dl = rel(now, 0, +m[2], +(m[3]||0), m[4]); if (dl < now) dl.setDate(dl.getDate()+1); }

  title = cleanT(title);
  if (!title) return null;
  return { id: tid++, title, assignedAt: null, deadline: dl ? dl.toISOString() : null, completed: false, trackedMs: 0 };
}

function rel(b, dd, h, m, mer) {
  const d = new Date(b);
  d.setDate(d.getDate() + dd);
  if (mer) { const x = mer.toLowerCase(); if (x === "pm" && h < 12) h += 12; if (x === "am" && h === 12) h = 0; }
  d.setHours(h, m, 0, 0);
  return d;
}

function nextWD(b, name, h, m) {
  const map = { sunday:0, monday:1, tuesday:2, wednesday:3, thursday:4, friday:5, saturday:6 };
  const d = new Date(b);
  d.setHours(h, m, 0, 0);
  let df = map[name.toLowerCase()] - d.getDay();
  if (df <= 0) df += 7;
  d.setDate(d.getDate() + df);
  return d;
}

function cleanT(t) {
  return t.replace(/\bby\b.*$/i, "").replace(/\bat\b.*$/i, "").replace(/\s+/g, " ").trim().replace(/^[\-\•\d\.\)\s]+/, "");
}

function insertSorted(task) {
  tasks.push(task);
  tasks.sort((a, b) => {
    if (a.completed !== b.completed) return a.completed - b.completed;
    if (!a.deadline && !b.deadline) return a.id - b.id;
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return new Date(a.deadline) - new Date(b.deadline);
  });
}

function getCur()  { return tasks.find(t => !t.completed) || null; }
function getNext() { const u = tasks.filter(t => !t.completed); return u.length >= 2 ? u[1] : null; }
function totalMs() { return tasks.reduce((s, t) => s + t.trackedMs, 0); }
function delTask(id)  { tasks = tasks.filter(t => t.id !== id); updateUI(); }
function mvUp(id)  { const i = tasks.findIndex(t => t.id === id); if (i > 0) { [tasks[i-1], tasks[i]] = [tasks[i], tasks[i-1]]; updateUI(); } }
function mvDn(id)  { const i = tasks.findIndex(t => t.id === id); if (i !== -1 && i < tasks.length-1) { [tasks[i], tasks[i+1]] = [tasks[i+1], tasks[i]]; updateUI(); } }

// ─── TICK ──────────────────────────────────
function tick() {
  if (!appOpenedAt) return;
  const now = Date.now(), cur = getCur();

  if (!tracking) {
    const rem = Math.max(0, START_DELAY - (now - appOpenedAt));
    if (rem <= 0) {
      tracking = true;
      delayCountdown.textContent = "00:00";
      lastTick = now;
      pillDot.className = "pill-dot";
    } else {
      delayCountdown.textContent = fmtMS(rem);
    }
  } else {
    const d = now - lastTick;
    if (cur && d > 0) cur.trackedMs += d;
    lastTick = now;
  }

  sessionStatus.textContent = !tracking ? "Waiting" : (cur ? "Tracking" : "Idle");
  trackedWorkTime.textContent = fmtHMS(totalMs());
  updateStrips();
  renderPie();
  renderLegend();
  renderAll();
}

// ─── UI RENDER ─────────────────────────────
function updateUI() { updateStrips(); renderAll(); renderPie(); renderLegend(); }

function updateStrips() {
  const cur = getCur(), nxt = getNext();
  const ct = $("stripCurrentTitle"), cm = $("stripCurrentMeta");

  if (!cur) {
    ct.textContent = "No active task yet";
    ct.className = "strip-title empty-label";
    cm.style.display = "none";
    completeTaskBtn.style.display = "none";
  } else {
    ct.textContent = cur.title;
    ct.className = "strip-title";
    cm.style.display = "flex";
    $("stripCurDeadline").textContent = sd(cur.deadline);
    $("stripCurRemaining").textContent = tl(cur.deadline);
    $("stripCurTracked").textContent = fmtHMS(cur.trackedMs);
    completeTaskBtn.style.display = "block";
  }

  const nt = $("stripNextTitle"), nm = $("stripNextMeta");
  if (!nxt) {
    nt.textContent = "Nothing in queue";
    nt.className = "strip-title empty-label";
    nm.style.display = "none";
  } else {
    nt.textContent = nxt.title;
    nt.className = "strip-title";
    nm.style.display = "flex";
    $("stripNextDeadline").textContent = sd(nxt.deadline);
    $("stripNextRemaining").textContent = tl(nxt.deadline);
  }
}

function renderAll() {
  allTasksList.innerHTML = "";
  if (!tasks.length) {
    const li = document.createElement("li");
    li.className = "empty-box";
    li.textContent = "No tasks yet.";
    allTasksList.appendChild(li);
    return;
  }
  const cur = getCur(), nxt = getNext();
  tasks.forEach(task => {
    const li = document.createElement("li");
    li.className = "all-task-item";
    let sc = "status-pending", st = "Pending";
    if (task.completed)                    { sc = "status-done";    st = "Done"; }
    else if (cur && task.id === cur.id)    { sc = "status-current"; st = "Current"; }
    else if (nxt && task.id === nxt.id)    { sc = "status-next";    st = "Next"; }
    li.innerHTML = `
      <div class="all-task-top">
        <div>
          <div class="all-task-title">${esc(task.title)}</div>
          <div class="all-task-deadline">Deadline: ${sd(task.deadline)} · ${tl(task.deadline)} · Tracked: ${fmtHMS(task.trackedMs)}</div>
        </div>
        <span class="small-status ${sc}">${st}</span>
      </div>
      <div class="all-task-footer">
        <div class="task-btn-group">
          <button class="edit-btn" data-action="up" data-id="${task.id}">↑</button>
          <button class="edit-btn" data-action="down" data-id="${task.id}">↓</button>
        </div>
        <button class="delete-btn" data-action="delete" data-id="${task.id}">Remove</button>
      </div>`;
    allTasksList.appendChild(li);
  });
  allTasksList.querySelectorAll("button").forEach(btn =>
    btn.addEventListener("click", () => {
      const id = +btn.dataset.id, a = btn.dataset.action;
      if (a === "delete") delTask(id);
      if (a === "up")     mvUp(id);
      if (a === "down")   mvDn(id);
    })
  );
}

function renderPie() {
  const w = pieCanvas.width, h = pieCanvas.height, cx = w/2, cy = h/2, r = 60;
  pieCtx.clearRect(0, 0, w, h);
  const tr = tasks.filter(t => t.trackedMs > 0);
  const tot = tr.reduce((s, t) => s + t.trackedMs, 0);

  if (!tot) {
    pieCtx.beginPath(); pieCtx.arc(cx, cy, r, 0, Math.PI*2);
    pieCtx.fillStyle = "#1a1e28"; pieCtx.fill();
    pieCtx.strokeStyle = "rgba(255,255,255,0.04)"; pieCtx.lineWidth = 1; pieCtx.stroke();
    pieCtx.fillStyle = "#363c4d"; pieCtx.font = "10px Syne,sans-serif"; pieCtx.textAlign = "center";
    pieCtx.fillText("No data", cx, cy + 4);
    return;
  }

  let sa = -Math.PI / 2;
  tr.forEach((t, i) => {
    const sl = (t.trackedMs / tot) * Math.PI * 2;
    pieCtx.beginPath(); pieCtx.moveTo(cx, cy); pieCtx.arc(cx, cy, r, sa, sa + sl);
    pieCtx.closePath(); pieCtx.fillStyle = CHART_COLORS[i % CHART_COLORS.length]; pieCtx.fill();
    sa += sl;
  });
  pieCtx.beginPath(); pieCtx.arc(cx, cy, 30, 0, Math.PI*2); pieCtx.fillStyle = "#12151c"; pieCtx.fill();
  pieCtx.fillStyle = "#dde1ea"; pieCtx.font = "bold 9px 'DM Mono',monospace"; pieCtx.textAlign = "center";
  pieCtx.fillText(fmtHMS(tot), cx, cy + 3);
}

function renderLegend() {
  chartLegend.innerHTML = "";
  const tr = tasks.filter(t => t.trackedMs > 0);
  const tot = tr.reduce((s, t) => s + t.trackedMs, 0);
  if (!tr.length) {
    const li = document.createElement("li");
    li.style.cssText = "color:var(--text-muted);font-size:0.78rem";
    li.textContent = "No tracked tasks yet.";
    chartLegend.appendChild(li);
    return;
  }
  tr.forEach((t, i) => {
    const share = tot ? (t.trackedMs / tot) * 100 : 0;
    const li = document.createElement("li");
    li.innerHTML = `
      <div class="legend-left">
        <span class="legend-color" style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></span>
        <span class="legend-title">${esc(t.title)}</span>
      </div>
      <span class="legend-right">${share.toFixed(0)}% · ${fmtHMS(t.trackedMs)}</span>`;
    chartLegend.appendChild(li);
  });
}

// ─── FORMATTERS ────────────────────────────
function sd(iso) {
  if (!iso) return "None";
  return new Date(iso).toLocaleString([], { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" });
}
function tl(iso) {
  if (!iso) return "—";
  const d = new Date(iso).getTime() - Date.now();
  if (d <= 0) return "Passed";
  const dy = Math.floor(d / 86400000), h = Math.floor((d % 86400000) / 3600000), m = Math.floor((d % 3600000) / 60000);
  return dy > 0 ? `${dy}d ${h}h` : `${h}h ${m}m`;
}
function fmtHMS(ms) {
  const s = Math.floor(ms / 1000);
  return `${pad(Math.floor(s/3600))}:${pad(Math.floor((s%3600)/60))}:${pad(s%60)}`;
}
function fmtMS(ms) {
  const s = Math.ceil(ms / 1000);
  return `${pad(Math.floor(s/60))}:${pad(s%60)}`;
}
function pad(n) { return String(n).padStart(2, "0"); }
function esc(t) { const d = document.createElement("div"); d.textContent = t; return d.innerHTML; }


// ═══════════════════════════════════════════
//  AMBIENT AUDIO ENGINE
// ═══════════════════════════════════════════

const TRACKS = [
  { id:"rain",    file:"audio/rain.mp3",    name:"Rainfall",       cat:"WATER",  emoji:"🌧", color:"#38bdf8" },
  { id:"thunder", file:"audio/thunder.mp3", name:"Thunder",        cat:"STORM",  emoji:"⛈", color:"#818cf8" },
  { id:"wind",    file:"audio/wind.mp3",    name:"Wind",           cat:"AIR",    emoji:"💨", color:"#bef264" },
  { id:"fire",    file:"audio/fire.mp3",    name:"Fireplace",      cat:"WARMTH", emoji:"🔥", color:"#fb923c" },
  { id:"forest",  file:"audio/forest.mp3",  name:"Forest Birds",   cat:"NATURE", emoji:"🌿", color:"#34d399" },
  { id:"ocean",   file:"audio/ocean.mp3",   name:"Ocean Waves",    cat:"WATER",  emoji:"🌊", color:"#22d3ee" },
  { id:"cafe",    file:"audio/cafe.mp3",    name:"Café Murmur",    cat:"URBAN",  emoji:"☕", color:"#fbbf24" },
  { id:"night",   file:"audio/night.mp3",   name:"Night Crickets", cat:"NIGHT",  emoji:"🌙", color:"#a78bfa" },
];

const SCENES = {
  rain:   { rain:70, thunder:30 },
  storm:  { rain:50, thunder:70, wind:40 },
  forest: { forest:70, wind:20 },
  night:  { night:70, wind:10 },
  cafe:   { cafe:70 },
  ocean:  { ocean:70, wind:20 },
};

const WX_SCENES = {
  thunderstorm: { rain:55, thunder:75, wind:30 },
  drizzle:      { rain:40 },
  rain:         { rain:70, wind:20 },
  snow:         { wind:30, night:15 },
  atmosphere:   { wind:40 },
  clear_day:    { forest:40, wind:15 },
  clear_night:  { night:65, wind:10 },
  clouds:       { wind:25, rain:15 },
  default:      { forest:50, wind:15 },
};

const WX_META = {
  thunderstorm: { icon:"⛈", label:"Thunderstorm",  desc:"Heavy storm audio" },
  drizzle:      { icon:"🌦", label:"Drizzle",       desc:"Light rain sounds" },
  rain:         { icon:"🌧", label:"Rainy",         desc:"Rain & wind mix" },
  snow:         { icon:"❄️", label:"Snowy",         desc:"Soft wind tones" },
  atmosphere:   { icon:"🌫", label:"Foggy",         desc:"Atmospheric wind" },
  clear_day:    { icon:"☀️", label:"Clear Sky",     desc:"Forest & birdsong" },
  clear_night:  { icon:"🌙", label:"Clear Night",   desc:"Night crickets" },
  clouds:       { icon:"☁️", label:"Cloudy",        desc:"Gentle wind & rain" },
  default:      { icon:"🌤", label:"Partly Cloudy", desc:"Forest & breeze" },
};

let audioCtx = null, masterGain = null;
let trackNodes = {}, isPlaying = false;
let trackVols = {}, masterVol = 70, wxKey = "default", activeScene = "weather";

TRACKS.forEach(t => trackVols[t.id] = 0);

function initAmbient() {
  buildGrid();
  setupMaster();
  setupScenes();
  fetchWeather();
}

function buildGrid() {
  const grid = $("trackGrid");
  grid.innerHTML = "";
  TRACKS.forEach(t => {
    const card = document.createElement("div");
    card.className = "track-card";
    card.id = "tc-" + t.id;
    card.style.setProperty("--tc", t.color);
    card.innerHTML = `
      <span class="track-emoji">${t.emoji}</span>
      <div class="track-name">${t.name}</div>
      <div class="track-cat">${t.cat}</div>
      <div class="track-vol-row">
        <div class="t-dot" style="--tc:${t.color}"></div>
        <input type="range" class="t-slider" id="ts-${t.id}" min="0" max="100" value="0" style="--tc:${t.color}">
        <span class="t-pct" id="tp-${t.id}">0%</span>
      </div>`;
    grid.appendChild(card);

    card.querySelector(`#ts-${t.id}`).addEventListener("input", function() {
      const v = +this.value;
      setVol(t.id, v);
      $(`tp-${t.id}`).textContent = v + "%";
      activeScene = "custom";
      document.querySelectorAll(".scene-btn").forEach(s => s.classList.remove("active"));
    });
  });
}

function setupMaster() {
  $("masterVol").addEventListener("input", function() {
    masterVol = +this.value;
    $("masterPct").textContent = masterVol + "%";
    if (masterGain) masterGain.gain.setTargetAtTime(masterVol / 100, audioCtx.currentTime, 0.05);
  });
  $("masterPlayBtn").addEventListener("click", () => {
    if (!audioCtx) initCtx();
    isPlaying ? pauseAll() : playAll();
  });
}

function setupScenes() {
  document.querySelectorAll(".scene-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".scene-btn").forEach(s => s.classList.remove("active"));
      btn.classList.add("active");
      activeScene = btn.dataset.scene;
      if (activeScene === "weather") applyWx(wxKey);
      else applyScene(SCENES[activeScene] || {});
    });
  });
}

function initCtx() {
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  masterGain = audioCtx.createGain();
  masterGain.gain.value = masterVol / 100;
  masterGain.connect(audioCtx.destination);
}

function playAll() {
  if (!audioCtx) initCtx();
  isPlaying = true;
  $("masterPlayBtn").textContent = "⏸";
  TRACKS.forEach(t => { if (trackVols[t.id] > 0) startTrack(t.id); });
}

function pauseAll() {
  isPlaying = false;
  $("masterPlayBtn").textContent = "▶";
  Object.keys(trackNodes).forEach(stopTrack);
}

function startTrack(id) {
  if (trackNodes[id]) return;
  const t = TRACKS.find(x => x.id === id);
  if (!t || !audioCtx) return;
  const audio = new Audio(t.file);
  audio.loop = true;
  audio.crossOrigin = "anonymous";
  const src = audioCtx.createMediaElementSource(audio);
  const gn = audioCtx.createGain();
  gn.gain.value = trackVols[id] / 100;
  src.connect(gn);
  gn.connect(masterGain);
  audio.play().catch(() => {});
  trackNodes[id] = { src, gn, audio };
  setActive(id, true);
}

function stopTrack(id) {
  const n = trackNodes[id];
  if (!n) return;
  n.audio.pause();
  try { n.src.disconnect(); n.gn.disconnect(); } catch(e) {}
  delete trackNodes[id];
  setActive(id, false);
}

function setVol(id, v) {
  trackVols[id] = v;
  const sl = $(`ts-${id}`); if (sl) sl.value = v;
  const pp = $(`tp-${id}`); if (pp) pp.textContent = v + "%";
  if (v === 0) {
    stopTrack(id);
    setActive(id, false);
  } else {
    if (isPlaying) {
      if (trackNodes[id]) trackNodes[id].gn.gain.setTargetAtTime(v / 100, audioCtx.currentTime, 0.1);
      else startTrack(id);
    }
    setActive(id, true);
  }
}

function setActive(id, on) { const c = $("tc-" + id); if (c) c.classList.toggle("active", on); }
function applyScene(mix) { TRACKS.forEach(t => setVol(t.id, mix[t.id] || 0)); }
function applyWx(key) { applyScene(WX_SCENES[key] || WX_SCENES.default); }

function fetchWeather() {
  if (!navigator.geolocation) { applyDefaultWx(); return; }
  navigator.geolocation.getCurrentPosition(
    pos => {
      const { latitude: lat, longitude: lon } = pos.coords;
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`)
        .then(r => r.json())
        .then(data => {
          const cw = data.current_weather || {};
          const key = wmoToKey(cw.weathercode || 0, !cw.is_day);
          wxKey = key;
          setWxUI(key);
          if (activeScene === "weather") applyWx(key);
        })
        .catch(applyDefaultWx);
    },
    applyDefaultWx,
    { timeout: 7000 }
  );
}

function wmoToKey(code, night) {
  if (code >= 95) return "thunderstorm";
  if (code >= 80) return "rain";
  if (code >= 71) return "snow";
  if (code >= 61) return "rain";
  if (code >= 51) return "drizzle";
  if (code >= 45) return "atmosphere";
  if (code >= 3)  return "clouds";
  return night ? "clear_night" : "clear_day";
}

function setWxUI(key) {
  const m = WX_META[key] || WX_META.default;
  $("weatherIcon").textContent = m.icon;
  $("weatherCond").textContent = m.label;
  $("weatherDesc").textContent = m.desc;
}

function applyDefaultWx() {
  wxKey = "default";
  setWxUI("default");
  if (activeScene === "weather") applyWx("default");
}