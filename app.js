const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const PER_PAGE = 8;
const PH = "What do you honestly think about this person? Share your thoughts, observations, or suggestions for their personal growth.";
const S = { num: "", code: "", name: "", evaluated: false, active: null, periods: [], peers: [], data: {}, page: 0 };
let myChart;
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pages = () => Math.ceil(S.peers.length / PER_PAGE);
const pagePeers = (i) => S.peers.slice(i * PER_PAGE, (i + 1) * PER_PAGE);
const isDone = (id) => { const d = S.data[id]; return d && d.rating && d.comment && d.comment.trim(); };
const draftKey = () => `draft:${S.num}:${S.active ? S.active.id : "none"}`;
const save = () => { try { sessionStorage.setItem(draftKey(), JSON.stringify(S.data)); } catch {} };
const initials = (n) => (n.match(/\d+/) ? n.match(/\d+/)[0].slice(-2) : n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase());

function show(id) {
  $("#verify").hidden = id !== "verify";
  $("#main").hidden = id === "verify";
  document.querySelectorAll("#main .view").forEach((v) => (v.hidden = v.id !== id));
  $("#nav").hidden = id !== "evaluate";
  $("#menuBtn").hidden = id === "menu" || id === "verify";
  window.scrollTo(0, 0);
}

$("#verifyForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const num = $("#studentNumber").value.trim(), code = $("#accessCode").value.trim().toUpperCase(), msg = $("#verifyMsg"), btn = e.submitter;
  msg.textContent = ""; btn.disabled = true;
  const { data, error } = await sb.rpc("verify_student", { p_number: num, p_code: code });
  btn.disabled = false;
  if (error) return (msg.textContent = "Couldn't reach the server. Check your connection and try again.");
  if (data.status !== "ok") return (msg.textContent = "Student number or access code is incorrect. Check both and try again.");
  Object.assign(S, { num, code, name: data.name, evaluated: data.evaluated, active: data.active, periods: data.periods || [], peers: data.peers || [], page: 0 });
  try { S.data = JSON.parse(sessionStorage.getItem(draftKey())) || {}; } catch { S.data = {}; }
  renderMenu(); show("menu");
});

function renderMenu() {
  $("#welcome").textContent = `Welcome, ${S.name}`;
  const act = S.active;
  $("#evalPill").textContent = !act ? "Evaluation closed" : S.evaluated ? `${act.label} · Submitted` : act.label;
  $("#evalText").textContent = !act ? "No evaluation period is open right now. Your adviser will open one when it's time."
    : S.evaluated ? `You've already evaluated your classmates for ${act.label}. Thank you for your feedback.`
    : `Rate and comment on all ${S.peers.length} classmates for ${act.label}. Your progress stays in this tab until you submit.`;
  $("#goEvaluate").disabled = !act || S.evaluated;
  $("#goEvaluate").textContent = !act ? "Not open yet" : S.evaluated ? "Already submitted" : Object.keys(S.data).length ? "Continue evaluating" : "Start evaluating";
  const has = S.periods.length > 0;
  $("#resPill").textContent = has ? "Results available" : "Not released yet";
  $("#resText").textContent = has ? "Choose a semester to see your average, how classmates rated you, and their anonymous comments."
    : "Your adviser hasn't released any results yet. Check back after everyone has submitted.";
  const sel = $("#resPeriod"), keep = sel.value;
  sel.hidden = !has;
  sel.innerHTML = S.periods.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join("");
  if (keep && S.periods.some((p) => p.id === keep)) sel.value = keep;
  $("#goResults").disabled = !has;
}

$("#goEvaluate").onclick = () => { $("#evalPeriod").textContent = S.active.label; renderPage(); show("evaluate"); };
$("#goResults").onclick = loadResults;
$("#menuBtn").onclick = () => { renderMenu(); show("menu"); };
$("#doneMenu").onclick = () => { renderMenu(); show("menu"); };
$("#logoutBtn").onclick = () => { Object.assign(S, { num: "", code: "", data: {} }); $("#verifyForm").reset(); show("verify"); };

async function loadResults() {
  const btn = $("#goResults"); btn.disabled = true; btn.textContent = "Loading…";
  const { data, error } = await sb.rpc("my_results", { p_number: S.num, p_code: S.code, p_period: $("#resPeriod").value });
  btn.disabled = false; btn.textContent = "View my feedback";
  if (error) return ($("#resText").textContent = "Couldn't load your results. Try again.");
  if (data.status === "hidden") { S.periods = S.periods.filter((p) => p.id !== $("#resPeriod").value); return renderMenu(); }
  if (data.status !== "ok") return show("verify");
  const dist = data.distribution, n = data.count;
  $("#resLabel").textContent = data.label;
  $("#rAvg").innerHTML = data.average != null ? `${data.average} <small>/ 10</small>` : "–";
  $("#rBar").style.width = (data.average || 0) * 10 + "%";
  $("#rText").textContent = n ? `Based on ${n} classmate${n === 1 ? "" : "s"} who evaluated you.` : "No one has evaluated you yet.";
  $("#rCount").textContent = n;
  $("#rHigh").textContent = n ? 10 - [...dist].reverse().findIndex((c) => c > 0) : "–";
  $("#rCommon").textContent = n ? dist.indexOf(Math.max(...dist)) + 1 : "–";
  if (myChart) myChart.destroy();
  myChart = new Chart($("#myChart"), {
    type: "bar",
    data: { labels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], datasets: [{ data: dist, borderRadius: 8, backgroundColor: "rgba(255,255,255,.22)", hoverBackgroundColor: "#F2D16B" }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: "rgba(255,255,255,.85)", font: { family: "Figtree", weight: 600 } } }, y: { display: false, beginAtZero: true } } },
  });
  $("#myComments").innerHTML = data.comments.length ? data.comments.map((c) => `<div class="comment"><span class="score">${c.rating}/10</span> ${esc(c.comment)}</div>`).join("")
    : `<p class="empty">No comments yet.</p>`;
  show("results");
}

function renderPage() {
  const list = pagePeers(S.page);
  $("#cards").innerHTML = list.map((p) => {
    const d = S.data[p.id] || {};
    return `<article class="card" data-id="${p.id}">
      <div class="card-head"><div class="who"><span class="diamond" aria-hidden="true"><span>${esc(initials(p.name))}</span></span><h3>${esc(p.name)}</h3></div><span class="badge">Pending</span></div>
      <div class="rating" role="radiogroup" aria-label="Rating for ${esc(p.name)}">
        ${Array.from({ length: 10 }, (_, i) => `<button type="button" role="radio" data-r="${i + 1}" aria-checked="${d.rating === i + 1}">${i + 1}</button>`).join("")}
      </div>
      <div class="scale"><span>1 lowest</span><span>10 highest</span></div>
      <textarea maxlength="2000" rows="3" aria-label="Comment for ${esc(p.name)}" placeholder="${PH}">${esc(d.comment || "")}</textarea>
    </article>`;
  }).join("");
  list.forEach((p) => paintCard(p.id));
  $("#prevBtn").disabled = S.page === 0;
  $("#nextBtn").textContent = S.page === pages() - 1 ? "Review answers" : "Next section";
  updateProgress();
}

function paintCard(id) {
  const card = $(`.card[data-id="${id}"]`), r = (S.data[id] || {}).rating || 0;
  card.querySelectorAll(".rating button").forEach((b) => {
    const v = +b.dataset.r;
    b.classList.toggle("on", v === r); b.classList.toggle("fill", v < r);
    b.setAttribute("aria-checked", v === r);
  });
  const badge = card.querySelector(".badge"), ok = isDone(id);
  badge.textContent = ok ? "Done" : "Pending"; badge.classList.toggle("ok", !!ok);
  if (ok) card.classList.remove("missing");
}

function updateProgress() {
  const n = S.peers.filter((p) => isDone(p.id)).length, total = S.peers.length;
  $("#progressBig").innerHTML = `${n} <small>of ${total} classmates</small>`;
  $("#progressBar").style.width = (n / total) * 100 + "%";
  $("#pageLabel").textContent = n === total ? "All done. Review your answers before submitting." : `Section ${S.page + 1} of ${pages()}. Each classmate needs a rating and a comment.`;
  $("#stDone").textContent = n; $("#stLeft").textContent = total - n; $("#stSection").textContent = `${S.page + 1}/${pages()}`;
  $("#sectionTabs").innerHTML = Array.from({ length: pages() }, (_, i) => {
    const ps = pagePeers(i), d = ps.filter((p) => isDone(p.id)).length;
    return `<button type="button" role="tab" data-tab="${i}" aria-selected="${i === S.page}" class="${i === S.page ? "active" : ""}">Section ${i + 1} <span class="count">${d}/${ps.length}</span></button>`;
  }).join("");
}

$("#sectionTabs").addEventListener("click", (e) => {
  const t = e.target.closest("[data-tab]"); if (!t) return;
  S.page = +t.dataset.tab; renderPage(); window.scrollTo(0, 0);
});
$("#cards").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-r]"); if (!b) return;
  const id = b.closest(".card").dataset.id;
  S.data[id] = { ...S.data[id], rating: +b.dataset.r };
  save(); paintCard(id); updateProgress();
});
$("#cards").addEventListener("input", (e) => {
  if (e.target.tagName !== "TEXTAREA") return;
  const id = e.target.closest(".card").dataset.id;
  S.data[id] = { ...S.data[id], comment: e.target.value };
  save(); paintCard(id); updateProgress();
});

$("#prevBtn").onclick = () => { S.page--; renderPage(); window.scrollTo(0, 0); };
$("#nextBtn").onclick = () => {
  const missing = [...document.querySelectorAll(".card")].filter((c) => !isDone(c.dataset.id));
  missing.forEach((c) => c.classList.add("missing"));
  if (missing.length) return missing[0].scrollIntoView({ behavior: "smooth", block: "center" });
  if (S.page < pages() - 1) { S.page++; renderPage(); window.scrollTo(0, 0); return; }
  const first = S.peers.findIndex((p) => !isDone(p.id));
  if (first >= 0) { S.page = Math.floor(first / PER_PAGE); renderPage(); window.scrollTo(0, 0); return; }
  renderReview(); show("review");
};

function renderReview() {
  $("#reviewList").innerHTML = S.peers.map((p, i) => `<div class="review-item">
    <div class="row" style="justify-content:space-between"><h3>${esc(p.name)} <span class="score">${S.data[p.id].rating}/10</span></h3>
    <button class="linkbtn" data-page="${Math.floor(i / PER_PAGE)}">Edit</button></div>
    <p>${esc(S.data[p.id].comment.trim())}</p></div>`).join("") +
    `<div class="row" style="margin-top:22px"><button class="primary" id="toConfirm">Continue</button></div>`;
}
$("#reviewList").addEventListener("click", (e) => {
  if (e.target.dataset.page) { S.page = +e.target.dataset.page; renderPage(); show("evaluate"); }
  if (e.target.id === "toConfirm") { $("#confirmCount").textContent = S.peers.length; show("confirm"); }
});

$("#agree").onchange = (e) => ($("#submitBtn").disabled = !e.target.checked);
$("#backToReview").onclick = () => show("review");
$("#submitBtn").onclick = async () => {
  const btn = $("#submitBtn"), msg = $("#submitMsg");
  btn.disabled = true; btn.textContent = "Submitting…"; msg.textContent = "";
  const items = S.peers.map((p) => ({ id: p.id, rating: S.data[p.id].rating, comment: S.data[p.id].comment.trim() }));
  const { error } = await sb.rpc("submit_evaluation", { p_number: S.num, p_code: S.code, p_items: items });
  btn.textContent = "Submit evaluation";
  if (error) { btn.disabled = false; return (msg.textContent = error.message || "Submission failed. Try again."); }
  try { sessionStorage.removeItem(draftKey()); } catch {}
  S.data = {}; S.evaluated = true; $("#doneText").textContent = `Your feedback for ${S.active.label} was saved anonymously.`; show("done");
};
