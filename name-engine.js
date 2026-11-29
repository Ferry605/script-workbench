// ============================================================
// 角色命名引擎 name-engine.js
// 解决「每次生成都是林晚、陈默、苏辞」的问题：组合式取名 + 同篇去重 + 跨篇记忆
// 放置：与 gen.js 同目录；在 gen.js 之前引入
//   <script src="./name-engine.js?v=1"></script>
//   <script src="./gen.js?v=5"></script>
// 用法：NAME_GEN.take(2) / NAME_GEN.pool(20) / NAME_GEN.check([...])
// ============================================================
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NAME_GEN = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // 站点原来的 70 个名字：整名、名、尾字三个层级全部拉黑，避免换姓不换名
  var ORIGINAL = ['林晚','陈默','苏辞','周野','顾一帆','许知遥','沈青山','叶蓁','陆知行','江眠','韩江雪','方拾','白树','温言','程野','秦九','纪风','明月','老周','阿蛮','洛尘','祝晓','乔一','麦冬','聂海','路遥','柏舟','宋辞','季夏','顾城北','老纪','二两','半夏','铁蛋','糖水','小满','阿灿','老猫','崔胜利','王秀兰','李建国','赵春梅','孙德发','马长贵','郑桂香','何三炮','高挑儿','冯幺妹','许大茂','吕秀才','傅明理','齐纳言','聂小倩','封不平','桑无邪','党育红','盛半夏','边关月','池鱼','应长安','闻人夜','雕哥','水嫩儿','老白干','跑得快','崔莺莺','温吞水','祝英台','煤球','大嗓门','一撮毛','扁担'];

  var BANNED_FULL = {};
  var BANNED_GIVEN = {};   // 名（去掉姓）
  var BANNED_TAIL = {};    // 名的最后一个字
  ORIGINAL.forEach(function (n) {
    BANNED_FULL[n] = 1;
    var g = n.length >= 2 ? n.slice(1) : n;
    BANNED_GIVEN[g] = 1;
    BANNED_TAIL[g.charAt(g.length - 1)] = 1;
  });

  var SURNAMES = ('王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾萧田董袁潘于蒋蔡余杜叶程魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤常温康施文牛樊葛邢安齐易乔伍庞颜倪庄聂章鲁岳翟殷詹申欧耿关兰焦俞左柳甘祝包宁尚符舒阮柯纪梅童凌毕单季裴霍涂成苗谷盛曲翁冉骆蓝路游辛靳管柴蒙鲍华喻祁蒲房滕屈饶解牟艾尤阳时穆农司卓古吉缪简车项连芦麦褚娄窦戚岑景党宫费卜冷晏席卫米柏宗瞿桂全佟应臧闵苟邬边卞姬师和仇栾隋商刁沙荣巫寇桑郎甄丛仲虞敖巩明佘池查麻苑迟邝').split('');

  var GIVEN = {
    '1950m': ['建华','志强','国强','德福','长海','有田','金水','春林','铁山','来顺','满仓','守业','立本','振华'],
    '1950f': ['秀英','桂芳','玉兰','淑珍','凤霞','秀云','桂珍','玉梅','秀珍','兰英','春花','素芬','秀娥'],
    '1970m': ['军','伟','强','磊','涛','勇','刚','亮','波','辉','斌','超','鹏','东'],
    '1970f': ['芳','娟','敏','静','丽','燕','霞','红','梅','兰','洁','萍','玲','莉','艳'],
    '1990m': ['浩','宇','轩','晨','博','文','扬','昊','睿','哲','楠','毅'],
    '1990f': ['婷','欣','怡','悦','琳','瑶','璇','彤','露','薇','曦','琪'],
    '2005m': ['子墨','梓轩','俊熙','沐阳','奕辰','嘉禾','思远','亦然','宸','翊'],
    '2005f': ['梓涵','若曦','语彤','思琪','一诺','沐晴','知微','书瑶','念初','清越']
  };

  // 姓、名两段都过筛，返回 null 表示这个候选被规则否掉
  function build(surname, givens) {
    var g = givens[Math.floor(Math.random() * givens.length)];
    var name = surname + g;
    if (BANNED_FULL[name]) return null;
    if (BANNED_GIVEN[g]) return null;
    if (BANNED_TAIL[g.charAt(g.length - 1)]) return null;
    if (/[老阿小]/.test(g.charAt(0))) return null; // 不用"小X/老X"当正名
    return { name: name, surname: surname, given: g, tail: g.charAt(g.length - 1) };
  }

  // ---------- 跨篇记忆 ----------
  var MEM_KEY = 'ng-used-names';
  var memory = [];
  try {
    memory = JSON.parse(localStorage.getItem(MEM_KEY) || '[]') || [];
  } catch (e) { memory = []; }
  var memList = [];  // 退化模式（无 localStorage）
  function usedNames() { return memory.concat(memList); }
  function remember(names) {
    var now = Date.now();
    memory = memory.concat(names.map(function (n) { return { n: n, t: now }; }));
    memory = memory.slice(-600);
    memList = memList.concat(names.map(function (n) { return { n: n, t: now }; })).slice(-600);
    try { localStorage.setItem(MEM_KEY, JSON.stringify(memory)); } catch (e) {}
  }

  function eraKeys(era, gender) {
    if (era && GIVEN[era + gender]) return [era + gender];
    var all = Object.keys(GIVEN);
    return all.filter(function (k) {
      return (!era || k.indexOf(era) === 0) && (!gender || k.indexOf(gender) >= 0);
    });
  }

  /**
   * 生成 n 个互不冲突的名字
   * opt: {era:'1970'|'1990'|'2005', gender:'m'|'f', exclude:['已有名'], maxSameSurname:1, remember:true}
   */
  function pool(n, opt) {
    opt = opt || {};
    var exclude = opt.exclude || [];
    var banned = {};
    exclude.forEach(function (x) { banned[x] = 1; });
    usedNames().forEach(function (x) { banned[x.n] = 1; });

    var keys = eraKeys(opt.era, opt.gender);
    var out = [], surnames = {}, tails = {};
    // 已有角色占用的姓与尾字，先记进去，保证新名字不与它们撞
    exclude.forEach(function (x) {
      if (!x) return;
      surnames[x.charAt(0)] = 1;
      tails[x.charAt(x.length - 1)] = 1;
    });
    var maxSameSurname = opt.maxSameSurname == null ? 1 : opt.maxSameSurname;
    var tries = 0, cap = n * 400 + 2000;

    while (out.length < n && tries < cap) {
      tries++;
      // 八成用常见姓，两成用少见的：全员"邝/卜/师"会显得不像真人
      var s = Math.random() < 0.82
        ? SURNAMES[Math.floor(Math.random() * 70)]
        : SURNAMES[70 + Math.floor(Math.random() * (SURNAMES.length - 70))];
      var k = keys[Math.floor(Math.random() * keys.length)];
      var r = build(s, GIVEN[k]);
      if (!r) continue;
      if (banned[r.name]) continue;
      if ((surnames[r.surname] || 0) >= maxSameSurname) continue;
      if (tails[r.tail]) continue;               // 尾字不重复，避免"王军/李军"
      surnames[r.surname] = (surnames[r.surname] || 0) + 1;
      tails[r.tail] = 1;
      banned[r.name] = 1;
      out.push(r.name);
    }
    if (opt.remember !== false && out.length) remember(out);
    return out;
  }

  /** 取 k 个名字，带 exclude 时保证不撞已有名字 */
  function take(k, opt) {
    opt = opt || {};
    var got = pool(k, opt);
    if (got.length < k) {  // 约束太紧时放宽：允许同姓，仍不许重名
      var more = pool(k - got.length, { era: opt.era, gender: opt.gender, exclude: (opt.exclude || []).concat(got), maxSameSurname: 3, remember: opt.remember });
      got = got.concat(more);
    }
    return got;
  }

  /** 校验任意名单：重名 / 同姓过多 / 尾字重复 / 命中黑名单 / 最近用过 */
  function check(list) {
    var res = { duplicates: [], sameSurname: [], sameTail: [], blacklisted: [], recentlyUsed: [], ok: false };
    var seen = {}, sur = {}, tail = {};
    var recent = {};
    usedNames().forEach(function (x) { recent[x.n] = 1; });

    list.forEach(function (name) {
      name = String(name || '').trim();
      if (!name) return;
      if (BANNED_FULL[name] || BANNED_GIVEN[name.slice(1)]) res.blacklisted.push(name);
      if (recent[name]) res.recentlyUsed.push(name);
      if (seen[name]) res.duplicates.push(name);
      seen[name] = 1;
      var s = name.charAt(0), t = name.charAt(name.length - 1);
      sur[s] = (sur[s] || 0) + 1;
      tail[t] = (tail[t] || 0) + 1;
    });
    Object.keys(sur).forEach(function (k) { if (sur[k] > 1) res.sameSurname.push(k + '×' + sur[k]); });
    Object.keys(tail).forEach(function (k) { if (tail[k] > 1) res.sameTail.push(k + '×' + tail[k]); });
    res.ok = !res.duplicates.length && !res.blacklisted.length && !res.sameTail.length;
    return res;
  }

  function reset() {
    memory = []; memList = [];
    try { localStorage.removeItem(MEM_KEY); } catch (e) {}
  }

  return {
    pool: pool,
    take: take,
    check: check,
    reset: reset,
    register: remember,
    banned: { full: BANNED_FULL, given: BANNED_GIVEN, tail: BANNED_TAIL },
    stats: function () { return { used: usedNames().length, surnames: SURNAMES.length }; }
  };
});
