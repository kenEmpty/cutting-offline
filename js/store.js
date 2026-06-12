"use strict";
/* オフライン用データ層：スマホの localStorage に保存。初回は data/seed.json から読み込む。
   サーバー不要・ネット不要で計算と工具登録ができる。 */
const Store = (function () {
  const KEY = "cutting_db_v1";
  const SEED_URL = "./data/seed.json";

  const TOOL_TYPES = ["エンドミル", "ドリル", "フェイスミル"];
  const ENDMILL_PROCESSES = ["溝加工", "肩加工"];
  const MATERIALS = ["SS400", "S45C", "合金鋼", "鋳物", "アルミ", "難削材"];
  const ENDMILL_FLUTES = [1, 2, 3, 4, 5, 6];
  const FACEMILL_FLUTES = [2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16];
  const FEED_LABELS = { Vf: "Vf (mm/min)", fz: "fz (mm/刃)", f: "f (mm/rev)" };
  const FEED_METHODS = ["Vf", "fz", "f"];
  const RATINGS = ["◎", "○", "△", "×"];
  const RATING_SCORE = { "◎": 5, "○": 4, "△": 3, "×": 1, "良い": 4, "普通": 3, "悪い": 1 };
  const ratingScore = (r) => RATING_SCORE[r] || 0;

  let DB = { tools: [], sizes: [], materials: [] };

  async function init() {
    const raw = localStorage.getItem(KEY);
    if (raw) { DB = JSON.parse(raw); }
    else {
      try { DB = await (await fetch(SEED_URL, { cache: "no-store" })).json(); }
      catch (e) { DB = {}; }
    }
    DB.tools = DB.tools || []; DB.sizes = DB.sizes || []; DB.materials = DB.materials || [];
    DB.history = DB.history || []; DB.actuals = DB.actuals || [];   // 履歴・実績
    // 旧評価(良い/普通/悪い)を新表記(◎○△×)へ移行
    DB.actuals.forEach((a) => {
      if (a.rating === "良い") a.rating = "○";
      else if (a.rating === "普通") a.rating = "△";
      else if (a.rating === "悪い") a.rating = "×";
    });
    save();
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(DB)); }
  function resetToSeed() { localStorage.removeItem(KEY); return init(); }
  function nextId(arr) { return arr.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1; }
  function nowStr() {
    const d = new Date(), p = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  // ── 参照 ──
  function listTools(type, q) {
    let t = DB.tools.slice();
    if (type) t = t.filter((x) => x.tool_type === type);
    if (q) { const ql = q.toLowerCase(); t = t.filter((x) => x.name.toLowerCase().includes(ql)); }
    return t;
  }
  function getTool(id) {
    const tool = DB.tools.find((t) => t.id === id);
    if (!tool) return null;
    const sizes = DB.sizes.filter((s) => s.tool_id === id)
      .sort((a, b) => a.diameter - b.diameter || (a.process > b.process ? 1 : -1));
    const material_vc = {};
    DB.materials.filter((m) => m.tool_id === id).forEach((m) => { material_vc[m.material] = m.vc; });
    return { tool, sizes, material_vc };
  }

  // ── 工具 ──
  function addTool(name, tool_type) {
    if (DB.tools.some((t) => t.name === name)) throw new Error("その工具名はすでに登録されています");
    const id = nextId(DB.tools);
    DB.tools.push({ id, name, tool_type });
    save(); return id;
  }
  function updateTool(id, name, tool_type) {
    if (DB.tools.some((t) => t.name === name && t.id !== id))
      throw new Error("その工具名はすでに登録されています");
    const t = DB.tools.find((x) => x.id === id); if (!t) return;
    const oldType = t.tool_type;
    t.name = name; t.tool_type = tool_type;
    if (oldType !== tool_type) normalizeSizes(id, tool_type);
    save();
  }
  function deleteTool(id) {
    DB.tools = DB.tools.filter((t) => t.id !== id);
    DB.sizes = DB.sizes.filter((s) => s.tool_id !== id);
    DB.materials = DB.materials.filter((m) => m.tool_id !== id);
    save();
  }

  // ── 径 ──
  function addSize(tool_id, diameter, vc, fz, process, feed_method) {
    if (DB.sizes.some((s) => s.tool_id === tool_id && s.diameter === diameter && s.process === process))
      throw new Error("その径はすでに登録されています");
    DB.sizes.push({ id: nextId(DB.sizes), tool_id, diameter, process, vc, fz, feed_method });
    save();
  }
  function updateSize(id, diameter, vc, fz, feed_method) {
    const s = DB.sizes.find((x) => x.id === id); if (!s) return;
    if (DB.sizes.some((o) => o.id !== id && o.tool_id === s.tool_id
        && o.diameter === diameter && o.process === s.process))
      throw new Error("その径はすでに登録されています");
    s.diameter = diameter; s.vc = vc; s.fz = fz; s.feed_method = feed_method;
    save();
  }
  function deleteSize(id) { DB.sizes = DB.sizes.filter((s) => s.id !== id); save(); }

  function normalizeSizes(tool_id, newType) {
    const procs = newType === "エンドミル" ? ENDMILL_PROCESSES : [""];
    const byDiam = {};
    DB.sizes.filter((s) => s.tool_id === tool_id).forEach((s) => {
      if (!byDiam[s.diameter]) byDiam[s.diameter] = { procs: new Set(), vc: s.vc, fz: s.fz, fm: s.feed_method };
      byDiam[s.diameter].procs.add(s.process);
    });
    const want = [...procs].sort().join("|");
    Object.entries(byDiam).forEach(([d, info]) => {
      const dn = Number(d);
      if ([...info.procs].sort().join("|") === want) return;
      DB.sizes = DB.sizes.filter((s) => !(s.tool_id === tool_id && s.diameter === dn));
      procs.forEach((p) => DB.sizes.push({
        id: nextId(DB.sizes), tool_id, diameter: dn, process: p,
        vc: info.vc, fz: info.fz, feed_method: info.fm,
      }));
    });
  }

  // ── 材料別Vc ──
  function setMaterialVc(tool_id, material, vc) {
    DB.materials = DB.materials.filter((m) => !(m.tool_id === tool_id && m.material === material));
    if (vc != null) DB.materials.push({ tool_id, material, vc });
    save();
  }

  // ── 履歴 ──
  function addHistory(h) {
    const id = nextId(DB.history);
    DB.history.unshift(Object.assign({ id, created_at: nowStr() }, h));
    if (DB.history.length > 300) DB.history.length = 300;
    save(); return id;
  }
  function listHistory() { return DB.history.slice(); }   // 新しい順（unshift済み）
  function getHistory(id) { return DB.history.find((h) => h.id === id) || null; }
  function deleteHistory(id) { DB.history = DB.history.filter((h) => h.id !== id); save(); }
  function clearHistory() { DB.history = []; save(); }

  // ── 加工実績 ──
  function addActual(a) {
    const id = nextId(DB.actuals);
    DB.actuals.unshift(Object.assign({ id, created_at: nowStr() }, a));
    save(); return id;
  }
  function listActuals(f) {
    f = f || {};
    return DB.actuals.filter((a) =>
      (!f.tool_name || a.tool_name === f.tool_name) &&
      (!f.material || a.material === f.material) &&
      (!f.rating || a.rating === f.rating));
  }
  function deleteActual(id) { DB.actuals = DB.actuals.filter((a) => a.id !== id); save(); }
  function clearActuals() { DB.actuals = []; save(); }
  // 同じ工具名・材料の実績を「実際の回転数・送り」ごとに集計し、評価平均の高い順に返す。
  // 実際値が記録された実績のみ対象（計算通りに加工したとは限らないため）。
  function recommend(tool_name, material, limit) {
    limit = limit || 3;
    const groups = {};
    DB.actuals.filter((a) => a.tool_name === tool_name && a.material === material
        && a.actual_n != null && a.actual_vf != null).forEach((a) => {
      const key = a.actual_n + "|" + a.actual_vf;
      (groups[key] = groups[key] || { n: a.actual_n, vf: a.actual_vf, scores: [] }).scores.push(ratingScore(a.rating));
    });
    const recs = Object.values(groups).map((g) => ({
      n: g.n, vf: g.vf, count: g.scores.length,
      avg: g.scores.reduce((x, y) => x + y, 0) / g.scores.length,
    }));
    recs.sort((a, b) => b.avg - a.avg || b.count - a.count);
    return recs.slice(0, limit);
  }
  function actualToolNames() { return [...new Set(DB.actuals.map((a) => a.tool_name))].sort(); }
  function actualMaterials() { return [...new Set(DB.actuals.map((a) => a.material))].sort(); }

  // ── 計算（desktop / Flask版と同一式） ──
  function feedToVf(value, n, flute, fm) {
    if (fm === "Vf") return value;
    if (fm === "f") return n * value;
    return n * flute * value; // fz
  }
  function calc(size_id, material, flute) {
    const s = DB.sizes.find((x) => x.id === size_id);
    if (!s) return { ok: false, error: "径が見つかりません" };
    const mat = DB.materials.find((m) => m.tool_id === s.tool_id && m.material === material);
    const matVc = mat ? mat.vc : null;
    const vc = (matVc != null) ? matVc : s.vc;
    if (vc == null) return { ok: false, error: "Vc が未登録です（材料別Vc か 径のVc を登録してください）" };
    const n = (vc * 1000) / (Math.PI * s.diameter);
    const vf = feedToVf(s.fz, n, flute, s.feed_method);
    return { ok: true, n: Math.round(n), vf: Math.round(vf), vc, vc_source: matVc != null ? "material" : "size" };
  }

  return {
    init, save, resetToSeed,
    TOOL_TYPES, ENDMILL_PROCESSES, MATERIALS, ENDMILL_FLUTES, FACEMILL_FLUTES,
    FEED_LABELS, FEED_METHODS, RATINGS, recommend,
    listTools, getTool, addTool, updateTool, deleteTool,
    addSize, updateSize, deleteSize, setMaterialVc, calc,
    addHistory, listHistory, getHistory, deleteHistory, clearHistory,
    addActual, listActuals, deleteActual, clearActuals, actualToolNames, actualMaterials,
  };
})();
