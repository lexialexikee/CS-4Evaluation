const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
window.addEventListener("unhandledrejection", (e) => { try { alertBox("Page error: " + (e.reason && e.reason.message ? e.reason.message : e.reason)); } catch {} });
window.addEventListener("error", (e) => { try { alertBox("Page error: " + e.message); } catch {} });
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let summary = [], overallChart, profileChart, released = false, periods = [], periodId = null, periodLabel = "";
if (window.Chart) Chart.defaults.font.family = "Figtree, system-ui, sans-serif";

function show(id) { ["login", "dash"].forEach((v) => ($("#" + v).hidden = v !== id)); $("#logout").hidden = id !== "dash"; }

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return show("login");
  const { data: ok } = await sb.rpc("is_admin");
  if (!ok) { await sb.auth.signOut(); $("#loginMsg").textContent = "This account doesn't have administrator access."; return show("login"); }
  const email = session.user.email || "";
  $("#adminEmail").textContent = email;
  $("#adminInit").textContent = email.slice(0, 2).toUpperCase() || "AD";
  show("dash"); loadDashboard();
}

$("#showPw").onchange = (e) => ($("#pw").type = e.target.checked ? "text" : "password");
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault(); $("#loginMsg").textContent = "";
  const { error } = await sb.auth.signInWithPassword({ email: $("#email").value, password: $("#pw").value });
  if (error) {
    let host = "unknown"; try { host = new URL(SUPABASE_URL).host; } catch {}
    return ($("#loginMsg").textContent = `${error.message}. (This site is connected to ${host})`);
  }
  boot();
});
$("#logout").onclick = async () => { await sb.auth.signOut(); location.reload(); };
$("#refreshBtn").onclick = () => loadDashboard();
document.querySelectorAll(".side-nav a").forEach((a) => a.addEventListener("click", () =>
  document.querySelectorAll(".side-nav a").forEach((x) => x.classList.toggle("active", x === a))));

function barChart(canvas, counts, old, dark) {
  if (old) old.destroy();
  const tick = dark ? "rgba(255,255,255,.85)" : "#735B5E";
  return new Chart(canvas, {
    type: "bar",
    data: { labels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], datasets: [{ data: counts, borderRadius: 8,
      backgroundColor: dark ? "rgba(255,255,255,.22)" : "#B3121F", hoverBackgroundColor: dark ? "#F2D16B" : "#6B0F18" }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: tick, font: { weight: 600 } } },
                y: { beginAtZero: true, display: !dark, ticks: { precision: 0, color: tick }, grid: { color: "#F3E3E5" } } } },
  });
}

// Finds (or creates) the red error box, so a missing element can never stop the dashboard from loading
function errBox() {
  let b = $("#loadError");
  if (!b) {
    b = document.createElement("div");
    b.id = "loadError"; b.className = "notice"; b.setAttribute("role", "alert"); b.hidden = true;
    (document.querySelector("main") || document.body).prepend(b);
  }
  return b;
}

async function loadDashboard() {
  errBox().hidden = true;
  const { data: ps, error: e0 } = await sb.rpc("admin_periods");
  if (e0) return alertBox(e0.message);
  periods = ps;
  if (!periodId || !ps.some((p) => p.id === periodId)) periodId = (ps.find((p) => p.is_active) || ps[0]).id;
  $("#periodSelect").innerHTML = ps.map((p) => `<option value="${p.id}">${esc(p.label)}${p.is_active ? "  ● open" : ""}</option>`).join("");
  $("#periodSelect").value = periodId;
  const [{ data: o, error: e1 }, { data: s, error: e2 }] = await Promise.all([
    sb.rpc("admin_overview", { p_period: periodId }), sb.rpc("admin_student_summary", { p_period: periodId })]);
  if (e1 || e2) return alertBox((e1 || e2).message);
  periodLabel = o.label;
  const pct = o.students ? (o.completed / o.students) * 100 : 0;
  $("#periodSub").textContent = `${o.label} · ${o.active ? "evaluation is open" : "evaluation is closed"}`;
  $("#sStudents").textContent = o.students;
  $("#sDone").textContent = o.completed;
  $("#sPending").textContent = o.students - o.completed;
  $("#sRatings").textContent = o.ratings;
  $("#sAvg").innerHTML = o.average != null ? `${o.average} <small>/ 10</small>` : "–";
  $("#avgBar").style.width = (o.average || 0) * 10 + "%";
  $("#avgText").textContent = o.ratings ? `${o.label}: based on ${o.ratings} ratings from ${o.completed} students.` : `No ratings yet for ${o.label}.`;
  $("#miniTitle").textContent = o.label;
  $("#miniDone").innerHTML = `${o.completed} <small>/ ${o.students}</small>`;
  $("#miniBar").style.width = pct + "%";
  $("#miniText").textContent = `${o.students - o.completed} still pending`;
  released = o.released;
  $("#releaseBtn").textContent = released ? "Hide results from students" : "Release results to students";
  $("#releaseText").textContent = released ? "Results: visible to students" : "Results: hidden from students";
  $("#activeBtn").textContent = o.active ? "Close evaluation" : "Open evaluation for this semester";
  overallChart = barChart($("#overallChart"), o.distribution, overallChart, true);
  $("#profile").innerHTML = `<p class="empty">Select a student to see their average, rating distribution, and anonymous comments.</p>`;
  summary = s; renderRows();
}

$("#periodSelect").onchange = (e) => { periodId = e.target.value; loadDashboard(); };
$("#activeBtn").onclick = async () => {
  const cur = periods.find((p) => p.id === periodId), other = periods.find((p) => p.is_active && p.id !== periodId);
  const opening = !cur.is_active;
  const ask = opening ? `Open ${cur.label} for evaluation?${other ? ` ${other.label} will be closed.` : ""} Students will see it when they log in.`
                      : `Close evaluation for ${cur.label}? Students won't be able to submit.`;
  if (!window.confirm(ask)) return;
  const { error } = await sb.rpc("admin_set_active", { p_period: opening ? periodId : null });
  if (error) return alertBox(error.message);
  loadDashboard();
};

function alertBox(m) {
  const stale = /function|schema cache|admin_periods|does not exist/i.test(m);
  const box = errBox();
  box.innerHTML = `<b>Couldn't load data.</b> ${esc(m)}` + (stale ? `<br>This usually means the latest <code>schema.sql</code> hasn't been run in Supabase yet. Open SQL Editor, paste the whole file, run it, then add your admin again and refresh this page.` : "");
  box.hidden = false;
  if (!periods.length) $("#periodSelect").innerHTML = `<option>Couldn't load semesters</option>`;
}

function renderRows() {
  const q = $("#search").value.toLowerCase(), f = $("#filter").value;
  const list = summary.filter((r) => r.full_name.toLowerCase().includes(q) && (f === "all" || (f === "done") === r.has_evaluated));
  $("#rows").innerHTML = list.length ? list.map((r) => `<tr data-id="${r.id}" tabindex="0">
    <td><b>${esc(r.full_name)}</b></td><td class="score">${r.avg_rating ?? "–"}</td><td>${r.rating_count}</td><td>${r.has_evaluated ? "Yes" : "Not yet"}</td></tr>`).join("")
    : `<tr><td colspan="4" class="muted">No students match this search.</td></tr>`;
}
$("#search").oninput = renderRows;
$("#filter").onchange = renderRows;
$("#rows").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) openProfile(tr.dataset.id); });
$("#rows").addEventListener("keydown", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr && e.key === "Enter") openProfile(tr.dataset.id); });

async function openProfile(id) {
  const st = summary.find((r) => r.id === id);
  $("#profile").innerHTML = `<h2>${esc(st.full_name)}</h2>
    <p><span class="score" style="font-size:1.6rem">${st.avg_rating ?? "–"}</span> <span class="muted">average from ${st.rating_count} rating${st.rating_count === 1 ? "" : "s"}</span></p>
    <div class="light-chart"><canvas id="profileChart"></canvas></div>
    <h3>Anonymous comments</h3><div id="comments" class="muted">Loading comments…</div>`;
  profileChart = barChart($("#profileChart"), st.distribution, null, false);
  const { data, error } = await sb.rpc("admin_comments", { p_student_id: id, p_period: periodId });
  if (error) return ($("#comments").textContent = error.message);
  $("#comments").classList.remove("muted");
  $("#comments").innerHTML = data.length ? data.map((c) => `<div class="comment"><span class="score">${c.rating}/10</span> ${esc(c.comment)}</div>`).join("")
    : `<p class="muted">No comments yet. They appear once classmates submit.</p>`;
  if (innerWidth < 1000) $("#profile").scrollIntoView({ behavior: "smooth" });
}

$("#releaseBtn").onclick = async () => {
  const next = !released;
  const ask = next ? `Release ${periodLabel} results? Every student will be able to see their own average and anonymous comments.`
                   : `Hide ${periodLabel} results? Students won't be able to see them until you release them again.`;
  if (!confirmStep(ask)) return;
  const { error } = await sb.rpc("admin_set_release", { p_period: periodId, p_released: next });
  if (error) return alertBox(error.message);
  loadDashboard();
};
function confirmStep(text) { return window.confirm(text); }

$("#codesBtn").onclick = async () => {
  const { data, error } = await sb.rpc("admin_access_codes");
  if (error) return alertBox(error.message);
  downloadCsv("access-codes-BSCS-1-4.csv", ["Student,Student number,Access code", ...data.map((r) => [r.full_name, r.student_number, r.access_code].map(cell).join(","))]);
};
const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
function downloadCsv(name, lines) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click(); URL.revokeObjectURL(url);
}

$("#exportBtn").onclick = async () => {
  const { data, error } = await sb.rpc("admin_export", { p_period: periodId });
  if (error) return alertBox(error.message);
  const avg = Object.fromEntries(summary.map((r) => [r.full_name, r.avg_rating ?? ""]));
  downloadCsv(`peer-evaluation-${periodLabel.replace(/[^a-z0-9]+/gi, "-")}.csv`, ["Student,Student average,Rating,Comment", ...data.map((r) => [r.student, avg[r.student], r.rating, r.comment].map(cell).join(","))]);
};

boot();
