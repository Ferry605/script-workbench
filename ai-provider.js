/* ============================================================
 * AI 后端代理 / 大模型构思包适配器 · ai-provider.js
 * ------------------------------------------------------------
 * 三种通道，按优先级自动选择，全程零密钥：
 *  1) 自定义后端代理：在页面「AI 后端代理」里填地址并启用。
 *     前端只把「阶段 + 结构化任务」POST 到你自己的服务端，
 *     真正的模型密钥只存在于后端环境变量（见 server/ 示例）。
 *  2) 大模型构思包（默认，开箱即用）：加载仓库里的 ai-packs.json。
 *     该文件由 WorkBuddy 大模型亲自撰写的多套长篇结构构思组成，
 *     起笔时按题材抽取 3–5 套交给 ai-novel-engine.js 评估选优。
 *     不需要开通任何服务、不需要 Key、不向第三方发任何请求。
 *  3) 本地结构化 AI 引擎：以上都不可用时自动回退，创作照常进行。
 *
 * 后端接口约定（通道 1，例如 https://your-proxy.example.com/api/ai）：
 *   POST JSON: { stage: "pipeline"|"conceive"|"evaluate"|"bible"|..., cfg: {...}, payload: {...} }
 *   RESP JSON: { ok: true, data: { concept, coreConflict, relations, causality,
 *                                  endingType, opening, climax, turningPoints: [...], ideas: [...] } }
 * ============================================================ */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AIProvider = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var CFG_KEY = 'sw-ai-provider';
  var CACHE_KEY = 'sw-ai-provider-cache';
  var USED_KEY = 'sw-ai-packs-used';
  var CURSOR_KEY = 'sw-ai-idea-cursor';
  var PACK_URL = './ai-packs.json';
  var KEY_SLOTS = ['origin', 'want', 'hidden', 'antagonist', 'antMotive',
    'conflict', 'relation', 'opening', 'edge', 'causality', 'climax',
    'ending', 'worldRule', 'secret', 'valueAxis', 'flaw', 'arc'];

  function readCfg() {
    try {
      var s = root.localStorage && root.localStorage.getItem(CFG_KEY);
      var o = s ? JSON.parse(s) : null;
      return o && typeof o === 'object' ? o : { endpoint: '', timeout: 60000, enabled: false };
    } catch (e) { return { endpoint: '', timeout: 60000, enabled: false }; }
  }
  function writeCfg(c) {
    try { if (root.localStorage) root.localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { }
    return c;
  }
  function configure(opts) {
    opts = opts || {};
    var c = readCfg();
    if (typeof opts.endpoint === 'string') c.endpoint = opts.endpoint.trim();
    if (opts.timeout) c.timeout = Math.max(5000, Math.min(300000, +opts.timeout || 60000));
    if (typeof opts.enabled === 'boolean') c.enabled = opts.enabled;
    // 显式禁止在前端保存任何密钥材料
    ['apiKey', 'key', 'token', 'secret', 'authorization'].forEach(function (k) { delete c[k]; });
    return writeCfg(c);
  }
  function config() {
    var c = readCfg();
    return { endpoint: c.endpoint || '', timeout: c.timeout || 60000, enabled: !!c.enabled,
      mode: mode(), packs: hasPacks() ? packs.packs.length : 0, packError: lastError };
  }
  function hasProxy() { var c = readCfg(); return !!(c.enabled && c.endpoint); }
  function mode() { return hasProxy() ? 'proxy' : (hasPacks() ? 'pack' : 'local'); }
  /** 是否存在「可参与构思的模型通道」：AI 引擎用它决定是否采用缓存结果 */
  function isConfigured() { return hasProxy() || hasPacks(); }
  function clear() {
    try {
      if (root.localStorage) {
        root.localStorage.removeItem(CFG_KEY);
        root.localStorage.removeItem(CACHE_KEY);
        root.localStorage.removeItem(USED_KEY);
        root.localStorage.removeItem(CURSOR_KEY);
      }
    } catch (e) { }
    cache = {}; packs = null; packsPromise = null; lastError = '';
  }

  var cache = {};
  function take(stage) { return cache[stage] || null; }
  function put(stage, data) { cache[stage] = { ok: true, data: data }; return cache[stage]; }

  /* ---------------- 通道 1：自定义后端代理 ---------------- */
  function post(payload, timeout) {
    var c = readCfg();
    if (!c.endpoint) return Promise.reject(new Error('未配置后端代理'));
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeout || c.timeout) : null;
    return fetch(c.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',          // 不携带任何站点凭据给第三方代理
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error('代理返回 ' + res.status);
      return res.json();
    }).then(function (j) {
      if (!j || j.ok !== true || !j.data || typeof j.data !== 'object') throw new Error('代理返回格式不合规');
      return j;
    });
  }

  function cacheResult(j) {
    if (j.data && typeof j.data === 'object') {
      put('pipeline', j.data);
      put('bible', j.data);   // 供 AI 引擎圣经阶段读取
      Object.keys(j.data).forEach(function (k) { if (!cache[k]) put(k, j.data[k]); });
    }
    return j;
  }

  function proxyPipeline(task) {
    return post({ stage: 'pipeline', cfg: (task && task.cfg) || {}, payload: (task && task.payload) || {},
      stages: (task && task.stages) || ['conceive', 'evaluate', 'bible', 'volumes', 'scenes'] })
      .then(cacheResult);
  }

  /* ---------------- 通道 2：大模型构思包 ---------------- */
  var packs = null, packsPromise = null, lastError = '';

  function hasPacks() { return !!(packs && Array.isArray(packs.packs) && packs.packs.length); }

  function ensurePacks() {
    if (hasPacks()) return Promise.resolve(true);
    if (packsPromise) return packsPromise;
    if (typeof fetch !== 'function') {
      lastError = '当前环境无法读取构思包';
      return Promise.resolve(false);
    }
    packsPromise = fetch(PACK_URL, { credentials: 'omit', cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('构思包返回 ' + res.status);
        return res.json();
      })
      .then(function (j) {
        if (!j || !Array.isArray(j.packs) || !j.packs.length) throw new Error('构思包为空');
        packs = j;
        lastError = '';
        return true;
      })
      .catch(function (e) {
        lastError = '大模型构思包未就绪（' + ((e && e.message) || e) + '）';
        packs = null; packsPromise = null;
        return false;
      });
    return packsPromise;
  }

  function readUsed() {
    try {
      var s = root.localStorage && root.localStorage.getItem(USED_KEY);
      var a = s ? JSON.parse(s) : [];
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function writeUsed(a) {
    try { if (root.localStorage) root.localStorage.setItem(USED_KEY, JSON.stringify(a.slice(-8))); } catch (e) { }
  }
  /** 构思轮转游标：每次起笔给出一个不重叠的候选窗口，避免评估总收敛到同一套 */
  function readCursor() {
    try {
      var n = root.localStorage && root.localStorage.getItem(CURSOR_KEY);
      return Math.max(0, parseInt(n, 10) || 0);
    } catch (e) { return 0; }
  }
  function writeCursor(n) {
    try { if (root.localStorage) root.localStorage.setItem(CURSOR_KEY, String(n)); } catch (e) { }
  }
  function rand(n) { return Math.floor(Math.random() * (n || 1)); }
  function shuffle(a) {
    var b = a.slice();
    for (var i = b.length - 1; i > 0; i--) { var j = rand(i + 1); var t = b[i]; b[i] = b[j]; b[j] = t; }
    return b;
  }
  function overlap(a, b) {
    var n = 0;
    KEY_SLOTS.forEach(function (k) { if (a[k] && a[k] === b[k]) n++; });
    return n;
  }
  function validIdea(it) {
    if (!it || typeof it !== 'object') return false;
    if (KEY_SLOTS.some(function (k) { return typeof it[k] !== 'string' || !it[k].trim(); })) return false;
    return Array.isArray(it.turns) && it.turns.length >= 3;
  }
  /** 在同一构思包的维度素材里重组出全新结构：每个槽位都来自大模型亲写的文案，
   *  转折整段取自其中一套，保证因果连贯，同时让每次起笔都有没用过的骨架。 */
  function compose(src) {
    var it = {};
    KEY_SLOTS.forEach(function (k) {
      var pool = src.map(function (x) { return x[k]; }).filter(Boolean);
      it[k] = pool[rand(pool.length)] || '';
    });
    var base = src[rand(src.length)];
    it.turns = (base && Array.isArray(base.turns)) ? base.turns.slice(0, 8) : [];
    return it;
  }
  function validPack(p) { return p && Array.isArray(p.ideas) && p.ideas.some(validIdea); }
  /** 主包候选：严格贴合用户所选题材，保证故事基调不跑偏 */
  function primary(cfg) {
    var g = (cfg && cfg.genre) || '';
    var all = packs.packs.filter(validPack);
    if (!g || g === '默认') return all;
    var hit = all.filter(function (p) { return (p.genres || []).indexOf(g) >= 0; });
    return hit.length ? hit : all;
  }
  /** 构思候选池：主题材 + 通用包 + 其余题材，顺序稳定以便游标轮转 */
  function matched(cfg) {
    var all = packs.packs.filter(validPack);
    var hit = primary(cfg);
    var rest = all.filter(function (p) { return hit.indexOf(p) < 0; });
    var generic = rest.filter(function (p) { return (p.genres || []).indexOf('默认') >= 0; });
    var others = rest.filter(function (p) { return generic.indexOf(p) < 0; });
    return hit.concat(generic, others);
  }

  /** 按题材挑 1 个主包取顶层故事圣经，再抽取 3–5 套彼此独立、且近期没交付过的大模型构思 */
  function pickPack(cfg) {
    var pool = matched(cfg);
    var mains = primary(cfg);
    var used = readUsed();
    var fresh = mains.filter(function (p) { return used.indexOf(p.id) < 0; });
    var main = shuffle(fresh.length ? fresh : mains)[0] || mains[0];
    writeUsed(used.concat([main.id]));
    var cap = Math.max(3, Math.min(5, (cfg && cfg.ideaCount) || 4));

    // 稳定有序的候选列表：主题材打头，其次通用包与其它题材
    var cand = [];
    mains.forEach(function (p) {
      p.ideas.filter(validIdea).forEach(function (it) { cand.push({ it: it, main: true }); });
    });
    pool.filter(function (p) { return mains.indexOf(p) < 0; }).forEach(function (p) {
      p.ideas.filter(validIdea).forEach(function (it) { cand.push({ it: it, main: false }); });
    });
    // 滑动窗口：每次前进 cap，保证相邻两次起笔的候选基本不重叠
    var start = readCursor() % Math.max(1, cand.length);
    var win = [];
    for (var i = 0; i < cand.length && win.length < cap * 2; i++) {
      win.push(cand[(start + i) % cand.length]);
    }
    writeCursor(start + cap);

    var ideas = [], seen = [];
    function add(c) {
      if (!validIdea(c.it) || ideas.length >= cap) return;
      if (seen.some(function (p) { return overlap(p, c.it) >= 8; })) return;
      seen.push(c.it); ideas.push(c.it);
    }
    // 至少保留一套主包原版构思，故事基调不跑偏；再取一套轮转到的原版
    var mainPick = win.filter(function (c) { return c.main; })[0];
    if (mainPick) add(mainPick);
    win.forEach(function (c) { if (ideas.length < 2) add(c); });
    // 其余候选由同一世界观的模型素材重组，避免有限母版反复收敛到同一骨架
    var tries = 0;
    while (ideas.length < cap && tries < 60) {
      add({ it: compose(main.ideas.filter(validIdea)), main: false });
      tries++;
    }
    if (ideas.length < 3) cand.forEach(add);

    var data = {};
    Object.keys(main).forEach(function (k) {
      if (k !== 'ideas' && k !== 'packs' && k !== 'genres' && k !== 'id' && k !== 'label') data[k] = main[k];
    });
    data.ideas = ideas;
    data.packId = main.id;
    data.packLabel = main.label;
    data.source = 'model-pack';
    return data;
  }

  function packPipeline(task) {
    return ensurePacks().then(function (ok) {
      if (!ok) throw new Error(lastError || '大模型构思包未就绪');
      var data = pickPack((task && task.cfg) || {});
      if (!data.ideas || data.ideas.length < 3) throw new Error('构思包可用方案不足');
      return cacheResult({ ok: true, data: data });
    });
  }

  /* ---------------- 对外 API（保持原有签名不变） ---------------- */
  /** 完整流水线：优先自定义代理，其次大模型构思包；都不可用才回退本地引擎 */
  function runPipeline(task) {
    if (hasProxy()) return proxyPipeline(task);
    return packPipeline(task);
  }
  /** 单阶段调用（逐章生成时可选用） */
  function complete(stage, payload) {
    if (hasProxy()) return post({ stage: stage, payload: payload || {} }).then(function (j) { put(stage, j.data); return j; });
    return ensurePacks().then(function (ok) {
      if (!ok) throw new Error(lastError || '大模型构思包未就绪');
      var hit = take(stage) || take('pipeline');
      if (!hit) throw new Error('该阶段暂无模型结果');
      return hit;
    });
  }
  /** 探测模型通道健康状态，不消耗任何模型额度 */
  function probe() {
    if (hasProxy()) {
      return post({ stage: 'ping', payload: {} }).then(function () { return { ok: true, mode: 'proxy' }; })
        .catch(function (e) { return { ok: false, mode: 'proxy', reason: e.message }; });
    }
    return ensurePacks().then(function (ok) {
      return ok
        ? { ok: true, mode: 'pack', packs: packs.packs.length,
            detail: '大模型构思包 ' + packs.packs.length + ' 组，起笔时按题材抽取 3–5 套参与评估选优' }
        : { ok: false, mode: 'local', reason: lastError || '构思包未就绪，使用本机结构化 AI 引擎' };
    });
  }

  return {
    version: '2.0.0',
    configure: configure, config: config, clear: clear,
    isConfigured: isConfigured, mode: mode, hasProxy: hasProxy,
    take: take, put: put, ensurePacks: ensurePacks, hasPacks: hasPacks,
    runPipeline: runPipeline, complete: complete, probe: probe,
    note: '前端零密钥：优先自定义后端代理，默认加载由大模型撰写的 ai-packs.json 构思包；两者都不可用时自动回退本机结构化 AI 引擎。'
  };
});
