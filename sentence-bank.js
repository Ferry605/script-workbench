// ============================================================
// 句库扩容 + 句级去重 + 开头/结尾规划 sentence-bank.js
// 解决三件事：同一句反复出现、句子生硬、开头结尾没设计
// 放置：与 gen.js 同目录；在 gen.js 之后、app.js 之前引入
//   <script src="./gen.js?v=5"></script>
//   <script src="./sentence-bank.js?v=1"></script>
//   <script src="./app.js?v=5"></script>
// 说明：站点原本感官句 15 条、动作句 17 条、物证句 12 条、声音 15 条、
//      插话 12 条、收尾仅 6 条 —— 生成十几篇后必然重复。本文件把它们扩到 3–4 倍，
//      并对「已用过的句子」做最近记录，命中就换掉。
// ============================================================
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SENT = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  // ---------- 站点原有句库（用于识别"这句话是从句库里来的"） ----------
  var ORIG = {
    sensory: ['风把一个塑料袋吹到脚边，转了半圈才停。','头顶的灯闪了两下，像在打暗号。','空气里有油烟味，混着一点雨。','邻座的汤太烫，说话都带着哈气。','地上一摊没干的水渍，映着半个招牌。','空调滴水，滴在铁皮上，一声，一声。','阳光斜进来，把灰尘照得清清楚楚。','墙上的福字褪了色，倒着贴。','桌腿底下垫着半块砖，桌子不晃了。','玻璃上全是手印，最小的那枚在最上面。','烟灰缸满了，最上面那根还冒着烟。','一道光从没拉严的窗帘缝里切进来，正好切在脸上。','门口蹲着条狗，看人出来，甩了甩尾巴。','风灌进来，桌上的纸被吹到地上。','水龙头没关紧，一滴一滴，滴了很久。'],
    micro: ['她把杯子转了半圈，又转回去。','他把烟夹在指间，忘了点。','她笑到一半，笑不动了。','他用鞋尖碾了碾地上的烟头。','她把头发别到耳后，想了想，又放下来。','他数了三遍零钱，数出三个不同的数。','她把围巾往上拉了拉，又扯回原位。','他靠着墙，慢慢出溜下去半寸。','她把手机扣在桌上，屏幕朝下。','他打了个哈欠，打到一半变成叹气。','她用指甲刮了下杯沿，声音很小。','他把袖子卷上去，看了一眼，又放下来。','她推开门，手还搭在门把上，先看了眼屋里。','他咽了口唾沫，没出声。','她把鞋蹭了蹭门槛，进了屋。','他往旁边挪了挪，腾出点地方。','她把东西放在桌上，往他那边推了推。'],
    specific: ['第 27 次按响门铃。','1998 年的挂历还挂在墙上，停在那年 6 月。','杯沿有个缺口，正好冲着他。','外卖备注写着：放门口，别敲。','鞋是新的，鞋带已经起毛了。','票根上的日期，比她说的早一天。','门牌号被人用记号笔描过一遍。','钟停在 4:44，电池是好的。','钱包里那张合照，边角磨圆了。','四米长的收银条底下，压着一颗水果糖。','窗帘拉绳打了个死结。','共享单车的坐垫，被人调到最低。'],
    sound: ['冰柜的嗡嗡声忽然大了一拍。','远处有人放了一挂鞭炮，就三响。','楼上的脚步声，停在第七级台阶。','外卖柜「哐当」一声合上。','谁的手机在包里震，没人接。','隔壁电视在放天气预报。','卷帘门拉到一半，卡住了。','热水壶按下去，半天没响。','电梯到了，门开了，没人。','雨点砸遮阳棚，先是一下，然后连成片。','耳机里漏出半句歌，走调的。','风铃响了一声。没有风。','楼道里的声控灯灭了，漆黑一片。','电视突然关了，啪的一声。','门被带上，声音很轻，像怕吵醒谁。'],
    aside: ['——说真的，这事儿搁谁身上谁都得懵。','——别问，问就是命。','——这话我原样转述，一个字没改。','——行吧。','——你要是不信，我也没辙。','——后来我才想明白这半句。','——这一段，我演了好些年。','——记住这个细节，后面要考。','——到这里，故事本来该结束了。','——可惜没有。','——我知道你在等这句。','——不信去问当事人，当事人是我。'],
    closer: ['[黑屏。]','[画面淡出。]','[定格。]','[切。]','[光收了。]','[字幕缓缓升起。]']
  };

  // ---------- 扩充句库（新增，全部是能被看见/听见的具体物） ----------
  var NEW = {
    sensory: ['窗外的雨把路灯晕成一团，看不清几点了。','屋里有股旧木头的味道，一进门就撞上来。','暖气管里有水流过去，咕噜一声。','桌上的茶杯凉了，杯壁留着一圈茶渍。','日头从百叶窗里漏下来，一道一道，切在墙上。','楼道里的灯泡只剩一半亮，另一半黑着。','塑料袋在门槛上蹭了两下，没进去。','门口的垫子湿了半边，脚印压在脚印上。','灶台上的油星子还没擦，落了一层灰。','风扇转到最大，纸还是不动。','玻璃门外是热浪，推门那一下像撞进棉花里。','地砖缝里长了草，被人踩平了又长。','墙角的暖气片烫手，靠上去能听见水响。','天花板上有一块水痕，形状像谁的头。','窗台上的花枯了，土还是湿的。','车里全是烟味，坐垫凹下去一块。','路灯一盏亮一盏灭，隔一个亮一个。','巷口的积水映着天，踩过去就碎了。','桌上的日历翻到一半，被风吹回上一页。','冰箱门上贴满磁贴，最中间那张掉了一角。','外面在修路，机器一响，说话就得停。','床单洗得发白，中间磨出一块薄。','饭盒盖子上有水汽，一打开就往下滴。','铁门上的漆起皮了，手指一抠掉一片。','巷子里晾着被子，把光挡掉一半。','桌布上有块烫痕，像谁把烟放错了地方。','玻璃杯里剩一口水，浮着一点灰。','门口的鞋摆得整齐，只有一双是歪的。','夜里降温，玻璃上起了一层雾，能写字。','楼下的垃圾车来了，铁桶拖过地面，刺耳。'],
    micro: ['他把手在裤子上擦了擦，才伸出去。','她开口前先清了清嗓子，声音还是没出来。','他低头看表，其实表早就停了。','她把包带往上提了提，又放下。','他用指节敲了两下桌面，等人接话。','她站着没坐，手里那杯水一直没喝。','他把椅子往后挪了半尺，腿伸直。','她摸了摸口袋，摸出半张纸。','他把外套脱了又穿上，扣子只扣了一颗。','她低头笑了一下，抬头时脸已经平了。','他用筷子夹了三次，什么都没夹起来。','她把手机翻过来，又翻回去。','他抬手想敲门，手停在半空，落下去。','她往后靠，椅背发出一点响。','他把碗往里推了推，推到桌角。','她数了数人头，数到一半不数了。','他用袖子擦了擦镜片，越擦越糊。','她把手插进兜里，肩膀塌下来。','他站起身，又坐下，像想起什么。','她舔了下嘴唇，嘴唇已经干了。','他把窗开到一半，风进来，又关上。','她拿纸巾擦了桌子，擦的是同一个地方。','他盯着门口看了一会儿，门口没有人。','她把脚从鞋里退出来一半，又塞回去。','他往杯子里倒水，倒满了，还在倒。','她把话咽回去，改成一句"没事"。'],
    specific: ['票是 3 号车厢，他坐的是 8 号。','收据上写着两瓶，桌上只有一瓶。','手机显示 23:47，楼下的店早关了。','门锁有新的划痕，三道。','相框背面的日期，比照片那天晚一年。','他的身份证还压在抽屉最底下。','冰箱里只有半盒牛奶，保质期过了两天。','钥匙串上多了一把不认识的钥匙。','药盒上写着一天两次，格子只剩一格空的。','病历本的姓名被涂改过，底下那层还看得见。','窗台的灰上有一个指印，很新。','抽屉里那张欠条，金额改过一次。','桌上的信封没封口，邮票贴了两张。','走廊的监控探头，正对着这扇门。','他钱包里只剩三张，都是零钱。','衣柜里那件大衣，口袋是空的。','车票是单程的，回来的没有。','合同最后一页，签名用的是铅笔。','厨房的刀少了一把，刀架还湿着。','一张便利贴写着"明天再说"，字迹是别人的。','他左手无名指有一圈白，戒指刚摘。','账本上有一页被撕掉，边缘还留着。','门口的两双鞋，一双朝外一双朝里。','桌上的水杯是热的，人已经走了。','通话记录里最后一通，打了 4 秒。','她的行李还在，护照不见了。'],
    sound: ['楼道的门被风带了一下，又弹回来。','有人在楼下喊名字，喊了三声，没人应。','水开了，壶盖跳了两下。','手机在桌上震，震完又震。','远处有火车过，窗玻璃跟着响。','勺子碰到碗沿，叮的一声。','楼道尽头有人在拖东西，一下一下。','电视里在放广告，声音忽然大了。','雨停了，屋檐还在滴水。','楼道里传来脚步，到门口停住了。','风扇叶片上缠着什么，转起来有杂音。','楼下的卷帘门拉下来，铁皮刮着地。','有人在敲隔壁的门，很轻，很规律。','冰箱压缩机启动，嗡的一声。','电话铃响了一声就断了。','打火机打了两次，第二次才着。','窗外的蝉叫一阵停一阵，像在换气。','楼板上有弹珠落地的声音，一下一下。','收音机跑台了，全是雪花声。','门口的感应灯亮了，没有人。'],
    aside: ['——这事我后来问过，没人说得清。','——你别急着下结论。','——我当时就在旁边，我记得清楚。','——话是这么说，可她不是那个意思。','——后面这句，我是听来的。','——听着像编的，可它真发生了。','——换谁都得愣一下。','——我到现在也没弄明白。','——这不算完。','——那天的雨，我记得比什么都清楚。','——说白了，就是没人肯先说。','——你要问我信不信，我信一半。','——这事儿，得从一双鞋说起。','——我妈后来提过一回。','——这话说出口，就收不回来了。','——当时谁也没想到。','——我承认，我记错了。','——那年冬天特别长。','——剩下的，我不敢说。','——就这样，一直拖到今天。'],
    closer: ['[镜头停在那把空椅子上。]','[门关上的声音，比说话响。]','[画面停在半开的抽屉上。]','[最后是水声，别的都听不见了。]','[灯灭了，屏幕还亮着。]','[镜头往后拉，人越来越小。]','[他的影子先出了画。]','[字幕：三年后。]','[画面停在没喝完的那杯水上。]','[镜头对着门口，等了很久。]','[最后一句没说完，画面先黑了。]','[声音先没了，画面还在。]','[镜头贴着地面，拍到一双鞋。]','[窗帘被风吹开一角，然后静了。]','[定格在他抬起的手上。]','[镜头摇过去，那里没有人。]','[最后一帧是一张空的桌子。]','[黑屏，只剩呼吸声。]']
  };

  // 句子 → 类别 的索引；同时建一份按长度降序的全量表，用于行内匹配
  var CANON = {}, ALL = [];
  [ORIG, NEW].forEach(function (bank) {
    Object.keys(bank).forEach(function (k) {
      bank[k].forEach(function (s) {
        var t = s.trim();
        CANON[t] = k;
        if (ALL.indexOf(t) < 0) ALL.push(t);
      });
    });
  });
  ALL.sort(function (a, b) { return b.length - a.length; });

  // ---------- 已用句记忆（最近 400 条，防跨篇重复） ----------
  var KEY = 'sent-used';
  var usedArr = [];
  try { usedArr = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) {}
  function usedMap() {
    var m = {};
    usedArr.forEach(function (x) { if (x && x.s) m[x.s] = 1; });
    return m;
  }
  function mark(s) {
    usedArr.push({ s: s, t: Date.now() });
    usedArr = usedArr.slice(-400);
    try { localStorage.setItem(KEY, JSON.stringify(usedArr)); } catch (e) {}
  }

  /** 取一句该类别里最近没用过的 */
  function fresh(cat, avoid) {
    var pool = (NEW[cat] || []).concat(ORIG[cat] || []);
    // 打乱后取第一句没被用过的，避免随机会一直撞回同一句
    pool = pool.slice().sort(function () { return Math.random() - 0.5; });
    for (var i = 0; i < pool.length; i++) {
      if (!avoid[pool[i]]) { mark(pool[i]); return pool[i]; }
    }
    return null;
  }

  /**
   * 句级去重：把文本里"最近用过"的句库句子换掉
   * 返回 {text, replaced}
   */
  function dedupe(text) {
    var avoid = usedMap();
    var replaced = 0;
    // 站点会把细节句嵌进段落中间（如 "……。 风铃响了一声。 后文"），
    // 所以不能只按整行比对，必须逐行扫出所有命中的句库句子。
    var out = String(text || '').split('\n').map(function (line) {
      if (!line) return line;
      var hits = [];
      for (var i = 0; i < ALL.length; i++) {
        if (line.indexOf(ALL[i]) >= 0) hits.push(ALL[i]);
      }
      if (!hits.length) return line;
      var res = line;
      hits.forEach(function (s) {
        var cat = CANON[s];
        if (!cat) return;
        if (avoid[s]) {                     // 这句最近已经用过
          var alt = fresh(cat, avoid);
          if (alt) {
            res = res.split(s).join(alt);
            avoid[alt] = 1;
            replaced++;
          }
        } else {
          mark(s);
          avoid[s] = 1;
        }
      });
      return res;
    }).join('\n');
    dedupe.lastReplaced = replaced;
    return out;
  }

  function pickSlots(slots, n) {
    var idx = slots.slice(), out = [];
    while (out.length < n && idx.length) out.push(idx.splice(Math.floor(Math.random() * idx.length), 1)[0]);
    return out;
  }

  /** 站点里 vitalize() 未被调用，扩容句库必须主动注入才能真正生效；
   *  每篇补 2–3 句「最近没用过」的细节，fresh() 同时写入已用记录。 */
  function enrich(text) {
    var lines = String(text || '').split('\n');
    var slots = [];
    lines.forEach(function (l, i) {
      var t = l.trim();
      if (!t || t.length < 12) return;
      if (/^[【\[]/.test(t) && /[】\]]$/.test(t)) return;
      slots.push(i);
    });
    if (!slots.length) return { text: lines.join('\n'), added: 0 };
    var avoid = usedMap();
    var n = 2 + (Math.random() < 0.5 ? 1 : 0);
    var cats = ['sensory', 'micro', 'specific', 'sound'];
    var adds = [];
    for (var j = 0; j < n; j++) {
      var s = fresh(cats[Math.floor(Math.random() * cats.length)], avoid);
      if (s) { avoid[s] = 1; adds.push(s); }
    }
    if (!adds.length) return { text: lines.join('\n'), added: 0 };
    // 从后往前插，避免索引位移；前后各留一个空行，保持段落呼吸感
    pickSlots(slots, adds.length).sort(function (a, b) { return b - a; })
      .forEach(function (pos, k) { lines.splice(pos + 1, 0, '', adds[k], ''); });
    return { text: lines.join('\n'), added: adds.length };
  }

  /** 统一处理：先替换已用过的旧句，再补新句；海龟汤只去重不注入，保持谜题严谨 */
  function process(text) {
    dedupe.lastReplaced = 0;
    var t = dedupe(text);
    if (/【汤面】|【汤底/.test(t)) {
      process.lastReplaced = dedupe.lastReplaced;
      process.lastAdded = 0;
      return t;
    }
    var r = enrich(t);
    process.lastReplaced = dedupe.lastReplaced;
    process.lastAdded = r.added;
    return r.text;
  }

  /** 在文本内部找重复的 8–12 字短语，用来抓"句式复读" */
  function repeats(text, n) {
    n = n || 9;
    var s = String(text || '').replace(/\s/g, '');
    var map = {}, hits = [];
    for (var i = 0; i + n <= s.length; i++) {
      var g = s.substr(i, n);
      map[g] = (map[g] || 0) + 1;
    }
    Object.keys(map).forEach(function (g) {
      if (map[g] > 1) hits.push({ phrase: g, count: map[g] });
    });
    return hits.sort(function (a, b) { return b.count - a.count; }).slice(0, 12);
  }

  /** 生硬度体检：书面词、名词化、句长、对白比例 */
  function stiffness(text) {
    var t = String(text || '');
    var issues = [];
    var formal = t.match(/因此|然而|此外|综上|从而|进而|基于|针对|进行了|作出了|产生了|存在着|使得|予以/g) || [];
    if (formal.length) issues.push({ type: '书面连接词/名词化', count: formal.length, samples: formal.slice(0, 6) });

    var sents = t.split(/[。！？]/).filter(function (x) { return x.trim().length; });
    var long = sents.filter(function (x) { return x.length > 40; }).length;
    var shortRate = sents.filter(function (x) { return x.length <= 12; }).length / (sents.length || 1);
    if (sents.length && long / sents.length > 0.25) issues.push({ type: '长句过多', value: (long / sents.length * 100).toFixed(0) + '%' });
    if (sents.length && shortRate < 0.2) issues.push({ type: '短句过少', value: (shortRate * 100).toFixed(0) + '%' });

    var de = t.match(/的/g) || [];
    if (t.length > 300 && de.length / t.length > 0.045) issues.push({ type: '"的"密度过高', value: de.length });

    var dialogue = (t.match(/「[^」]*」|"[^"]*"/g) || []).join('').length;
    if (t.length > 500 && dialogue / t.length < 0.05) issues.push({ type: '几乎没有对话', value: (dialogue / t.length * 100).toFixed(0) + '%' });

    return { score: Math.max(0, 100 - issues.length * 18), issues: issues, sentences: sents.length };
  }

  // ---------- 开头 / 结尾 规划器 ----------
  var OPEN = {
    action: function (x) { return '从动作的中途开始：' + x.who + '正在' + x.doing + '，被' + x.interrupt + '打断。第一句不要交代时间地点。'; },
    object: function (x) { return '从一件不该出现在这里的物件开始：' + x.obj + '摆在' + x.place + '，先不解释它是谁的。'; },
    dialogue:  function (x) { return '从对话的第三句开始，前两句不给读者；第一句必须是' + x.who + '说的，且答非所问。'; },
    deadline: function (x) { return '从一个明确的时限开始：' + x.deadline + '之前必须' + x.task + '，第一句就报时间。'; }
  };
  var END = {
    unfinished: function (x) { return '停在一个没做完的动作上：' + x.who + '的手停在' + x.obj + '上，没落下去。'; },
    halfLine:  function (x) { return '停在一句没说完的话上：' + x.who + '说“' + x.half + '”，后半句被打断。'; },
    evidence:  function (x) { return '停在一件物证的定格上：' + x.obj + '的状态与开头相反（开头是满的，结尾是空的）。'; },
    reveal:    function (x) { return '给一条新信息但不解释后果：' + x.reveal + '，写完就停。'; }
  };

  /**
   * 生成"开场卡 + 收束卡"
   * opt: {who, doing, interrupt, obj, place, deadline, task, half, reveal}
   */
  function plan(opt) {
    opt = opt || {};
    var fill = {
      who: opt.who || '主角', doing: opt.doing || '收拾东西', interrupt: opt.interrupt || '一个电话',
      obj: opt.obj || '一只碗', place: opt.place || '桌上', deadline: opt.deadline || '今晚十二点',
      task: opt.task || '把话说明白', half: opt.half || '其实那天', reveal: opt.reveal || '门是从里面锁上的'
    };
    var ok = Object.keys(OPEN), ek = Object.keys(END);
    var o = ok[Math.floor(Math.random() * ok.length)];
    var e = ek[Math.floor(Math.random() * ek.length)];
    return {
      opening_type: o, opening: OPEN[o](fill),
      ending_type: e, ending: END[e](fill),
      echo: '结尾必须回到开场的那件物（' + fill.obj + '）或那个动作，且状态改变一次；不许另起新意象收尾。',
      card: '【开场卡】' + o + '：' + OPEN[o](fill) + '\n'
        + '【收束卡】' + e + '：' + END[e](fill) + '\n'
        + '【呼应条款】' + '结尾必须回到开场的那件物（' + fill.obj + '）或那个动作，且状态改变一次；不许另起新意象收尾。'
    };
  }

  // ---------- 外挂：接管 freshExample，自动句级去重 ----------
  /** 接管示例与成文两个入口；两者都返回 {text,style}，去重后打标记避免重复处理 */
  function wrap() {
    var names = ['freshExample', 'freshArticle'], n = 0;
    names.forEach(function (name) {
      var orig = root[name];
      if (typeof orig !== 'function' || orig.__wrapped) return;
      var fn = function () {
        var r = orig.apply(this, arguments);
        if (r && typeof r.text === 'string' && !r.__deduped) {
          r.text = process(r.text);
          r.replaced = process.lastReplaced || 0;
          r.added = process.lastAdded || 0;
          r.__deduped = true;
        }
        return r;
      };
      fn.__wrapped = true;
      root[name] = fn;
      n++;
    });
    return n;
  }

  wrap();   // 自动接管，页面无需再手动调用
  return {
    dedupe: dedupe, enrich: enrich, process: process, repeats: repeats,
    stiffness: stiffness, plan: plan, wrap: wrap, fresh: fresh,
    has: function (s) { return !!CANON[String(s || '').trim()]; },
    reset: function () { usedArr = []; try { localStorage.removeItem(KEY); } catch (e) {} },
    counts: function () {
      var o = {}; Object.keys(ORIG).forEach(function (k) { o[k] = ORIG[k].length + '/' + NEW[k].length; });
      return o;
    }
  };
});
