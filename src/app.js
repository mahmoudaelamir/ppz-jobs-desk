"use strict";
/* PPZ Jobs Desk — renderer. All text from the site is inserted with textContent (never HTML). */

const state = { mode: "jobs", status: "pending", type: "", page: 1, items: [], total: 0, pageSize: 50, busy: false };
const $ = (id) => document.getElementById(id);
const REFRESH_MS = 60_000;

const STATUS_AR = { pending: "في الانتظار", approved: "ظاهرة على الموقع / مقبولة", closed: "لم تعد متاحة (اتشالت من الموقع)", rejected: "مرفوضة" };
const FIELDS = {
  vacancy: [
    ["contact_name", "المسؤول"], ["contact_email", "الإيميل"], ["phone", "التليفون"],
    ["country", "الدولة"], ["location", "المدينة"], ["positions", "عدد الأماكن"], ["customer_email", "حساب الموقع"],
  ],
  candidate: [
    ["contact_email", "الإيميل"], ["phone", "التليفون"], ["nationality", "الجنسية"], ["location", "مكانه"],
    ["licence", "الرخصة"], ["type_ratings", "Type ratings"], ["flight_hours", "ساعات الطيران"], ["customer_email", "حساب الموقع"],
  ],
  student: [
    ["contact_email", "الإيميل"], ["phone", "التليفون"], ["nationality", "الجنسية"], ["location", "المدينة"],
    ["licence", "رخصته الحالية"], ["flight_hours", "ساعات الطيران"], ["customer_email", "حساب الموقع"],
  ],
};
const KIND_AR = { vacancy: "شركة — وظيفة شاغرة", candidate: "فرد — طالب شغل", student: "مدرسة الطيران — طالب جديد" };

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function showMsg(text, info = false) {
  const m = $("msg");
  m.textContent = text;
  m.className = "msg" + (info ? " info" : "");
  if (info) setTimeout(() => m.classList.add("hidden"), 3000);
}
const hideMsg = () => $("msg").classList.add("hidden");

function explain(res) {
  if (res.error === "NO_TOKEN") return "حط الـ Access Token من الإعدادات الأول.";
  if (res.status === 401) return "التوكن مش شغال أو مالوش صلاحية PPZ Jobs — راجع الـ Integration في Magento.";
  if (res.status === 404) return "الـ API مش موجود — اتأكد إن موديول Ppz_Jobs متركّب ومتحدّث.";
  if (res.status === 0) return "مفيش اتصال بالسيرفر: " + res.error;
  return "خطأ: " + res.error;
}

/** Egyptian 01xxxxxxxxx → 201xxxxxxxxx; anything else: digits only. */
function waNumber(phone) {
  let d = String(phone || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (/^01\d{9}$/.test(d)) d = "2" + d;
  return d.replace(/\D/g, "");
}

function fmtDate(s) {
  if (!s) return "";
  const d = new Date(s.replace(" ", "T") + "Z");
  return isNaN(d) ? s : d.toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
}

async function loadCounts() {
  const res = await window.desk.api("GET", "/V1/ppz-jobs/counts");
  if (!res.ok) return;
  for (const s of ["pending", "approved", "closed", "rejected"]) {
    const c = res.data[s] || {};
    const n = state.type ? c[state.type] || 0 : (c.vacancy || 0) + (c.candidate || 0) + (c.student || 0);
    $("c-" + s).textContent = n;
  }
  const pendingAll = Object.values(res.data.pending || {}).reduce((a, b) => a + (b || 0), 0);
  $("c-pending").classList.toggle("hot", pendingAll > 0);
  const prev = Number(localStorage.getItem("ppz.lastPending") ?? "-1");
  if (prev >= 0 && pendingAll > prev) {
    new Notification("PPZ Jobs Desk", { body: `في ${pendingAll - prev} طلب جديد مستني موافقتك`, icon: "icon.png" });
  }
  localStorage.setItem("ppz.lastPending", String(pendingAll));
}

async function loadList() {
  if (state.mode !== "jobs") return loadCounts();
  if (state.busy) return;
  state.busy = true;
  try {
    const q = new URLSearchParams({ status: state.status, type: state.type, page: String(state.page) });
    const res = await window.desk.api("GET", "/V1/ppz-jobs/posts?" + q.toString());
    if (!res.ok) {
      state.items = [];
      state.total = 0;
      showMsg(explain(res));
      if (res.error === "NO_TOKEN") openSettings();
    } else {
      hideMsg();
      state.items = res.data.items || [];
      state.total = res.data.total || 0;
      state.pageSize = res.data.page_size || 50;
    }
    render();
    await loadCounts();
    $("last").textContent = "آخر تحديث: " + new Date().toLocaleTimeString("ar-EG");
  } finally {
    state.busy = false;
  }
}

function matches(p, term) {
  if (!term) return true;
  const hay = [p.title, p.org_name, p.contact_name, p.contact_email, p.phone, p.country, p.location,
    p.nationality, p.licence, p.type_ratings, p.details, p.customer_email, "#" + p.post_id].join(" ").toLowerCase();
  return hay.includes(term);
}

function render() {
  const term = $("search").value.trim().toLowerCase();
  const list = $("list");
  list.replaceChildren();
  const items = state.items.filter((p) => matches(p, term));
  if (!items.length) {
    list.append(el("div", { class: "empty" }, term ? "مفيش نتايج للبحث ده." : `مفيش طلبات في "${STATUS_AR[state.status]}".`));
  }
  for (const p of items) list.append(card(p));

  const pages = Math.ceil(state.total / state.pageSize);
  const pager = $("pager");
  pager.replaceChildren();
  if (pages > 1) {
    pager.append(
      el("button", { class: "btn", disabled: state.page <= 1, onclick: () => { state.page--; loadList(); } }, "السابق"),
      el("span", { class: "muted" }, `صفحة ${state.page} من ${pages}`),
      el("button", { class: "btn", disabled: state.page >= pages, onclick: () => { state.page++; loadList(); } }, "التالي"),
    );
  }
}

function card(p) {
  const vacancy = p.type === "vacancy";
  const pic = el(
    "div",
    { class: "pic" + (vacancy ? " logo-pic" : " round"), title: p.image_url ? "تكبير الصورة" : "" },
    p.image_url ? el("img", { src: p.image_url, alt: "" }) : vacancy ? "🏢" : "👤",
  );
  if (p.image_url) pic.addEventListener("click", () => { $("viewer-img").src = p.image_url; $("viewer").showModal(); });

  const facts = el("dl");
  for (const [k, label] of FIELDS[p.type] || []) {
    if (p[k] === null || p[k] === undefined || p[k] === "") continue;
    facts.append(el("dt", {}, label), el("dd", {}, p[k]));
  }

  const act = (label, cls, fn) => el("button", { class: "btn " + cls, onclick: (e) => fn(e.currentTarget) }, label);
  const actions = el("div", { class: "actions" });
  const student = p.type === "student";
  const closeLabel = student ? "🔒 اتقفل ملفه" : p.type === "vacancy" ? "🔒 الوظيفة اتملت — شيلها" : "🔒 لقى شغل — شيله";
  const approveLabel = student ? "✔ مقبول / اتواصلنا" : "✔ موافقة";
  if (p.status === "pending" || p.status === "rejected") actions.append(act(approveLabel, "ok", (b) => setStatus(p, "approved", b)));
  if (p.status === "approved") actions.append(act(closeLabel, "", (b) => setStatus(p, "closed", b)));
  if (p.status === "closed") actions.append(act(student ? "↻ افتح ملفه تاني" : "↻ رجّعها على الموقع", "ok", (b) => setStatus(p, "approved", b)));
  if (p.status === "pending") actions.append(act("✖ رفض", "bad", (b) => setStatus(p, "rejected", b)));
  if (p.status === "rejected") actions.append(act("↺ رجّعها للانتظار", "", (b) => setStatus(p, "pending", b)));
  actions.append(el("span", { class: "sep" }));
  const wa = waNumber(p.phone);
  if (wa.length >= 8) actions.append(act("واتساب", "wa", () => window.desk.open(`https://wa.me/${wa}?text=${encodeURIComponent(greeting(p))}`)));
  if (p.phone) actions.append(act("اتصال", "", () => window.desk.open("tel:" + String(p.phone).replace(/[^\d+]/g, ""))));
  if (p.contact_email) {
    actions.append(act("إيميل", "", () => window.desk.open(
      `mailto:${p.contact_email}?subject=${encodeURIComponent("ProPilotZone Jobs — " + p.title)}&body=${encodeURIComponent(greeting(p))}`,
    )));
  }
  actions.append(act("🗑 مسح", "bad", (b) => remove(p, b)));

  return el(
    "article",
    { class: "card" },
    el(
      "div",
      { class: "card-top" },
      pic,
      el(
        "div",
        {},
        el("div", { class: "kind" }, KIND_AR[p.type] || p.type, `  ·  #${p.post_id}`),
        el("div", { class: "title", dir: "auto" }, p.title),
        el("div", { class: "org", dir: "auto" }, p.org_name),
        el("div", { class: "meta" }, fmtDate(p.created_at)),
      ),
    ),
    facts,
    p.details ? el("div", { class: "details", dir: "auto" }, p.details) : null,
    actions,
  );
}

function greeting(p) {
  const name = p.type === "vacancy" ? p.contact_name || p.org_name : p.org_name;
  if (p.type === "student") {
    return `Hello ${name},\n\nThis is ProPilotZone Flight Training regarding your application for "${p.title}" (#${p.post_id}).\n\n`;
  }
  return `Hello ${name},\n\nThis is ProPilotZone regarding your ${p.type === "vacancy" ? "vacancy" : "application"} "${p.title}" (#${p.post_id}).\n\n`;
}

async function setStatus(p, status, btn) {
  btn.disabled = true;
  const res = await window.desk.api("PUT", `/V1/ppz-jobs/posts/${p.post_id}/status`, { status });
  if (!res.ok) { btn.disabled = false; return showMsg(explain(res)); }
  showMsg(`طلب #${p.post_id} → ${STATUS_AR[status]}`, true);
  loadList();
}

async function remove(p, btn) {
  if (!confirm(`مسح طلب #${p.post_id} (${p.org_name}) نهائيًا؟`)) return;
  btn.disabled = true;
  const res = await window.desk.api("DELETE", `/V1/ppz-jobs/posts/${p.post_id}`);
  if (!res.ok) { btn.disabled = false; return showMsg(explain(res)); }
  showMsg(`طلب #${p.post_id} اتمسح`, true);
  loadList();
}

async function openSettings() {
  const s = await window.desk.getSettings();
  $("s-base").value = s.baseUrl;
  $("s-token").value = "";
  $("s-token").placeholder = s.hasToken ? "محفوظ — سيبه فاضي لو مش عايز تغيّره" : "الصق التوكن هنا";
  if (!$("settings").open) $("settings").showModal();
}

/** Jobs requests or the company portfolio in the main area. */
function setMode(mode) {
  state.mode = mode;
  $("types").classList.toggle("hidden", mode !== "jobs");
  $("pcats").classList.toggle("hidden", mode === "jobs");
  $("list").classList.toggle("port", mode !== "jobs");
  $("pager").replaceChildren();
  $("search").placeholder = mode === "jobs" ? "بحث بالاسم، الوظيفة، الدولة، التليفون…" : "بحث بالعنوان، العميل، السنة…";
}

// ---- wiring
for (const b of document.querySelectorAll("#tabs .tab")) {
  b.addEventListener("click", () => {
    document.querySelectorAll("#tabs .tab, #ptabs .tab").forEach((x) => x.classList.toggle("active", x === b));
    setMode("jobs");
    state.status = b.dataset.status;
    state.page = 1;
    loadList();
  });
}
for (const b of document.querySelectorAll("#types .chip")) {
  b.addEventListener("click", () => {
    document.querySelectorAll("#types .chip").forEach((x) => x.classList.toggle("active", x === b));
    state.type = b.dataset.type;
    state.page = 1;
    loadList();
  });
}
$("search").addEventListener("input", () => (state.mode === "jobs" ? render() : window.portfolio.render()));
$("refresh").addEventListener("click", () => (state.mode === "jobs" ? loadList() : window.portfolio.load()));
$("open-settings").addEventListener("click", openSettings);
$("s-cancel").addEventListener("click", () => $("settings").close());
$("viewer-close").addEventListener("click", () => $("viewer").close());
$("settings-form").addEventListener("submit", async () => {
  await window.desk.saveSettings({ baseUrl: $("s-base").value.trim(), token: $("s-token").value.trim() });
  localStorage.removeItem("ppz.lastPending");
  loadList();
});

window.desk.version().then((v) => { $("ver").textContent = "نسخة " + v; });
loadList();
setInterval(loadList, REFRESH_MS);
