/* ============================================================
 * AI 后端代理示例 · Cloudflare Workers（Service Worker 语法）
 * ------------------------------------------------------------
 * 部署：
 *   1) wrangler.toml 里配置 [vars] ALLOW_ORIGIN、LLM_ENDPOINT、LLM_MODEL
 *   2) 用 `wrangler secret put LLM_API_KEY` 写入密钥（ Workers Secrets，
 *      不会进入源码、也不会下发到浏览器）
 *   3) 前端「AI 后端代理」填 https://<your-worker>.workers.dev/api/ai
 *
 * 前端零密钥：本文件只从 env 读 API Key，浏览器请求里不含任何凭据。
 * ============================================================ */
'use strict';

/* 每套构思必须齐全的 17 个正交结构槽位（与 ai-novel-engine.js 的 DIMS 一一对应）。 */
const IDEA_FIELDS = ['origin', 'want', 'hidden', 'antagonist', 'antMotive',
  'conflict', 'relation', 'opening', 'edge', 'causality', 'climax', 'ending',
  'worldRule', 'secret', 'valueAxis', 'flaw', 'arc'];

const SYSTEM = '你是长篇小说总编，只输出严格 JSON。顶层必须含 concept / coreConflict / ' +
  'relations / causality / opening / climax / endingType / turningPoints(4-6 条数组) / ' +
  'cast(含 desire/hiddenGoal/secret/belief/flaw/arc) / chapters。' +
  '还必须含 ideas：3-5 套彼此独立的故事构思，每套都要有下列 17 个字符串字段且不得留空：' +
  IDEA_FIELDS.join(' / ') + '，外加 turns(4-6 条有序转折数组)。' +
  '每套的核心冲突、人物动机、事件因果、转折与结局都必须不同，不是换名字或换场景。' +
  '每次调用都重新设计故事本身，禁止复用身世、反派、关系、开篇、金手指、转折与结局；原创中文。';

function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': origin || '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store', 'Vary': 'Origin'
    }
  });
}

addEventListener('fetch', event => {
  event.respondWith(handle(event.request));
});

async function handle(request) {
  const origin = ALLOW_ORIGIN || '*';
  if (request.method === 'OPTIONS') return json({}, 204, origin);
  const url = new URL(request.url);
  if (url.pathname !== '/api/ai' || request.method !== 'POST') return json({ ok: false, error: 'not found' }, 404, origin);

  let task;
  try { task = await request.json(); } catch (e) { return json({ ok: false, error: 'JSON 不合法' }, 400, origin); }
  if (task.stage === 'ping') return json({ ok: true, data: { model: LLM_MODEL, llm: !!LLM_API_KEY } }, 200, origin);
  if (!LLM_API_KEY || !LLM_ENDPOINT) return json({ ok: false, error: 'Worker 未设置 LLM_API_KEY' }, 200, origin);

  try {
    const upstream = await fetch(LLM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + LLM_API_KEY },
      body: JSON.stringify({
        model: LLM_MODEL || 'your-model', temperature: 1.05, top_p: 0.95,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: JSON.stringify({
            任务: '重新构思一部长篇小说，产出结构化故事圣经',
            题材: task.cfg && task.cfg.genre, 主题: task.cfg && task.cfg.theme,
            书名: task.cfg && task.cfg.title, 目标字数: task.cfg && task.cfg.targetWords,
            请勿复用: (task.cfg && task.cfg.avoid) || []
          }) }
        ]
      })
    });
    if (!upstream.ok) throw new Error('上游返回 ' + upstream.status);
    const j = await upstream.json();
    let txt = j.choices[0].message.content.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const data = JSON.parse(txt);
    ['concept', 'coreConflict', 'relations', 'causality', 'endingType', 'turningPoints'].forEach(k => {
      if (!data[k]) throw new Error('缺少字段 ' + k);
    });
    if (Array.isArray(data.ideas)) {
      data.ideas = data.ideas.slice(0, 5).filter(it => {
        if (!it || typeof it !== 'object') return false;
        if (IDEA_FIELDS.some(k => typeof it[k] !== 'string' || !it[k].trim())) return false;
        return Array.isArray(it.turns) && it.turns.length >= 3;
      });
      if (data.ideas.length < 3) delete data.ideas;
    }
    return json({ ok: true, data: data }, 200, origin);
  } catch (e) {
    return json({ ok: false, error: String(e.message || e) }, 200, origin);
  }
}
