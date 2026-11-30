/* 全站语言核心：首页 / 鸿篇工坊 / 编辑器 共用同一个语言状态
 * - 语言写入 localStorage('sw-lang')，刷新、重开、新标签、跨页面都保持
 * - 跨标签通过 storage 事件即时同步
 * - 界面文案按中文原文映射为 EN / 日本語；小说正文等生成内容不翻译
 * 零依赖；Node 下可 require 做测试。
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWLang = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  var KEY = 'sw-lang';
  var LANGS = ['zh', 'en', 'ja'];
  var NAME = { zh: '中文', en: 'English', ja: '日本語' };
  var SHORT = { zh: '中', en: 'EN', ja: '日' };
  var listeners = [];

  /* 语义键 → 三语（用于长段落提示，避免超长键） */
  var DICT = {
    globalNote: { zh: '全站生效', en: 'Site-wide', ja: '全サイト共通' },
    langHint: { zh: '一次选择，全站保持', en: 'Pick once, kept everywhere', ja: '一度選べば全サイトで保持' },
    penHint: {
      zh: '504 部按书名拼音首字母 A–Z 排序，每部写出特点、设定与妙笔。可输全名首字母缩写（SMFS → 神秘复苏）回车补全书名，或直接搜「厉鬼」「孤独」「伏笔」等设定／妙笔。点作品名即可指定本次基调（最多 8 部）。',
      en: '504 works sorted A–Z by pinyin initials, each with its traits, setting and craft. Type initials (SMFS) + Enter for the full title, or search setting/craft words. Tap a title to pin it as this book\'s tone (up to 8).',
      ja: '504 作を拼音頭文字 A–Z 順に収録。特徴・設定・妙筆を掲載。頭文字（SMFS）＋Enter で書名補完、設定／妙筆語でも検索可。作品名タップで本次の基調に指定（最大 8 作）。'
    },
    exportHint: {
      zh: '择一格式导出。TXT 为完整成书（含目录与正文）；正文 MD / 大纲 MD 分门别类；JSON 为工程存档，可再导入续改。',
      en: 'Choose a format. TXT is the full book; MD exports body / outline separately; JSON is a project archive you can re-import.',
      ja: '形式を選択。TXT は全文、MD は本文／大綱を別々に、JSON は再読込可能な保存データです。'
    },
    exportTip: {
      zh: '提示：几十万字的正文较大，复制/下载可能稍慢，请耐心等待。',
      en: 'Tip: a few hundred thousand words takes a moment to copy or download.',
      ja: 'ヒント：数十万字の本文は複製／保存に少し時間がかかります。'
    },
    genNote: {
      zh: '生成全程在本机完成，不联网、不调用任何 AI 接口。参考库取自公开榜单与设定资料的整理，只借鉴情感、结构与技法，全部为原创句子。',
      en: 'Everything is generated locally on your device — no network, no AI API. The reference library is drawn from public rankings and reference material; only structure and technique are borrowed, all sentences are original.',
      ja: '生成は端末内で完結し、通信や AI API は一切使用しません。参考庫は公開ランキング・資料の整理に基づき、構造と技法のみを借り、文はすべて独自です。'
    },
    pdfHint: {
      zh: 'PDF 为排版好的图文页，可直接下载到手机「文件」、电脑另存为，或分享到其它 APP；文字如需复制请用 TXT / Markdown。生成较大作品时会显示进度。',
      en: 'PDF pages are laid-out image pages: download to Files on mobile, Save As on desktop, or share to other apps. Use TXT / Markdown if you need selectable text. Progress is shown for large books.',
      ja: 'PDF はレイアウト済み画像ページです。スマホの「ファイル」へ保存、PC で名前を付けて保存、他アプリへ共有できます。文字をコピーしたい場合は TXT / Markdown をご利用ください。大きな作品では進捗を表示します。'
    },
    pdfBtn: { zh: '📕 PDF 成稿', en: '📕 Export PDF', ja: '📕 PDF 書き出し' },
    pdfScope: { zh: '导出范围', en: 'Scope', ja: '書き出し範囲' },
    backBtn: { zh: '← 返回上一页', en: '← Back', ja: '← 前のページへ' },
    styleCheck: { zh: '📝 文笔体检', en: '📝 Style Check', ja: '📝 文体検査' },
    planCard: { zh: '🎴 开场 / 收束卡', en: '🎴 Opening / Ending Cards', ja: '🎴 導入 / 結末カード' },
    engineLabel: { zh: '创作引擎', en: 'Creation Engine', ja: '創作エンジン' },
    engineOptAi: { zh: 'AI 创作引擎（重新构思故事，推荐）', en: 'AI Engine (re-conceives the story, recommended)', ja: 'AI 創作エンジン（物語を再構想・推奨）' },
    engineOptLocal: { zh: '本地规则引擎（原版备用）', en: 'Local Rule Engine (legacy fallback)', ja: 'ローカル規則エンジン（旧版・予備）' },
    aiProxyTitle: { zh: '大模型连接 · 已接通（可选自定义代理）', en: 'Model Connection · ready (optional custom proxy)', ja: '大模型接続 · 接続済み（任意で独自代理も可）' },
    aiChannelTip: {
      zh: '已接通：起笔时会从由大模型撰写的 ai-packs.json 构思包里，按题材抽取 3–5 套彼此独立的结构构思参与评估选优，再由本机引擎完成故事圣经、动态剧情状态机与正文扩写。全程零密钥，不向第三方发送任何请求。若你有自己的模型服务，可在下面填后端代理地址并启用，系统会优先走它；<b>API Key 只放在后端环境变量，本页面不保存、也不发送任何密钥</b>。构思包或代理不可用时自动回退本机引擎，作品照常生成。',
      en: 'Connected: each book draws 3–5 independent structural concepts from the model-written ai-packs.json, matched to the chosen genre, then the local engine evaluates them and builds the story bible, dynamic plot state machine and full prose. No keys, no third-party requests. If you run your own model service, fill in the proxy URL below and enable it — it takes priority; <b>the API key stays in server-side env vars only, this page never stores or sends any key</b>. If neither channel is available, creation falls back to the local engine automatically.',
      ja: '接続済み：起筆時に大模型が執筆した ai-packs.json から、題材に合う独立した構造構想を 3〜5 案抽出して評価・選優し、物語聖書・動的プロット状態機械・本文執筆はローカルエンジンが担います。鍵は一切不要で、第三者への送信もありません。独自のモデルサービスをお使いの場合は下欄に代理アドレスを入力して有効化すると優先されます。<b>API キーはサーバー側の環境変数のみに置き、このページは保存も送信も行いません</b>。いずれの経路も使えない場合はローカルエンジンへ自動的に戻り、創作はそのまま続きます。'
    },
    aiDossierTitle: { zh: 'AI 创作档案 · 本次构思', en: 'AI Dossier · this conception', ja: 'AI 創作記録 · 本次の構想' },
    aiEndpoint: { zh: '代理地址（/api/ai）', en: 'Proxy URL (/api/ai)', ja: '代理アドレス（/api/ai）' },
    aiEnable: { zh: '启用后端大模型代理', en: 'Enable backend LLM proxy', ja: 'バックエンド LLM 代理を有効にする' },
    aiSave: { zh: '保存设置', en: 'Save settings', ja: '設定を保存' },
    aiProbe: { zh: '测试连接', en: 'Test connection', ja: '接続をテスト' },
    resumeBtn: { zh: '⟳ 断点续写', en: '⟳ Resume', ja: '⟳ 続きから再開' },
    aiBookTitle: { zh: '🧠 本次故事圣经', en: '🧠 Story Bible', ja: '🧠 本次の物語聖書' }
  };

  /* 中文原文 → EN / 日本語（自动扫描界面文本，前缀的 emoji / 符号会保留） */
  var ROWS = [
    ['工作台', 'Workshop', '工房'], ['鸿篇工坊', 'Novel Forge', '鴻篇工房'], ['长篇', 'Novel', '長編'],
    ['起书 · 设定', 'New Book · Setup', '起書 · 設定'],
    ['构纲 → 规划 → 扩写 → 润色 → 交稿', 'Outline → Plan → Write → Polish → Deliver', '構綱 → 企画 → 執筆 → 推敲 → 納品'],
    ['书名', 'Title', '書名'], ['作者', 'Author', '著者'], ['题材', 'Genre', '題材'],
    ['主题（一句话）', 'Theme (one line)', '主題（一言）'], ['目标字数', 'Target words', '目標文字数'],
    ['卷数', 'Volumes', '巻数'], ['每卷章数', 'Chapters / vol.', '巻あたり章数'],
    ['每章场景数', 'Scenes / ch.', '章あたり場面数'],
    ['匹配方式（从 504 部网文里定本次基调）', 'Matching (tone from 504 works)', 'マッチ方法（504 作から基調を選ぶ）'],
    ['自动匹配（按题材随机匹配 1–5 部，同题材优先）', 'Auto (1–5 by genre, same genre first)', '自動（題材で 1–5 作、同題材優先）'],
    ['随机匹配（不按题材，504 部全库纯随机抽 1–5 部，每次起笔换一批）', 'Random (1–5 from all 504, fresh each run)', 'ランダム（全 504 作から 1–5 作、毎回入れ替え）'],
    ['自选匹配（只用自己在下方 A–Z 点选的作品）', 'Manual (only works you pick below)', '手動（下で選んだ作品のみ）'],
    ['半自动匹配（点选几部喜欢的，剩下由系统自动补齐到 1–5 部）', 'Semi-auto (your picks + system fills to 1–5)', '半自動（選択作＋システムが 1–5 作に補完）'],
    ['悬疑', 'Mystery', 'ミステリー'], ['玄幻', 'Fantasy', '玄幻'], ['都市', 'Urban', '都市'],
    ['科幻', 'Sci-Fi', 'SF'], ['历史', 'Historical', '歴史'], ['言情', 'Romance', '恋愛'],
    ['武侠', 'Wuxia', '武俠'], ['默认', 'Default', '既定'],
    ['精妙笔法 · 按作品精挑（A–Z）', 'Fine Craft · Pick by Work (A–Z)', '妙筆 · 作品で選ぶ（A–Z）'],
    ['参考库 · 504 部作品名单', 'Library · 504 Works', '参考庫 · 504 作'],
    ['生成说明与养料来源', 'About & Sources', '生成について・資料出典'],
    ['清空精挑', 'Clear picks', '選択を消去'],
    ['原著设定吸收（全网搜到的设定骨架）', 'Source Settings', '原作設定の吸収'],
    ['开启（注入境界体系／势力格局／地理哲学等设定）', 'On (realms / factions / geography)', 'ON（境界・勢力・地理など）'], ['关闭', 'Off', 'OFF'],
    ['原著技法吸收（整本书的结构级手法）', 'Source Craft', '原作技法の吸収'],
    ['开启（冰山留白／意象复调／去光环化／三重蜕变等）', 'On (iceberg / motifs / de-glamour / arcs)', 'ON（氷山・意象・脱英雄化・三段変化）'],
    ['情节密度', 'Plot density', '筋の密度'],
    ['丰富（主线 + 支线 + 小人物，多线交织）', 'Rich (main + subplots + minor roles)', '豊富（主線＋支線＋脇役）'],
    ['适中（保持主线推进）', 'Moderate (main line only)', '適中（主線中心）'],
    ['小人物高光', 'Minor-character moments', '脇役の見せ場'],
    ['标准（全书约 9 场动人情节）', 'Standard (~9 scenes)', '標準（約 9 場）'],
    ['少量（约 5 场）', 'Few (~5 scenes)', '少なめ（約 5 場）'],
    ['润色档位', 'Polish level', '推敲レベル'],
    ['精修（用词升级 + 标点规范）', 'Fine (wording + punctuation)', '精修（用語＋約物）'],
    ['轻修（保留原味）', 'Light (keep the voice)', '軽修（原文の味を保持）'],
    ['起笔成书', 'Write the book', '執筆開始'], ['重置', 'Reset', 'リセット'],
    ['成书 · 总览', 'The Book · Overview', '成書 · 概要'],
    ['大纲与规划', 'Outline & Plan', '大綱と構成'], ['正文分章', 'Chapters', '本文'], ['交稿导出', 'Export', '書き出し'],
    ['导入工程存档', 'Import project archive', '保存データを読込'],
    ['复制全书到剪贴板', 'Copy whole book', '全文をコピー'],
    ['下载 TXT 成书', 'Download TXT', 'TXT を保存'],
    ['下载正文 Markdown', 'Download body Markdown', '本文 MD を保存'],
    ['下载大纲与规划 MD', 'Download outline MD', '大綱 MD を保存'],
    ['下载工程存档 JSON', 'Download project JSON', 'JSON を保存'],
    ['共 504 部', '504 works', '全 504 作'],
    ['PDF · 下载 / 另存为 / 分享', 'PDF · Download / Save As / Share', 'PDF · 保存 / 名前保存 / 共有'],
    ['导出范围', 'Scope', '書き出し範囲'], ['全书正文', 'Whole book', '全文'], ['仅大纲与规划', 'Outline only', '大綱のみ'],
    ['下载 PDF（手机存到文件）', 'Download PDF (to Files)', 'PDF を保存（ファイルへ）'],
    ['另存为 PDF（电脑选位置）', 'Save As PDF (choose location)', '名前を付けて PDF 保存'],
    ['分享 PDF 到其它 APP', 'Share PDF to other apps', 'PDF を他アプリへ共有'],
    ['准备中…', 'Preparing…', '準備中…'],
    // 编辑器
    ['文章 & 剧本编辑器', 'Prose & Script Editor', '文章・脚本エディタ'],
    ['— 支持拖放、粘贴、格式检查、批量修改、导出', '— Drag & drop, paste, checks, fixes, export', '— 拖放・貼付・検査・一括修正・書き出し'],
    ['打开文件', 'Open file', 'ファイルを開く'], ['粘贴内容', 'Paste', '貼り付け'],
    ['格式检查', 'Checks', '形式検査'], ['快捷修改', 'Quick fixes', 'クイック修正'],
    ['查找', 'Find', '検索'], ['复制全文', 'Copy all', '全文コピー'],
    ['下载.txt', 'Download .txt', '.txt を保存'], ['下载.md', 'Download .md', '.md を保存'],
    ['下载 PDF', 'Download PDF', 'PDF を保存'], ['另存为', 'Save As', '名前を付けて保存'],
    ['分享', 'Share', '共有'], ['就绪', 'Ready', '準備完了'],
    ['替换', 'Replace', '置換'], ['全部', 'All', 'すべて'],
    ['TXT 纯文本', 'TXT plain text', 'TXT プレーンテキスト'], ['编码: UTF-8', 'Encoding: UTF-8', '文字コード: UTF-8'],
    ['格式检查结果', 'Check results', '検査結果'], ['应用全部修复', 'Apply all fixes', 'すべて修正'],
    ['快捷修改 — 点击即应用', 'Quick fixes — tap to apply', 'クイック修正 — タップで適用'],
    ['去除【画面】【字幕】', 'Remove [SCENE] / [SUB] tags', '【画面】【字幕】を除去'],
    ['删除所有【...】格式的舞台指示标签', 'Strip all bracketed stage directions', '【...】形式の指示をすべて削除'],
    ['统一标点符号', 'Normalize punctuation', '約物を統一'],
    ['英文标点 → 中文标点', 'Latin → CJK punctuation', '欧文約物 → 和文約物'],
    ['精简空白字符', 'Trim whitespace', '空白を整理'],
    ['去除多余空格、空行、统一换行', 'Remove extra spaces / blank lines', '余分な空白・空行を削除'],
    ['整理对话格式', 'Format dialogue', '会話書式を整理'],
    ['统一对话格式，精简多余空行', 'Unify dialogue, trim blank lines', '会話を揃え空行を整理'],
    ['字幕时间轴修复', 'Fix SRT timecodes', '字幕タイムコード修正'],
    ['修复 SRT 字幕格式问题', 'Repair SRT subtitle formatting', 'SRT 形式の不具合を修正'],
    ['Markdown 格式化', 'Format Markdown', 'Markdown 整形'],
    ['整理 Markdown 格式，清除多余标记', 'Tidy Markdown, drop stray marks', 'Markdown を整え余分な記号を除去'],
    ['JSON 格式化', 'Format JSON', 'JSON 整形'],
    ['美化/压缩 JSON 格式', 'Prettify / minify JSON', 'JSON を整形／圧縮'],
    ['统一换行符', 'Normalize line breaks', '改行コードを統一'],
    ['将所有换行统一为 LF (Unix格式)', 'Convert all line breaks to LF', '改行をすべて LF に統一'],
    ['关闭', 'Close', '閉じる'],
    ['查找...', 'Find...', '検索...'], ['替换为...', 'Replace with...', '置換後...'],
    ['📋 复制报告', '📋 Copy report', '📋 報告をコピー'],
    ['🎲 换一组', '🎲 Another set', '🎲 別の組'],
    ['← 返回上一页', '← Back', '← 前のページへ'],
    ['📝 文笔体检', '📝 Style Check', '📝 文体検査'],
    ['🎴 开场 / 收束卡', '🎴 Opening / Ending Cards', '🎴 導入 / 結末カード']
  ];
  var TEXT_MAP = {};
  ROWS.forEach(function (r) { TEXT_MAP[r[0]] = { en: r[1], ja: r[2] }; });

  function get() {
    try {
      var v = root.localStorage && root.localStorage.getItem(KEY);
      return LANGS.indexOf(v) >= 0 ? v : 'zh';
    } catch (e) { return 'zh'; }
  }
  function set(l) {
    if (LANGS.indexOf(l) < 0) return;
    try { if (root.localStorage) root.localStorage.setItem(KEY, l); } catch (e) { }
    emit(l);
  }
  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }
  function emit(l) {
    listeners.forEach(function (fn) { try { fn(l); } catch (e) { } });
    if (typeof document !== 'undefined') apply(l);
  }
  /** 按中文原文取当前语言译文；未收录则原样返回 */
  function tr(zh, l) {
    l = l || get();
    if (l === 'zh' || !zh) return zh;
    var s = String(zh);
    // 先整句匹配（有些词条自带破折号前缀），再剥离 emoji / 符号前缀匹配
    var hit = TEXT_MAP[s.trim()];
    if (hit && hit[l]) return hit[l];
    var m = /^[^\u3400-\u9FFF]*/.exec(s), pre = m ? m[0] : '';
    hit = TEXT_MAP[s.slice(pre.length).trim()];
    return hit && hit[l] ? pre + hit[l] : zh;
  }
  function t(key, l) {
    var d = DICT[key]; if (!d) return key;
    l = l || get();
    return d[l] || d.zh;
  }

  function renderSwitch(box, l) {
    if (!box) return;
    if (!box.childElementCount) {
      var h = '';
      LANGS.forEach(function (x) {
        h += '<button type="button" data-lang="' + x + '" title="' + NAME[x] + '">' + SHORT[x] + '</button>';
      });
      box.innerHTML = h;
    }
    if (!box.dataset.swBound) {
      box.dataset.swBound = '1';
      box.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('button[data-lang]') : null;
        if (b) set(b.getAttribute('data-lang'));
      });
    }
    Array.prototype.forEach.call(box.querySelectorAll('button[data-lang]'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-lang') === l);
    });
  }

  function scan(scope, l) {
    Array.prototype.forEach.call(scope.querySelectorAll('*'), function (el) {
      var tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'PATH') return;
      if (el.closest('[data-sw-skip]') || el.hasAttribute('data-i18n')) return;
      // 语言切换器与语言名标签由核心直接维护，不参与文本扫描
      if (el.closest('[data-lang-switch]') || el.hasAttribute('data-lang-name')) return;
      // 语义键优先（长段落提示）
      if (el.dataset.sw) { var d = DICT[el.dataset.sw]; if (d) el.textContent = d[l] || d.zh; return; }
      if (el.hasAttribute('placeholder')) {
        if (el.dataset.swPh0 == null) el.dataset.swPh0 = el.getAttribute('placeholder');
        el.setAttribute('placeholder', tr(el.dataset.swPh0, l));
      }
      if (el.hasAttribute('title') && !el.closest('[data-lang-switch]')) {
        if (el.dataset.swTi0 == null) el.dataset.swTi0 = el.getAttribute('title');
        el.setAttribute('title', tr(el.dataset.swTi0, l));
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.children.length) return;
      var txt = el.textContent;
      if (!txt || !txt.trim()) return;
      if (el.dataset.swZh0 == null) el.dataset.swZh0 = txt;
      el.textContent = tr(el.dataset.swZh0, l);
    });
  }

  function apply(l) {
    if (typeof document === 'undefined') return;
    l = LANGS.indexOf(l) >= 0 ? l : 'zh';
    document.documentElement.lang = l === 'zh' ? 'zh-CN' : l === 'ja' ? 'ja' : 'en';
    if (document.body) {
      document.body.classList.remove('lang-zh', 'lang-en', 'lang-ja');
      document.body.classList.add('lang-' + l);
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-lang-switch]'), function (b) { renderSwitch(b, l); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-lang-name]'), function (el) { el.textContent = NAME[l]; });
    // 首页已有自己的 data-i18n 三语字典：只同步状态与语义键，不重复全量扫描文本
    if (document.body && document.body.getAttribute('data-sw-auto') === 'off') {
      Array.prototype.forEach.call(document.querySelectorAll('[data-sw]'), function (el) {
        var d = DICT[el.dataset.sw]; if (d) el.textContent = d[l] || d.zh;
      });
      return;
    }
    var scopes = document.querySelectorAll('[data-sw-scope]');
    if (scopes.length) Array.prototype.forEach.call(scopes, function (s) { scan(s, l); });
    else if (document.body) scan(document.body, l);
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', function (e) {
      if (e.key === KEY || e.key === null) emit(get());
    });
    var boot = function () { apply(get()); };
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
      else boot();
    }
  }

  return {
    KEY: KEY, LANGS: LANGS, NAME: NAME, SHORT: SHORT, DICT: DICT, TEXT_MAP: TEXT_MAP,
    get: get, set: set, onChange: onChange, emit: emit, apply: apply, t: t, tr: tr,
    refresh: function () { apply(get()); }
  };
});
