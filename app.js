// =====================================================================
// Imagine City — โค้ดหลัก ใช้ร่วมกันทั้ง 3 หน้า
// index.html (intro) → quiz.html → result.html
// หน้าไหนเป็นหน้าไหนดูจาก <body data-page="...">
// =====================================================================

// ---------- ตัวช่วยทั่วไป ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// =====================================================================
// 1) กติกาคะแนน
// - 11 ฉาก ฉากละ 1 คะแนนให้สาขาที่เลือก
// - สาขาคะแนนสูงสุด = ผลลัพธ์ ; อันดับ 2 ห่างไม่เกิน 1 = ผลลัพธ์ผสม
// - เสมอ: ดูข้อ 5.2 → 2.3 → ไล่จากข้อหลังสุดย้อนขึ้นไป (ใช้กับเสมอ 3 สาขาด้วย)
// - ย่านบทที่ 3: ดูคะแนนหลังฉาก 2.3 (ย่านที่นำ + อันดับ 2 ถ้าห่างไม่เกิน 1)
// =====================================================================
const SCORED_IDS = ["1.1", "1.2", "1.3", "2.1", "2.2", "2.3", "gate", "4.1", "4.2", "5.1", "5.2"];
const PRE_DISTRICT_IDS = ["1.1", "1.2", "1.3", "2.1", "2.2", "2.3"];

const Scoring = {
  tally(answers, ids = SCORED_IDS) {
    const s = Object.fromEntries(MAJOR_KEYS.map((k) => [k, 0]));
    for (const id of ids) if (answers[id]) s[answers[id]]++;
    return s;
  },
  rank(answers, ids, tieOrder) {
    const scores = this.tally(answers, ids);
    const pref = [];
    for (const id of tieOrder) if (answers[id] && !pref.includes(answers[id])) pref.push(answers[id]);
    const p = (k) => (pref.includes(k) ? pref.indexOf(k) : 99 + MAJOR_KEYS.indexOf(k));
    const ranked = [...MAJOR_KEYS].sort((a, b) => scores[b] - scores[a] || p(a) - p(b));
    return { scores, ranked };
  },
  districts(answers) {
    const { scores, ranked } = this.rank(answers, PRE_DISTRICT_IDS, ["2.3", "2.2", "2.1", "1.3", "1.2", "1.1"]);
    const [a, b] = ranked;
    return scores[a] - scores[b] <= 1 ? [a, b] : [a];
  },
  result(answers) {
    const { scores, ranked } = this.rank(answers, SCORED_IDS, ["5.2", "2.3", "5.1", "4.2", "4.1", "gate", "2.2", "2.1", "1.3", "1.2", "1.1"]);
    const [a, b] = ranked;
    return { primary: a, secondary: scores[a] - scores[b] <= 1 ? b : null, scores, ranked };
  },
  mixedName(a, b) {
    return MIXED[`${a}+${b}`] || MIXED[`${b}+${a}`] || `${RESULTS[a].title} × ${RESULTS[b].title}`;
  },
  // อาชีพจากคำตอบในย่านขึ้นก่อน แล้วตามด้วยอาชีพอื่นของสาขาที่ไม่ซ้ำ
  careers(major, picks) {
    const all = RESULTS[major].careers;
    const idx = picks[major];
    if (idx === undefined) return { top: null, rest: all };
    const top = DISTRICTS[major].options[idx].career;
    const parts = top.split("/").map((s) => s.trim());
    const dup = (c) => top.includes(c) || parts.some((p) => (p.includes(" ") ? c.includes(p) : c === p || c.startsWith(p + " ")));
    return { top, rest: all.filter((c) => !dup(c)) };
  },
};

// =====================================================================
// 2) เก็บคำตอบข้ามหน้า (sessionStorage = อยู่จนกว่าจะปิดแท็บ) + ส่งเข้า Google Sheets
// =====================================================================
const Store = {
  KEY: "ic_state",
  load() { try { return JSON.parse(sessionStorage.getItem(this.KEY)); } catch { return null; } },
  save(s) { try { sessionStorage.setItem(this.KEY, JSON.stringify(s)); } catch {} },
  fresh() {
    const s = { answers: {}, districtPicks: {}, orders: {}, step: 0, form: {}, consent: false, done: false, sent: false, startedAt: new Date().toISOString() };
    this.save(s);
    return s;
  },
  clear() { try { sessionStorage.removeItem(this.KEY); } catch {} },
};

const Sheets = {
  send(payload) {
    const row = { ...payload, timestamp: new Date().toISOString() };
    if (!CONFIG.SHEET_URL) {
      try {
        const rows = JSON.parse(localStorage.getItem("ic_local_rows") || "[]");
        rows.push(row);
        localStorage.setItem("ic_local_rows", JSON.stringify(rows));
      } catch {}
      console.info("[Imagine City] ยังไม่ได้ตั้ง SHEET_URL — เก็บไว้ในเครื่อง:", row);
      return;
    }
    fetch(CONFIG.SHEET_URL, {
      method: "POST", mode: "no-cors", keepalive: true,
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(row),
    }).catch((err) => console.warn("ส่งข้อมูลไม่สำเร็จ", err));
  },
};

// =====================================================================
// 3) ตัวช่วยหน้าตา (ตาม Storyboard: พื้นกรมท่าเต็มจอ, 1 จอ = 1 ฉาก, เปลี่ยนฉากแบบเฟด)
// =====================================================================
const ARROW = `<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M4 18c0-2.2 1.8-4 4-4h26V6.5c0-3 3.5-4.6 5.8-2.6l20 17.5c1.7 1.5 1.7 4.1 0 5.6l-20 17.5c-2.3 2-5.8.4-5.8-2.6V34H8c-2.2 0-4-1.8-4-4z"/></svg>`;

const UI = {
  render(html, cls = "") {
    const el = $("#screen");
    el.className = cls;
    el.innerHTML = html;
    void el.offsetWidth;
    el.classList.add("enter");
    window.scrollTo(0, 0);
    const h = el.querySelector("h1, h2, .prompt");
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  },
  // ปุ่มลูกศรไปต่อ
  next(id = "next", label = "ไปต่อ") {
    return `<button class="arrow" id="${id}" aria-label="${label}">${ARROW}</button>`;
  },
  // ภาพประกอบ: path จริง / "placeholder" = กล่องเทารอภาพ
  art(key, alt = "") {
    const v = CONFIG.ART.scenes[key];
    if (!v) return "";
    if (v === "placeholder") return `<div class="art placeholder" role="img" aria-label="ภาพประกอบ (รอทีมวาด)"><span>ภาพประกอบ</span></div>`;
    return `<img class="art" src="${esc(v)}" alt="${esc(alt)}">`;
  },
  // ชื่อบท 2 บรรทัด: "บทที่ 1" / "ตื่นขึ้นในเมืองไร้สี" (ฟอนต์ตัวเขียน)
  chapterTitle(n) {
    const name = CHAPTERS[n].title.replace(/^บทที่ \d+ /, "");
    return `<h1 class="hand"><span>บทที่ ${n}</span>${esc(name)}</h1>`;
  },
  toast(msg) {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  },
  modal(html) {
    const m = $("#modal");
    m.querySelector(".modal-box").innerHTML = html;
    m.hidden = false;
    const close = () => { m.hidden = true; document.removeEventListener("keydown", onKey); };
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    m.onclick = (e) => e.target === m && close();
    return close;
  },
  chips(field, value) {
    const sel = Array.isArray(value) ? value : value ? [value] : [];
    return `<div class="chips" role="group" aria-label="${esc(field.label)}" data-field="${field.id}">
      ${field.options.map((o) => `<button type="button" class="chip" data-value="${esc(o)}" aria-pressed="${sel.includes(o)}">${esc(o)}</button>`).join("")}
    </div>`;
  },
  // ---------- ส่วน "รับข่าวสารเกี่ยวกับหลักสูตร" (ใช้ทั้งในบัตรผ่านและหน้าต่างสมัครรับข่าวสาร) ----------
  // เลือกช่องทาง → มีช่องกรอกข้อมูลติดต่อของช่องทางนั้นโผล่ขึ้นมา + ช่องยินยอม + ลิงก์นโยบายความเป็นส่วนตัว
  newsBlock(f, consent, inModal = false) {
    const ch = FORM_FIELDS.find((x) => x.id === "channels");
    const sel = f.channels || [];
    return `<section class="news">
      ${inModal ? "" : `<h3>${esc(NEWS.title)}</h3>`}
      <div class="field"><span class="label">${esc(ch.label)}</span>${UI.chips(ch, sel)}</div>
      ${Object.entries(CONTACT_FIELDS).map(([c, m]) => `
        <div class="field contact-field" data-ch="${esc(c)}" ${sel.includes(c) ? "" : "hidden"}>
          <label for="ct-${m.key}">${esc(m.label)}</label>
          <input type="${m.type}" id="ct-${m.key}" class="contact-input" data-contact="${m.key}" inputmode="${m.inputmode}" placeholder="${esc(m.placeholder)}" value="${esc(f["contact_" + m.key] || "")}" maxlength="120" autocomplete="off">
        </div>`).join("")}
      <label class="consent"><input type="checkbox" class="consent-box" ${consent ? "checked" : ""}><span>${esc(NEWS.consent)}</span></label>
      <button type="button" class="btn link privacy-link">${esc(NEWS.privacyLink)}</button>
    </section>`;
  },
  wireNews(root, f, onChange) {
    const group = root.querySelector(".news .chips");
    group.onclick = (e) => {
      const c = e.target.closest(".chip");
      if (!c) return;
      const v = c.dataset.value, cur = f.channels || [];
      f.channels = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      c.setAttribute("aria-pressed", f.channels.includes(v));
      const box = root.querySelector(`.contact-field[data-ch="${CSS.escape(v)}"]`);
      if (box) { box.hidden = !f.channels.includes(v); if (!box.hidden) box.querySelector("input").focus(); }
      onChange();
    };
    $$(".contact-input", root).forEach((inp) => (inp.oninput = () => { f["contact_" + inp.dataset.contact] = inp.value.trim(); onChange(); }));
    root.querySelector(".consent-box").onchange = (e) => onChange(e.target.checked);
    root.querySelector(".privacy-link").onclick = () => UI.privacy();
  },
  // มีข้อมูลติดต่ออย่างน้อย 1 ช่อง (ของช่องทางที่เลือกไว้)
  hasContact(f) {
    return (f.channels || []).some((c) => CONTACT_FIELDS[c] && f["contact_" + CONTACT_FIELDS[c].key]);
  },
  contactRow(f) {
    const row = { channels: (f.channels || []).join(", ") };
    for (const [c, m] of Object.entries(CONTACT_FIELDS)) row["contact_" + m.key] = (f.channels || []).includes(c) ? f["contact_" + m.key] || "" : "";
    return row;
  },
  formRow(f) {
    const row = {};
    for (const fd of FORM_FIELDS) {
      if (fd.id === "channels") continue;
      const v = f[fd.id];
      row[fd.id] = Array.isArray(v) ? v.join(", ") : v || "";
      if (fd.other) row[`${fd.id}_other`] = f[`${fd.id}_other`] || "";
    }
    return { ...row, ...this.contactRow(f) };
  },
  // นโยบายความเป็นส่วนตัว (ฉบับย่อ) — เปิดเป็นหน้าต่างซ้อน
  privacy() {
    const m = $("#privacy");
    m.querySelector(".modal-box").innerHTML = `<h2>${esc(PRIVACY.title)}</h2>
      ${PRIVACY.items.map(([h, t]) => `<h3>${esc(h)}</h3><p>${esc(t)}</p>`).join("")}
      <button type="button" class="btn big" id="pv-close">เข้าใจแล้ว</button>`;
    m.hidden = false;
    const close = () => (m.hidden = true);
    $("#pv-close").onclick = close;
    m.onclick = (e) => e.target === m && close();
  },
  // พลุสีตอนสีกลับคืนเมือง (Creative Coding)
  confetti(colors, duration = 3500) {
    const cv = $("#fx");
    if (!cv || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = cv.getContext("2d"), dpr = window.devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const P = Array.from({ length: 140 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 100, y: innerHeight * 0.7,
      vx: (Math.random() - 0.5) * 10, vy: -Math.random() * 15 - 6,
      r: Math.random() * 5 + 3, c: colors[(Math.random() * colors.length) | 0], rot: Math.random() * 3,
    }));
    const end = performance.now() + duration;
    (function tick(t) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of P) {
        p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += 0.1;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
      }
      if (t < end) requestAnimationFrame(tick); else ctx.clearRect(0, 0, innerWidth, innerHeight);
    })(performance.now());
  },
};

// =====================================================================
// 4) หน้า intro (index.html): ก่อนออกเดินทาง → โมชั่นลืมตา → เข้าควิซ
// =====================================================================
function pageIntro() {
  const saved = Store.load();
  const canResume = saved && !saved.done && Object.keys(saved.answers).length > 0;

  UI.render(`
    <p class="kicker">ก่อนออกเดินทาง</p>
    <p class="lead">${esc(INTRO.lead)}</p>
    ${UI.next("start", "เริ่มการเดินทาง")}
    ${canResume ? `<button class="btn link" id="resume">เล่นต่อจากที่ค้างไว้</button>` : ""}
  `, "center");
  $("#start").onclick = () => { Store.fresh(); eye(); };
  if (canResume) $("#resume").onclick = () => (location.href = "quiz.html");

  // โมชั่นลืมตา: เปลือกตาค่อย ๆ เปิด กะพริบ แล้วเฟดเข้าเรื่อง (CSS animation ใน style.css)
  function eye() {
    UI.render(`<div class="eye"><img src="${esc(CONFIG.ART.eye)}" alt="ดวงตาค่อย ๆ ลืมขึ้น"></div>`, "center");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => (location.href = "quiz.html"), reduce ? 600 : 3600);
  }
}

// =====================================================================
// 5) หน้า quiz (quiz.html): บท 1–5 + ย่าน + ประตูหิน + บัตรผ่าน
// =====================================================================
function pageQuiz() {
  const state = Store.load() || Store.fresh();
  if (state.done) { state.done = false; Store.save(state); } // ย้อนกลับมาจากหน้าผล = แก้คำตอบได้

  // ลำดับฉากตาม Storyboard (สร้างใหม่ทุกครั้ง เพราะย่านบทที่ 3 ขึ้นกับคำตอบ)
  const buildSteps = () => {
    const s = [];
    const scene = (id) => s.push({ type: "scene", id });
    s.push({ type: "chapter", n: 1 }, { type: "story" }); ["1.1", "1.2", "1.3"].forEach(scene);
    s.push({ type: "chapter", n: 2 }); ["2.1", "2.2", "2.3"].forEach(scene);
    const ds = PRE_DISTRICT_IDS.every((id) => state.answers[id]) ? Scoring.districts(state.answers) : [null];
    s.push({ type: "chapter", n: 3, districts: ds });
    ds.forEach((m) => s.push({ type: "district", major: m }));
    s.push({ type: "gate-intro" }); scene("gate");
    s.push({ type: "chapter", n: 4 }); ["4.1", "4.2"].forEach(scene);
    s.push({ type: "chapter", n: 5 }); ["5.1", "5.2"].forEach(scene);
    s.push({ type: "form-intro" }, { type: "form" });
    return s;
  };
  let steps = buildSteps();

  // แถบสีด้านบน = ตัวบอกความคืบหน้าอย่างเดียว (ตามฟีดแบค: ไม่มีตัวนับ/ปุ่มเริ่มใหม่)
  const refreshBar = () => {
    $("#progress-bar").style.width = `${(state.step / (steps.length - 1)) * 100}%`;
  };

  const go = (i) => {
    steps = buildSteps();
    // ห้ามข้ามข้อที่ยังไม่ได้ตอบ (กันข้อมูลค้าง/เปิดลิงก์ตรง)
    const missing = steps.findIndex((s) => (s.type === "scene" && !state.answers[s.id]) || (s.type === "district" && state.districtPicks[s.major] === undefined));
    state.step = Math.max(0, Math.min(i, missing === -1 ? steps.length - 1 : missing));
    Store.save(state);
    const step = steps[state.step];
    refreshBar();
    document.onkeydown = null;
    ({ chapter: renderChapter, story: renderStory, scene: renderScene, district: renderDistrict,
      "gate-intro": renderGateIntro, "form-intro": renderFormIntro, form: renderForm })[step.type](step);
  };
  const next = () => go(state.step + 1);
  const back = () => (state.step === 0 ? (location.href = "index.html") : go(state.step - 1));
  // ปุ่มย้อนกลับอยู่มุมบนซ้าย ห่างจากลูกศรไปต่อ (ลดการกดพลาด)
  $("#back-top").onclick = back;
  const wire = () => {
    const n = $("#next");
    if (n) { n.onclick = next; document.onkeydown = (e) => (e.key === "Enter" || e.key === "ArrowRight") && next(); }
  };

  // ---------- คัตซีน (มีลูกศรไปต่อ) ----------
  function renderChapter(step) {
    const extra = step.n === 3 && step.districts[1] ? `<p class="lead">เธอลังเลอยู่ระหว่างสองทาง ดวงไฟเลยพาไปทั้งสองย่าน</p>` : "";
    // บทที่ 1 แยกเป็น 2 จอ (ชื่อบท+ภาพ / ภาพ+ข้อความ) ตาม Storyboard
    const body = step.n === 1 ? UI.art("ch1") : `<p class="lead">${esc(CHAPTERS[step.n].text)}</p>${extra}`;
    UI.render(`${UI.chapterTitle(step.n)}${body}${UI.next()}`, "center");
    wire();
  }
  function renderStory() {
    UI.render(`${UI.art("ch1-text")}<p class="lead">${esc(CHAPTERS[1].text)}</p>${UI.next()}`, "center");
    wire();
  }
  function renderGateIntro() {
    UI.render(`${UI.art("gate-intro", "ประตูหินบานใหญ่")}<h1 class="hand">${esc(SCENES.gate.title)}</h1>${UI.next()}`, "center");
    wire();
  }
  function renderFormIntro() {
    UI.render(`<h1 class="hand">${esc(FORM_INTRO.title)}</h1><p class="lead">${esc(FORM_INTRO.text)}</p>${UI.next()}`, "center");
    wire();
  }

  // ---------- คำถาม (ฉากนับคะแนน + ย่าน) ----------
  const choiceList = (items, picked) => `<div class="choices">${items.map((it) => `
    <button class="choice${it.value === picked ? " picked" : ""}" data-value="${esc(it.value)}">${esc(it.text)}</button>`).join("")}</div>`;

  const wireChoices = (onPick) => {
    const buttons = $$(".choice");
    let locked = false;
    const pick = (btn) => {
      if (locked) return;
      locked = true;
      buttons.forEach((b) => b.classList.toggle("picked", b === btn));
      onPick(btn.dataset.value);
      setTimeout(next, 420);
    };
    buttons.forEach((b) => (b.onclick = () => pick(b)));
    document.onkeydown = (e) => { const n = +e.key; if (n >= 1 && n <= buttons.length) pick(buttons[n - 1]); };
  };

  function renderScene(step) {
    const id = step.id, sc = SCENES[id];
    state.orders[id] ||= shuffle(MAJOR_KEYS); // สุ่มครั้งเดียวต่อเกม ย้อนกลับมาลำดับเดิม
    const items = state.orders[id].map((k) => ({ value: k, text: sc.choices[k] }));
    const title = `<p class="kicker">${esc(sc.title.replace(/^ฉาก [\d.]+ /, ""))}</p>`;
    const prompt = `<p class="prompt">${esc(sc.prompt)}</p>`;
    const art = UI.art(id);
    const choices = choiceList(items, state.answers[id]);
    // ภาพอยู่บนสุดทุกฉาก ยกเว้น 5.2 (ภาพอยู่ระหว่างคำถามกับตัวเลือก ตาม Storyboard)
    // (เดิม 4.2 วางภาพไว้ใต้ตัวเลือก → ภาพติดกับตัวเลือกจนดูพัง = บัคหน้า 9/11)
    const order = id === "5.2" ? [title, prompt, art, choices] : [art, title, prompt, choices];
    UI.render(order.join(""));
    wireChoices((v) => { state.answers[id] = v; Store.save(state); });
  }

  function renderDistrict(step) {
    const m = step.major, d = DISTRICTS[m], key = `district-${m}`;
    state.orders[key] ||= shuffle([0, 1, 2, 3]);
    const items = state.orders[key].map((i) => ({ value: String(i), text: d.options[i].text }));
    const picked = state.districtPicks[m];
    UI.render(`${UI.art(key)}
      <p class="kicker">${esc(d.name)}</p>
      <p class="prompt">${esc(d.prompt)}</p>
      ${choiceList(items, picked === undefined ? null : String(picked))}`);
    wireChoices((v) => { state.districtPicks[m] = +v; Store.save(state); });
  }

  // ---------- บัตรผ่านนักเดินทาง ----------
  function renderForm() {
    const f = state.form;
    const field = (fd) => {
      if (fd.type === "text") {
        return `<div class="field"><label for="f-${fd.id}">${esc(fd.label)}</label>
          <input type="text" id="f-${fd.id}" data-text="${fd.id}" value="${esc(f[fd.id] || "")}" maxlength="80" autocomplete="off"></div>`;
      }
      return `<div class="field"><span class="label" id="l-${fd.id}">${esc(fd.label)}</span>${UI.chips(fd, f[fd.id])}
        ${fd.other ? `<input type="text" class="other-input" data-text="${fd.id}_other" placeholder="พิมพ์คำตอบของเธอ" aria-labelledby="l-${fd.id}" value="${esc(f[fd.id + "_other"] || "")}" hidden>` : ""}</div>`;
    };
    UI.render(`
      <form id="pass" novalidate>
        ${FORM_FIELDS.filter((fd) => fd.id !== "channels").map(field).join("")}
        ${UI.newsBlock(f, state.consent)}
        <button type="submit" class="btn big">ก้าวขึ้นเวทีใหญ่</button>
      </form>`, "form");

    $$("#pass > .field .chips").forEach((group) => {
      const fd = FORM_FIELDS.find((x) => x.id === group.dataset.field);
      const other = group.parentElement.querySelector(".other-input");
      const vals = () => (fd.type === "multi" ? f[fd.id] || [] : f[fd.id] ? [f[fd.id]] : []);
      const sync = () => {
        const v = vals();
        $$(".chip", group).forEach((c) => {
          const on = v.includes(c.dataset.value);
          c.setAttribute("aria-pressed", on);
          c.disabled = !!fd.max && !on && v.length >= fd.max;
        });
        if (other) other.hidden = !v.includes(fd.other);
      };
      group.onclick = (e) => {
        const c = e.target.closest(".chip");
        if (!c || c.disabled) return;
        const v = c.dataset.value;
        if (fd.type === "multi") {
          const cur = vals();
          f[fd.id] = cur.includes(v) ? cur.filter((x) => x !== v)
            : v === fd.exclusive ? [v] : [...cur.filter((x) => x !== fd.exclusive), v];
        } else f[fd.id] = f[fd.id] === v ? "" : v;
        Store.save(state);
        sync();
      };
      sync();
    });
    $$("#pass > .field [data-text]").forEach((inp) => (inp.oninput = () => { f[inp.dataset.text] = inp.value.trim(); Store.save(state); }));
    UI.wireNews($("#pass"), f, (consent) => { if (consent !== undefined) state.consent = consent; Store.save(state); });

    $("#pass").onsubmit = (e) => {
      e.preventDefault();
      // ติ๊กยินยอมแล้ว แต่ยังไม่ได้กรอกช่องทางติดต่อ → เตือนก่อน
      if (state.consent && !UI.hasContact(f)) {
        UI.toast("กรอกข้อมูลติดต่ออย่างน้อย 1 ช่องนะ");
        return ($("#pass .contact-input:not([hidden])") || $("#pass .news .chip")).focus();
      }
      Object.assign(state, { done: true, sent: false });
      Store.save(state);
      location.href = "result.html";
    };
  }

  go(state.step || 0);
}

// =====================================================================
// 6) หน้า result (result.html): "เธอคือนักเดินทางแบบไหน" → ผลลัพธ์
// ลำดับ: ตัวละคร → ชื่อผลลัพธ์ → คำอธิบาย → อาชีพ (★ ขึ้นก่อน) → เรียนได้ที่ → CTA
// =====================================================================
function pageResult() {
  const state = Store.load();
  if (!state || !state.done || !SCORED_IDS.every((id) => state.answers[id])) return location.replace("index.html");

  const res = Scoring.result(state.answers);
  const routed = Scoring.districts(state.answers);
  const picks = {};
  routed.forEach((m) => { if (state.districtPicks[m] !== undefined) picks[m] = state.districtPicks[m]; });
  const majors = res.secondary ? [res.primary, res.secondary] : [res.primary];
  const title = res.secondary ? Scoring.mixedName(res.primary, res.secondary) : RESULTS[res.primary].title;

  // ส่งผลเข้า Sheets ครั้งเดียว (ข้อมูลบัตรผ่าน+ช่องทางติดต่อ ส่งเฉพาะคนที่ยินยอม)
  if (!state.sent) {
    Sheets.send({
      type: "result", consent: state.consent ? "yes" : "no",
      result_primary: res.primary, result_secondary: res.secondary || "", result_title: title,
      ...Object.fromEntries(MAJOR_KEYS.map((k) => [`score_${k}`, res.scores[k]])),
      districts: routed.join("+"),
      district_careers: Object.keys(picks).map((m) => DISTRICTS[m].options[picks[m]].career).join(" | "),
      answers: SCORED_IDS.map((id) => `${id}:${state.answers[id]}`).join(" "),
      started_at: state.startedAt,
      ...(state.consent ? UI.formRow(state.form) : {}),
    });
    state.sent = true;
    Store.save(state);
  }

  // จอ "เธอคือนักเดินทางแบบไหน" (Storyboard หน้า 30) → พลุสี → ผลลัพธ์
  UI.render(`<h1 class="hand">เธอคือนักเดินทางแบบไหน</h1>`, "center");
  setTimeout(() => UI.confetti(MAJOR_KEYS.map((k) => MAJORS[k].color)), 900);
  setTimeout(render, 2200);

  function render() {
    // อาชีพ: ★ อาชีพจากคำตอบในย่าน (ทุกสาขา) ขึ้นก่อน แล้วตามด้วยอาชีพอื่น รวมเป็นกลุ่มเดียว ไม่ซ้ำ
    const lists = majors.map((k) => ({ k, ...Scoring.careers(k, picks) }));
    const seen = new Set();
    const pill = (text, k, top) => {
      if (seen.has(text)) return "";
      seen.add(text);
      return top ? `<span class="career top" style="background:${MAJORS[k].color}">${esc(text)}</span>` : `<span class="career">${esc(text)}</span>`;
    };
    // ผลผสมแสดงสาขาละ 3 อาชีพ (+★) ไม่ให้ยาวจนต้องเลื่อน / ผลเดี่ยวแสดงครบ
    const per = majors.length > 1 ? 3 : 99;
    const careers = [...lists.filter((l) => l.top).map((l) => pill(l.top, l.k, true)), ...lists.flatMap((l) => l.rest.slice(0, per).map((c) => pill(c, l.k, false)))].join("");

    const art = CONFIG.ART.results[res.primary];
    const visual = art
      ? `<img class="art" src="${esc(art)}" alt="${esc(RESULTS[res.primary].title)}">`
      : `<div class="result-badge" style="background:${majors.length > 1 ? `linear-gradient(135deg, ${MAJORS[majors[0]].color} 50%, ${MAJORS[majors[1]].color} 50%)` : MAJORS[res.primary].color}" aria-hidden="true"></div>`;
    const join = (arr) => arr.join(" และ ");

    UI.render(`
      <div class="result-head">
        ${visual}
        <h1 class="hand">${esc(title)}</h1>
        ${res.secondary ? `<p class="match">เธอมีความเข้ากันได้กับ ${join(majors.map((k) => `<b>${esc(RESULTS[k].title)}</b>`))}</p>` : ""}
      </div>
      <p class="desc">${majors.map((k) => esc(RESULTS[k].text)).join(" ")}</p>
      <div class="result-part">
        <h3>อาชีพที่อาจจะเหมาะกับเธอ</h3>
        <div class="careers">${careers}</div>
      </div>
      <div class="result-part">
        <h3>เรียนได้ที่ School of Digital Media (SDM)</h3>
        <div class="careers">${majors.map((k) => `<span class="major-tag" style="background:${MAJORS[k].color}">${esc(MAJORS[k].name)}</span>`).join("")}</div>
      </div>
      <div class="outro">
        <p class="outro-title">${esc(OUTRO.title)}</p>
        <p>${esc(OUTRO.text)}</p>
        <button class="btn big" id="signup">สมัครรับข่าวสาร</button>
        <button class="btn ghost big" id="again">เล่นอีกครั้ง</button>
      </div>`, "result");
    $("#again").onclick = () => { Store.clear(); location.href = "index.html"; };
    $("#signup").onclick = openSignup;
  }

  // สมัครรับข่าวสาร: ใช้ชุดช่องทางติดต่อ + ข้อความยินยอมชุดเดียวกับในบัตรผ่าน
  function openSignup() {
    if (CONFIG.SIGNUP_URL) return window.open(CONFIG.SIGNUP_URL, "_blank", "noopener");
    const f = { ...state.form };
    let consent = state.consent;
    const close = UI.modal(`
      <h2 id="modal-title">สมัครรับข่าวสาร</h2>
      <form id="su" novalidate>
        ${UI.newsBlock(f, consent, true)}
        <button type="submit" class="btn big">สมัคร</button>
        <button type="button" class="btn ghost big" id="su-cancel">ไว้ทีหลัง</button>
      </form>`);
    UI.wireNews($("#su"), f, (c) => { if (c !== undefined) consent = c; });
    $("#su-cancel").onclick = close;
    $("#su").onsubmit = (e) => {
      e.preventDefault();
      if (!UI.hasContact(f)) return UI.toast("เลือกช่องทางและกรอกข้อมูลติดต่อก่อนนะ");
      if (!consent) return UI.toast("ติ๊กยินยอมก่อนนะ");
      Object.assign(state.form, f);
      state.consent = true;
      Store.save(state);
      Sheets.send({ type: "signup", nickname: f.nickname || "", ...UI.contactRow(f), result_primary: res.primary, result_secondary: res.secondary || "" });
      close();
      UI.toast("สมัครเรียบร้อย แล้วเจอกันนะ!");
    };
  }
}


// ---------- เริ่มทำงาน ----------
({ intro: pageIntro, quiz: pageQuiz, result: pageResult })[document.body.dataset.page]();
