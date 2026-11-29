/* ============================================================
 * 长篇小说工坊 · 生成引擎 novel.js
 * 分层流程：设定 → 世界观/人物 → 分卷大纲 → 章节剧情规划 →
 *           逐章扩写 → 全书润色优化 → 导出交稿
 * 纯前端、可独立运行（Node 下亦可 require 做测试）。
 * 无外部 API；采用"素材池 + 槽位组合 + 伏笔线索 + 去重"的确定性生成。
 * ============================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Novel = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- 基础工具 ---------------- */
  function pick(a, rnd) { return a[Math.floor((rnd || Math.random)() * a.length)]; }
  function pickN(a, n, rnd) {
    const r = rnd || Math.random, c = a.slice(), o = [];
    while (o.length < n && c.length) o.push(c.splice(Math.floor(r() * c.length), 1)[0]);
    return o;
  }
  function shuffle(a, rnd) { const r = rnd || Math.random; return a.slice().sort(function () { return r() - 0.5; }); }
  function countChars(s) { return (s || '').replace(/\s/g, '').length; }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /* ---------------- 素材库 ---------------- */
  const GENRES = {
    '玄幻': { places: ['青云宗', '幽冥谷', '万兽山脉', '天衍城', '上古遗迹', '灵田'], factions: ['宗门', '世家', '魔族', '散修联盟', '朝廷'], power: ['灵根', '功法', '灵石', '丹药', '法宝'], conflict: ['宗门大比', '秘境争夺', '师门血仇', '正邪之争'], objects: ['一枚残缺玉佩', '一卷古旧功法', '一颗内丹', '一柄断剑', '一枚储物戒'] },
    '都市': { places: ['写字楼', '老城区', '商圈', '出租屋', '医院', '咖啡馆'], factions: ['家族企业', '创业公司', '投资人圈', '老街坊'], power: ['人脉', '资金', '履历', '房本'], conflict: ['商业竞争', '家族联姻', '职场倾轧', '旧友重逢'], objects: ['一份合同', '一张名片', '一部旧手机', '一本存折', '一枚婚戒'] },
    '悬疑': { places: ['老旧小区', '废弃医院', '雨夜车站', '孤岛别墅', '档案馆'], factions: ['刑警队', '私家侦探', '神秘组织', '受害者家属'], power: ['线索', '证词', '监控', '档案'], conflict: ['连环谜案', '旧案重启', '身份疑云', '密室困局'], objects: ['一张旧照片', '一封匿名信', '一把钥匙', '一段录音', '一本日记'] },
    '科幻': { places: ['空间站', '赛博都市', '火星基地', '深空飞船', '地下城'], factions: ['星际联盟', '反抗军', '巨型企业', 'AI 意识体'], power: ['源能', '机甲', '基因改造', '量子通信'], conflict: ['文明存亡', '意识觉醒', '资源战争', '时间悖论'], objects: ['一枚数据芯', '一艘旧飞船', '一份基因图谱', '一段加密讯号', '一块能量核心'] },
    '历史': { places: ['皇城', '边关', '江南水乡', '朝堂', '战场'], factions: ['皇室', '世家', '边军', '江湖门派'], power: ['兵权', '圣旨', '人脉', '粮草'], conflict: ['王朝更迭', '边关战事', '朝堂党争', '和亲远嫁'], objects: ['一道圣旨', '一枚虎符', '一封密信', '一块玉玺', '一卷舆图'] },
    '言情': { places: ['大学校园', '旧书店', '海边城市', '合租公寓', '婚礼现场'], factions: ['两个家庭', '同事圈', '老同学'], power: ['真心', '误会', '门第', '时间'], conflict: ['暗恋成真', '异地分离', '家族反对', '破镜重圆'], objects: ['一封情书', '一条手链', '一张电影票', '一本交换日记', '一把旧吉他'] },
    '武侠': { places: ['名门大派', '客栈', '古道', '竹林', '镖局'], factions: ['正派盟主', '魔教', '镖行', '隐世门派'], power: ['内力', '剑法', '轻功', '暗器'], conflict: ['武林大会', '门派血仇', '争夺秘籍', '护镖任务'], objects: ['一本剑谱', '一枚令牌', '一壶老酒', '一块玉牌', '一封挑战书'] },
    '默认': { places: ['小城', '旧街道', '火车站', '老宅院', '江边'], factions: ['街坊', '旧同事', '家人', '陌生来客'], power: ['手艺', '信誉', '积蓄', '人脉'], conflict: ['旧事重提', '生计难题', '亲情裂痕', '意外重逢'], objects: ['一只旧怀表', '一封没寄的信', '一张全家福', '一把钥匙', '一本旧账本'] }
  };

  const SURNAMES = ['林', '陈', '苏', '周', '顾', '许', '沈', '叶', '陆', '江', '韩', '白', '程', '秦', '纪', '方', '温', '宋', '季', '谢', '萧', '楚', '燕', '裴', '卫', '孟', '柳', '殷', '洛', '夏'];
  const GIVEN_M = ['青山', '知行', '长风', '照野', '景行', '砚舟', '惊澜', '云舟', '临川', '归鸿', '望舒', '之恒', '砚清', '未央', '悬铃', '知远', '策', '珩', '峥', '澈'];
  const GIVEN_F = ['晚', '知遥', '眠', '江雪', '蓁', '拾光', '半夏', '明月', '晓', '糖', '晴', '宛', '清和', '照微', '絮', '棠', '薇', '宁', '沅', '止'];
  const ROLES = ['捕快', '书生', '侠女', '商人', '郎中', '镖师', '学徒', '河工', '账房', '绣娘', '守夜人', '说书人', '船工', '琴师', '画师', '门房', '教习', '游医', '铁匠', '樵夫', '工程师', '记者', '律师', '医生', '教师', '店员', '骑手', '导演', '程序员', '护士'];
  const TRAITS = ['沉稳寡言', '心思细密', '性子急', '外冷内热', '爱较真', '随和不争', '执拗', '通透世故', '憨直', '要强', '慢热', '乐观', '敏感', '克制', '倔强', '温吞'];
  const DESIRES = ['查出真相', '守护一个人', '洗刷冤屈', '还清旧债', '守住家业', '寻回失物', '报答恩情', '证明自己', '离开此地', '重逢故人', '了却心愿', '护一方平安'];
  const FLAWS = ['太过信任旁人', '放不下执念', '不肯示弱', '怕欠人情', '记仇', '优柔寡断', '逞强', '不敢开口', '死要面子', '心软', '多疑', '逃避', '自负'];
  const SECRETS = ['那段往事另有隐情', '一直瞒着家人', '身上背着旧案', '真正的心愿从未说出口', '与对手有血缘牵连', '当年做了错误的选择', '手里握着关键证据', '身份并非表面那样'];
  const ARCS = ['从逃避到担当', '从猜忌到信任', '从软弱到坚定', '从执念到放下', '从孤独到懂得依靠', '从莽撞到沉稳', '从复仇到宽恕', '从自保到守护他人'];
  const TIMES = ['清晨', '晌午', '黄昏', '入夜', '子时', '雨夜', '雪后', '月初', '年末', '节前', '战后', '大病初愈那日'];
  const WEATHER = ['晴', '阴', '细雨', '大风', '薄雾', '落雪', '闷热', '霜寒'];
  const MOODS = ['平静', '压抑', '焦灼', '微醺', '悲凉', '松快', '紧绷', '怅然'];

  /* ---- 人物具体化素材：外貌 / 习惯动作 / 声音 / 随身物 / 印记 ---- */
  const APPEARANCE = ['身形瘦削，肩背微微前倾', '个子不高却站得笔直，眉眼清亮', '面颊微丰，脸色总是偏白', '鬓角提早斑白，眼角有细密的纹', '身量高挑，走路时步子很大', '生得敦实，手掌宽厚有力', '眉目柔和，看着比实际年岁年轻', '颧骨略高，下颌线绷得很紧', '一头短发剪得利落，眼神沉静', '皮肤是常年在外奔波晒出的深褐'];
  const CLOTHES = ['一件洗得发白的旧长衫', '深色对襟，袖口磨出了毛边', '熨得平整却已过时的西装', '半旧的夹克，拉链坏了一半', '素色布衣，腰间系一根旧带', '一身不合身的深色制服', '领口很紧的衬衣，扣到最上一颗', '鞋面沾着洗不掉的旧泥'];
  const HABIT = ['说话时总用指节轻叩桌面', '紧张时会不自觉地摩挲袖口', '思考时把一枚硬币在指间翻转', '听人说话时微微侧着头', '沉默时会低头看自己的手', '习惯把东西摆得横平竖直', '走路时数着步子走，步伐极匀', '笑之前先轻轻吸一口气', '逢人先欠身半寸，礼数周全', '把要说的话在唇边先过一遍'];
  const VOICE = ['声音低沉，话不多', '语调平缓，听不出起伏', '嗓音有些沙哑', '说话快，尾音却总拖着', '开口前先笑一声', '声音清亮，落地有声', '语气温和，字句却不肯让', '嗓门不大，字字清楚'];
  const CARRY = ['一块磨得发亮的旧怀表', '一串钥匙，其中一把已经锈住', '一支笔帽咬扁了的旧笔', '一张边角卷起的照片', '半块没吃完的干粮', '一只修补过的皮夹', '一方叠得整齐的手帕', '一本写满批注的旧册子'];
  const MARK = ['左手虎口有一道旧疤', '食指第一节因常年握笔微微变形', '左眉尾断了一小截', '走路时右腿比左腿慢半拍', '耳后有一颗黑痣', '指甲修得极短，掌心有薄茧', '后颈有一片被晒褪的肤色', '一笑起来眼角那道疤就跟着动'];

  /* ---- 镜头意象池：远景 + 留白，暗示事件走向，给读者遐想 ---- */
  const VISTA = {
    '玄幻': [
      '远远望去，山门上空那道常年不散的云，今日忽然散了',
      '后山的古树上，最后一片叶子落尽，枝头空空',
      '山脚下的溪流一夜之间浅了半尺，露出淤黑的泥',
      '天边那颗最亮的星，被云吞了进去，久久没有再出来'
    ],
    '都市': [
      '在城市的另一头，一缕乌黑的烟缓缓升起，渐渐漫过楼顶',
      '写字楼的灯一层层熄灭，只剩最顶那一间还亮着',
      '高架桥上的车流凝住了，红灯连成一条不动的线',
      '街角那家开了十几年的铺子，今夜第一次拉下了卷帘门'
    ],
    '悬疑': [
      '在城的另一头，一缕黑烟从废弃的楼顶升起，无声无息',
      '雨停了，屋檐的水还在滴，一滴一滴落进黑里',
      '远处传来警笛，由远及近，又在某个路口骤然停住',
      '那条街的路灯坏了一盏，正好在拐角的位置'
    ],
    '科幻': [
      '空间站的舷窗外，那颗恒星的光忽然暗了一个刻度',
      '城市的穹顶上，一道细微的裂痕正缓缓愈合',
      '深空里，那艘失联的船重新亮起了导航灯',
      '数据屏上的曲线归了零，绿色的一行字静静闪着'
    ],
    '历史': [
      '城头那面旗，在风里卷了又卷，始终没有落下来',
      '驿道的尽头，一匹快马去得急，尘土久久不散',
      '宫墙的影子一寸寸移过台阶，天就要黑了',
      '边关的烽火台上，烟升起又熄，像在报着什么'
    ],
    '言情': [
      '海边的灯一盏盏灭了，只剩潮水还在一遍遍上来',
      '那扇窗的灯亮了一夜，天快亮时才暗下去',
      '街对面的店里，放着那首他们都很熟的旧歌',
      '雨后的台阶上，两串脚印并着，到门口就断了'
    ],
    '武侠': [
      '古道尽头的那家客栈，招牌在风里轻轻晃着',
      '远处的山道上，一骑绝尘，转眼没了影子',
      '竹林里最后一片叶子落下来，四下静得发空',
      '客栈的灯熄了大半，只剩柜台那一盏还亮着'
    ],
    '默认': [
      '在城的另一头，一缕乌黑的烟缓缓升起，谁也说不清那是什么',
      '江面上的雾散了又聚，对岸的灯火忽明忽暗',
      '老街尽头那盏路灯，今夜似乎比往常暗了些',
      '火车站的钟摆照旧走着，站台却空了大半'
    ]
  };

  const BEATS = {
    opening: ['铺陈环境，交代时间地点', '以一个不寻常的细节开场', '人物独处，心事浮现', '用一段对话直接切入矛盾'],
    develop: ['推进线索，人物各怀心思', '一次试探与反试探', '旧事被提起，气氛骤变', '做出一个艰难的决定', '意外来客打乱计划', '两个目标发生冲突'],
    climax: ['矛盾正面爆发', '真相撕开一角', '关键抉择摆在眼前', '隐藏的势力现身', '计划失败，逼入死角'],
    turn: ['出现反转，局势改写', '盟友露出另一面', '一件旧物揭开秘密', '意料之外的援手', '信任瞬间崩塌'],
    close: ['尘埃落定，留下余味', '埋下下一章的钩子', '以物件/场景呼应开头', '一句台词收束情绪', '悬念戛然而止']
  };

  const THREADS = [
    '那件一直没人提起的旧事', '一枚来历不明的信物', '某人刻意回避的过往',
    '一封没有署名的信', '一份被藏起来的账目', '一句多次出现的口头禅',
    '一个反复出现的地点', '一段被篡改的记录', '常年随身的那件旧物'
  ];

  /* 句子池：每类多条模板，全部参数化（c 为上下文），组合后重复率极低 */
  const SENTENCES = {
    scene: [
      c => c.time + '的' + c.place + '，天色' + c.weather + '。' + c.hero + '站在那里，半天没动。',
      c => c.place + '的门虚掩着，风从缝里挤进来，带着' + c.weather + '的气息。',
      c => '天色' + c.time + '，' + c.place + '渐渐静了下来，只剩零星几个影子还在晃动。',
      c => c.hero + '赶到' + c.place + '时，天正' + c.weather + '。一路上，' + c.hero + '把要说的话在心里过了好几遍。',
      c => '这一带的' + c.place + '，来来去去就那么些人，谁跟谁有过节，闭着眼都数得清。',
      c => c.weather + '天里，' + c.place + '显得比平日更冷清些。' + c.hero + '踩着石阶走进去，脚步声在空荡的屋里回响。',
      c => '有人把' + c.object + '落在了' + c.place + '，一连几日没人来取，像是在等一个特定的人。',
      c => c.time + '时分，' + c.place + '的灯一盏盏亮起来。' + c.hero + '抬头看了一眼，心里数着还剩几盏没亮。',
      c => c.place + '靠着一条窄巷，墙皮剥落，露出里头发黑的砖。雨一停，墙根就渗出一片深色的水印。',
      c => '进了' + c.place + '，先闻到一股潮气。窗是朝北开的，光斜斜地进来，把桌上的灰照得一清二楚。',
      c => '这一带的屋檐压得很低，抬头只见窄窄一条天。' + c.time + '的风穿过巷子，卷起地上的几张废纸。',
      c => c.place + '外头停着几辆车，车身蒙了层薄灰。看门的人靠在椅背上打盹，听见脚步，也只抬了抬眼。'
    ],
    /* 人物特写：用角色专属的外貌/衣着/习惯/声音/持物，让每个角色具体可辨 */
    portrait: [
      c => c.focus + '穿' + c.focusCloth + '，' + c.focusAppearance + '。' + c.focus + c.focusHabit + '，像是在等的不是人，是一个说法。',
      c => c.focus + '把' + c.focusCarry + '握在手里，指节因为用力微微发白。这物件跟了' + c.focus + '许多年，边角早被磨得发亮。',
      c => c.focusMark + '。' + c.focus + '说话时' + c.focusVoice + '，句与句之间总留着一点空，好像后半句要留给对方自己补。',
      c => '若只看' + c.focus + '站在那里的样子，' + c.focusAppearance + '，穿' + c.focusCloth + '，与旁人并无两样。可' + c.focus + c.focusHabit + '时，那点不同就藏不住了。',
      c => c.focus + '抬眼时，' + c.focusAppearance + '在半明半暗里显出来。' + c.focusVoice + '地开口，先叫了一声对方的名字。'
    ],
    /* 镜头式空镜：远景 + 留白暗示，不把话说满，给读者遐想空间 */
    cinematic: [
      c => c.vista + '。没有人说这算什么预兆，可看见的人，心里都沉了一下。',
      c => '把目光从' + c.place + '移开，望向远处——' + c.vista + '。这一幕无人提起，却像是把整件事的结局先摆了出来。',
      c => c.vista + '。城里的人照旧赶路、讨价、关门，谁也没有多看一眼。',
      c => '很多年以后再回想，人们记得的不是那天说过的话，而是' + c.vista + '。',
      c => '同一时刻，' + c.vista + '。这里的人还不知道，那边的事已经成了定局。'
    ],
    action: [
      c => c.hero + '把' + c.object + '放到桌上，手指在桌沿敲了两下。',
      c => c.hero + '转过身，目光在' + c.other + '脸上停了一瞬，随即移开。',
      c => c.hero + '没接话，低头把' + c.object + '收进袖里，动作很慢。',
      c => c.hero + '往前走了两步，又停住，像是忽然想起什么要紧的事。',
      c => '门被推开，' + c.other + '站在门口，肩头还带着外面的' + c.weather + '。',
      c => c.hero + '抬手拦住要去开门的' + c.other + '，轻轻摇了摇头。',
      c => c.other + '把' + c.object + '推到' + c.hero + '面前，指节在桌面上顿了顿。',
      c => c.hero + '伸手去够那本账册，指尖刚碰到，又被自己缩了回来。',
      c => '两人隔着一张桌子坐下，谁也没先开口，只把' + c.object + '摆在中间。',
      c => c.hero + '起身走到窗边，把窗推开一条缝，冷风立刻灌了进来。'
    ],
    inner: [
      c => c.hero + '心里清楚，这一步走出去，就没有回头的余地了。',
      c => '有些话在嗓子眼里转了三转，最后还是咽了回去。',
      c => c.hero + '忽然想起很多年前，也是这样的' + c.time + '，有人对' + c.hero + '说过一句话。',
      c => c.thread + '这件事，' + c.hero + '早就留意到了，只是一直没找到能拿出来说的凭据。',
      c => c.hero + '知道自己不是怕，只是有些账，到了该算的时候，反而下不了手。',
      c => c.hero + '把那天的情形在心里过了一遍：谁先开的口，谁最后离开，谁多余问了一句。三处都对不上，偏偏当时谁都没觉得。',
      c => c.hero + '想起' + c.other + '说过的那句话，当时没在意，如今却越琢磨越觉得有深意。',
      c => '这些日子，' + c.hero + '把' + c.thread + '翻来覆去想了许多遍，每一遍都卡在同一个地方——那件事的时间，对不上。',
      c => c.hero + '按住了性子：眼下这点线索还不够，贸然动手，只会打草惊蛇。',
      c => c.hero + '想起自己的软肋——' + c.pickFlaw + '，这一关，怕是躲不过去了。'
    ],
    dialogue: [
      c => c.other + '开口道："这事儿，你想清楚了？"',
      c => c.other + '开口道："你到底在瞒着什么？"',
      c => c.other + '开口道："事到如今，还瞒着有意思吗？"',
      c => c.hero + '答："我清楚。"',
      c => c.hero + '答："没什么好瞒的。"',
      c => c.hero + '答："这事我来办，你别管。"',
      c => c.other + '笑了一声："好，我信你一回。"',
      c => c.other + '笑了一声："这话你留着骗别人吧。"',
      c => '"等等。"' + c.hero + '猛地抬头。',
      c => c.other + '压低声音："这事除你我，没第三人知道。"',
      c => c.hero + '沉默了一会儿，才说："给我三天时间。"',
      c => c.other + '盯着' + c.hero + '看了半晌："你变了。"',
      c => '"' + c.thread + '。"' + c.other + '忽然提起这个，语气里带着试探。',
      c => c.hero + '反问："你怎么知道这件事？"'
    ],
    detail: [
      c => '桌上的' + c.object + '被擦得发亮，边角处却磨出了旧痕，一看便知年头不短。',
      c => '墙角那盏灯忽明忽暗，影子在地面上被拉得很长，又缩回去。',
      c => '茶凉了，杯壁上一层薄薄的水汽，慢慢也没了。',
      c => '窗外有人经过，脚步声由远及近，又渐渐远去。',
      c => '空气里有一股淡淡的' + c.pick(['木屑味', '药味', '油烟味', '雨水气', '铁锈味']) + '，让人心里安定又怅然。',
      c => '那本旧账本摊在桌上，翻到的一页，正好是很多年前的今天。',
      c => '一本旧历挂在墙上，纸页泛黄，停在了很多年前的那一页。',
      c => '地上的水渍还没干，映着半张模糊的脸。',
      c => ' chair 被拉开一道口子，桌腿下垫着半块砖，屋子这才没那么晃。'.replace(' chair ', '椅子'),
      c => '门缝里透进一线光，正好落在' + c.object + '上，像是特意照着它。'
    ],
    transition: [
      c => '一夜无话。第二日' + c.time + '，' + c.place + '又恢复了往日的模样。',
      c => '接下来的几天，表面风平浪静，暗地里却谁也没闲着。',
      c => '日子照旧往前走，只是每个人心里都多了一件事。',
      c => '等' + c.hero + '再来时，' + c.place + '已经换了番光景。',
      c => '三天后，一封信送到' + c.hero + '手上，信上只有短短两行字。',
      c => '又过了一日，' + c.thread + '忽然有了新的眉目。',
      c => '这一夜，' + c.place + '的灯亮到很晚。'
    ],
    close: [
      c => c.hero + '望着' + c.object + '，心里那点犹豫，终于落了地。',
      c => '这一场忙乱下来，天色已经不早了。',
      c => '话说到这里，谁都没再往下接。',
      c => c.hero + '知道，这件事还远没有完。',
      c => '门合上的一刻，屋子里只剩下一盏灯还亮着。',
      c => c.other + '走后，' + c.hero + '在原地站了很久。',
      c => '临走前，' + c.thread + '又被谁轻轻提了一句，听的人都没有接。'
    ]
  };

  const POLISH_SWAPS = [
    [/\b看见\b/g, '望见'], [/\b知道\b/g, '清楚'], [/\b觉得\b/g, '只觉'],
    [/\b突然\b/g, '蓦地'], [/\b慢慢\b/g, '缓缓'], [/\b站起来\b/g, '站起身'],
    [/\b说话\b/g, '开口'], [/\b没有\b/g, '并未'], [/\b但是\b/g, '只是'],
    [/\b因为\b/g, '只因'], [/\b所以\b/g, '故而'], [/\b已经\b/g, '早已'],
    [/\b然后\b/g, '继而'], [/\b非常\b/g, '极'], [/\b高兴\b/g, '欣喜'],
    [/\b生气\b/g, '动怒'], [/\b害怕\b/g, '心惊'], [/\b思考\b/g, '思忖']
  ];

  /* ---------------- 世界观 / 人物 ---------------- */
  function buildWorld(cfg) {
    const g = GENRES[cfg.genre] || GENRES['默认'];
    const rnd = mulberry32(hashSeed(cfg.title + cfg.genre + (cfg.theme || '')));
    return {
      genre: cfg.genre,
      places: pickN(g.places, Math.min(4, g.places.length), rnd),
      factions: pickN(g.factions, Math.min(3, g.factions.length), rnd),
      power: g.power, conflicts: g.conflict,
      objects: pickN(g.objects, Math.min(3, g.objects.length), rnd),
      tone: cfg.tone || '写实', theme: cfg.theme || '关于选择与担当'
    };
  }
  function makeName(rnd, used) {
    let n, guard = 0;
    do { n = pick(SURNAMES, rnd) + pick(rnd() < 0.5 ? GIVEN_M : GIVEN_F, rnd); guard++; }
    while (used[n] && guard < 40);
    used[n] = 1; return n;
  }
  function buildCharacters(cfg, world, count) {
    count = Math.max(3, Math.min(8, count || 5));
    const rnd = mulberry32(hashSeed('chars' + cfg.title + cfg.genre));
    const used = {}, list = [];
    for (let i = 0; i < count; i++) {
      const isHero = i === 0;
      list.push({
        id: 'c' + i, name: makeName(rnd, used),
        role: isHero ? '主角' : pick(ROLES, rnd),
        trait: pick(TRAITS, rnd), desire: pick(DESIRES, rnd), flaw: pick(FLAWS, rnd),
        secret: pick(SECRETS, rnd), arc: pick(ARCS, rnd), isHero: isHero,
        appearance: pick(APPEARANCE, rnd), cloth: pick(CLOTHES, rnd),
        habit: pick(HABIT, rnd), voice: pick(VOICE, rnd),
        carry: pick(CARRY, rnd), mark: pick(MARK, rnd)
      });
    }
    return list;
  }

  /* ---------------- 分卷大纲 ---------------- */
  function buildOutline(cfg, world, chars) {
    const rnd = mulberry32(hashSeed('outline' + cfg.title));
    const volumes = cfg.volumes, chaptersPer = cfg.chaptersPerVolume;
    const arcs = ['起：风起青萍', '承：暗流涌动', '转：波澜骤起', '合：尘埃落定'];
    const cnNum = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
    function volLabel(v) { return v < 10 ? cnNum[v] : '第' + (v + 1); }
    const threads = pickN(THREADS, Math.min(4, volumes), rnd);
    const out = []; let chNo = 0;
    const wordPool = ['风声', '暗涌', '旧痕', '抉择', '夜谈', '疑云', '归途', '对峙', '转机', '余波', '局中', '破晓', '寒意', '同盟', '裂痕', '静水', '微澜', '惊变', '旧约', '重逢'];
    for (let v = 0; v < volumes; v++) {
      const phase = Math.min(3, Math.floor(v / volumes * 4));
      const chapters = [];
      for (let k = 0; k < chaptersPer; k++) {
        chNo++;
        const hero = chars[0];
        const other = pick(chars.filter(x => x !== hero), rnd) || chars[1] || hero;
        const conf = pick(world.conflicts, rnd);
        const thread = threads[v % threads.length];
        const local = k / chaptersPer;
        let beat;
        if (local < 0.2) beat = '新的任务或线索出现，' + hero.name + '被迫卷入，' + thread + '初露端倪。';
        else if (local < 0.5) beat = hero.name + '与' + other.name + '因' + conf + '产生分歧，关系微妙。';
        else if (local < 0.8) beat = '线索指向' + pick(world.places, rnd) + '，' + thread + '再次浮现，疑点层层叠加。';
        else beat = '本章以一次冲突收束，' + thread + '有了新进展，并埋下通往下一章的钩子。';
        chapters.push({
          no: chNo, vol: v + 1,
          title: '第' + chNo + '章 ' + pick(wordPool, rnd),
          synopsis: beat, chars: [hero.id, other.id], thread: thread, phase: phase
        });
      }
      out.push({ vol: v + 1, title: '第' + volLabel(v) + '卷 ' + arcs[phase], phase: phase, thread: threads[v % threads.length], chapters: chapters });
    }
    return { volumes: out, threads: threads, totalChapters: chNo };
  }

  /* ---------------- 章节剧情规划（场景级） ---------------- */
  function planChapter(ch, cfg, world, chars) {
    const rnd = mulberry32(hashSeed('plan' + cfg.title + ch.no));
    const hero = chars[0];
    const cast = ch.chars.map(id => chars.find(c => c.id === id)).filter(Boolean);
    const other = cast[1] || chars[1] || hero;
    const obj = pick(world.objects, rnd);
    const place = pick(world.places, rnd);
    const sceneCount = cfg.scenesPerChapter;
    const vistaPool = VISTA[cfg.genre] || VISTA['默认'];
    // 把某个角色的细节展开成 portrait 句所需的字段
    function focusFields(who) {
      return {
        focus: who.name, focusAppearance: who.appearance, focusCloth: who.cloth,
        focusHabit: who.habit, focusVoice: who.voice, focusCarry: who.carry,
        focusMark: who.mark
      };
    }
    const baseCtx = {
      hero: hero.name, other: other.name, object: obj, place: place,
      time: pick(TIMES, rnd), weather: pick(WEATHER, rnd), mood: pick(MOODS, rnd),
      faction: pick(world.factions, rnd), power: pick(world.power, rnd),
      thread: ch.thread, theme: world.theme, pickFlaw: hero.flaw,
      vista: pick(vistaPool, rnd),
      pick: pick
    };
    const scenes = [];
    for (let s = 0; s < sceneCount; s++) {
      let role = s === 0 ? 'opening' : (s === sceneCount - 1 ? 'close' : (s === Math.ceil(sceneCount / 2) && ch.phase >= 2 ? 'climax' : 'develop'));
      if (role === 'develop' && rnd() < 0.25 && ch.phase >= 1) role = 'turn';
      // 特写对象交替：偶数场给主角，奇数场给配角，让两名角色都被写具体
      const focusWho = s % 2 === 0 ? hero : other;
      scenes.push({
        idx: s + 1, role: role, beat: pick(BEATS[role], rnd),
        goal: pick([hero.desire, other.desire, '查清' + ch.thread, '守住' + obj, '按期赴约'], rnd),
        obstacle: pick([hero.flaw, other.flaw, '对方的阻拦', '时间紧迫', '误会加深', '突如其来的变故'], rnd),
        setting: place,
        ctx: Object.assign({}, baseCtx, focusFields(focusWho), {
          time: s === 0 ? baseCtx.time : pick(TIMES, rnd),
          mood: pick(MOODS, rnd),
          vista: pick(vistaPool, rnd)
        })
      });
    }
    return { chapter: ch, scenes: scenes, base: baseCtx };
  }

  /* ---------------- 场景扩写：段落级组合 + 全局去重 ---------------- */
  function writeScene(scene, cfg, seedWords, seen) {
    const rnd = mulberry32(seedWords.seed);
    const c = scene.ctx;
    const target = seedWords.target;             // 该场景目标字数
    const seenLocal = {};
    const paras = [];
    function sentence(kind) {
      let txt, guard = 0;
      do { txt = pick(SENTENCES[kind], rnd)(c); guard++; }
      while (seen[txt] && guard < 20);
      seen[txt] = 1; return txt;
    }
    // 场景开头：先铺陈环境，再给一段人物特写，让角色具体可辨
    paras.push(sentence('scene'));
    paras.push(sentence('portrait'));
    // 主体：场景/镜头/细节占比明显提高，配合动作、心理、对话推进
    const order = [
      'scene', 'detail', 'action', 'cinematic', 'inner', 'detail',
      'dialogue', 'scene', 'cinematic', 'action', 'detail', 'turn'
    ];
    let i = 0, guard = 0;
    let cinematics = 0;
    while (countChars(paras.join('')) < target && guard < 500) {
      let kind = order[i % order.length];
      if (kind === 'turn') kind = rnd() < 0.5 ? 'transition' : 'dialogue';
      // 控制密度：每场空镜不超过 2 段，避免堆砌；特写只在开头给一段
      if (kind === 'cinematic' && cinematics >= 2) kind = 'detail';
      let s = sentence(kind);
      if (kind === 'cinematic') cinematics++;
      // 组段：把 1-3 句拼成一段
      let para = s;
      if (rnd() < 0.55) {
        const extraKind = pick(['action', 'inner', 'detail', 'dialogue', 'scene'], rnd);
        para += rnd() < 0.5 ? sentence(extraKind) : ' ' + sentence(extraKind);
      }
      if (!seenLocal[para]) { seenLocal[para] = 1; paras.push(para); }
      i++; guard++;
    }
    // 场景收束：以镜头空镜留白收尾，给读者遐想
    paras.push(rnd() < 0.6 && cinematics < 2 ? sentence('cinematic') : sentence('close'));
    return paras.join('\n\n');
  }

  /* ---------------- 整章正文 ---------------- */
  function writeChapter(plan, cfg, world, chars, seen, wordsPerScene) {
    const rnd = mulberry32(hashSeed('write' + cfg.title + plan.chapter.no));
    const cleanTitle = plan.chapter.title.replace(/^第\d+章\s*/, '');
    let body = '第' + plan.chapter.no + '章 ' + cleanTitle + '\n\n';
    plan.scenes.forEach(function (sc, i) {
      const target = Math.round(wordsPerScene * (0.9 + rnd() * 0.2));
      const text = writeScene(sc, cfg, { seed: hashSeed('scene' + cfg.title + plan.chapter.no + i), target: target }, seen);
      body += text + '\n\n';
    });
    return body.trim();
  }

  /* ---------------- 润色优化 ---------------- */
  function polish(text, level) {
    level = level || 'normal';
    let out = text;
    const swaps = level === 'light' ? POLISH_SWAPS.slice(0, 8) : POLISH_SWAPS;
    swaps.forEach(function (pair) { out = out.replace(pair[0], pair[1]); });
    out = out.replace(/ {2,}/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/,,/g, '，').replace(/。。/g, '。')
      .replace(/"([^"]*)"/g, '“$1”');
    return out.trim();
  }

  /* ---------------- 组装成书 ---------------- */
  function assemble(project) {
    let out = '';
    out += '《' + project.meta.title + '》\n';
    out += '题材：' + project.meta.genre + '　主题：' + project.meta.theme + '\n';
    out += '作者：' + (project.meta.author || '佚名') + '\n';
    out += '字数：约 ' + project.meta.words + ' 字　共 ' + project.meta.volumes + ' 卷 ' + project.meta.chapters + ' 章\n\n';
    out += '—— 目录 ——\n';
    project.outline.volumes.forEach(function (vol) {
      out += '\n' + vol.title + '\n';
      vol.chapters.forEach(function (ch) { out += '  ' + ch.title + '\n'; });
    });
    out += '\n\n—— 正文 ——\n\n';
    out += project.fullText || '';
    return out;
  }

  /* ---------------- 主入口 ---------------- */
  function generate(cfg, progress) {
    cfg = cfg || {};
    cfg.title = cfg.title || '无题书';
    cfg.genre = GENRES[cfg.genre] ? cfg.genre : '默认';
    cfg.theme = cfg.theme || '关于选择与担当';
    cfg.targetWords = Math.max(10000, Math.min(1000000, parseInt(cfg.targetWords, 10) || 200000));
    cfg.volumes = Math.max(1, Math.min(12, parseInt(cfg.volumes, 10) || 5));
    cfg.chaptersPerVolume = Math.max(2, Math.min(60, parseInt(cfg.chaptersPerVolume, 10) || 12));
    cfg.scenesPerChapter = Math.max(2, Math.min(8, parseInt(cfg.scenesPerChapter, 10) || 4));
    cfg.tone = cfg.tone || '写实';

    function report(stage, pct, extra) {
      if (progress) progress(Object.assign({ stage: stage, pct: Math.round(pct * 100) }, extra || {}));
    }
    report('world', 0.02, { msg: '构建世界观与人物…' });
    const world = buildWorld(cfg);
    const chars = buildCharacters(cfg, world, cfg.characters);
    report('outline', 0.05, { msg: '拟定分卷大纲…' });
    const outline = buildOutline(cfg, world, chars);
    const total = outline.totalChapters;
    const wordsPerScene = Math.max(50, Math.round(cfg.targetWords / total / cfg.scenesPerChapter / 1.15));

    const seen = {};
    const chapters = [];
    let done = 0;
    outline.volumes.forEach(function (vol) {
      vol.chapters.forEach(function (ch) {
        const plan = planChapter(ch, cfg, world, chars);
        const text = writeChapter(plan, cfg, world, chars, seen, wordsPerScene);
        chapters.push({
          no: ch.no, vol: ch.vol, title: ch.title, synopsis: ch.synopsis,
          scenePlan: plan.scenes.map(function (s) { return { role: s.role, beat: s.beat, goal: s.goal, obstacle: s.obstacle }; }),
          text: text
        });
        done++;
        report('write', 0.05 + 0.8 * (done / total), { chapter: ch.no, total: total, msg: '扩写第 ' + ch.no + '/' + total + ' 章…' });
      });
    });

    report('polish', 0.88, { msg: '全书润色优化…' });
    let fullText = chapters.map(function (ch) { return polish(ch.text, cfg.polish || 'normal'); }).join('\n\n\n');
    chapters.forEach(function (ch) { ch.text = polish(ch.text, cfg.polish || 'normal'); });

    const project = {
      meta: {
        title: cfg.title, genre: cfg.genre, theme: cfg.theme, tone: cfg.tone,
        author: cfg.author || '', created: Date.now(),
        words: countChars(fullText), chapters: total, volumes: cfg.volumes,
        targetWords: cfg.targetWords
      },
      world: world, characters: chars, outline: outline,
      chapters: chapters, fullText: fullText, version: 2
    };
    project.book = assemble(project);
    report('done', 1, { words: project.meta.words, msg: '交稿完成' });
    return project;
  }

  /* ---------------- 导出 ---------------- */
  function toTxt(project) { return project.book; }
  function toMarkdown(project) {
    let md = '# 《' + project.meta.title + '》\n\n';
    md += '> 题材：' + project.meta.genre + '　主题：' + project.meta.theme + '　字数：约 ' + project.meta.words + ' 字\n\n';
    md += '## 目录\n\n';
    project.outline.volumes.forEach(function (v) {
      md += '\n### ' + v.title + '\n\n';
      v.chapters.forEach(function (ch) { md += '- ' + ch.title + '\n'; });
    });
    md += '\n---\n\n## 正文\n\n';
    project.chapters.forEach(function (ch) { md += '\n### ' + ch.title + '\n\n' + ch.text.replace(/\n/g, '\n\n') + '\n'; });
    return md;
  }
  function toOutlineMd(project) {
    let md = '# 《' + project.meta.title + '》· 大纲与剧情规划\n\n';
    md += '主题：' + project.meta.theme + '\n\n';
    md += '## 人物\n\n';
    project.characters.forEach(function (c) {
      md += '- **' + c.name + '**（' + c.role + '）：' + c.trait + '；想要' + c.desire + '；软肋是' + c.flaw + '；秘密：' + c.secret + '；弧光：' + c.arc + '\n';
      md += '  - 形貌：' + c.appearance + '，着' + c.cloth + '，' + c.mark + '；习性：' + c.habit + '；声口：' + c.voice + '；随身：' + c.carry + '\n';
    });
    md += '\n## 伏笔线\n\n';
    project.outline.threads.forEach(function (t, i) { md += (i + 1) + '. ' + t + '\n'; });
    md += '\n## 分卷大纲与剧情规划\n\n';
    project.outline.volumes.forEach(function (v) {
      md += '\n### ' + v.title + '（伏笔线：' + v.thread + '）\n\n';
      v.chapters.forEach(function (ch) {
        md += '**' + ch.title + '** — ' + ch.synopsis + '\n';
        const pc = project.chapters.find(function (x) { return x.no === ch.no; });
        if (pc && pc.scenePlan) {
          pc.scenePlan.forEach(function (s, i) {
            md += '  - 场景' + (i + 1) + '（' + s.role + '）：' + s.beat + '；目标：' + s.goal + '；阻碍：' + s.obstacle + '\n';
          });
        }
      });
    });
    return md;
  }

  return {
    generate: generate, polish: polish, assemble: assemble,
    toTxt: toTxt, toMarkdown: toMarkdown, toOutlineMd: toOutlineMd,
    countChars: countChars, GENRES: GENRES
  };
});
