/* ============================================================
 * AI 后端代理示例 · Node 原生 http，零第三方依赖
 * ------------------------------------------------------------
 * 用法（密钥只在服务端环境变量里，前端永远看不到）：
 *   LLM_API_KEY=sk-xxxx  LLM_ENDPOINT=https://api.xxx/v1/chat/completions \
 *   LLM_MODEL=your-model  ALLOW_ORIGIN=https://ferry605.github.io  node ai-proxy.example.js
 *
 * 然后把页面「AI 后端代理」填成：http://你的域名:8787/api/ai
 * 生产环境请放在 HTTPS 反向代理后面，并配置来源白名单与限流。
 *
 * 本文件只是可运行的参考实现：真实上线时请自行加固鉴权、日志与配额。
 * ============================================================ */
'use strict';
const http = require('http');

const PORT = process.env.PORT || 8787;
const KEY = process.env.LLM_API_KEY || '';
const MODEL = process.env.LLM_MODEL || 'your-model';
const ENDPOINT = process.env.LLM_ENDPOINT || '';
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || '*';
const MAX_BODY = 64 * 1024;

if (!KEY || !ENDPOINT) {
  console.warn('[warn] 未设置 LLM_API_KEY / LLM_ENDPOINT，pipeline 会返回 ok:false，前端自动回退本地引擎。');
}

/* 每套构思必须齐全的 17 个正交结构槽位（与 ai-novel-engine.js 的 DIMS 一一对应）。
 * 前端 llmIdeas() 会逐字段校验，缺一个就整批丢弃并回退本机引擎。 */
const IDEA_FIELDS = ['origin', 'want', 'hidden', 'antagonist', 'antMotive',
  'conflict', 'relation', 'opening', 'edge', 'causality', 'climax', 'ending',
  'worldRule', 'secret', 'valueAxis', 'flaw', 'arc'];

const SYSTEM = `你是长篇小说总编。只输出严格 JSON，不要解释、不要 Markdown 代码块。

顶层必须含（供创作档案展示）：
concept(一句话核心概念)、coreConflict(核心冲突)、relations(人物关系骨架)、
causality(事件因果链模式)、opening(开篇事件)、climax(高潮事件)、endingType(结局类型)、
turningPoints(4-6 条互不相同的剧情转折，数组)、
cast(3-6 个人物，每个含 name/role/desire/hiddenGoal/secret/belief/flaw/arc)、
chapters(前 3 章各自的一句话事件)。

还必须含 ideas：3-5 套彼此独立的故事构思组成的数组。每套都要有下面 17 个字符串字段，
且每套的核心冲突、人物动机、事件因果、剧情转折、结局都必须不同（不是换名字或换场景）：
${IDEA_FIELDS.join('、')}，
外加 turns(4-6 条有序转折的数组)。字段名必须与这里完全一致，值用原创中文，不得留空。

要求：每次调用都重新设计故事本身，禁止复用同一身世、反派、关系、开篇、金手指、转折与结局；
人物的选择要能改变后续事件；ideas 之间也要互相拉开结构距离。`;

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOW_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store');
}
function send(res, code, obj) {
  cors(res); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const buckets = new Map();
function limited(ip) {
  const now = Date.now(), w = 60000, cap = 20;
  let a = (buckets.get(ip) || []).filter(t => now - t < w);
  if (a.length >= cap) { buckets.set(ip, a); return true; }
  a.push(now); buckets.set(ip, a); return false;
}

async function callLLM(cfg) {
  const body = {
    model: MODEL,
    temperature: 1.05,          // 结构层高发散，避免同条件收敛到同一故事
    top_p: 0.95,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: JSON.stringify({
        任务: '重新构思一部长篇小说，产出结构化故事圣经',
        题材: cfg.genre, 主题: cfg.theme, 书名: cfg.title,
        目标字数: cfg.targetWords, 卷数: cfg.volumes,
        请勿复用: cfg.avoid || [],
        要求: '与既有作品的故事骨架拉开距离，重新设计冲突、因果、转折与结局'
      }) }
    ],
    response_format: { type: 'json_object' }
  };
  const r = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + KEY },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error('上游模型返回 ' + r.status);
  const j = await r.json();
  let txt = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!txt) throw new Error('上游模型无内容');
  txt = String(txt).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const data = JSON.parse(txt);
  // 结构化校验：字段缺失即视为不合规，前端会回退本地引擎
  ['concept', 'coreConflict', 'relations', 'causality', 'endingType', 'turningPoints'].forEach(k => {
    if (!data[k]) throw new Error('模型结果缺少字段 ' + k);
  });
  if (!Array.isArray(data.turningPoints) || data.turningPoints.length < 3) throw new Error('转折不足');
  // ideas 为可选增强：每套必须 17 个槽位齐全 + turns ≥3，否则整批丢弃（前端仍可用顶层圣经）
  if (Array.isArray(data.ideas)) {
    data.ideas = data.ideas.slice(0, 5).filter(function (it) {
      if (!it || typeof it !== 'object') return false;
      if (IDEA_FIELDS.some(function (k) { return typeof it[k] !== 'string' || !it[k].trim(); })) return false;
      return Array.isArray(it.turns) && it.turns.length >= 3;
    });
    if (data.ideas.length < 3) delete data.ideas;
  }
  return data;
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); return res.end(); }
  if (req.url !== '/api/ai' || req.method !== 'POST') return send(res, 404, { ok: false, error: 'not found' });
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '?').split(',')[0];
  if (limited(ip)) return send(res, 429, { ok: false, error: '请求过于频繁' });

  let raw = '';
  req.on('data', c => {
    raw += c;
    if (raw.length > MAX_BODY) { send(res, 413, { ok: false, error: 'payload 过大' }); req.destroy(); }
  });
  req.on('end', async () => {
    let task;
    try { task = JSON.parse(raw || '{}'); } catch (e) { return send(res, 400, { ok: false, error: 'JSON 不合法' }); }
    // ping 不消耗模型额度，仅用于探测代理是否可用
    if (task.stage === 'ping') return send(res, 200, { ok: true, data: { model: MODEL, llm: !!(KEY && ENDPOINT) } });
    if (!KEY || !ENDPOINT) return send(res, 200, { ok: false, error: '服务端未配置模型密钥' });
    try {
      const data = await callLLM(task.cfg || {});
      return send(res, 200, { ok: true, data: data });
    } catch (e) {
      return send(res, 200, { ok: false, error: String(e.message || e) });
    }
  });
});

server.listen(PORT, () => console.log('AI 代理已监听 :' + PORT + '  （密钥仅在服务端环境变量）'));
