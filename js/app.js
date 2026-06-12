"use strict";
const $ = (id) => document.getElementById(id);
const fmt = (x) => x == null ? "" : Number(x).toLocaleString(undefined, { maximumFractionDigits: 4 });

const cState = { type: Store.TOOL_TYPES[0], toolId: null, tool: null,
  process: Store.ENDMILL_PROCESSES[0], sizeId: null, material: Store.MATERIALS[0], flute: 4 };
const mState = { type: "", q: "", toolId: null, detail: null };

// ── 起動 ────────────────────────────────────────────────────────────────────
async function init() {
  await Store.init();
  // タブ
  document.querySelectorAll(".tabbar .tab").forEach((b) =>
    b.addEventListener("click", () => switchView(b.dataset.view)));
  buildCalc();
  buildManage();
  buildHistory();
  buildActual();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
}
function switchView(v) {
  document.querySelectorAll(".tabbar .tab").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === v));
  $("view-calc").hidden = (v !== "calc");
  $("view-manage").hidden = (v !== "manage");
  $("view-history").hidden = (v !== "history");
  $("view-actual").hidden = (v !== "actual");
  if (v === "manage") mLoad();
  if (v === "history") hRender();
  if (v === "actual") aRender();
}

// ════════════════ 計算ビュー ════════════════
function buildCalc() {
  const tb = $("c-tooltype"); tb.innerHTML = "";
  Store.TOOL_TYPES.forEach((t) => {
    const b = mkbtn(t, () => cSetType(t)); b.dataset.t = t;
    if (t === cState.type) b.classList.add("selected"); tb.appendChild(b);
  });
  const pb = $("c-process"); pb.innerHTML = "";
  Store.ENDMILL_PROCESSES.forEach((p) => {
    const b = mkbtn(p, () => cSetProcess(p)); b.dataset.p = p;
    if (p === cState.process) b.classList.add("selected"); pb.appendChild(b);
  });
  fillSelect($("c-material"), Store.MATERIALS, cState.material);
  $("c-material").addEventListener("change", () => { cState.material = $("c-material").value; cHint(); cRecommend(); });
  cBuildFlute();
  $("c-search").addEventListener("input", debounce(cLoadTools, 200));
  $("c-tool").addEventListener("change", () => cSelectTool(parseInt($("c-tool").value, 10)));
  $("c-flute").addEventListener("change", () => { cState.flute = parseInt($("c-flute").value, 10) || 1; });
  $("c-calc-btn").addEventListener("click", cCalc);
  cApplyTypeUI(); cLoadTools();
}
function cBuildFlute() {
  const flutes = cState.type === "フェイスミル" ? Store.FACEMILL_FLUTES : Store.ENDMILL_FLUTES;
  if (!flutes.includes(cState.flute)) cState.flute = flutes.includes(4) ? 4 : flutes[0];
  fillSelect($("c-flute"), flutes, cState.flute);
}
function cSetType(t) {
  cState.type = t; cState.toolId = null; cState.tool = null; cState.sizeId = null;
  document.querySelectorAll("#c-tooltype button").forEach((b) => b.classList.toggle("selected", b.dataset.t === t));
  cApplyTypeUI(); cBuildFlute(); cClear(); cLoadTools();
}
function cApplyTypeUI() {
  $("c-process-section").hidden = (cState.type !== "エンドミル");
  $("c-flute-section").hidden = (cState.type === "ドリル");
}
function cSetProcess(p) {
  cState.process = p; cState.sizeId = null;
  document.querySelectorAll("#c-process button").forEach((b) => b.classList.toggle("selected", b.dataset.p === p));
  cRenderDiam(); cClear();
}
function cLoadTools() {
  const tools = Store.listTools(cState.type, $("c-search").value.trim());
  const sel = $("c-tool"); sel.innerHTML = "";
  if (!tools.length) {
    sel.appendChild(opt("", "(該当なし)"));
    cState.toolId = null; cState.tool = null;
    $("c-diam").innerHTML = '<p class="muted">工具がありません</p>'; cRecommend(); return;
  }
  tools.forEach((t) => sel.appendChild(opt(t.id, t.name)));
  cSelectTool(parseInt(sel.value, 10));
}
function cSelectTool(id) {
  if (!id) return;
  cState.toolId = id; cState.tool = Store.getTool(id); cState.sizeId = null;
  cRenderDiam(); cHint(); cRecommend(); cClear();
}
function cRecommend() {
  const box = $("c-rec"); box.innerHTML = "";
  if (cState.toolId == null || !cState.tool) {
    box.innerHTML = '<p class="muted">工具・材料を選ぶと表示されます</p>'; return;
  }
  const recs = Store.recommend(cState.tool.tool.name, cState.material);
  if (!recs.length) {
    box.innerHTML = '<p class="muted">実際値が記録された実績がありません（実績記録で実際の回転数・送りを入力）</p>'; return;
  }
  recs.forEach((rec, i) => {
    box.appendChild(el("div", { class: "rec-row" + (i === 0 ? " top" : "") },
      el("span", {}, `n ${fmt(rec.n)}`),
      el("span", {}, `Vf ${fmt(rec.vf)}`),
      el("span", {}, `評価平均 ${rec.avg.toFixed(1)}`),
      el("span", { class: "muted" }, `${rec.count}回`)));
  });
}
function cCurrentSizes() {
  if (!cState.tool) return [];
  const proc = cState.type === "エンドミル" ? cState.process : "";
  return cState.tool.sizes.filter((s) => s.process === proc);
}
function cRenderDiam() {
  const box = $("c-diam"); box.innerHTML = "";
  const sizes = cCurrentSizes();
  if (!sizes.length) { box.innerHTML = '<p class="muted">径が未登録です</p>'; return; }
  sizes.forEach((s) => {
    const b = mkbtn("φ" + fmt(s.diameter), () => { cState.sizeId = s.id; cRenderDiam(); cClear(); });
    b.className = "diam-btn"; if (s.id === cState.sizeId) b.classList.add("selected");
    box.appendChild(b);
  });
}
function cHint() {
  const el = $("c-material-hint");
  if (!cState.tool) { el.textContent = ""; return; }
  const vc = cState.tool.material_vc[cState.material];
  if (vc != null) { el.style.color = "#5b9bd5"; el.textContent = `材料Vc: ${fmt(vc)}（送りは径の登録値）`; }
  else { el.style.color = "var(--muted)"; el.textContent = "この材料のVc登録なし → 径のVcを使用"; }
}
function cCalc() {
  $("c-msg").textContent = "";
  if (cState.toolId == null) { $("c-msg").textContent = "工具を選択してください"; return; }
  if (cState.sizeId == null) { $("c-msg").textContent = "径を選択してください"; return; }
  const r = Store.calc(cState.sizeId, cState.material, cState.flute);
  if (!r.ok) { $("c-msg").textContent = r.error; cClear(); return; }
  $("c-result-n").textContent = r.n.toLocaleString();
  $("c-result-vf").textContent = r.vf.toLocaleString();
  // 履歴に保存（EXE版と同じく計算ごとに記録）
  const size = cState.tool.sizes.find((s) => s.id === cState.sizeId);
  Store.addHistory({
    tool_name: cState.tool.tool.name, diameter: size.diameter, material: cState.material,
    tool_type: cState.type, flute: cState.flute,
    process: cState.type === "エンドミル" ? cState.process : "", n: r.n, vf: r.vf, vc: r.vc,
  });
  cRecommend();
}
function cClear() { $("c-result-n").textContent = "---"; $("c-result-vf").textContent = "---"; }

// ════════════════ 工具管理ビュー ════════════════
function buildManage() {
  const box = $("m-typefilter");
  [["全て", ""], ...Store.TOOL_TYPES.map((t) => [t, t])].forEach(([label, val]) => {
    const b = mkbtn(label, () => {
      mState.type = val;
      document.querySelectorAll("#m-typefilter button").forEach((x) => x.classList.toggle("selected", x.dataset.v === val));
      mLoad();
    });
    b.dataset.v = val; if (val === mState.type) b.classList.add("selected"); box.appendChild(b);
  });
  $("m-search").addEventListener("input", debounce(() => { mState.q = $("m-search").value.trim(); mLoad(); }, 200));
  $("m-add-tool").addEventListener("click", mAddTool);
  $("m-edit-tool").addEventListener("click", mEditTool);
  $("m-add-size").addEventListener("click", mAddSize);
  $("m-save-mat").addEventListener("click", mSaveMaterials);
  $("modal-cancel").addEventListener("click", closeModal);
}
function mLoad() {
  const box = $("m-toollist"); box.innerHTML = "";
  const tools = Store.listTools(mState.type, mState.q);
  if (!tools.length) { box.innerHTML = '<p class="muted">該当なし</p>'; return; }
  tools.forEach((t) => {
    const row = document.createElement("button");
    row.className = "list-row" + (t.id === mState.toolId ? " selected" : "");
    row.innerHTML = `<span>${t.name}</span><span class="tag">${t.tool_type}</span>`;
    row.addEventListener("click", () => mSelect(t.id));
    box.appendChild(row);
  });
}
function mSelect(id) { mState.toolId = id; mState.detail = Store.getTool(id); mRender(); mLoad(); }
function mRender() {
  const d = mState.detail; $("m-detail").hidden = false;
  $("m-detail-name").textContent = d.tool.name;
  $("m-detail-type").textContent = "タイプ: " + d.tool.tool_type;
  const sl = $("m-sizelist"); sl.innerHTML = "";
  if (!d.sizes.length) sl.innerHTML = '<p class="muted">径が未登録</p>';
  d.sizes.forEach((s) => {
    const row = document.createElement("button"); row.className = "list-row";
    const proc = s.process ? ` ${s.process}` : "";
    const vc = s.vc == null ? "—" : fmt(s.vc);
    row.innerHTML = `<span>φ${fmt(s.diameter)}${proc}</span><span class="tag">Vc ${vc} / ${s.feed_method} ${fmt(s.fz)}</span>`;
    row.addEventListener("click", () => mEditSize(s));
    sl.appendChild(row);
  });
  const ml = $("m-materiallist"); ml.innerHTML = "";
  Store.MATERIALS.forEach((m) => {
    const row = document.createElement("div"); row.className = "mat-row";
    row.innerHTML = `<label>${m}</label>`;
    const inp = el("input", { type: "number", inputmode: "decimal", class: "mat-input", placeholder: "Vc" });
    inp.dataset.mat = m; const v = d.material_vc[m]; if (v != null) inp.value = fmt(v);
    row.appendChild(inp); ml.appendChild(row);
  });
}

function mAddTool() {
  const name = el("input", { type: "text", class: "text-input", placeholder: "例: OSG AE-VMS" });
  const tsel = typeSelect(Store.TOOL_TYPES[0]);
  const fsel = feedSelect("fz");
  const diam = numInput("径 (mm)");
  const condBox = el("div", {});
  let inputs = buildConditions(condBox, tsel.value);
  tsel.addEventListener("change", () => { inputs = buildConditions(condBox, tsel.value); });
  const body = el("div", {}, field("工具名", name), field("工具タイプ", tsel),
    field("送り入力方式（Vf=毎分 / f=毎回転 / fz=1刃）", fsel), field("初期径 (mm)", diam), condBox);
  openModal("工具を追加", body, (setErr) => {
    try {
      const d = posNum(diam.value), fm = fsel.value;
      const id = Store.addTool(name.value.trim(), tsel.value);
      for (const [p, io] of Object.entries(inputs))
        Store.addSize(id, d, posNum(io.vc.value, true), posNum(io.feed.value), p, fm);
      mState.toolId = id; mLoad(); mSelect(id); return true;
    } catch (e) { setErr(e.message); return false; }
  });
}
function mEditTool() {
  const t = mState.detail.tool;
  const name = el("input", { type: "text", class: "text-input" }); name.value = t.name;
  const tsel = typeSelect(t.tool_type);
  const del = el("button", { class: "mini-btn danger", text: "この工具を削除" });
  del.addEventListener("click", () => {
    if (!confirm(`「${t.name}」を削除しますか？（径・材料条件も削除されます）`)) return;
    Store.deleteTool(t.id); closeModal(); mState.toolId = null; mState.detail = null;
    $("m-detail").hidden = true; mLoad();
  });
  const body = el("div", {}, field("工具名", name), field("工具タイプ", tsel),
    el("p", { class: "muted", text: "※送り入力方式は径ごとに設定します" }), del);
  openModal("工具を編集", body, (setErr) => {
    try { Store.updateTool(t.id, name.value.trim(), tsel.value); mSelect(t.id); return true; }
    catch (e) { setErr(e.message); return false; }
  });
}
function mAddSize() {
  const type = mState.detail.tool.tool_type;
  const fsel = feedSelect("fz"); const diam = numInput("径 (mm)");
  const condBox = el("div", {}); const inputs = buildConditions(condBox, type);
  const body = el("div", {}, field("送り入力方式", fsel), field("径 (mm)", diam), condBox);
  openModal("径を追加", body, (setErr) => {
    try {
      const d = posNum(diam.value), fm = fsel.value;
      for (const [p, io] of Object.entries(inputs))
        Store.addSize(mState.toolId, d, posNum(io.vc.value, true), posNum(io.feed.value), p, fm);
      mSelect(mState.toolId); return true;
    } catch (e) { setErr(e.message); return false; }
  });
}
function mEditSize(s) {
  const fsel = feedSelect(s.feed_method);
  const diam = numInput(""); diam.value = fmt(s.diameter);
  const vc = numInput("Vc（任意）"); if (s.vc != null) vc.value = fmt(s.vc);
  const feed = numInput(""); feed.value = fmt(s.fz);
  const del = el("button", { class: "mini-btn danger", text: "この径を削除" });
  del.addEventListener("click", () => {
    if (!confirm("この径を削除しますか？")) return;
    Store.deleteSize(s.id); closeModal(); mSelect(mState.toolId);
  });
  const head = s.process ? `（${s.process}）` : "";
  const body = el("div", {}, field("径 (mm)", diam), field("送り入力方式", fsel),
    field("切削速度 Vc (m/min) ※任意", vc), field("送り値", feed), del);
  openModal("径を編集 " + head, body, (setErr) => {
    try {
      Store.updateSize(s.id, posNum(diam.value), posNum(vc.value, true), posNum(feed.value), fsel.value);
      mSelect(mState.toolId); return true;
    } catch (e) { setErr(e.message); return false; }
  });
}
function mSaveMaterials() {
  document.querySelectorAll(".mat-input").forEach((i) => {
    const s = i.value.trim();
    Store.setMaterialVc(mState.toolId, i.dataset.mat, s === "" ? null : Number(s));
  });
  mSelect(mState.toolId);
  const btn = $("m-save-mat"); btn.textContent = "保存しました ✓";
  setTimeout(() => { btn.textContent = "材料別Vcを保存"; }, 1500);
}

// ── 共通UIヘルパ ────────────────────────────────────────────────────────────
function mkbtn(text, onclick) { const b = document.createElement("button"); b.textContent = text; b.addEventListener("click", onclick); return b; }
function opt(value, text) { const o = document.createElement("option"); o.value = value; o.textContent = text; return o; }
function fillSelect(sel, items, cur) { sel.innerHTML = ""; items.forEach((v) => sel.appendChild(opt(v, v))); if (cur != null) sel.value = cur; }
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => { if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else e.setAttribute(k, v); });
  kids.forEach((k) => e.appendChild(typeof k === "string" ? document.createTextNode(k) : k));
  return e;
}
function numInput(ph) { return el("input", { type: "number", inputmode: "decimal", class: "text-input", placeholder: ph || "" }); }
function field(label, input) { return el("div", { class: "field" }, el("label", { text: label }), input); }
function feedSelect(cur) { const s = el("select", { class: "select-input" }); Store.FEED_METHODS.forEach((m) => { const o = opt(m, Store.FEED_LABELS[m]); if (m === cur) o.selected = true; s.appendChild(o); }); return s; }
function typeSelect(cur) { const s = el("select", { class: "select-input" }); Store.TOOL_TYPES.forEach((t) => { const o = opt(t, t); if (t === cur) o.selected = true; s.appendChild(o); }); return s; }
function buildConditions(container, type) {
  container.innerHTML = "";
  const procs = type === "エンドミル" ? Store.ENDMILL_PROCESSES : [""];
  const inputs = {};
  procs.forEach((p) => {
    const vc = numInput("Vc（任意）"); const feed = numInput("送り値");
    container.appendChild(el("div", { class: "cond-group" }, el("div", { class: "cond-head", text: p || "条件" }),
      field("切削速度 Vc (m/min) ※任意", vc), field("送り値", feed)));
    inputs[p] = { vc, feed };
  });
  return inputs;
}
function posNum(v, optional) {
  if (v == null || String(v).trim() === "") { if (optional) return null; throw new Error("値を入力してください"); }
  const n = Number(v); if (!isFinite(n) || n <= 0) throw new Error("正の数値を入力してください"); return n;
}

// ── モーダル ────────────────────────────────────────────────────────────────
function openModal(title, bodyEl, onOk) {
  $("modal-title").textContent = title;
  const body = $("modal-body"); body.innerHTML = ""; body.appendChild(bodyEl);
  $("modal-err").textContent = ""; $("modal").hidden = false;
  $("modal-ok").onclick = () => { $("modal-err").textContent = ""; if (onOk((m) => { $("modal-err").textContent = m; })) closeModal(); };
}
function closeModal() { $("modal").hidden = true; }
function debounce(fn, ms) { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); }; }

// ════════════════ 履歴ビュー ════════════════
const RATE_COLOR = { "◎": "#1b7a3e", "○": "#1f6aa5", "△": "#b8860b", "×": "#8b2020" };
function mkMini(text, variant, onclick) {
  const b = document.createElement("button");
  b.className = "mini-btn" + (variant ? " " + variant : "");
  b.textContent = text; b.style.minHeight = "38px"; b.style.padding = "0 12px";
  b.addEventListener("click", onclick); return b;
}
function buildHistory() {
  $("h-clear").addEventListener("click", () => {
    if (Store.listHistory().length && confirm("履歴を全削除しますか？")) { Store.clearHistory(); hRender(); }
  });
}
function hRender() {
  const box = $("h-list"); box.innerHTML = "";
  const rows = Store.listHistory();
  if (!rows.length) { box.innerHTML = '<p class="muted">履歴がありません</p>'; return; }
  rows.forEach((h) => {
    const fluteStr = h.tool_type !== "ドリル" ? `  ${h.flute}刃` : "";
    const procStr = (h.tool_type === "エンドミル" && h.process) ? `  ${h.process}` : "";
    const bot = el("div", { class: "entry-bot" },
      el("div", { class: "entry-val" }, `n: ${h.n.toLocaleString()} rpm   Vf: ${h.vf.toLocaleString()} mm/min`));
    const btns = el("div", { class: "entry-btns" },
      mkMini("実績記録", "good", () => openActual(h)),
      mkMini("再利用", "accent", () => hReuse(h)),
      mkMini("×", "", () => { Store.deleteHistory(h.id); hRender(); }));
    bot.appendChild(btns);
    box.appendChild(el("div", { class: "entry" },
      el("div", { class: "entry-title" }, `${h.created_at}  ${h.tool_name}  φ${fmt(h.diameter)}`),
      el("div", { class: "entry-sub" }, `${h.material}  ${h.tool_type}${fluteStr}${procStr}`),
      bot));
  });
}
function hReuse(h) {
  switchView("calc");
  cState.type = h.tool_type;
  document.querySelectorAll("#c-tooltype button").forEach((b) => b.classList.toggle("selected", b.dataset.t === h.tool_type));
  cApplyTypeUI(); cBuildFlute();
  if (h.tool_type === "エンドミル") {
    cState.process = Store.ENDMILL_PROCESSES.includes(h.process) ? h.process : Store.ENDMILL_PROCESSES[0];
    document.querySelectorAll("#c-process button").forEach((b) => b.classList.toggle("selected", b.dataset.p === cState.process));
  }
  cState.material = Store.MATERIALS.includes(h.material) ? h.material : Store.MATERIALS[0];
  $("c-material").value = cState.material;
  if (h.tool_type !== "ドリル" && [...$("c-flute").options].some((o) => +o.value === h.flute)) {
    cState.flute = h.flute; $("c-flute").value = h.flute;
  }
  cLoadTools();
  const tool = Store.listTools(h.tool_type, "").find((t) => t.name === h.tool_name);
  if (!tool) {
    $("c-msg").textContent = `工具「${h.tool_name}」は削除済みです`;
    $("c-result-n").textContent = h.n.toLocaleString(); $("c-result-vf").textContent = h.vf.toLocaleString();
    return;
  }
  $("c-tool").value = tool.id; cSelectTool(tool.id);
  const proc = h.tool_type === "エンドミル" ? cState.process : "";
  const size = cState.tool.sizes.find((s) => s.diameter === h.diameter && s.process === proc);
  cState.sizeId = size ? size.id : null;
  cRenderDiam(); cHint();
  $("c-msg").textContent = "";
  $("c-result-n").textContent = h.n.toLocaleString();
  $("c-result-vf").textContent = h.vf.toLocaleString();
}

// 実績記録ダイアログ
function openActual(h) {
  const an = numInput("実際の回転数 rpm"); const av = numInput("実際の送り mm/min");
  let rating = "○";
  const row = el("div", { class: "btn-row" }); const rbtns = {};
  const setRate = (r) => {
    rating = r;
    Object.entries(rbtns).forEach(([k, b]) => {
      b.style.background = (k === r) ? RATE_COLOR[k] : ""; b.style.color = (k === r) ? "#fff" : "";
    });
  };
  Store.RATINGS.forEach((r) => { const b = mkbtn(r, () => setRate(r)); rbtns[r] = b; row.appendChild(b); });
  const comment = el("input", { type: "text", class: "text-input", placeholder: "コメント（任意）" });
  const body = el("div", {},
    el("p", { class: "muted", text: `${h.tool_name}  φ${fmt(h.diameter)}  ${h.material}` }),
    el("p", { class: "muted", text: `計算値  n=${h.n.toLocaleString()} rpm  Vf=${h.vf.toLocaleString()} mm/min` }),
    field("実際の回転数 (rpm) ※任意", an),
    field("実際の送り速度 (mm/min) ※任意", av),
    field("評価", row),
    field("コメント（任意）", comment));
  openModal("加工実績を記録", body, (setErr) => {
    let actual_n = null, actual_vf = null;
    try {
      actual_n = an.value.trim() ? posNum(an.value) : null;
      actual_vf = av.value.trim() ? posNum(av.value) : null;
    } catch (e) { setErr("数値を正しく入力してください"); return false; }
    Store.addActual({
      history_id: h.id, tool_name: h.tool_name, diameter: h.diameter, material: h.material,
      tool_type: h.tool_type, flute: h.flute, calc_n: h.n, calc_vf: h.vf, vc: h.vc,
      actual_n, actual_vf, rating, comment: comment.value.trim(),
    });
    return true;
  });
  setRate("○");
}

// ════════════════ 実績ビュー ════════════════
const aState = { tool: "全て", material: "全て", rating: "" };
function buildActual() {
  const rr = $("a-rating"); rr.innerHTML = "";
  Store.RATINGS.forEach((r) => {
    const b = mkbtn(r, () => {
      aState.rating = (aState.rating === r) ? "" : r;
      document.querySelectorAll("#a-rating button").forEach((x) => {
        const on = x.textContent === aState.rating;
        x.style.background = on ? RATE_COLOR[x.textContent] : ""; x.style.color = on ? "#fff" : "";
      });
    });
    rr.appendChild(b);
  });
  $("a-tool").addEventListener("change", () => { aState.tool = $("a-tool").value; });
  $("a-mat").addEventListener("change", () => { aState.material = $("a-mat").value; });
  $("a-search").addEventListener("click", aRender);
  $("a-reset").addEventListener("click", () => {
    aState.tool = "全て"; aState.material = "全て"; aState.rating = "";
    document.querySelectorAll("#a-rating button").forEach((x) => { x.style.background = ""; x.style.color = ""; });
    aRender();
  });
  $("a-clear").addEventListener("click", () => {
    if (Store.listActuals().length && confirm("実績を全削除しますか？")) { Store.clearActuals(); aRender(); }
  });
}
function aRefreshFilters() {
  fillSelect($("a-tool"), ["全て", ...Store.actualToolNames()], null);
  fillSelect($("a-mat"), ["全て", ...Store.actualMaterials()], null);
  if (![...$("a-tool").options].some((o) => o.value === aState.tool)) aState.tool = "全て";
  if (![...$("a-mat").options].some((o) => o.value === aState.material)) aState.material = "全て";
  $("a-tool").value = aState.tool; $("a-mat").value = aState.material;
}
function aRender() {
  aRefreshFilters();
  const box = $("a-list"); box.innerHTML = "";
  const rows = Store.listActuals({
    tool_name: aState.tool === "全て" ? "" : aState.tool,
    material: aState.material === "全て" ? "" : aState.material,
    rating: aState.rating,
  });
  if (!rows.length) { box.innerHTML = '<p class="muted">該当する実績がありません</p>'; return; }
  rows.forEach((a) => {
    const fluteStr = a.tool_type !== "ドリル" ? `  ${a.flute}刃` : "";
    const an = a.actual_n != null ? a.actual_n.toLocaleString() : "—";
    const av = a.actual_vf != null ? a.actual_vf.toLocaleString() : "—";
    const badge = el("span", { class: "badge2", text: a.rating });
    badge.style.background = RATE_COLOR[a.rating] || "#555";
    const bot = el("div", { class: "entry-bot" }, badge);
    if (a.comment) bot.appendChild(el("span", { class: "cmt", text: a.comment }));
    bot.appendChild(el("div", { class: "entry-btns" }, mkMini("×", "", () => { Store.deleteActual(a.id); aRender(); })));
    box.appendChild(el("div", { class: "entry" },
      el("div", { class: "entry-title" }, `${a.created_at}  ${a.tool_name}  φ${fmt(a.diameter)}`),
      el("div", { class: "entry-sub" }, `${a.material}  ${a.tool_type}${fluteStr}`),
      el("div", { class: "entry-sub" }, `計算  n: ${a.calc_n.toLocaleString()}   Vf: ${a.calc_vf.toLocaleString()}`),
      el("div", { class: "entry-val" }, `実際  n: ${an}   Vf: ${av}`),
      bot));
  });
}

document.addEventListener("DOMContentLoaded", init);
