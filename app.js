// Campus Bus Arrival Predictor: front end + Supabase
const BUFFER = 5; // minutes to spare at the stop
const SAMPLE = [5, 8, 6, 10, 7, 9, 5, 8];

const $ = (id) => document.getElementById(id);
const cfg = window.APP_CONFIG || {};
const demoMode = !cfg.SUPABASE_URL || cfg.SUPABASE_URL.startsWith("PASTE_");

let db = null;
let routes = [];
let delays = [];      // oldest first
let channel = null;

// ---------- helpers ----------
function toMin(t) { const p = (t || "00:00").split(":"); return parseInt(p[0], 10) * 60 + parseInt(p[1], 10); }
function toHHMM(m) {
  m = ((Math.round(m) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}
function setStatus(text, isError) {
  const s = $("status");
  s.textContent = text || "";
  s.className = "status" + (isError ? " error" : "");
}

// ---------- the prediction model ----------
// Weighted average of past delays: the newest report counts the most.
function predictDelay(list) {
  if (!list.length) return 0;
  let num = 0, den = 0;
  list.forEach((d, i) => {
    const w = Math.pow(0.8, list.length - 1 - i);
    num += w * d; den += w;
  });
  return Math.round(num / den);
}
function recentRange(list) {
  if (!list.length) return [0, 0];
  const last = list.slice(-5);
  return [Math.min.apply(null, last), Math.max.apply(null, last)];
}
function currentRoute() { return routes.find((r) => r.id === $("route").value) || routes[0]; }

function state() {
  const r = currentRoute();
  const sched = toMin(r ? r.scheduled_time : "08:00");
  const walk = Math.max(0, parseInt($("walk").value, 10) || 0);
  const delay = predictDelay(delays);
  const range = recentRange(delays);
  const arrive = sched + delay;
  return { sched, walk, delay, range, arrive, leave: arrive - walk - BUFFER };
}

// ---------- rendering ----------
function render() {
  const s = state();
  $("predTime").textContent = toHHMM(s.arrive);
  $("schedOut").textContent = toHHMM(s.sched);
  $("rangeOut").textContent = delays.length ? toHHMM(s.sched + s.range[0]) + " to " + toHHMM(s.sched + s.range[1]) : "no data yet";
  $("leaveOut").textContent = toHHMM(s.leave);
  $("countOut").textContent = delays.length;
  const d = $("delayOut");
  if (!delays.length) { d.textContent = "No reports yet"; d.className = "badge"; }
  else if (s.delay > 0) { d.textContent = "Usually " + s.delay + " min late"; d.className = "badge late"; }
  else if (s.delay < 0) { d.textContent = "Usually " + Math.abs(s.delay) + " min early"; d.className = "badge ok"; }
  else { d.textContent = "Usually on time"; d.className = "badge ok"; }

  const bars = $("bars");
  bars.innerHTML = "";
  const last = delays.slice(-10);
  const max = Math.max(10, ...last.map((v) => Math.abs(v)));
  last.forEach((v) => {
    const b = document.createElement("div");
    b.className = "bar" + (v < 0 ? " early" : "");
    const fill = document.createElement("span");
    fill.className = "fill";
    fill.style.height = Math.max(2, (Math.abs(v) / max) * 100 - 14) + "%";
    const label = document.createElement("div");
    label.textContent = (v > 0 ? "+" : "") + v;
    b.appendChild(label);
    b.appendChild(fill);
    bars.appendChild(b);
  });
  $("barsNote").textContent = last.length
    ? "Last " + last.length + " reports, oldest on the left. Orange is late, green is early."
    : "No reports yet. Send the first one above.";
}

function say(text, who) {
  const m = document.createElement("div");
  m.className = "msg " + who;
  m.textContent = text;
  $("chat").appendChild(m);
  $("chat").scrollTop = $("chat").scrollHeight;
}

// ---------- chatbot (rule based) ----------
function reply(q) {
  const s = state();
  const t = q.toLowerCase();
  const n = delays.length;
  if (!n) return "There are no delay reports for this route yet, so I cannot predict the arrival. Send the first report below.";
  if (/leave|rush|start|go now|when should/.test(t)) {
    return "Leave home by " + toHHMM(s.leave) + ". That gets you to the stop with " + BUFFER + " minutes to spare, after a " + s.walk + " minute walk.";
  }
  if (/late|delay|early|on time/.test(t)) {
    const r = s.range;
    if (s.delay > 0) return "From the last " + n + " reports, the bus usually runs about " + s.delay + " minutes late. Recently it has been between " + r[0] + " and " + r[1] + " minutes.";
    if (s.delay < 0) return "From the last " + n + " reports, the bus usually runs about " + Math.abs(s.delay) + " minutes early.";
    return "From the last " + n + " reports, the bus is usually on time.";
  }
  if (/arriv|when|come|where|bus/.test(t)) {
    return "I predict your bus at " + toHHMM(s.arrive) + ". It is scheduled for " + toHHMM(s.sched) + " and usually runs " + (s.delay >= 0 ? s.delay + " minutes late." : Math.abs(s.delay) + " minutes early.");
  }
  return "I can answer three things: when your bus will arrive, whether it is late, and when to leave home. Try one of the buttons above.";
}
function ask(q) { if (!q.trim()) return; say(q, "user"); say(reply(q), "bot"); }

// ---------- data layer (Supabase or demo) ----------
async function loadRoutes() {
  if (demoMode) {
    routes = [{ id: "demo", name: "Sample route", scheduled_time: "08:00:00" }];
  } else {
    const { data, error } = await db.from("routes").select("id,name,scheduled_time").order("created_at");
    if (error) { setStatus("Could not load routes: " + error.message, true); return; }
    routes = data || [];
  }
  const sel = $("route");
  sel.innerHTML = "";
  routes.forEach((r) => {
    const o = document.createElement("option");
    o.value = r.id; o.textContent = r.name + " (" + r.scheduled_time.slice(0, 5) + ")";
    sel.appendChild(o);
  });
}

async function loadReports() {
  const r = currentRoute();
  if (!r) { delays = []; render(); return; }
  if (demoMode) { if (!delays.length) delays = SAMPLE.slice(); render(); return; }
  const { data, error } = await db.from("delay_reports")
    .select("delay_minutes,created_at").eq("route_id", r.id)
    .order("created_at", { ascending: false }).limit(20);
  if (error) { setStatus("Could not load reports: " + error.message, true); return; }
  delays = (data || []).map((x) => x.delay_minutes).reverse();
  render();
}

function subscribe() {
  if (demoMode) return;
  if (channel) db.removeChannel(channel);
  const r = currentRoute();
  if (!r) return;
  channel = db.channel("reports-" + r.id)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "delay_reports", filter: "route_id=eq." + r.id }, () => loadReports())
    .subscribe();
}

async function sendReport() {
  const v = parseInt($("actual").value, 10);
  if (isNaN(v) || v < -30 || v > 90) { setStatus("Enter a number between -30 and 90.", true); return; }
  const btn = $("addBtn");
  btn.disabled = true;
  if (demoMode) {
    delays.push(v);
    if (delays.length > 20) delays.shift();
  } else {
    const { error } = await db.from("delay_reports").insert({ route_id: currentRoute().id, delay_minutes: v });
    if (error) { setStatus("Could not send the report: " + error.message, true); btn.disabled = false; return; }
    await loadReports();
  }
  setStatus("Report sent. Thank you.");
  render();
  say("Thanks. I added your report. My predicted delay is now " + predictDelay(delays) + " minutes.", "bot");
  btn.disabled = false;
}

// ---------- start ----------
async function init() {
  if (demoMode) {
    setStatus("Demo mode: add your Supabase details in config.js to use the real database. Showing sample data.");
  } else {
    db = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  }
  await loadRoutes();
  await loadReports();
  subscribe();

  $("route").addEventListener("change", async () => { await loadReports(); subscribe(); });
  $("walk").addEventListener("input", render);
  $("addBtn").addEventListener("click", sendReport);
  $("askForm").addEventListener("submit", (e) => { e.preventDefault(); ask($("askInput").value); $("askInput").value = ""; });
  document.querySelectorAll(".quick button").forEach((b) => b.addEventListener("click", () => ask(b.dataset.q)));
}
init();
