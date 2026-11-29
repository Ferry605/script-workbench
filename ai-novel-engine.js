/* ============================================================
 * AI 小说创作引擎 · ai-novel-engine.js
 * ------------------------------------------------------------
 * 独立模块（UMD：浏览器 window.AIEngine / Node require）。
 * 不改动 novel.js 原有生成逻辑，只在外部提供一条新的创作流水线：
 *
 *   创意种子 → 多套构思 → 方案评估 → 故事圣经 → 分卷大纲
 *   → 场景规划 → 逐章动态生成 → 连贯性检查 → 润色交稿
 *
 * 设计要点：
 * 1. 随机性作用于「故事结构」而非名字/句子：17 个正交结构维度
 *    每次重新组合，因此相同提示词、题材、人物、字数也会重新设计故事。
 * 2. 历史作品按「结构语义指纹」去重（冲突/关系/因果/转折/结局的
 *    槽位与序列比对），不是文字重复率；过相似自动换种子重新构思。
 * 3. 人物有独立性格、利益、隐藏目的、秘密、价值观、弱点、成长弧，
 *    且每章的「人物决策」会改写场景目标/阻碍并推进关系与伏笔。
 * 4. 动态剧情状态机在每章前读取：全书设定、人物状态、关系变化、
 *    已发生事件、未解伏笔、当前矛盾、前几章摘要，再决定下一章。
 * 5. 支持分批生成 + 断点续写（checkpoint 落 localStorage）。
 * 6. 可选接入真正的大模型：各阶段优先委托 ai-provider.js 的后端代理
 *    （前端零 API Key）；代理不可用或返回不合规时自动回退本地结构化
 *    构思，保证纯静态 GitHub Pages 上依旧可用。
 * 7. 产出的 project 与 Novel.generate() 完全同形状，TXT / Markdown /
 *    大纲 MD / JSON / PDF 导出无需任何改动。
 * ============================================================ */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AIEngine = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  /* ---------------- 基础随机工具（自持，不依赖 novel.js） ---------------- */
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function pick(a, r) { return a[Math.floor((r || Math.random)() * a.length)]; }
  function pickN(a, n, r) {
    r = r || Math.random; var c = a.slice(), o = [];
    while (o.length < n && c.length) o.push(c.splice(Math.floor(r() * c.length), 1)[0]);
    return o;
  }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }

  /* ---------------- 结构维度池 ----------------
   * 每个维度都是「故事骨架」的一部分，彼此正交。
   * 相同条件重新起笔时，重新组合的是这些槽位，不是名字和句子。 */
  var DIMS = {
    origin: [ // 主角身世
      '被家族除名的旁支子弟', '替别人活下来的无名者', '从边地逃荒入城的少年',
      '曾为权贵代笔的幕僚', '守着一座废驿的旧吏之子', '被记错名字的幸存者',
      '手艺行会里最后一名学徒', '从敌营换回来的俘虏', '替父还债的账房先生',
      '被师父藏了十年的关门弟子', '自愿抹去籍贯的巡夜人', '在义庄长大的拾骨人',
      '替姐姐顶下婚约的妹妹', '从册子上被划掉的一任掌事'
    ],
    want: [ // 主角显性目标
      '找回一份被烧掉的契据', '把一个人活着送出城', '查清当年那场火的起因',
      '替死者把名字写回碑上', '守住一间快要塌的铺子', '攒够钱赎回被押的田',
      '让一桩旧案重新开审', '把断掉的商路重新走通', '护住一个不该存在的孩子',
      '拿到进内城的通关文书', '兑现一句没人相信的承诺', '把借出去的刀要回来',
      '学会一门早已失传的手艺', '在入冬前修好那座桥'
    ],
    hidden: [ // 主角隐藏目的
      '其实想确认自己是否被抛弃', '想让某人亲口否认当年的事', '在找一个人，却怕真找到',
      '想把证据留给自己而不是交出去', '想借这趟差事永远离开', '想替别人顶下罪名',
      '想知道母亲为什么没回头', '想让那封信永远寄不到', '想证明自己不该活下来',
      '想把旧账算到自己头上', '想被当成普通人，而不是某个人的儿子', '想拖到对方先开口'
    ],
    antagonist: [ // 反派身份
      '与主角同一师门的师兄', '掌管户籍的文吏', '主角曾救过的人',
      '把主角养大的族叔', '名义上的债主', '替朝廷收账的行商',
      '与主角共过一次生死旧友', '主角的继母', '辖区里最受敬重的里正',
      '一直在替主角遮掩的书记', '主角以为早已死去的兄长', '城外寺里的知客僧',
      '替双方传话的中人', '主角自己当年的另一个身份'
    ],
    antMotive: [
      '怕一桩旧事被翻出来', '必须保住自己一手建起的秩序', '想替另一个人挡灾',
      '认定主角知道得太多了', '需要主角活着，但不能自由', '想用主角换回自己的儿子',
      '守着一个不能写下来的约定', '嫉妒主角被选中的那一次', '要抹掉自己曾经的证词',
      '被更大的势力拿捏住把柄', '想把错事办成对的事', '怕主角重走自己走过的路'
    ],
    conflict: [ // 核心冲突
      '真相与秩序之争', '报恩与揭发之争', '守城与救人只能选一个',
      '旧誓与新命之争', '血缘与养育之恩之争', '公开与缄默之争',
      '个人清白与众人安稳之争', '归还与占有之争', '复仇与宽恕之争',
      '记忆与证词之争', '身份与本事之争', '救一人与救一城之争',
      '兑现承诺与保住秘密之争', '继续查下去与及时收手之争',
      '承认失败与维持体面之争', '替人做主与让人自己选之争'
    ],
    relation: [ // 人物关系骨架
      '师徒反目后仍互相托底', '债主与欠债人被迫同行', '名义兄妹实为仇家遗孤',
      '旧友各为其主', '救命恩人成了最大阻碍', '父子互不知情',
      '主仆调换过一次身份', '同案两名幸存者互相试探', '媒人与被替嫁者',
      '上下级之间隔着一份假供状', '搭档中有一人早被收买', '邻里世代互助却各藏一封信',
      '医者与不肯说出病因的病人', '送信人与收信人从未见面'
    ],
    opening: [ // 开篇事件
      '一场没人认领的丧事', '一份写错年份的文书送到门口', '桥在汛前塌了半边',
      '有人在雪地里还回一把旧刀', '城里忽然开始核对十年前的户籍',
      '一封寄给死者的信被退回', '铺子的账上多出一笔没人认的支出',
      '夜里有人把灯笼全换成白的', '旧宅被拆，墙里掉出一只匣子',
      '巡夜时听见本该空着的屋里有脚步', '有人当街叫出主角原来的名字',
      '义庄多出一具与主角同名的尸', '行会突然要求重验所有手艺凭证',
      '渡口封了，只放一个人过去'
    ],
    edge: [ // 金手指 / 特殊凭借（含「无」）
      '没有依仗，只有一手记账的本事', '能背下所有见过的文书', '认得每一种药材的气味',
      '一手修东西的巧劲', '听得出谁在说谎，但说不出为什么', '记路过目不忘',
      '有一枚能开旧库房的铜钥匙', '会写一种几乎没人再用的字', '能替人把话说得让人肯听',
      '随身带着一本被涂改过的册子', '对数字极准，却算不清人情', '能在黑暗里辨出脚步是谁',
      '有一张过期但仍被认的凭帖', '什么都没有，只有不肯走'
    ],
    causality: [ // 事件因果链模式
      '小误会被逐级放大成祸', '一次善意埋下十年后的报应',
      '所有线索指向一个被刻意留空的位置', '每一步都在替别人完成计划',
      '越想补救越把人推远', '真相被拆成几份分别存在几个人手里',
      '最初的选择到最后才显出代价', '两桩旧案共用同一个证人',
      '有人一直在把后果提前挪走', '结局由一次没说出口的话决定',
      '一次替人作保把两家人拴进同一桩案', '每还一笔旧债就多出一个知情者',
      '被删掉的那页恰好是唯一能对上的账', '救人的动作反过来成了指认的证据'
    ],
    climax: [
      '主角当众承认自己才是那个该被问的人', '必须亲手烧掉唯一的证据',
      '救人与揭发在同一刻只能做一件', '反派把最后的退路让给主角',
      '两个人同时拿出互相矛盾的证词', '主角放弃了追了整本书的那个答案',
      '一场早就约好的对峙里谁都没动手', '桥修好了，但过桥的人变了',
      '主角替对方把那句话说完', '所有人等的那封信终于没寄出去',
      '最不该开口的人开口作证', '主角把名字从碑上又划掉一次',
      '城门开了，只有一个人肯走', '真相公开了，却没人因此得救'
    ],
    ending: [
      '代价付清，关系没有复原', '主角离开，旧事仍悬着', '有人得救，有人始终不知道',
      '真相被记下但不被相信', '双方各让一步，谁也没赢', '主角留下守着没修完的东西',
      '反派自首，动机永远成谜', '承诺兑现了，人没回来', '旧案重审，主角缺席',
      '秘密被烧掉，行为留了下来', '结局回到开篇那个物件，意思已全变',
      '主角改名，继续做同一件事', '所有人都活下来，都不再提', '读者以为结束，最后一页又起一桩'
    ],
    worldRule: [
      '户籍决定一个人能不能被记住', '凡经手的文书都会留副本', '夜里城门只认凭帖不认人',
      '手艺只在师徒间口传，不落纸', '欠债可以拿人身抵', '死者的话不能当证词',
      '每年汛前要重新核对一次名册', '替人作保要连坐', '旧案过十年不再受理',
      '外来的货必须经行会验过', '寺里收留的人不再属于任何户籍', '桥归两岸共管，谁都不肯先修'
    ],
    secret: [
      '当年那场火是自己放的', '一直替另一个人活着', '早就把关键那页撕了',
      '知道死者其实没死', '自己就是那个写假供状的人', '孩子不是要找的那个',
      '曾亲手把人送出城又后悔', '那封信是自己截下的', '一直在替对方吃药',
      '账上多出的那笔是自己填的', '认得凶手，却答应当晚没看见', '师父的死与自己有关'
    ],
    valueAxis: [
      '规矩高于人情 / 人情高于规矩', '说实话 vs 保住人', '集体安稳 vs 一个人清白',
      '守住承诺 vs 承认变了', '报答养育 vs 追问血缘', '把事做成 vs 问该不该做',
      '被记住 vs 安稳过完', '替人决定 vs 让人自己选', '把账算清 vs 把账烧了',
      '往前走 vs 回头把人带上', '说出真相 vs 让它烂在心里', '做对的事 vs 做能的事'
    ],
    flaw: [
      '一被追问就替人把话圆上', '不肯欠人，也不肯求人', '把沉默当成守信',
      '总以为再等一等对方就会说', '对数字较真，对眼神迟钝', '一急就把话说得太满',
      '习惯先认错再想清楚', '护短，护到不讲道理', '怕被丢下，所以先走',
      '不肯翻旧账，却记得每一笔', '把别人的需要排在自己前面', '非要一个明确的说法才肯动'
    ],
    arc: [
      '从替人做主到肯问一句', '从守口如瓶到主动作证', '从求一个答案到不再需要',
      '从怕被认出到自己报出名字', '从不肯欠人到肯被照顾', '从算清每笔账到烧掉账本',
      '从护短到承认自己人也会错', '从等别人开口到先说', '从想走成想留',
      '从把事做成到问该不该', '从要个说法到给个说法', '从被记住到甘愿被忘'
    ]
  };

  var TURNS = [
    '最信任的人交出一份对自己不利的证词', '一直帮着跑腿的人原来两头传话',
    '死者留下的物件被证明是后来才放进去的', '主角发现自己也被写进了别人的计划',
    '唯一的证人改口，且理由成立', '救过的人反过来要求主角停手',
    '旧案的卷宗里多出一页不属于任何人的笔迹', '反派主动交出一部分真相，只为换另一部分不被问',
    '那封信根本没寄出，一直在收信人手里', '桥塌的真因与整座城的生计绑在一起',
    '主角一直找的人其实早就在身边换了身份', '一份善意被当成交易记进了账',
    '最不可能开口的人替主角作了保', '所有线索指向的空白是主角自己留下的',
    '有人替主角把罪名认了，且不解释', '追了半本书的目标被证明从一开始就不存在',
    '反派与主角当年做的是同一个选择', '关键那页被撕走，撕的人是为保护主角'
  ];

  // 章节事件算子：状态机据此决定下一章，而不是套固定情节模板
  var EVENT_OPS = [
    { id: 'probe', phase: [0, 1, 2, 3], act: '试探', need: [], text: '借一件小事探对方的口风，不把话问到底' },
    { id: 'trace', phase: [0, 1, 2], act: '追证', need: [], text: '顺着一处对不上的记录往下查，越查越靠近自己' },
    { id: 'conceal', phase: [0, 1, 2, 3], act: '遮掩', need: ['secret'], text: '把最关键的一页挪走，宁愿自己被怀疑' },
    { id: 'repay', phase: [0, 1, 2], act: '还情', need: [], text: '替一个不该帮的人把事办了，欠下新的人情' },
    { id: 'bargain', phase: [1, 2, 3], act: '交易', need: [], text: '拿自己手里的一样东西去换另一样，换完才发现亏了' },
    { id: 'misread', phase: [0, 1, 2], act: '误会', need: [], text: '把一句没说完的话听成了另一种意思，谁也没解释' },
    { id: 'confess', phase: [1, 2, 3], act: '吐露', need: [], text: '说出一件压了很久的小事，却引出更大的问题' },
    { id: 'betray', phase: [2, 3], act: '背弃', need: [], text: '在一次必须选边的场合站到了对面，理由说不出口' },
    { id: 'rescue', phase: [0, 1, 2, 3], act: '救人', need: [], text: '先把手边的事放下，去把一个不该救的人带回来' },
    { id: 'withhold', phase: [1, 2, 3], act: '扣下', need: [], text: '明明可以交代，却把话咽回去，等人自己来问' },
    { id: 'reopen', phase: [1, 2, 3], act: '翻案', need: [], text: '把已经结了的旧事重新摆到台面上' },
    { id: 'substitute', phase: [1, 2, 3], act: '顶替', need: [], text: '替另一个人应下一件本不属于自己的事' },
    { id: 'destroy', phase: [2, 3], act: '毁证', need: ['secret'], text: '亲手毁掉唯一能说清的东西，换一个人不被牵连' },
    { id: 'return', phase: [2, 3], act: '归还', need: [], text: '把一直攥着的物件还回去，还完关系就变了' },
    { id: 'testify', phase: [2, 3], act: '作证', need: [], text: '在没人要求的时候开口，把话说得对自己不利' },
    { id: 'leave', phase: [2, 3], act: '抽身', need: [], text: '在最该留下的时候走开，把位置让给别人' },
    { id: 'uncover', phase: [1, 2, 3], act: '揭破', need: ['thread'], text: '把一条埋了很久的线索挑明，代价是再不能装不知道' },
    { id: 'echo', phase: [2, 3], act: '呼应', need: [], text: '开篇那个物件重新出现，意思已经全变了' },
    { id: 'choose', phase: [3], act: '抉择', need: [], text: '两件只能做一件的事同时到了眼前，这次没有拖延的余地' },
    { id: 'settle', phase: [3], act: '收束', need: [], text: '把最后一个没交代的人找齐，不解释，只把话听完' }
  ];

  var KEY_SLOTS = ['origin', 'want', 'hidden', 'antagonist', 'antMotive',
    'conflict', 'relation', 'opening', 'edge', 'causality', 'climax', 'ending', 'worldRule', 'secret'];

  function internals() {
    var N = (typeof root !== 'undefined' && root.Novel) ? root.Novel : null;
    if (!N && typeof require === 'function') { try { N = require('./novel.js'); } catch (e) { } }
    if (!N || !N.__internals) throw new Error('需要 novel.js（请使用新版导出 __internals）');
    return N.__internals;
  }

  /* ---------------- 1. 创意种子 ---------------- */
  function createSeed(cfg) {
    var stamp = Date.now();
    var rndSrc = (typeof root !== 'undefined' && root.crypto && root.crypto.getRandomValues)
      ? (function () { var a = new Uint32Array(4); root.crypto.getRandomValues(a); return Array.prototype.join.call(a, '-'); })()
      : String(Math.random());
    var raw = [stamp, rndSrc, cfg.title, cfg.genre, cfg.theme, cfg.targetWords,
      cfg.randomSalt || '', SEQ++].join('|');
    return { id: hashStr(raw).toString(36) + '-' + pad(stamp % 100000, 5), n: hashStr(raw), born: stamp };
  }
  var SEQ = 0;

  /* ---------------- 2. 多套独立构思 ---------------- */
  /** 槽位抽样：只要池里还有「历史与本批都没用过」的值，就绝不回头取旧值。
   *  这是「禁止固定套路」的硬约束——随机性必须落在故事结构上，而不是名字与句子。 */
  function pickFresh(pool, key, history, batchUsed, r) {
    var isKey = KEY_SLOTS.indexOf(key) >= 0;
    var fresh = pool.filter(function (v) {
      if (!isKey) return true;
      if (batchUsed && batchUsed[v]) return false;
      return !(history && history.usedSlot(key, v));
    });
    var src = fresh.length ? fresh : pool;
    return src[Math.floor(r() * src.length)];
  }

  function conceive(seed, cfg, n, history) {
    n = Math.max(3, Math.min(5, n || 4));
    var out = [], guard = 0, batchUsed = {};
    KEY_SLOTS.forEach(function (k) { batchUsed[k] = {}; });
    while (out.length < n && guard++ < 80) {
      var r = mulberry32((seed.n + out.length * 0x9E3779B9 + guard * 7919) >>> 0);
      var idea = { id: 'C' + (out.length + 1), seed: seed.id };
      Object.keys(DIMS).forEach(function (k) {
        idea[k] = pickFresh(DIMS[k], k, history, batchUsed[k], r);
      });
      idea.turns = pickN(TURNS, 4 + Math.floor(r() * 3), r); // 4–6 个有序转折
      idea.turnSpan = idea.turns.length;
      // 同批构思之间必须真的不同：关键槽位至少 8 项不同
      var tooClose = out.some(function (p) { return keyOverlap(p, idea) >= 6; });
      if (tooClose && guard < 65) continue;
      KEY_SLOTS.forEach(function (k) { if (batchUsed[k]) batchUsed[k][idea[k]] = 1; });
      out.push(idea);
    }
    return out;
  }
  function keyOverlap(a, b) {
    var n = 0; KEY_SLOTS.forEach(function (k) { if (a[k] === b[k]) n++; }); return n;
  }

  /* ---------------- 3. 方案评估 ---------------- */
  function evaluate(ideas, history) {
    return ideas.map(function (it, i) {
      var r = mulberry32(hashStr(it.conflict + '|' + it.antMotive + '|' + it.causality));
      var tension = 0.5 + 0.5 * r();                     // 冲突张力
      var causal = Math.min(1, 0.45 + it.turnSpan * 0.1 + (String(it.causality).length >= 8 ? 0.1 : 0));
      var agency = (it.hidden && it.secret && it.valueAxis && it.flaw && it.arc) ? 0.9 : 0.4;
      // 成长弧是否写出「变化」，用语义特征判断，不绑定本地句式（否则后端原创文案会被系统性压分）
      var arc = String(it.arc || '');
      var hasChange = /从.{1,12}到|不再|变成|改为|肯|终于|放下|改口|重新/.test(arc);
      var resonance = (hasChange && String(it.ending || '').length > 3) ? 0.85 : 0.6;
      var sim = history ? history.maxSimilarity(bibleFromIdea(it, null)) : { value: 0 };
      var novelty = 1 - sim.value;
      // 槽位新鲜度：历史里已用过的身世/反派/关系/开篇/金手指/冲突/转折/结局一律降权，
      // 避免「评估选优」把每次都收敛到同一批高分槽位（禁止固定套路）。
      var slot = history ? history.slotNovelty(it) : 1;
      var score = 0.15 * tension + 0.15 * causal + 0.12 * agency + 0.10 * resonance
        + 0.18 * novelty + 0.30 * slot;
      return { idea: it, index: i, score: +score.toFixed(4),
        parts: { tension: +tension.toFixed(2), causal: +causal.toFixed(2),
          agency: agency, resonance: resonance, novelty: +novelty.toFixed(2),
          slotFreshness: +slot.toFixed(2) } };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  /* ---------------- 4. 故事圣经 ---------------- */
  function bibleFromIdea(it, cfg) {
    return {
      concept: it.conflict + '：' + it.want + '，却因' + it.causality + '走向' + it.ending,
      coreConflict: it.conflict, causality: it.causality, worldRule: it.worldRule,
      valueAxis: it.valueAxis, opening: it.opening, climax: it.climax,
      endingType: it.ending, turningPoints: it.turns.slice(),
      relations: it.relation, origin: it.origin, edge: it.edge,
      antagonist: it.antagonist, antMotive: it.antMotive,
      protagonist: { want: it.want, hidden: it.hidden, secret: it.secret, flaw: it.flaw, arc: it.arc },
      antagonistCard: { want: it.antMotive, secret: it.secret, flaw: it.flaw },
      idea: it
    };
  }

  /** 人物卡：七要素齐全，且彼此有张力；人物选择会真实影响剧情 */
  function buildCast(bible, baseChars, r) {
    var n = Math.max(3, Math.min(8, baseChars.length));
    var roles = ['主角', '对手', '同行者', '知情者', '被牵连的人', '守门人', '传话人', '后来者'];
    return baseChars.slice(0, n).map(function (c, i) {
      var isHero = i === 0, isAnt = i === 1;
      return Object.assign({}, c, {
        role: isHero ? '主角' : isAnt ? '对手' : roles[i] || c.role,
        trait: isHero ? bible.protagonist.flaw : pick(DIMS.flaw, r),
        desire: isHero ? bible.protagonist.want : (isAnt ? bible.antMotive : pick(DIMS.want, r)),
        flaw: isHero ? bible.protagonist.flaw : pick(DIMS.flaw, r),
        secret: isHero ? bible.protagonist.secret : pick(DIMS.secret, r),
        arc: isHero ? bible.protagonist.arc : pick(DIMS.arc, r),
        belief: isHero ? bible.valueAxis : pick(DIMS.valueAxis, r),
        hiddenGoal: isHero ? bible.protagonist.hidden : pick(DIMS.hidden, r),
        aiRole: isHero ? 'hero' : isAnt ? 'antagonist' : 'support',
        // 状态初值
        trust: isAnt ? 20 : 50 + Math.floor(r() * 20),
        knowledge: [], goalProgress: 0, wound: 0, arcStage: 0, secretExposed: false
      });
    });
  }

  /** 伏笔表：从转折与故事圣经派生，带触发条件与收束方式 */
  function buildForeshadow(bible, r) {
    var secret = (bible.protagonist && bible.protagonist.secret)
      || (bible.idea && bible.idea.secret) || '一桩没人肯写下来的旧事';
    var seeds = [bible.opening, secret, bible.worldRule].concat(bible.turningPoints.slice(0, 3))
      .filter(function (s) { return typeof s === 'string' && s; });
    return seeds.slice(0, 6).map(function (s, i) {
      return { id: 'F' + (i + 1), text: s, planted: false, advanced: 0,
        triggerAt: 0.15 + (i + 1) * 0.12, resolved: false,
        payOff: i === 0 ? '在结尾以不同含义重新出现' : pick(['由一次证词收束', '由一件旧物收束', '由当事人沉默收束', '由一次归还收束'], r) };
    });
  }

  /** 分卷大纲：按因果链与转折序列重排，不套固定模板 */
  function buildVolumes(bible, outline, r) {
    var vols = outline.volumes.slice(), total = outline.totalChapters;
    bible.turningPoints.forEach(function (t, i) {
      // 转折均匀分布在中后段，避免每次都落在同一章
      var at = Math.min(total - 1, Math.round(total * (0.28 + 0.55 * (i + 1) / (bible.turningPoints.length + 1))));
      var k = 0;
      vols.forEach(function (v) {
        v.chapters.forEach(function (ch) {
          if (k === at) { ch.aiTurn = t; ch.phase = Math.min(3, 1 + Math.floor(i / 2)); }
          k++;
        });
      });
    });
    vols.forEach(function (v, vi) {
      v.aiPurpose = vi === 0 ? '立规矩与埋线' : vi === vols.length - 1
        ? '按因果链收束到「' + bible.endingType + '」' : '让每一次人物选择改变关系与代价';
      v.chapters.forEach(function (ch) {
        ch.aiPhaseLabel = ['起：' + bible.opening, '承：' + bible.causality,
          '转：' + bible.coreConflict, '合：' + bible.endingType][ch.phase] || ch.phase;
      });
    });
    return vols;
  }

  /* ---------------- 5. 结构语义指纹与历史去重 ----------------
   * 比较的是「故事结构」：关键槽位、转折序列、冲突—结局配对，
   * 与页面文字、人物姓名、句子措辞完全无关。 */
  var VEC = 96;
  function fingerprint(bible) {
    var v = new Array(VEC); for (var i = 0; i < VEC; i++) v[i] = 0;
    function add(tag, w) {
      var h = hashStr(tag);
      for (var j = 0; j < 3; j++) v[(h + j * 2654435761) % VEC] += w;
    }
    KEY_SLOTS.forEach(function (k) { add(k + '=' + (bible.idea[k] || ''), 1.4); });
    add('conflict>' + bible.coreConflict, 2.0);
    add('causal>' + bible.causality, 1.8);
    add('ending>' + bible.endingType, 2.0);
    add('climax>' + bible.climax, 1.6);
    add('relation>' + bible.relations, 1.8);
    add('pair>' + bible.coreConflict + '/' + bible.endingType, 2.2);
    bible.turningPoints.forEach(function (t, i) {
      add('turn' + i + '=' + t, 0.9);
      if (i) add('pair' + i + '=' + bible.turningPoints[i - 1] + '/' + t, 0.7);
    });
    return v;
  }
  function cosine(a, b) {
    var d = 0, na = 0, nb = 0;
    for (var i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return na && nb ? d / Math.sqrt(na * nb) : 0;
  }
  function lcs(a, b) {
    var m = [], i, j, max = 0;
    for (i = 0; i <= a.length; i++) m[i] = new Array(b.length + 1).fill(0);
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      m[i][j] = a[i - 1] === b[j - 1] ? m[i - 1][j - 1] + 1 : Math.max(m[i - 1][j], m[i][j - 1]);
      if (m[i][j] > max) max = m[i][j];
    }
    return max;
  }
  function similarity(bible, rec) {
    var vec = cosine(fingerprint(bible), rec.vec);
    var same = 0; KEY_SLOTS.forEach(function (k) { if (bible.idea[k] === rec.keys[k]) same++; });
    var key = same / KEY_SLOTS.length;
    var turn = lcs(bible.turningPoints, rec.turns || []) / Math.max(1, Math.max(bible.turningPoints.length, (rec.turns || []).length));
    return +(0.38 * vec + 0.42 * key + 0.20 * turn).toFixed(4);
  }

  var HIST_KEY = 'sw-ai-history';
  function History() {
    this.items = [];
    this.load();
  }
  History.prototype.load = function () {
    try {
      var s = root.localStorage && root.localStorage.getItem(HIST_KEY);
      this.items = s ? JSON.parse(s) : [];
    } catch (e) { this.items = []; }
    if (!Array.isArray(this.items)) this.items = [];
    return this;
  };
  History.prototype.save = function () {
    try { if (root.localStorage) root.localStorage.setItem(HIST_KEY, JSON.stringify(this.items.slice(-40))); } catch (e) { }
    return this;
  };
  History.prototype.maxSimilarity = function (bible) {
    var self = this, max = 0, at = -1;
    this.items.forEach(function (rec, i) { var s = similarity(bible, rec); if (s > max) { max = s; at = i; } });
    return { value: max, at: at, count: this.items.length };
  };
  /** 某个结构槽位的取值是否已被历史作品用过 */
  History.prototype.usedSlot = function (k, v) {
    return this.items.some(function (rec) { return rec.keys && rec.keys[k] === v; });
  };
  /** 一套构思里有多少关键槽位是「新鲜」的（0–1，越高越好） */
  History.prototype.slotNovelty = function (idea) {
    var self = this, used = 0;
    KEY_SLOTS.forEach(function (k) { if (self.usedSlot(k, idea[k])) used++; });
    return 1 - used / KEY_SLOTS.length;
  };
  History.prototype.add = function (bible, meta) {
    this.items.push({
      t: Date.now(), title: (meta && meta.title) || '',
      concept: bible.concept, coreConflict: bible.coreConflict,
      relations: bible.relations, causality: bible.causality,
      events: bible.turningPoints.slice(), climax: bible.climax,
      endingType: bible.endingType, opening: bible.opening,
      keys: (function () { var o = {}; KEY_SLOTS.forEach(function (k) { o[k] = bible.idea[k]; }); return o; })(),
      turns: bible.turningPoints.slice(), vec: fingerprint(bible)
    });
    if (this.items.length > 40) this.items = this.items.slice(-40);
    return this.save();
  };

  /* ---------------- 6. 动态剧情状态机 ---------------- */
  function StoryState(bible, cast, cfg) {
    this.bible = bible; this.cfg = cfg;
    this.chars = {};
    var self = this;
    cast.forEach(function (c) { self.chars[c.id] = { name: c.name, role: c.aiRole, trust: c.trust, knowledge: [], goalProgress: 0, wound: 0, arcStage: 0 }; });
    this.relations = {}; this.events = []; this.threads = buildForeshadow(bible, mulberry32(hashStr(bible.concept)));
    this.tension = 0.25; this.recent = []; this.recentOps = []; this.lastActor = '';
  }
  /** 每章生成前读取全部状态，再决定下一章；人物选择驱动，而非固定模板 */
  StoryState.prototype.decide = function (chNo, total, r) {
    var phase = chNo / Math.max(1, total) < 0.25 ? 0 : chNo / total < 0.55 ? 1 : chNo / total < 0.82 ? 2 : 3;
    var self = this, ids = Object.keys(this.chars);
    // 依据「当前矛盾 + 未解伏笔 + 人物动机」筛选可用算子
    var pool = EVENT_OPS.filter(function (op) {
      if (op.phase.indexOf(phase) < 0) return false;
      if (op.need.indexOf('secret') >= 0 && self.tension < 0.45) return false;
      if (op.need.indexOf('thread') >= 0 && !self.threads.some(function (t) { return t.planted && !t.resolved; })) return false;
      if (self.recentOps.indexOf(op.id) >= 0) return false;   // 近几章不重复套路
      return true;
    });
    if (!pool.length) pool = EVENT_OPS.filter(function (op) { return op.phase.indexOf(phase) >= 0; });
    var op = pick(pool, r);
    // 谁做这个选择：由隐藏目的/目标进度/信任值决定，主角不总是决策者
    var weights = ids.map(function (id) {
      var c = self.chars[id];
      return 1 + (c.role === 'hero' ? 1.2 : 0) + (c.role === 'antagonist' ? 0.9 : 0)
        + (c.wound > 0 ? 0.6 : 0) + (c.goalProgress < 30 ? 0.4 : 0);
    });
    var sum = weights.reduce(function (a, b) { return a + b; }, 0), x = r() * sum, actor = ids[0];
    for (var i = 0; i < ids.length; i++) { x -= weights[i]; if (x <= 0) { actor = ids[i]; break; } }
    if (actor === self.lastActor && r() < 0.6) actor = ids[(ids.indexOf(actor) + 1) % ids.length];
    var other = ids.filter(function (i2) { return i2 !== actor; })[Math.floor(r() * Math.max(1, ids.length - 1))] || actor;
    var thread = this.threads.filter(function (t) { return !t.resolved; })[0] || null;
    return {
      op: op, phase: phase, actor: actor, other: other,
      event: op.text,
      decision: self.chars[actor].name + '决定' + op.act + '——' + op.text,
      reason: '因为' + self.bible.protagonist.hidden + '，且' + self.bible.valueAxis,
      goal: actor === ids[0] ? self.bible.protagonist.want : (self.chars[actor].role === 'antagonist' ? self.bible.antMotive : '守住自己那一头'),
      obstacle: pick([self.bible.protagonist.flaw, self.bible.worldRule, self.bible.coreConflict, '对方已经先一步动了手', '时间只够做一件'], r),
      thread: thread, turn: chNo === Math.round(total * 0.55) ? self.bible.turningPoints[0] : null,
      prev: this.recent.slice(-2).join('；')
    };
  };
  /** 把人物决策真正写回状态：关系、知情、伏笔、矛盾强度都变化 */
  StoryState.prototype.apply = function (d, chNo, total) {
    var c = this.chars[d.actor], o = this.chars[d.other];
    c.goalProgress = Math.min(100, c.goalProgress + 4 + Math.floor(Math.random() * 7));
    var delta = d.op.act === '背弃' || d.op.act === '毁证' ? -14 : d.op.act === '作证' || d.op.act === '救人' || d.op.act === '归还' ? 9 : (Math.random() < 0.5 ? 3 : -3);
    var key = [d.actor, d.other].sort().join('~');
    this.relations[key] = Math.max(0, Math.min(100, (this.relations[key] || 50) + delta));
    c.trust = this.relations[key];
    if (d.op.act === '揭破' || d.op.act === '吐露' || d.op.act === '作证') c.knowledge.push(d.op.act);
    if (delta < -8) c.wound += 1;
    // 成长弧随卷推进必然发生（决策者先变），而不是靠概率漏掉
    var p = chNo / total;
    if (p > 0.35) c.arcStage = Math.max(c.arcStage, Math.min(3, Math.floor(p * 3.4)));
    this.events.push({ ch: chNo, who: c.name, act: d.op.act, event: d.event });
    this.tension = Math.max(0.15, Math.min(1, this.tension + (d.phase >= 2 ? 0.035 : 0.018) + (d.turn ? 0.12 : 0)));
    var p = chNo / total;
    this.threads.forEach(function (t) {
      if (!t.planted && p >= t.triggerAt * 0.5) t.planted = true;
      if (t.planted && !t.resolved && p > 0.55 && Math.random() < 0.28) { t.resolved = true; t.advanced++; }
    });
    this.recent.push(d.event); if (this.recent.length > 4) this.recent.shift();
    this.recentOps.push(d.op.id); if (this.recentOps.length > 3) this.recentOps.shift();
    this.lastActor = d.actor;
  };
  StoryState.prototype.snapshot = function () {
    return { chars: this.chars, relations: this.relations, events: this.events.slice(-8),
      openThreads: this.threads.filter(function (t) { return !t.resolved; }).map(function (t) { return t.text; }),
      tension: +this.tension.toFixed(2), recent: this.recent.slice(-3) };
  };

  /* ---------------- 7. 连贯性检查 ---------------- */
  function checkCoherence(bible, chapters, state) {
    var issues = [], score = 100;
    var unresolved = state.threads.filter(function (t) { return !t.resolved; }).length;
    if (unresolved > 3) { issues.push('仍有 ' + unresolved + ' 条伏笔未收束'); score -= 12; }
    if (state.events.length < chapters.length * 0.8) { issues.push('部分章节缺少人物决策事件'); score -= 10; }
    var actors = {}; state.events.forEach(function (e) { actors[e.who] = 1; });
    if (Object.keys(actors).length < 2) { issues.push('决策过度集中于单一人物'); score -= 14; }
    var relChanged = Object.keys(state.relations).length >= 2;
    if (!relChanged) { issues.push('人物关系未随事件变化'); score -= 12; }
    var arcMoved = Object.keys(state.chars).some(function (k) { return state.chars[k].arcStage > 0; });
    if (!arcMoved) { issues.push('人物成长弧未推进'); score -= 10; }
    var endings = chapters.slice(-1)[0];
    if (endings && endings.aiEnding !== bible.endingType) {
      // 由流水线保证：最后一章的题记必须呼应结局类型
      issues.push('结局类型与故事圣经不一致'); score -= 8;
    }
    return { score: Math.max(0, score), issues: issues,
      passed: issues.length === 0, snapshot: state.snapshot() };
  }

  /* ---------------- 8. 后端代理钩子（可选真实 LLM） ---------------- */
  function provider() {
    return (typeof root !== 'undefined' && root.AIProvider) ? root.AIProvider : null;
  }
  /** 同步阶段：代理已配置且有缓存结果时采用；否则本地结构化构思 */
  function stageResult(stage, local) {
    var P = provider();
    if (P && P.isConfigured && P.isConfigured() && P.take) {
      var cached = P.take(stage) || (stage === 'bible' ? P.take('pipeline') : null);
      if (cached && cached.ok && cached.data && typeof cached.data === 'object') {
        return Object.assign({}, local, cached.data, { source: 'llm' });
      }
    }
    return Object.assign({}, local || {}, { source: 'local' });
  }

  /** 后端大模型「独立设计的 3–5 套构思」：校验合格后与本地构思一起参与评估选优。
   *  任何字段缺失/类型不符/与本地高度雷同的方案一律丢弃，绝不把脏数据放进故事结构。 */
  function llmIdeas(history) {
    var P = provider();
    if (!P || !P.isConfigured || !P.isConfigured() || !P.take) return [];
    var cached = P.take('pipeline') || P.take('conceive');
    var d = cached && cached.ok && cached.data;
    if (!d || !Array.isArray(d.ideas)) return [];
    var dims = Object.keys(DIMS), out = [];
    d.ideas.slice(0, 5).forEach(function (raw, i) {
      if (!raw || typeof raw !== 'object') return;
      var bad = dims.some(function (k) { return typeof raw[k] !== 'string' || !raw[k].trim(); });
      if (bad || !Array.isArray(raw.turns) || raw.turns.length < 3) return;
      var it = { id: 'L' + (i + 1), seed: 'llm', fromLLM: true };
      dims.forEach(function (k) { it[k] = String(raw[k]).trim(); });
      it.turns = raw.turns.slice(0, 8).map(function (t) { return String(t).trim(); })
        .filter(function (t) { return !!t; });
      if (it.turns.length < 3) return;
      it.turnSpan = it.turns.length;
      // 与历史作品结构过相似的大模型方案同样丢弃：换种子重构思，不复用旧骨架
      var tooCloseToHistory = history && history.items.some(function (rec) {
        var n = 0;
        KEY_SLOTS.forEach(function (k) { if (rec.keys && rec.keys[k] === it[k]) n++; });
        return n >= 8;
      });
      if (tooCloseToHistory) return;
      out.push(it);
    });
    return out;
  }

  /** 合并本地与大模型构思：后端给出 ≥3 套合格方案时，由这些方案彼此评估选优，
   *  本机构思只作不足 3 套时的兜底，避免两套来源混合竞争把「AI 独立设计」冲淡。
   *  与已有方案关键槽位雷同的一律丢弃，保证每批构思真的彼此不同。 */
  function mergeIdeas(local, remote, cap) {
    var n = Math.max(3, Math.min(5, cap || 4));
    var out = [], pool = remote.length >= 3 ? remote : remote.concat(local);
    pool.forEach(function (it) {
      if (out.length >= n) return;
      if (out.some(function (p) { return keyOverlap(p, it) >= 8; })) return;
      out.push(it);
    });
    return out;
  }

  /** 后端可覆写故事圣经文案；覆写后把结构槽位回写 idea，
   *  保证「结构指纹 / 历史去重 / 创作档案 / 正文」四者始终一致。 */
  function harmonizeBible(bible, base, idea) {
    var MIRROR = {
      coreConflict: 'conflict', causality: 'causality', worldRule: 'worldRule',
      valueAxis: 'valueAxis', opening: 'opening', climax: 'climax',
      endingType: 'ending', relations: 'relation', origin: 'origin',
      edge: 'edge', antagonist: 'antagonist', antMotive: 'antMotive'
    };
    var it = Object.assign({}, idea);
    Object.keys(MIRROR).forEach(function (bkey) {
      if (typeof bible[bkey] === 'string' && bible[bkey]) it[MIRROR[bkey]] = bible[bkey];
    });
    if (Array.isArray(bible.turningPoints) && bible.turningPoints.length >= 3) {
      it.turns = bible.turningPoints.slice();
      it.turnSpan = it.turns.length;
    }
    bible.idea = it;
    ['protagonist', 'antagonistCard'].forEach(function (k) {
      if (!bible[k] || typeof bible[k] !== 'object') { bible[k] = base[k]; return; }
      Object.keys(base[k]).forEach(function (f) { if (!bible[k][f]) bible[k][f] = base[k][f]; });
    });
    delete bible.ideas;   // 不把后端原始候选塞进存档
    return bible;
  }

  /* ---------------- checkpoint：分批生成 / 断点续写 ---------------- */
  var CP_KEY = 'sw-ai-checkpoint';
  function saveCheckpoint(cp) {
    try { if (root.localStorage) root.localStorage.setItem(CP_KEY, JSON.stringify(cp)); } catch (e) { }
    return cp;
  }
  function loadCheckpoint() {
    try { var s = root.localStorage && root.localStorage.getItem(CP_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function clearCheckpoint() { try { if (root.localStorage) root.localStorage.removeItem(CP_KEY); } catch (e) { } }

  /** 初始化一次创作：创意种子 → 多套构思 → 评估 → 历史去重 → 故事圣经 */
  function start(cfg, options) {
    cfg = normalizeCfg(cfg);
    options = options || {};
    var I = internals();
    var history = new History();
    var seed, ideas, ranked, bible, best = null, retries = 0, maxSim = 0;
    // 与历史作品过相似则重新构思（换创意种子），最多 8 轮
    do {
      seed = createSeed(cfg);
      // 后端大模型若返回合规的 3–5 套构思，与本机构思同台参与方案评估选优
      ideas = mergeIdeas(conceive(seed, cfg, cfg.ideaCount || 4, history),
        llmIdeas(history), cfg.ideaCount || 4);
      ranked = evaluate(ideas, history);
      best = ranked[0];
      var base = bibleFromIdea(best.idea, cfg);
      if (best.idea.fromLLM) {
        // 选中的是后端构思：结构完全由这一套决定，顶层圣经不得覆盖，
        // 否则「3–5 套构思 → 评估选优」会被顶层文案冲掉。只借一句概念文案。
        var P2 = provider(), ov = P2 && P2.take && (P2.take('pipeline') || P2.take('bible'));
        var concept = ov && ov.ok && ov.data && typeof ov.data.concept === 'string' && ov.data.concept;
        bible = Object.assign({}, base, concept ? { concept: concept } : {}, { source: 'llm' });
        bible.idea = best.idea;
      } else {
        bible = harmonizeBible(stageResult('bible', base), base, best.idea);
      }
      var sim = history.maxSimilarity(bible);
      maxSim = sim.value;
      retries++;
    } while (maxSim >= (cfg.similarityThreshold || 0.72) && retries < 8);

    var r = mulberry32(hashStr('bible' + seed.id));
    // 保留原有 504 部参考库的匹配能力（自动／随机／自选／半自动四档照旧生效）
    var masters = cfg._masters || (I.pickMasters ? I.pickMasters(cfg) : []);
    var ncfg = Object.assign({}, cfg, { _masters: masters });
    var world = I.buildWorld(ncfg);
    world.conflicts = [bible.coreConflict, bible.causality, bible.worldRule];
    world.aiRule = bible.worldRule;
    var cast = buildCast(bible, I.buildCharacters(ncfg, world, cfg.characters || 5), r);
    var outline = I.buildOutline(ncfg, world, cast);
    outline.volumes = buildVolumes(bible, outline, r);
    // 把大纲每章的梗概改为「本章人物决策」将在 step() 中填入，先放结构标签
    var state = new StoryState(bible, cast, cfg);
    var cp = {
      v: 1, cfg: cfg, seed: seed, bible: bible, candidates: ranked.length,
      chosen: best.index + 1, evaluation: best.parts, score: best.score,
      similarity: maxSim, retries: retries, historyCount: history.items.length,
      world: world, cast: cast, outline: outline,
      state: serializeState(state), chapters: [], cursor: 0,
      total: outline.totalChapters, batchSize: cfg.batchSize || 6,
      stages: ['conceive', 'evaluate', 'bible', 'volumes', 'scenes', 'write', 'coherence', 'polish'],
      started: Date.now(), source: bible.source || 'local'
    };
    return saveCheckpoint(cp);
  }
  function serializeState(s) {
    return { chars: s.chars, relations: s.relations, events: s.events, threads: s.threads,
      tension: s.tension, recent: s.recent, recentOps: s.recentOps, lastActor: s.lastActor };
  }
  function restoreState(cp) {
    var s = Object.create(StoryState.prototype);
    s.bible = cp.bible; s.cfg = cp.cfg;
    s.chars = cp.state.chars; s.relations = cp.state.relations;
    s.events = cp.state.events; s.threads = cp.state.threads;
    s.tension = cp.state.tension; s.recent = cp.state.recent;
    s.recentOps = cp.state.recentOps; s.lastActor = cp.state.lastActor;
    return s;
  }

  /** 写一批章节：每章前读状态 → 决定下一章 → 写入状态 → 扩写正文 */
  function step(cp, progress) {
    if (!cp) throw new Error('没有可续写的创作进度');
    var I = internals(), cfg = cp.cfg, state = restoreState(cp);
    var r0 = mulberry32(hashStr('step' + cp.seed.id + cp.cursor));
    var seen = {}, lastVigRole = '';
    var wordsPerScene = Math.max(50, Math.round(cfg.targetWords / cp.total / cfg.scenesPerChapter / 1.02));
    var end = Math.min(cp.total, cp.cursor + cp.batchSize);
    var all = [];
    cp.outline.volumes.forEach(function (v) { v.chapters.forEach(function (ch) { all.push(ch); }); });
    for (var idx = cp.cursor; idx < end; idx++) {
      var ch = all[idx]; if (!ch) break;
      var d = state.decide(ch.no, cp.total, r0);
      d = stageResult('scene', d);
      // 人物决策改写章节梗概与场景目标/阻碍（随机性深入结构）
      ch.synopsis = d.decision + '；' + d.reason + '。' + (d.turn ? '本章转折：' + d.turn + '。' : '')
        + (d.prev ? '承接前文：' + d.prev + '。' : '');
      ch.aiEvent = d.event; ch.aiActor = d.actor; ch.aiEnding = cp.bible.endingType;
      var plan = I.planChapter(ch, cfg, cp.world, cp.cast);
      plan.scenes.forEach(function (sc, si) {
        sc.goal = d.goal; sc.obstacle = d.obstacle;
        sc.ctx = Object.assign({}, sc.ctx, {
          aiEvent: d.event, aiDecision: d.decision, aiActor: (state.chars[d.actor] || {}).name,
          aiGoal: d.goal, aiObstacle: d.obstacle, aiTension: cp.state.tension,
          aiThread: d.thread ? d.thread.text : '',
          aiTurn: d.turn || '', aiReason: d.reason
        });
        if (si === 0) sc.beat = d.op.act;
      });
      var isVig = cfg.vignette !== 'off' && ch.no % Math.max(6, Math.round(cp.total / 9)) === 0;
      var text = I.writeChapter(plan, cfg, cp.world, cp.cast, seen, wordsPerScene, isVig, lastVigRole);
      if (plan.vignette) lastVigRole = plan.vignette.littleRole;
      // 章首题记：把「人物选择 → 事件 → 伏笔推进」显式写进成书
      var epigraph = '　　〔本章〕' + d.decision + '。'
        + (d.turn ? '转折落在：' + d.turn + '。' : '')
        + (d.thread && !d.thread.resolved && d.thread.text ? '伏笔「' + d.thread.text + '」仍悬着。' : '')
        + (idx === cp.total - 1 ? '结局按「' + cp.bible.endingType + '」收束，与开篇的' + cp.bible.opening + '呼应。' : '');
      // 题记放在章节标题之后、正文之前，成书版面更自然
      var headEnd = text.indexOf('\n\n');
      var composed = headEnd > 0
        ? text.slice(0, headEnd + 2) + epigraph + '\n\n' + text.slice(headEnd + 2)
        : epigraph + '\n\n' + text;
      cp.chapters.push({
        no: ch.no, vol: ch.vol, title: ch.title, synopsis: ch.synopsis,
        aiEvent: ch.aiEvent, aiActor: ch.aiActor, aiDecision: d.decision,
        aiTurn: ch.aiTurn || null, aiEnding: ch.aiEnding,
        scenePlan: plan.scenes.map(function (s) {
          return { role: s.role, beat: s.beat, goal: s.goal, obstacle: s.obstacle };
        }),
        vignette: plan.vignette ? {
          little: plan.vignette.little, role: plan.vignette.littleRole,
          promise: plan.vignette.promise, wreck: plan.vignette.wreck
        } : null,
        text: composed
      });
      state.apply(d, ch.no, cp.total);
      if (progress) progress({ stage: 'write', pct: Math.round(5 + 82 * (idx + 1) / cp.total),
        chapter: ch.no, total: cp.total, msg: '第 ' + ch.no + '/' + cp.total + ' 章 · ' + d.op.act, event: d.event });
    }
    cp.cursor = end;
    cp.state = serializeState(state);
    cp.done = cp.cursor >= cp.total;
    saveCheckpoint(cp);
    return { cp: cp, project: cp.done ? finish(cp, progress) : assemblePartial(cp), done: cp.done };
  }

  function assemblePartial(cp) {
    return projectFrom(cp, false);
  }
  /** 连贯性检查 + 润色 + 组装成书 + 写入历史 */
  function finish(cp, progress) {
    var I = internals(), cfg = cp.cfg, state = restoreState(cp);
    if (progress) progress({ stage: 'coherence', pct: 90, msg: '连贯性检查…' });
    var coh = checkCoherence(cp.bible, cp.chapters, state);
    if (progress) progress({ stage: 'polish', pct: 94, msg: '全书润色…' });
    var polished = cp.chapters.map(function (ch) { return I.polish(ch.text, cfg.polish || 'normal'); });
    cp.chapters.forEach(function (ch, i) { ch.text = polished[i]; });
    cp.fullText = polished.join('\n\n\n');
    cp.coherence = { score: coh.score, issues: coh.issues, passed: coh.passed,
      snapshot: coh.snapshot };
    if (progress) progress({ stage: 'done', pct: 100, msg: '交稿完成' });
    var p = projectFrom(cp, true);
    try { new History().add(cp.bible, p.meta); } catch (e) { }
    clearCheckpoint();
    return p;
  }

  /** 产出与 Novel.generate() 完全同形状的 project */
  function projectFrom(cp, isFinal) {
    var I = internals(), cfg = cfgSafe(cp.cfg);
    var chapters = cp.chapters.slice();
    var fullText = isFinal ? cp.fullText : chapters.map(function (c) { return c.text; }).join('\n\n\n');
    var project = {
      meta: {
        title: cfg.title, genre: cfg.genre, theme: cfg.theme, tone: cfg.tone,
        author: cfg.author || '', created: cp.started,
        words: I.countChars(fullText), chapters: chapters.length, volumes: (cp.outline.volumes || []).length,
        targetWords: cfg.targetWords, penStyle: cfg.penStyle,
        masterStyle: cfg.masterStyle, matchMode: cfg.matchMode,
        masters: (cp.world.masters || []).slice(),
        pickedMasters: cfg.pickedMasters || [],
        loreStyle: cfg.loreStyle, craftStyle: cfg.craftStyle,
        // 以下为新增字段，原有字段一律保留
        engine: 'ai', ai: {
          seed: cp.seed.id, candidates: cp.candidates, chosen: cp.chosen,
          score: cp.score, evaluation: cp.evaluation, similarity: cp.similarity,
          retries: cp.retries, historyCount: cp.historyCount, source: cp.source,
          stages: cp.stages, partial: !isFinal,
          coherence: cp.coherence || null,
          concept: cp.bible.concept, coreConflict: cp.bible.coreConflict,
          relations: cp.bible.relations, causality: cp.bible.causality,
          turningPoints: cp.bible.turningPoints.slice(),
          endingType: cp.bible.endingType, opening: cp.bible.opening,
          worldRule: cp.bible.worldRule, valueAxis: cp.bible.valueAxis,
          cast: cp.cast.map(function (c) {
            return { name: c.name, role: c.role, desire: c.desire, hiddenGoal: c.hiddenGoal,
              secret: c.secret, belief: c.belief, flaw: c.flaw, arc: c.arc };
          })
        }
      },
      world: cp.world, characters: cp.cast, outline: cp.outline,
      chapters: chapters, fullText: fullText, version: 3,
      bible: cp.bible, ai: cp.meta_ai || null
    };
    project.ai = project.meta.ai;
    project.book = I.assemble(project);
    return project;
  }

  function normalizeCfg(cfg) {
    cfg = Object.assign({}, cfg || {});
    cfg.title = cfg.title || '无题书';
    cfg.genre = cfg.genre || '默认';
    cfg.theme = cfg.theme || '关于选择与担当';
    cfg.targetWords = Math.max(10000, Math.min(1000000, parseInt(cfg.targetWords, 10) || 200000));
    cfg.volumes = Math.max(1, Math.min(12, parseInt(cfg.volumes, 10) || 5));
    cfg.chaptersPerVolume = Math.max(2, Math.min(60, parseInt(cfg.chaptersPerVolume, 10) || 12));
    cfg.scenesPerChapter = Math.max(2, Math.min(8, parseInt(cfg.scenesPerChapter, 10) || 4));
    cfg.tone = cfg.tone || '写实';
    cfg.vignette = cfg.vignette || 'on';
    cfg.penStyle = cfg.penStyle || 'auto';
    cfg.matchMode = cfg.matchMode || 'auto';
    cfg.masterStyle = cfg.masterStyle || 'random';
    cfg.loreStyle = cfg.loreStyle || 'on';
    cfg.craftStyle = cfg.craftStyle || 'on';
    cfg.polish = cfg.polish || 'normal';
    cfg.engine = 'ai';
    return cfg;
  }
  function cfgSafe(c) { return normalizeCfg(c); }

  /** 同步一次性生成（签名与 Novel.generate 一致，便于直接替换） */
  function generate(cfg, progress) {
    var cp = start(cfg, progress), out;
    do { out = step(cp, progress); cp = out.cp; } while (!out.done);
    return out.project;
  }
  /** 异步：配置后端代理时，把构思/评估/圣经/大纲先交给真正的 LLM */
  function generateAsync(cfg, progress) {
    var P = provider();
    if (!P || !P.isConfigured || !P.isConfigured() || !P.runPipeline) {
      return Promise.resolve(generate(cfg, progress));
    }
    if (progress) progress({ stage: 'conceive', pct: 2, msg: '后端大模型构思中…' });
    return P.runPipeline({ cfg: normalizeCfg(cfg), stages: ['conceive', 'evaluate', 'bible', 'volumes', 'scenes'] })
      .then(function (res) {
        var cp = start(cfg, progress);
        if (res && res.ok && res.data) {
          // LLM 返回的结构化构思只覆盖「概念层」，槽位仍保留可校验的本地结构
          ['concept', 'coreConflict', 'relations', 'causality', 'endingType', 'opening', 'climax'].forEach(function (k) {
            if (res.data[k]) cp.bible[k] = res.data[k];
          });
          if (Array.isArray(res.data.turningPoints) && res.data.turningPoints.length) cp.bible.turningPoints = res.data.turningPoints.slice(0, 6);
          cp.source = 'llm'; cp.stages[0] = 'conceive(llm)';
          saveCheckpoint(cp);
        }
        var out;
        do { out = step(cp, progress); cp = out.cp; } while (!out.done);
        return out.project;
      })
      .catch(function () { return generate(cfg, progress); });
  }
  /** 断点续写：从 localStorage 恢复 */
  function resume(progress) {
    var cp = loadCheckpoint();
    if (!cp) return null;
    var out;
    do { out = step(cp, progress); cp = out.cp; } while (!out.done);
    return out.project;
  }
  function hasCheckpoint() { var c = loadCheckpoint(); return !!(c && !c.done && c.cursor < c.total); }
  function checkpointInfo() {
    var c = loadCheckpoint();
    return c ? { cursor: c.cursor, total: c.total, title: c.cfg.title, seed: c.seed.id,
      concept: c.bible.concept, similarity: c.similarity } : null;
  }

  /* ---------------- 对外 ---------------- */
  return {
    version: '1.0.0',
    DIMS: DIMS, TURNS: TURNS, EVENT_OPS: EVENT_OPS,
    createSeed: createSeed, conceive: conceive, evaluate: evaluate,
    bibleFromIdea: bibleFromIdea, fingerprint: fingerprint, similarity: similarity,
    History: History, StoryState: StoryState, checkCoherence: checkCoherence,
    start: start, step: step, finish: finish, generate: generate,
    generateAsync: generateAsync, resume: resume,
    hasCheckpoint: hasCheckpoint, checkpointInfo: checkpointInfo,
    clearCheckpoint: clearCheckpoint, loadCheckpoint: loadCheckpoint,
    normalizeCfg: normalizeCfg,
    stats: function () {
      var o = {}; Object.keys(DIMS).forEach(function (k) { o[k] = DIMS[k].length; });
      return { dims: o, turns: TURNS.length, eventOps: EVENT_OPS.length,
        theoreticalSpace: Object.keys(DIMS).reduce(function (a, k) { return a * DIMS[k].length; }, 1) };
    }
  };
});
