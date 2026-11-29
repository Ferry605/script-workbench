/* ============================================================
 * AI 后端代理适配器 · ai-provider.js
 * ------------------------------------------------------------
 * 安全原则（对应需求第七条）：
 *  - 本文件运行在浏览器，永远不读取、不保存、不发送任何 API Key。
 *  - 前端只把「阶段 + 结构化任务」POST 到你自己部署的后端代理地址。
 *  - 真正的模型密钥只存在于后端环境变量（见 server/ 下的示例）。
 *  - 代理不可达 / 返回不合规时自动回退本地结构化 AI 引擎，
 *    纯静态 GitHub Pages 上不配置也能正常创作。
 *
 * 后端接口约定（单一 endpoint，例如 https://your-proxy.example.com/api/ai）：
 *   POST JSON: { stage: "pipeline"|"conceive"|"evaluate"|"bible"|..., cfg: {...}, payload: {...} }
 *   RESP JSON: { ok: true, data: { concept, coreConflict, relations, causality,
 *                                  endingType, opening, climax, turningPoints: [...], chapters: [...] } }
 * 后端负责：校验来源、限流、注入 system prompt、调用大模型、把结果约束成
 *           上面的结构化 JSON，再返回。密钥全程不出服务端。
 * ============================================================ */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AIProvider = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var CFG_KEY = 'sw-ai-provider';
  var CACHE_KEY = 'sw-ai-provider-cache';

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
  function config() { return readCfg(); }
  function isConfigured() { var c = readCfg(); return !!(c.enabled && c.endpoint); }
  function clear() {
    try { if (root.localStorage) { root.localStorage.removeItem(CFG_KEY); root.localStorage.removeItem(CACHE_KEY); } } catch (e) { }
    cache = {};
  }

  var cache = {};
  function take(stage) { return cache[stage] || null; }
  function put(stage, data) { cache[stage] = { ok: true, data: data }; return cache[stage]; }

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

  /** 完整流水线：把创意构思 / 评估 / 故事圣经 / 分卷大纲 / 场景规划交给后端 */
  function runPipeline(task) {
    return post({ stage: 'pipeline', cfg: (task && task.cfg) || {}, payload: (task && task.payload) || {},
      stages: (task && task.stages) || ['conceive', 'evaluate', 'bible', 'volumes', 'scenes'] })
      .then(function (j) {
        if (j.data && typeof j.data === 'object') {
          put('pipeline', j.data);
          put('bible', j.data);   // 供 AI 引擎圣经阶段读取
          Object.keys(j.data).forEach(function (k) { if (!cache[k]) put(k, j.data[k]); });
        }
        return j;
      });
  }
  /** 单阶段调用（逐章生成时可选用） */
  function complete(stage, payload) {
    return post({ stage: stage, payload: payload || {} }).then(function (j) { put(stage, j.data); return j; });
  }
  /** 探测代理健康状态，不消耗模型额度 */
  function probe() {
    if (!isConfigured()) return Promise.resolve({ ok: false, reason: '未配置后端代理，使用本地结构化 AI 引擎' });
    return post({ stage: 'ping', payload: {} }).then(function () { return { ok: true }; })
      .catch(function (e) { return { ok: false, reason: e.message }; });
  }

  return {
    version: '1.0.0',
    configure: configure, config: config, clear: clear,
    isConfigured: isConfigured, take: take, put: put,
    runPipeline: runPipeline, complete: complete, probe: probe,
    note: '前端零密钥：API Key 只放在后端环境变量；未配置代理时自动使用本地结构化 AI 引擎。'
  };
});
