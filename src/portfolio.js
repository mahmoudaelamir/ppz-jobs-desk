"use strict";
/* PPZ Jobs Desk — company portfolio (works shown on propilotzone.com/portfolio).
   Uses el(), $, showMsg(), hideMsg(), fmtDate(), state and setMode() from app.js. */

(() => {
  const SITE = "https://propilotzone.com";
  const CATS = {
    uniforms: "يونيفورم شركات الطيران",
    custom: "تفصيل ومنتجات خاصة",
    supplies: "مستلزمات الطيران",
    academy: "أكاديمية الطيران",
    services: "خدماتنا (قياس ذكي، استلامات…)",
    events: "فعاليات ومعارض",
    other: "أخرى",
  };
  const STATUS = { published: "منشورة", draft: "مسودة", hidden: "مخفية" };
  const P = { status: "published", cat: "", items: [], busy: false };
  const E = { item: null, gallery: [], newGallery: [], cover: null, coverFile: null, removeCover: false };

  function explainP(res) {
    if (res.error === "NO_TOKEN") return "حط الـ Access Token من الإعدادات الأول.";
    if (res.status === 401 || res.status === 403)
      return "التوكن مالوش صلاحية «PPZ Portfolio» — في Magento: System ← Integrations ← PPZ Jobs Desk ← API ← علّم PPZ Portfolio واحفظ وفعّل تاني.";
    if (res.status === 404) return "الـ API مش موجود — اتأكد إن موديول Ppz_Portfolio متركّب.";
    if (res.status === 0) return "مفيش اتصال بالسيرفر: " + res.error;
    return "خطأ: " + res.error;
  }

  async function load() {
    if (P.busy) return;
    P.busy = true;
    try {
      const res = await window.desk.api("GET", "/V1/ppz-portfolio/items?status=" + P.status);
      if (!res.ok) {
        P.items = [];
        showMsg(explainP(res));
      } else {
        hideMsg();
        P.items = res.data.items || [];
        for (const s of Object.keys(STATUS)) $("p-" + s).textContent = (res.data.counts || {})[s] || 0;
      }
      render();
      $("last").textContent = "آخر تحديث: " + new Date().toLocaleTimeString("ar-EG");
    } finally {
      P.busy = false;
    }
  }

  function renderCats() {
    const box = $("pcats");
    box.replaceChildren();
    for (const [key, label] of [["", "الكل"], ...Object.entries(CATS)]) {
      const n = key ? P.items.filter((i) => i.category === key).length : P.items.length;
      if (key && !n) continue;
      box.append(el("button", {
        class: "chip" + (P.cat === key ? " active" : ""),
        onclick: () => { P.cat = key; render(); },
      }, `${label.split(" (")[0]} (${n})`));
    }
  }

  function render() {
    if (state.mode !== "portfolio") return;
    renderCats();
    const term = $("search").value.trim().toLowerCase();
    const items = P.items.filter((i) => (!P.cat || i.category === P.cat) &&
      (!term || [i.title, i.client, i.year, i.location, i.summary, i.slug].join(" ").toLowerCase().includes(term)));
    const list = $("list");
    list.replaceChildren();
    if (!items.length) {
      list.append(el("div", { class: "empty" },
        P.items.length ? "مفيش نتايج." : `مفيش شغل في «${STATUS[P.status]}». دوس «➕ شغلانة جديدة» عشان تضيف.`));
    }
    for (const i of items) list.append(card(i));
  }

  function card(i) {
    const act = (label, cls, fn) => el("button", { class: "btn " + cls, onclick: (e) => fn(e.currentTarget) }, label);
    const actions = el("div", { class: "actions" },
      act("✏️ تعديل", "", () => openEditor(i)),
      i.status === "published"
        ? act("🙈 إخفاء من الموقع", "", (b) => setStatus(i, "hidden", b))
        : act("✔ انشر على الموقع", "ok", (b) => setStatus(i, "published", b)),
      i.status === "published" ? act("🌐 افتح على الموقع", "", () => window.desk.open(`${SITE}/portfolio/${i.slug}`)) : null,
      el("span", { class: "sep" }),
      act("🗑 مسح", "bad", (b) => remove(i, b)),
    );
    return el("article", { class: "card pcard" },
      el("div", { class: "pcover" }, i.cover_url || i.gallery[0] ? el("img", { src: i.cover_url || i.gallery[0], alt: "" }) : "🖼"),
      el("div", { class: "pbody" },
        el("div", {},
          el("span", { class: "pill " + i.status }, STATUS[i.status] || i.status),
          i.featured ? el("span", { class: "pill feat" }, "⭐ مميزة") : null,
          el("span", { class: "pill" }, CATS[i.category] || i.category),
          el("span", { class: "pill" }, `🖼 ${i.gallery.length}`),
        ),
        el("div", { class: "title", dir: "auto" }, i.title),
        el("div", { class: "org", dir: "auto" }, [i.client, i.year, i.location].filter(Boolean).join(" · ")),
        i.summary ? el("div", { class: "meta", dir: "auto" }, i.summary) : null,
        el("div", { class: "meta" }, "آخر تعديل: " + fmtDate(i.updated_at) + "  ·  ", el("span", { class: "ltr" }, "/portfolio/" + i.slug)),
        actions,
      ),
    );
  }

  async function setStatus(i, status, btn) {
    btn.disabled = true;
    const res = await window.desk.api("PUT", `/V1/ppz-portfolio/items/${i.item_id}/status`, { status });
    if (!res.ok) { btn.disabled = false; return showMsg(explainP(res)); }
    showMsg(`«${i.title}» → ${STATUS[status]}`, true);
    load();
  }

  async function remove(i, btn) {
    if (!confirm(`مسح «${i.title}» وكل صورها نهائيًا؟`)) return;
    btn.disabled = true;
    const res = await window.desk.api("DELETE", `/V1/ppz-portfolio/items/${i.item_id}`);
    if (!res.ok) { btn.disabled = false; return showMsg(explainP(res)); }
    showMsg("اتمسحت", true);
    load();
  }

  // ---------- editor
  const F = (id) => $("e-" + id);

  function openEditor(item) {
    E.item = item || null;
    E.gallery = item ? [...item.gallery] : [];
    E.newGallery = [];
    E.cover = item ? item.cover_url : null;
    E.coverFile = null;
    E.removeCover = false;
    $("e-head").textContent = item ? "تعديل: " + item.title : "شغلانة جديدة";
    F("title").value = item?.title || "";
    F("category").value = item?.category || (P.cat || "uniforms");
    F("status").value = item?.status || "draft";
    F("client").value = item?.client || "";
    F("year").value = item?.year || String(new Date().getFullYear());
    F("location").value = item?.location || "";
    F("sort").value = item?.sort_order ?? 0;
    F("summary").value = item?.summary || "";
    F("body").value = item?.body || "";
    F("highlights").value = item?.highlights_text || "";
    F("link").value = item?.link_url || "";
    F("link-label").value = item?.link_label || "";
    F("video").value = item?.video_url || "";
    F("skus").value = (item?.product_skus || []).join(", ");
    F("slug").value = item?.slug || "";
    F("featured").checked = Boolean(item?.featured);
    F("progress").textContent = "";
    F("save").disabled = false;
    drawImages();
    $("editor").showModal();
  }

  function drawImages() {
    const cover = F("cover");
    cover.replaceChildren();
    const src = E.coverFile ? E.coverFile.preview : E.removeCover ? null : E.cover;
    cover.append(src ? el("img", { src, alt: "" }) : "مفيش غلاف — هتتاخد أول صورة من المعرض");

    const gal = F("gallery");
    gal.replaceChildren();
    const all = [...E.gallery.map((u) => ({ src: u, kind: "old", ref: u })), ...E.newGallery.map((f) => ({ src: f.preview, kind: "new", ref: f }))];
    all.forEach((g, idx) => {
      const list = g.kind === "old" ? E.gallery : E.newGallery;
      const at = list.indexOf(g.ref);
      const move = (d) => {
        const j = at + d;
        if (j < 0 || j >= list.length) return;
        [list[at], list[j]] = [list[j], list[at]];
        drawImages();
      };
      gal.append(el("div", { class: "thumb" + (g.kind === "new" ? " new" : ""), title: g.kind === "new" ? "جديدة — هتترفع مع الحفظ" : "" },
        el("img", { src: g.src, alt: "" }),
        el("div", { class: "tools" },
          el("button", { type: "button", title: "قبل", onclick: () => move(-1) }, "→"),
          el("button", { type: "button", title: "شيل", onclick: () => { list.splice(at, 1); drawImages(); } }, "✕"),
          el("button", { type: "button", title: "بعد", onclick: () => move(1) }, "←"),
        ),
      ));
    });
    if (!all.length) gal.append(el("span", { class: "muted small" }, "مفيش صور لسه."));
  }

  /** Shrinks a photo to max 1800 px; JPEG unless the PNG has transparency. */
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("اختار صورة JPEG أو PNG أو WebP");
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext("2d");
    let png = false;
    if (file.type === "image/png") {
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      for (let k = 3; k < d.length; k += 4 * 97) if (d[k] < 250) { png = true; break; }
      ctx.clearRect(0, 0, c.width, c.height);
    }
    if (!png) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const data = c.toDataURL(png ? "image/png" : "image/jpeg", 0.86);
    return { data, preview: data };
  }

  F("cover-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try { E.coverFile = await shrink(f); E.removeCover = false; drawImages(); } catch (err) { alert(err.message); }
  });
  F("cover-remove").addEventListener("click", () => { E.coverFile = null; E.removeCover = true; drawImages(); });
  F("gallery-files").addEventListener("change", async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    for (const f of files) {
      if (E.gallery.length + E.newGallery.length >= 16) { alert("أقصى حاجة 16 صورة في المعرض."); break; }
      try { E.newGallery.push(await shrink(f)); } catch (err) { alert(err.message); }
    }
    drawImages();
  });
  F("cancel").addEventListener("click", () => $("editor").close());

  $("editor-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = F("save");
    btn.disabled = true;
    const prog = F("progress");
    const payload = {
      title: F("title").value, category: F("category").value, status: F("status").value,
      client: F("client").value, year: F("year").value, location: F("location").value,
      sort_order: Number(F("sort").value) || 0, summary: F("summary").value, body: F("body").value,
      highlights: F("highlights").value, link_url: F("link").value.trim(), link_label: F("link-label").value,
      video_url: F("video").value.trim(), product_skus: F("skus").value, slug: F("slug").value.trim(),
      featured: F("featured").checked,
    };
    if (E.item) {
      payload.item_id = E.item.item_id;
      payload.gallery = E.gallery;
      payload.remove_cover = E.removeCover && !E.coverFile;
    }
    prog.textContent = "بيحفظ البيانات…";
    let res = await window.desk.api("POST", "/V1/ppz-portfolio/items", { payload: JSON.stringify(payload) });
    if (!res.ok) { btn.disabled = false; prog.textContent = ""; return alert(explainP(res)); }
    const id = res.data.item_id;
    const uploads = [...(E.coverFile ? [[E.coverFile, "cover"]] : []), ...E.newGallery.map((f) => [f, "gallery"])];
    let n = 0;
    for (const [f, role] of uploads) {
      prog.textContent = `بيرفع الصور ${++n} من ${uploads.length}…`;
      res = await window.desk.api("POST", `/V1/ppz-portfolio/items/${id}/image`, { image: f.data, role });
      if (!res.ok) {
        btn.disabled = false;
        prog.textContent = "";
        alert(`البيانات اتحفظت بس صورة ${n} ما اترفعتش: ${explainP(res)}`);
        $("editor").close();
        return load();
      }
    }
    $("editor").close();
    showMsg(`«${payload.title}» اتحفظت` + (payload.status === "published" ? " وظاهرة على الموقع" : ""), true);
    if (payload.status !== P.status) activate(payload.status);
    else load();
  });

  function activate(status) {
    document.querySelectorAll("#tabs .tab, #ptabs .tab").forEach((x) => x.classList.toggle("active", x.dataset.pstatus === status));
    setMode("portfolio");
    P.status = status;
    P.cat = "";
    $("list").replaceChildren();
    load();
  }

  const sel = F("category");
  for (const [k, v] of Object.entries(CATS)) sel.append(el("option", { value: k }, v));
  for (const b of document.querySelectorAll("#ptabs .tab[data-pstatus]")) b.addEventListener("click", () => activate(b.dataset.pstatus));
  $("p-new").addEventListener("click", () => openEditor(null));

  window.portfolio = { load, render };
  // Counts in the sidebar on start (quietly).
  window.desk.api("GET", "/V1/ppz-portfolio/items?status=published").then((res) => {
    if (res.ok) for (const s of Object.keys(STATUS)) $("p-" + s).textContent = (res.data.counts || {})[s] || 0;
  });
})();
