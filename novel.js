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

  /* ---- 人物灵魂：矛盾内核 / 不肯承认的念头 / 行为签名 / 口头禅 ---- */
  // 矛盾内核：嘴上相信 A，行为却一直做 B——去掉名字也能被认出的关键
  const BELIEFS = [
    '嘴上总说"人得讲规矩"，办事却向来先看人情',
    '嘴上相信"努力就有回报"，却偷偷把运气当成唯一的解释',
    '嘴上说"钱买不来真心"，却把每一段关系都算成了账',
    '嘴上标榜"我不记仇"，谁欠过他一笔都记得清清楚楚',
    '嘴上说"我信你"，转身就把证据锁进了抽屉',
    '嘴上念叨"家人最要紧"，关键时刻却总把外人放在前面',
    '嘴上说"无所谓"，却把那件旧物带了十几年',
    '嘴上劝人"别较真"，自己却为一句话较了半辈子的劲'
  ];
  const UNSPOKEN = [
    '他不肯承认，自己其实是怕赢之后没人再站在身边',
    '她一直没说，那天她其实动过一走了之的念头',
    '他嘴上笑，夜里却把白天的决定翻来覆去改了无数遍',
    '她把那句"对不起"压了三年，直到再也没机会说',
    '他从不提，自己最想要的从来不是那件东西，而是有人问一句累不累',
    '她假装忘了那年的约定，却每年那一天都多买一份饭',
    '他不肯认输，可最怕的不是输，是有人看出他怕输'
  ];
  // 行为签名：每人固定三招——紧张 / 撒谎 / 对人好，不临时新增
  const SIGN_NERVOUS = ['把袖口捻来捻去', '低头数自己的手指', '先把桌上的东西摆正', '去摸那件旧物件', '话反而变多，一句接一句', '把水杯挪到同一个位置'];
  const SIGN_LIE = ['眼睛盯着桌角不动', '说谎前必先笑一声', '把话压得很短', '反复擦同一只杯子', '手插进口袋里', '抢在别人发问前点头'];
  const SIGN_KIND = ['默默多买一份吃的', '替人把账先付了', '把话说得很轻', '嘴上故意凶两句', '把自己那份让出去', '留一盏灯给晚归的人'];
  const PETPHRASE = ['说到底', '你听我说', '这事儿吧', '要我说', '不瞒你说', '算了', '你懂我意思'];
  const LITTLE_DREAM = ['攒够钱去一趟南方', '把父亲的旧表修好', '看一次真正的大海', '回一趟回不去的村子', '开一家不用看人脸色的小店', '供妹妹把书读下去', '拍一张齐全的全家福'];

  /* ---- 小人物高光剧本：从简到繁的情感高潮 ----
   * 结构模仿经典写法：意外发现 → 具体伤情 → 断续台词 → 求助 →
   * 主角的疯狂承诺 → 无力感 → 冷静的反差 → 初遇回忆 → 一句压住全场的金句。
   * 每段多变体，靠"具体细节 + 反差 + 留白"让小人物被记住。 */
  const LITTLE_FOLKS = {
    '都市': [
      { role: '网吧服务员', appearance: '头发染得有些发黄，指甲缝里总有洗不掉的黑', habit: '紧张时把工牌翻来翻去', pet: '您放心', mark: '右手虎口有一道烫疤' },
      { role: '外卖骑手', appearance: '皮肤晒成深褐，袖口磨得发亮', habit: '一说话就摘头盔夹在腋下', pet: '马上就到', mark: '膝盖上有一道旧擦伤' },
      { role: '便利店店员', appearance: '个子小，制服总是大一号', habit: '找零时把硬币排成一列', pet: '要不要袋子', mark: '左手小指少了一截指甲' },
      { role: '保洁阿姨', appearance: '围裙上别着一块旧抹布，手上套着褪色的胶皮手套', habit: '拖地时把水桶提到同一面墙边', pet: '我收拾干净', mark: '手腕内侧有一道烫伤' },
      { role: '报刊亭老人', appearance: '戴老花镜，报纸总码得整整齐齐', habit: '数报纸时嘴唇跟着动', pet: '今天的到了', mark: '拇指指腹有一层厚茧' }
    ],
    '悬疑': [
      { role: '档案室临时工', appearance: '戴一副断了腿用胶布缠着的眼镜', habit: '翻纸前先把手在衣角上蹭两下', pet: '按规矩来', mark: '食指被纸划出过一道细口' },
      { role: '值夜保安', appearance: '穿着旧制服，帽檐压得很低', habit: '巡逻时把钥匙串在指上转', pet: '我看见了', mark: '手背有一道冻疮疤' },
      { role: '小旅馆前台', appearance: '脸上总带着没睡够的倦色', habit: '说话时把登记本推过来又拉回去', pet: '住店吗', mark: '耳垂上有个小小的银点' },
      { role: '夜班出租车司机', appearance: '座椅套洗得发白，仪表台上放着半包烟', habit: '等红灯时把方向盘轻敲两下', pet: '去哪儿', mark: '左手腕有一道细长的疤' },
      { role: '医院护工', appearance: '工作服皱巴巴的，袖口沾着药水味', habit: '推车前先把被角掖好', pet: '我来吧', mark: '鞋面有一道被轮椅碾过的印' }
    ],
    '玄幻': [
      { role: '外门杂役', appearance: '粗布短褂，裤脚沾着洗不掉的泥', habit: '低头走路，脚步轻得几乎没声', pet: '我这就去', mark: '肩上有常年挑水压出的茧' },
      { role: '药庐学徒', appearance: '袖口总有一股散不去的药味', habit: '说话前先搓搓手指', pet: '师兄慢些', mark: '指尖被药汁染成淡黄' },
      { role: '守山门的老人', appearance: '背驼得厉害，眼神却很亮', habit: '把扫帚靠在门框同一侧', pet: '山门重地', mark: '眉骨上有一道旧伤' },
      { role: '丹炉童子', appearance: '脸被炉火熏得微黑，袖口总卷着', habit: '看火时把眼睛眯成一条缝', pet: '火候到了', mark: '手背有一小块烫疤' },
      { role: '藏书阁抄写生', appearance: '指尖永远是墨黑，肩背有些驼', habit: '抄完一行才把笔搁下', pet: '我抄完了', mark: '右眼中有一道淡淡的红丝' }
    ],
    '科幻': [
      { role: '空间站清洁员', appearance: '制服洗得发白，袖标磨掉了半边', habit: '进门先把鞋底的灰蹭掉', pet: '收到', mark: '腕上有旧输液针的痕' },
      { role: '地下城修理工', appearance: '工装的口袋里插满工具', habit: '听机器响时把头微微偏过去', pet: '能修', mark: '虎口有一道电弧灼痕' },
      { role: '数据录入员', appearance: '眼睛干涩，总用手背去揉', habit: '敲完一行才敢喘气', pet: '已上传', mark: '右手腕有一圈压痕' },
      { role: '氧气站巡检员', appearance: '穿着厚重的防护服，面罩总挂着雾气', habit: '进门前先跺两下靴子', pet: '压力正常', mark: '小臂有一道结霜灼痕' },
      { role: '食堂配餐员', appearance: '戴着起了毛边的手套，动作很快', habit: '打饭前把勺子在锅里蘸一下', pet: '够吃吗', mark: '虎口有一道被蒸汽烫出的红' }
    ],
    '历史': [
      { role: '驿卒', appearance: '小腿上绑着洗旧的布，鞋底磨穿', habit: '进门先摸腰间的文书', pet: '送到', mark: '脚踝有一道旧扭伤' },
      { role: '府衙书吏', appearance: '一身青布长衫，袖口沾着墨', habit: '落笔前先把纸抚平', pet: '大人明鉴', mark: '中指第一节有厚茧' },
      { role: '客栈小二', appearance: '肩上搭着一块发黄的汗巾', habit: '见人先欠身半寸', pet: '客官', mark: '手背有一道烫疤' },
      { role: '打更人', appearance: '提着一盏昏黄的灯笼，脚步很稳', habit: '敲梆子前先侧耳听一听', pet: '天干物燥', mark: '掌心有一道竹梆磨出的痕' },
      { role: '马厩伙计', appearance: '裤腿沾着草料，手上有股草腥味', habit: '喂马前先拍拍马脖子', pet: '它不咬人', mark: '小臂有一道被马蹄踢过的青' }
    ],
    '言情': [
      { role: '旧书店店员', appearance: '刘海垂下来挡住半边脸', habit: '把书角一只只抚平', pet: '这本很旧了', mark: '指腹有一层薄茧' },
      { role: '花店帮工', appearance: '围裙上沾着水渍和花粉', habit: '剪枝前先把剪刀在围裙上擦一下', pet: '送你吗', mark: '掌心有一道被刺扎过的痕' },
      { role: '咖啡馆服务生', appearance: '围裙系得很紧，动作利落', habit: '收杯子时把勺子朝同一个方向摆', pet: '还是要原来的', mark: '手腕内侧有一颗小痣' },
      { role: '图书馆管理员', appearance: '戴细框眼镜，说话时把声音压得很低', habit: '归架前先用手把书脊对齐', pet: '小声些', mark: '食指有一道被书页割过的口' },
      { role: '花店老板娘', appearance: '围裙口袋里总插着一把小剪刀', habit: '包花时把缎带绕三圈', pet: '要包起来吗', mark: '指腹有一层被刺扎出的硬茧' }
    ],
    '武侠': [
      { role: '镖局伙计', appearance: '胳膊粗壮，手指关节很大', habit: '搬东西前先搓一搓手', pet: '小的在', mark: '肩上有一道旧刀疤' },
      { role: '客栈跑堂', appearance: '个子不高，步子却极快', habit: '报菜名时会先吸一口气', pet: '这就来', mark: '脚背有一道被门槛磕出的疤' },
      { role: '药铺学徒', appearance: '脸生得白净，手上却全是药渍', habit: '称药时把戥子举到眼平', pet: '按方子', mark: '虎口有碾药磨出的茧' },
      { role: '磨刀匠', appearance: '肩上扛着一条旧凳，袖子油亮', habit: '试刃前先往刀上吐口唾沫', pet: '保你快', mark: '拇指侧有一道旧刀口' },
      { role: '马棚伙计', appearance: '头上沾着草屑，手上全是缰绳勒的痕', habit: '牵马前先拍一下马嘴', pet: '我来牵', mark: '肩头有一道被马蹬磕出的疤' }
    ],
    '默认': [
      { role: '杂货铺伙计', appearance: '袖子卷到手肘，手臂晒得黝黑', habit: '找钱时把硬币在柜台上数两遍', pet: '还要别的吗', mark: '虎口有一道刀划的旧痕' },
      { role: '摆渡人', appearance: '蓑衣旧得发亮，手里总攥着竹篙', habit: '上船前先敲两下船帮', pet: '坐稳了', mark: '掌心全是竹篙磨出的硬茧' },
      { role: '小镇邮差', appearance: '挎包带把肩膀压出一道沟', habit: '送信前先用手把信封抹平', pet: '你的信', mark: '小腿有一道被狗咬过的牙印' },
      { role: '修鞋匠', appearance: '围裙上沾着胶，手指粗短有力', habit: '上线前先把锥子在头发里蹭一下', pet: '保你穿三年', mark: '食指第一节被针扎出许多小点' },
      { role: '早点摊主', appearance: '袖口全是油点，脸上总带着热汽', habit: '盛粥前先把勺在锅沿磕一下', pet: '趁热吃', mark: '手背有一道被油溅出的疤' }
    ]
  };
  const WRECKS = ['垮塌的楼里', '烧塌的棚屋下', '塌方的巷道里', '灌了水的地下室', '翻覆的车厢里', '炸开的仓库废墟中', '冲垮的堤坝下'];
  const PROMISES = ['送她去远方读书', '替她把母亲的病治好', '给她一笔钱开间小店', '带她去看一次海', '把她调回城里', '替她把那桩旧案翻过来'];

  const VIGNETTE = {
    discover: [
      c => c.hero + '从' + c.wreck + '把' + c.little + '挖出来时，她还有气。奇迹般地，那双眼睛还睁着，透亮。',
      c => '等' + c.hero + '找到' + c.little + '，她正躺在' + c.wreck + '，胸口还在微微起伏。那双眼睛睁着，亮得让人不敢多看。',
      c => c.hero + '在' + c.wreck + '，一点一点扒开瓦砾，终于看见了' + c.little + '。她还活着，眼睛睁着，清亮得像什么都没发生过。'
    ],
    injury: [
      c => '可她全身的骨头像都散了架。' + c.littleMark + '，断了的肋骨扎进肺里，每一次呼吸都带着细细的血沫。',
      c => '她伤得太重了：' + c.littleMark + '，肋下塌进去一块，呼吸一急，嘴角就渗出血来。',
      c => '她整个人软在' + c.hero + '怀里，' + c.littleMark + '。那是要命的伤，' + c.hero + '一眼就看出来了。'
    ],
    thanks: [
      c => '"谢谢您……赶回来……"' + c.little + '每说一个字，喉咙里就滚出一口血。',
      c => '"您真的……来了……"她声音轻得像纸，说完又咳出一口血。',
      c => '"我以为……等不到了……"她扯了扯嘴角，那点笑里全是血丝。'
    ],
    ask: [
      c => '"我还好……可我得去医院。您能送我……去医院么？"',
      c => '"我不碍事的……就是想去趟医院。您……能送我去么？"',
      c => '"别怕，我不疼……"她顿了顿，"就是想去医院，您能……送我去么？"'
    ],
    resolve: [
      c => '"我送你去医院！我现在就送你去医院！"' + c.hero + '把她的头紧紧抱在怀里。',
      c => '"送你去医院，马上就走！"' + c.hero + '抱紧她，声音第一次乱了。',
      c => '"我答应你，一定送你去。"' + c.hero + '把她抱得死紧，仿佛手一松，人就没了。'
    ],
    cost: [
      c => '如果这个世界上有一所能够救活她的医院，无论它值多少钱，' + c.hero + '都会把它买下来。可医院只能治病，死亡并不是一种病。',
      c => '只要能换她一条命，' + c.hero + '愿意把手里的一切都押上。可钱能买药，买不回停掉的心跳。',
      c => '那一刻' + c.hero + '什么条件都肯答应。可人世间最不讲道理的事，恰恰是有些人救不回来。'
    ],
    heartbeat: [
      c => c.hero + '听着她的心脏一点一点弱下去，最后终于无声无息。',
      c => '他贴着她胸口听了很久。那一点跳动越来越轻，越来越慢，直到什么都没有了。',
      c => '怀里的身子一点点凉下去。' + c.hero + '还在说话，可她已经听不见了。'
    ],
    cold: [
      c => c.hero + '其实并没有爱过她。这女孩只是他人生里的一个过客——他曾许诺' + c.promise + '，她本可以有一个完全不同的人生。',
      c => '说到底，谈不上爱。她只是路过他生命的一个人，他答应过' + c.promise + '，本来是一桩两清的事。',
      c => '他对她谈不上深情。她给过他帮助，他许诺' + c.promise + '，恩怨就要清了——如果不是这一场意外。'
    ],
    memory: [
      c => '他们初遇时，' + c.little + '还在' + c.littleRole + '。' + c.littleAppearance + '，' + c.littleHabit + '，一紧张就只会说那句"' + c.littlePet + '"。那时两个人都还不懂世事，谈话紧张又可笑。',
      c => c.hero + '还记得第一次见' + c.little + '：' + c.littleAppearance + '，在' + c.littleRole + '的位子上' + c.littleHabit + '。她抬头说"'+ c.littlePet + '"，语气认真得像在办一件天大的事。',
      c => '那年' + c.little + '还只是个' + c.littleRole + '，' + c.littleAppearance + '。' + c.littleHabit + '，"'+ c.littlePet + '"是她挂在嘴边的话。' + c.hero + '当时只当是客套，如今却一个字都忘不掉。'
    ],
    epitaph: [
      c => '可她死了。为了那场注定消逝的憧憬，为了那点她以为会成真的光。她本不该卷进来的——因为你太卑微了，所以想要幸福，你要付出十倍的代价，乃至生命。',
      c => '她死了，为了那份不属于她的期待。她本可以好好活着' + c.promise + '，可她把手伸得太长，头也伸到了死神的镰刀下。太卑微的人，想要幸福，总要付出十倍的代价。',
      c => '一个普通女孩，想靠近那颗明亮的星，就得把手伸得长长的。她够到了，也把命搭了进去。你太卑微了，所以想要幸福，要付出十倍的代价，乃至生命。',
      c => '她想要的从来不多，只是想靠近一点光。可光太亮，亮到把她整个人都烧没了。',
      c => '他后来才懂：这世界对卑微的人从不宽容，想要一点点暖，就得拿命去换。' + c.promise + '这件事，再也没人替她做了。',
      c => '没有人会记得一个普通女孩的愿望。可他记得，记了一辈子——记得她最后还在说谢谢。'
    ]
  };

  /* ---- 暖色微光：让明亮结构不压抑，低谷里也有善意与希望 ---- */
  const GLIMMER = [
    '有人默默把快灭的灯芯拨亮了一点，谁也没说是自己做的。',
    '门口的乞丐收到一碗热饭，捧着碗的手一直在抖。',
    '店家找零时多给了两枚硬币，笑着说是抹个零。',
    '有人替陌生人在门缝里塞了张纸条，上面只有一句"往东走"。',
    '小孩把掉在地上的糖纸捡起来，认真放进了口袋。',
    '她把自己那份干粮掰了一半，放在对方手边，什么也没说。',
    '夜里下起雨，邻家的窗临时亮了一下，像是确认对面的人还在。',
    '药铺伙计赊了一副药给没带钱的人，只说记在自己账上。',
    '有人替值夜的人留了一盏灯，灯下压着一张字条：趁热吃。'
  ];

  /* ============================================================
   * 笔法素材池：吸收高分网文的描写手法，全部为原创句子。
   * 只借鉴技法（白描/通感/留白/意象复调/压抑—爆发等），不照搬原文。
   * ============================================================ */

  /* ---- ① 时间苍凉（借鉴《穷鬼上下两千年》长生叙事）——
   * 手法：物是人非、意象复调、生理反应代替心理、冷峻白描、短句爆破 */
  const TIME_MARKS = ['一支用了很多年的旧笔', '一枚磨得发亮的铜钱', '一件洗到发白的长衫', '一张卷边的旧照片', '一只缺了口的茶碗', '一条走熟了的老街'];
  const TIME_SPANS = ['三年', '五年', '十年', '二十年', '许多年', '半辈子'];
  const TIME_FOLK = ['教他识字的人', '一起躲过雨的人', '那个总坐在门口的老人', '替他留过灯的人', '当年一同赶路的人'];
  const PEN_TIME = [
    c => c.tmark + '还在原处，只是当年用它的人，早已不在了。' + c.hero + '伸手碰了碰，指腹上沾了一层薄灰。',
    c => c.tspan + '过去，' + c.place + '拆了又建，' + c.tfolk + '也换了一茬。只有那点说不清的旧味道，还没散。',
    c => '后来' + c.hero + '才明白，那天是最后一次。可当时风照旧吹，谁都没回头多看一眼。',
    c => '他记得那年的雪，记得那人把手拢在袖口里的样子。记了' + c.tspan + '，细节却一点没淡。',
    c => c.hero + '站在原地，忽然胃里一阵翻涌，蹲下去干呕了两声。什么都没吐出来，眼泪倒先下来了。',
    c => '有些人不是忽然不见的。是一年少一次见面，再一年少一句问候，最后就只剩清明时多摆的一副碗筷。',
    c => c.tmark + '换过三回主人，' + c.hero + '每回路过都要看一眼。看的时候什么也不想，就是想看一眼。',
    c => '活着就是不断目送。' + c.hero + '早已学会不在人前难过，只在夜里，把那件' + c.tmark + '摸一遍。'
  ];

  /* ---- ② 细腻情感（借鉴《我的23岁女房客》生活流）——
   * 手法：嘴硬心软的对话、微表情、动作显影、留白不说破 */
  const SOFT_GESTURES = ['把外套解下来搭在对方肩上', '把碗里的热汤推过去', '伸手把被角掖好', '默默多买了一人的份', '把伞往对方那边倾了倾'];
  const PEN_EMOTION = [
    c => c.other + '低着头，声音小得像蚊子叫，只应了一声"嗯"。',
    c => c.hero + '嘴上数落着，手却' + pick(SOFT_GESTURES) + '，动作快得像怕人看见。',
    c => c.other + '撇了撇嘴，嘴上说不要，转身却把那样东西悄悄收进了口袋。',
    c => c.other + '的眼眶一下红了，肩膀微微发抖，偏倔着不肯哭出声，只把脸别向一边。',
    c => '话到一半，' + c.other + '忽然停住，转头看窗外，过了好一会儿才说："没什么。"',
    c => c.hero + '递过去一杯热水，一个字没说。' + c.other + '接过来，两手捧着，指尖慢慢不抖了。',
    c => c.other + '问了三遍"你真的没事吗"，' + c.hero + '答了三遍"没事"。第四遍，' + c.other + '不问了，只把灯调暗了一点。',
    c => '那句话在嘴边转了一圈，又咽回去。最后只是伸手替' + c.hero + '把领口理了理。'
  ];

  /* ---- ③ 牺牲与蜕变（借鉴《神秘复苏》反爽文逻辑）——
   * 手法：能力与代价绑定、蜕变要有可见证据、明知必死仍从容、去英雄化 */
  const PEN_SACRIFICE = [
    c => '每多用一次那力量，身上就有什么东西永久地少了一块。' + c.hero + '清楚，却从没对谁讲过。',
    c => '他不再是那个遇事往后缩的人了。变的证据只有一处：那句"我来"，如今他说得比谁都顺口。',
    c => '所有人都当他怕死。只有他自己知道，他只是把"怕"字压在了"做"字后面。',
    c => '这一次他没有求谁。他只是把该做的做完，然后站在原地，等那件事落到自己头上。',
    c => '活下来从不白给。' + c.hero + '付的价钱，是再也睡不成一个整觉。',
    c => '他从不用"为了谁"这类字眼。可真到有人要挡在他前面时，他总是先一步站出去。',
    c => '这世上没有不用还的强。' + c.hero + '早已把账算清，只是账本从来不给别人看。',
    c => '他没有回头。不是不舍不得，是回头只会让接下来那步迈不出去。'
  ];

  /* ---- ④ 少年意气（借鉴《斗破苍穹》压抑—爆发节奏）——
   * 手法：受辱立誓、短促宣言、由被轻视到翻盘的闭合循环 */
  const PEN_YOUTH = [
    c => '"给我一段时间。"' + c.hero + '把那句话折好收进心里，"到时候，今天这话我原样还给你。"',
    c => '满屋子的人都在笑，' + c.hero + '也跟着笑。等笑够了，才慢慢站起来，说了句让全场安静下来的话。',
    c => '他已经退无可退。可越是这样的时候，那背挺得越直。',
    c => '那些难听的话，他一句都记着。不急着还，只是记着——这是少年人唯一的本钱。',
    c => '一掌拍下去，桌上的茶碗跳起又落下。' + c.hero + '收回手，掌心还在发麻，脸上却没什么表情。',
    c => '从被人指着鼻子笑话，到让那批人闭嘴，中间隔着多少个咬牙的夜，只有他自己数得清。',
    c => '少年人别的没有，就有一口气。咽得下屈辱，就总有一天吐得出来。',
    c => '他没有喊什么大话。只是把袖子往上挽了挽，走到场子中间，站定。'
  ];

  /* ---- ⑤ 体态气质（借鉴《逆天邪神》器物—动作—气息三维刻画）——
   * 手法：极简衣着与极致反差、眼神特写、气息压迫、动态显形 */
  const PEN_AURA = ['周身像罩着一层化不开的静', '袖口总带一股淡淡的药味', '身上是长年晒出来的暖意', '眉宇间压着一道浅浅的冷', '站定时连呼吸都听不见', '走动时衣角不带一点风'];
  const PEN_PHYSIQUE = [
    c => c.focus + '一身' + c.focusCloth + '，没有半点多余饰物，可站在那里，' + c.focusAppearance + '，让人不敢先去看他的脸。',
    c => '他' + c.focusMark + '，指节分明。就是这双手，' + c.focusHabit + '的时候，谁也拦不住。',
    c => c.focus + '不说话时，四周像是静了一层。等他开口，那点压迫感才慢慢散开。',
    c => '那双眼睛很静，静得像封了冻的潭。可' + c.focus + '一抬眼，潭底压着的东西就露了出来。',
    c => '他没摆半点架子，甚至有些散漫。可身上那股气，让离得近的人不自觉退了半步。',
    c => c.focusAppearance + '，配着' + c.focusCloth + '，走在人群里本该不起眼。可' + c.focusHabit + '那一下，所有人都看了过来。'
  ];

  /* ---- ⑥ 龙族情感（孤独／命运／温柔／遗憾／追光）——
   * 手法：格言式短句、自嘲与热血并置、以物代人、留白不说破、
   *      把道理藏进具体动作。仅为原创重写，不照搬任何原句。 */
  const PEN_DRAGON = [
    c => '真正孤独的人从不提孤独。' + c.hero + '只是把话说得更轻，好像轻一点，就没人发现他身边空着。',
    c => '人这一辈子能躲开很多东西，唯独躲不开自己。' + c.hero + '在夜里对镜子里那人点过头，第二天又当没见过。',
    c => '他不是不害怕。他只是把害怕折起来，压在口袋最里层，走路时把手插得深了些。',
    c => '那扇门本来会为他开。' + c.hero + '在门外站了很久，最后自己伸手推开——推开了才发现，里面并没有人等。',
    c => '命运这东西，生来就是给人踩的。踩不动的时候，' + c.hero + '就先站着，不跪。',
    c => '第一次撞上命运，谁都措手不及。第二次，' + c.hero + '把该带的都带上了，连退路都没留。',
    c => '想改写结局，就得跑得比时间更快。' + c.hero + '不知道能不能赢，只知道停下就一定输。',
    c => '他握紧了手里那把东西。握紧了，就该上场了。',
    c => '等他回来那天，那些曾把他踩在脚下的人，一个个都站不直了。',
    c => '他们笑称自己是路边的小怪兽，早晚会被什么正义的大人物收掉。笑完，还是把刀磨得更亮了。',
    c => '这世界没对他好过。可他还是愿意替它留一盏灯——万一有人夜里路过呢。',
    c => '如果整个世界都不站' + c.other + '那边，那' + c.hero + '就站到世界的对面去。',
    c => '分开那天他们说好，谁也不丢下谁，谁也不卖谁。' + c.hero + '把这句话记了很多年，比记自己的生日还牢。',
    c => '有人会为你难过，就说明你来过。' + c.hero + '以前不信，后来在雨里站了一夜，信了。',
    c => '世界很安静。安静到' + c.hero + '终于听见，有人一直在很轻地对他好。',
    c => '有些路口错过一次，往后就全是绕路。' + c.hero + '后来才知道，那不是绕路，是一生。',
    c => '他找到她的时候，她已经不认得他了。等她想起来，他早已不在原地。',
    c => '那句"对不起"在喉咙里滚了几年。等终于能说出口，听的人已经不在了。',
    c => '他一直以为还有下次。后来"下次"这两个字，成了他最不敢碰的东西。',
    c => '死没那么可怕，只是一场很长的睡。' + c.hero + '合眼前这么想着，手还攥着那件旧东西。',
    c => '他信一种说法：有些告别不是为了结束，是为了回来。所以走的时候，他把门虚掩着。',
    c => '欠下的，总要还。' + c.hero + '拿最疼的那一样去还，还的时候连眉头都没皱。',
    c => '他没说自己撑不住。撑不住的那部分，被他锁进了那句"我没事"里。',
    c => '一辈子没见过光的人，看见火就会往前扑。' + c.hero + '不是不怕烧，是太想要那点亮。',
    c => '明知不可能，他还是留着那点指望。说不清指望什么，就是不肯把它丢掉。',
    c => '他把整条命都押上了，连下注的理由都没写。' + c.hero + '只是觉得，这一次值得。',
    c => '在深渊边上站久了，人会很平静。那种平静，别人看成了勇敢。',
    c => '他在本子上记：今天风很好，她笑了一次。' + c.hero + '的字很丑，可那一行写得格外认真。',
    c => '她随口说想去的地方，' + c.hero + '记了下来。三年后，他一个人去了。',
    c => '最暖的事往往很小：一杯热水，一句"我在"，一盏没关的灯。'
  ];

  /* ---- 笔法选择映射：auto 按题材自动匹配，也可手动指定 ---- */
  const PEN_STYLE = {
    time: 'penTime', emotion: 'penEmotion', sacrifice: 'penSacrifice',
    youth: 'penYouth', physique: 'penPhysique', dragon: 'penDragon'
  };
  const PEN_BY_GENRE = {
    '历史': ['penTime', 'penYouth'], '默认': ['penTime', 'penEmotion'],
    '言情': ['penEmotion', 'penTime'], '都市': ['penEmotion', 'penYouth'],
    '悬疑': ['penSacrifice', 'penTime'], '科幻': ['penSacrifice', 'penPhysique'],
    '玄幻': ['penYouth', 'penPhysique'], '武侠': ['penYouth', 'penPhysique']
  };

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
    /* 人物灵魂：矛盾内核 + 三招行为签名 + 没说出口的话，去掉名字也能认出 */
    soul: [
      c => c.focus + c.focusBelief + '——可' + c.focusSignNervous + '的时候，谁都看得出他心里并不这么想。',
      c => c.focus + '有句话一直没说出口：' + c.focusUnspoken + '。这句话压了很多年，压到连他自己都快忘了。',
      c => c.focus + '遇事翻来覆去就三招：' + c.focusSignNervous + '，' + c.focusSignLie + '；真要对谁好了，就' + c.focusSignKind + '。熟的人看一眼，就知道他在想什么。',
      c => c.focus + '嘴边常挂着一句"' + c.focusPet + '"，' + c.focusBelief + '。可' + c.focusUnspoken + '。',
      c => c.focus + '有个很小的愿望：' + c.focusDream + '。这事他没跟任何人讲过，说出来怕被人笑。'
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
    /* 暖色微光：低谷里的善意与希望，让结构明亮、不压抑 */
    glimmer: GLIMMER.map(function (s) { return function () { return s; }; }),
    /* 笔法句池（原创，吸收高分网文手法）：都是 (ctx)=>句子 的函数 */
    penTime: PEN_TIME,
    penEmotion: PEN_EMOTION,
    penSacrifice: PEN_SACRIFICE,
    penYouth: PEN_YOUTH,
    penPhysique: PEN_PHYSIQUE,
    penDragon: PEN_DRAGON,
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
        carry: pick(CARRY, rnd), mark: pick(MARK, rnd),
        // 灵魂层：去掉名字也能被认出的矛盾内核 + 三招行为签名
        belief: pick(BELIEFS, rnd), unspoken: pick(UNSPOKEN, rnd),
        signNervous: pick(SIGN_NERVOUS, rnd), signLie: pick(SIGN_LIE, rnd),
        signKind: pick(SIGN_KIND, rnd), petPhrase: pick(PETPHRASE, rnd),
        dream: pick(LITTLE_DREAM, rnd), aura: pick(PEN_AURA, rnd)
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

    // 情节从简到繁：前期单线埋点，中期多线交织，后期多线汇合清算
    const EARLY = [
      '一个不起眼的小人物第一次被卷进来', '某人接到一通没头没尾的电话',
      '街角那间铺子重新开了门', '一件旧物被人当场认出',
      '有句话说错了，气氛一时僵住', '一个陌生人在暗处多看了几眼'
    ];
    const MID = [
      '第二条线索浮出水面，却与第一条对不上', '一个本该站在对面的人伸出了援手',
      '小人物替人挡了一下，自己被牵连进去', '旧账被翻出来，牵出另一个名字',
      '盟友私下做了一件事，谁也没告诉', '两条线在同一地点交叉',
      '有人开始说谎，而且说得越来越圆', '一个小人物把攒了很久的钱交了出来'
    ];
    const LATE = [
      '多线并到一处，所有人被逼上同一张桌子', '伏笔收了一半，另一半指向更深的地方',
      '有人付出了无法挽回的代价', '主角发现自己一直被最信任的人瞒着',
      '小人物做出了一个让所有人意外的选择', '旧案翻到最后，翻出的却是自己人',
      '最后一次交易摆在眼前，几乎没有退路'
    ];
    const HOOKS = [
      '而真正的问题，才刚刚开始', '门外还有人在等，手里拿着另一样东西',
      '那句话像一根刺，扎进了后面的日子', '这一夜之后，谁也回不到从前',
      '有人记下了时间，那是后来一切的开端'
    ];
    const CAMEO_ACT = [
      '的一个举动，让局面又添变数', '无意间说漏了一句话', '替人挡了一下',
      '把一件旧东西交了出来', '在关键时刻选择了沉默', '多问了一句不该问的'
    ];
    const CONN = ['；与此同时，', '；另一头，', '；而', '。'];
    const BRIGHT = [
      '一个陌生人伸出的手，把局面从最坏处拉了回来',
      '有人把最后一份干粮留给了更需要的人',
      '一直沉默的人，在卷末终于说了句公道话',
      '小人物攒了很久的钱，替主角付了那一笔',
      '在最冷的那场雨里，有人递来了一把伞'
    ];
    const folks = LITTLE_FOLKS[cfg.genre] || LITTLE_FOLKS['默认'];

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

        // 从简到繁：丰富档把主线 + 支线 + 小人物 + 钩子四股拧成一股；适中档保留主线
        const rich = cfg.density !== 'mid';
        const tier = phase === 0 ? EARLY : (phase === 3 ? LATE : MID);
        const sub = rich ? pick(tier, rnd) : '';
        const cameo = rich ? pick(folks, rnd) : null;
        const hook = pick(HOOKS, rnd);
        const synopsis = rich
          ? beat + pick(CONN, rnd) + sub + '；' + cameo.role + pick(CAMEO_ACT, rnd) + '。' + hook
          : beat + hook;
        chapters.push({
          no: chNo, vol: v + 1,
          title: '第' + chNo + '章 ' + pick(wordPool, rnd),
          synopsis: synopsis, chars: [hero.id, other.id], thread: thread, phase: phase,
          subplot: sub, cameo: cameo ? cameo.role : '', hook: hook
        });
      }
      out.push({
        vol: v + 1, title: '第' + volLabel(v) + '卷 ' + arcs[phase], phase: phase,
        thread: threads[v % threads.length], brightSpot: '微光 · ' + pick(BRIGHT, rnd),
        chapters: chapters
      });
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
    // 笔法：auto 按题材匹配，手动指定则主用一套 + 一套辅助
    const ps = cfg.penStyle || 'auto';
    // 龙族情感（penDragon）作为默认底色参与所有档位，off 时才完全关闭
    const genreMain = (PEN_BY_GENRE[cfg.genre] || ['penTime'])[0] || 'penTime';
    let activePens;
    if (ps === 'off') activePens = [];
    else if (ps === 'dragon') activePens = ['penDragon', genreMain];
    else if (ps === 'auto' || !PEN_STYLE[ps]) activePens = [genreMain, 'penDragon'];
    else activePens = [PEN_STYLE[ps], 'penDragon'];
    // 把某个角色的细节展开成 portrait 句所需的字段
    function focusFields(who) {
      return {
        focus: who.name, focusAppearance: who.appearance, focusCloth: who.cloth,
        focusHabit: who.habit, focusVoice: who.voice, focusCarry: who.carry,
        focusMark: who.mark, focusAura: who.aura,
        focusBelief: who.belief, focusUnspoken: who.unspoken,
        focusSignNervous: who.signNervous, focusSignLie: who.signLie,
        focusSignKind: who.signKind, focusPet: who.petPhrase, focusDream: who.dream
      };
    }
    const baseCtx = {
      hero: hero.name, other: other.name, object: obj, place: place,
      time: pick(TIMES, rnd), weather: pick(WEATHER, rnd), mood: pick(MOODS, rnd),
      faction: pick(world.factions, rnd), power: pick(world.power, rnd),
      thread: ch.thread, theme: world.theme, pickFlaw: hero.flaw,
      vista: pick(vistaPool, rnd),
      subplot: ch.subplot || '', cameo: ch.cameo || '', hook: ch.hook || '',
      heroBelief: hero.belief, heroUnspoken: hero.unspoken,
      heroSignNervous: hero.signNervous, heroSignLie: hero.signLie, heroSignKind: hero.signKind,
      heroPet: hero.petPhrase, heroDream: hero.dream,
      // 笔法变量：时间苍凉需要旧物/跨度/故人
      tmark: pick(TIME_MARKS, rnd), tspan: pick(TIME_SPANS, rnd), tfolk: pick(TIME_FOLK, rnd),
      activePens: activePens,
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
    const pens = (c.activePens || []).slice();
    // 场景开头：铺陈环境 → 人物特写 →（按概率）主笔法句，确保任何字数下笔法都能出现
    paras.push(sentence('scene'));
    paras.push(sentence('portrait'));
    let pens0 = 0, pens1 = 0;
    if (pens[0] && rnd() < 0.6) { paras.push(sentence(pens[0])); pens0++; }
    // 主体：场景/镜头/人物灵魂/暖色微光/笔法句交织，配合动作心理对话推进
    const baseOrder = [
      'scene', 'detail', 'action', 'soul', 'cinematic', 'inner',
      'dialogue', 'scene', 'glimmer', 'cinematic', 'action', 'turn'
    ];
    const order = baseOrder.slice();
    if (pens.length) {
      order.splice(3, 0, pens[0]);
      if (pens[1]) order.splice(9, 0, pens[1]);
    }
    let i = 0, guard = 0;
    let cinematics = 0, souls = 0, glimmers = 0;
    const isPen = function (k) { return k === 'penTime' || k === 'penEmotion' || k === 'penSacrifice' || k === 'penYouth' || k === 'penPhysique' || k === 'penDragon'; };
    while (countChars(paras.join('')) < target && guard < 500) {
      let kind = order[i % order.length];
      if (kind === 'turn') kind = rnd() < 0.5 ? 'transition' : 'dialogue';
      // 控制密度：空镜≤2、灵魂≤2、微光≤1、每种笔法≤2，点到为止不堆砌
      if (kind === 'cinematic' && cinematics >= 2) kind = 'detail';
      if (kind === 'soul' && souls >= 2) kind = 'inner';
      if (kind === 'glimmer' && (glimmers >= 1 || rnd() < 0.3)) kind = 'detail';
      if (kind === pens[0] && pens0 >= 2) kind = 'detail';
      if (pens[1] && kind === pens[1] && pens1 >= 2) kind = 'detail';
      let s = sentence(kind);
      if (kind === 'cinematic') cinematics++;
      if (kind === 'soul') souls++;
      if (kind === 'glimmer') glimmers++;
      if (isPen(kind)) { if (kind === pens[0]) pens0++; else pens1++; }
      // 组段：把 1-3 句拼成一段
      let para = s;
      if (rnd() < 0.55) {
        const extraKind = pick(['action', 'inner', 'detail', 'dialogue', 'scene', 'soul'], rnd);
        para += rnd() < 0.5 ? sentence(extraKind) : ' ' + sentence(extraKind);
      }
      if (!seenLocal[para]) { seenLocal[para] = 1; paras.push(para); }
      i++; guard++;
    }
    // 场景收束：以镜头空镜留白收尾，给读者遐想
    paras.push(rnd() < 0.6 && cinematics < 2 ? sentence('cinematic') : sentence('close'));
    return paras.join('\n\n');
  }

  /* ---------------- 小人物高光场景：从简到繁的情感高潮 ----------------
   * 每隔若干章，让一个小人物用一件具体的小事留下印记：
   * 意外发现 → 具体伤情 → 断续台词 → 求助 → 主角的疯狂承诺 →
   * 无力感 → 冷静的反差 → 初遇回忆 → 一句压住全场的金句。
   */
  function buildVignetteCtx(ch, cfg, world, chars, avoidRole) {
    const rnd = mulberry32(hashSeed('vignette' + cfg.title + ch.no));
    const hero = chars[0];
    const folks = LITTLE_FOLKS[cfg.genre] || LITTLE_FOLKS['默认'];
    let folk = pick(folks, rnd);
    // 相邻两场高光不用同一身份，避免读者出戏
    if (avoidRole && folk.role === avoidRole && folks.length > 1) {
      folk = folks[(folks.indexOf(folk) + 1 + Math.floor(rnd() * (folks.length - 1))) % folks.length];
    }
    const used = {};
    return {
      hero: hero.name, heroHabit: hero.habit, heroAppearance: hero.appearance,
      little: makeName(rnd, used), littleRole: folk.role,
      littleAppearance: folk.appearance, littleHabit: folk.habit,
      littlePet: folk.pet, littleMark: folk.mark,
      wreck: pick(WRECKS, rnd), promise: pick(PROMISES, rnd)
    };
  }
  function writeVignette(c, seed, seen) {
    const rnd = mulberry32(seed);
    const order = ['discover', 'injury', 'thanks', 'ask', 'resolve', 'cost', 'heartbeat', 'cold', 'memory', 'epitaph'];
    const paras = [];
    order.forEach(function (k) {
      let txt, guard = 0;
      do { txt = pick(VIGNETTE[k], rnd)(c); guard++; } while (seen[txt] && guard < 12);
      seen[txt] = 1;
      paras.push(txt);
    });
    return paras.join('\n\n');
  }

  /* ---------------- 整章正文 ---------------- */
  function writeChapter(plan, cfg, world, chars, seen, wordsPerScene, withVignette, avoidRole) {
    const rnd = mulberry32(hashSeed('write' + cfg.title + plan.chapter.no));
    const cleanTitle = plan.chapter.title.replace(/^第\d+章\s*/, '');
    let body = '第' + plan.chapter.no + '章 ' + cleanTitle + '\n\n';
    plan.scenes.forEach(function (sc, i) {
      const target = Math.round(wordsPerScene * (0.9 + rnd() * 0.2));
      const text = writeScene(sc, cfg, { seed: hashSeed('scene' + cfg.title + plan.chapter.no + i), target: target }, seen);
      body += text + '\n\n';
    });
    if (withVignette) {
      const vc = buildVignetteCtx(plan.chapter, cfg, world, chars, avoidRole);
      body += writeVignette(vc, hashSeed('vtext' + cfg.title + plan.chapter.no), seen) + '\n\n';
      plan.vignette = vc;
    }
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
    cfg.vignette = cfg.vignette || 'on';   // on 常规 / few 少量 / off 关闭
    cfg.penStyle = cfg.penStyle || 'auto'; // auto/time/emotion/sacrifice/youth/physique/dragon/off

    function report(stage, pct, extra) {
      if (progress) progress(Object.assign({ stage: stage, pct: Math.round(pct * 100) }, extra || {}));
    }
    report('world', 0.02, { msg: '构建世界观与人物…' });
    const world = buildWorld(cfg);
    const chars = buildCharacters(cfg, world, cfg.characters);
    report('outline', 0.05, { msg: '拟定分卷大纲…' });
    const outline = buildOutline(cfg, world, chars);
    const total = outline.totalChapters;
    const wordsPerScene = Math.max(50, Math.round(cfg.targetWords / total / cfg.scenesPerChapter / 1.02));

    const seen = {};
    const chapters = [];
    let done = 0, lastVigRole = '';
    // 高光节奏：全书约 9 次，另在后段卷末必给一次情感高潮
    const vigEvery = cfg.vignette === 'few' ? Math.max(12, Math.round(total / 5)) : Math.max(6, Math.round(total / 9));
    outline.volumes.forEach(function (vol) {
      vol.chapters.forEach(function (ch, ci) {
        const plan = planChapter(ch, cfg, world, chars);
        const isVig = cfg.vignette !== 'off' &&
          (ch.no % vigEvery === 0 || (ci === vol.chapters.length - 1 && ch.phase >= 2));
        const text = writeChapter(plan, cfg, world, chars, seen, wordsPerScene, isVig, lastVigRole);
        if (plan.vignette) lastVigRole = plan.vignette.littleRole;
        chapters.push({
          no: ch.no, vol: ch.vol, title: ch.title, synopsis: ch.synopsis,
          scenePlan: plan.scenes.map(function (s) { return { role: s.role, beat: s.beat, goal: s.goal, obstacle: s.obstacle }; }),
          vignette: plan.vignette ? {
            little: plan.vignette.little, role: plan.vignette.littleRole,
            promise: plan.vignette.promise, wreck: plan.vignette.wreck
          } : null,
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
        targetWords: cfg.targetWords, penStyle: cfg.penStyle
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
      md += '  - 灵魂：' + c.belief + '；不肯承认：' + c.unspoken + '\n';
      md += '  - 行为签名：紧张时' + c.signNervous + '，撒谎时' + c.signLie + '，对人好时' + c.signKind + '；口头禅「' + c.petPhrase + '」；小小心愿：' + c.dream + '\n';
    });
    md += '\n## 伏笔线\n\n';
    project.outline.threads.forEach(function (t, i) { md += (i + 1) + '. ' + t + '\n'; });
    md += '\n## 分卷大纲与剧情规划\n\n';
    project.outline.volumes.forEach(function (v) {
      md += '\n### ' + v.title + '（伏笔线：' + v.thread + '）\n\n';
      md += '> 结构亮色：' + (v.brightSpot || '') + '\n\n';
      v.chapters.forEach(function (ch) {
        md += '**' + ch.title + '** — ' + ch.synopsis + '\n';
        if (ch.subplot) md += '  - 支线：' + ch.subplot + '；客串：' + ch.cameo + '；钩子：' + ch.hook + '\n';
        const pc = project.chapters.find(function (x) { return x.no === ch.no; });
        if (pc && pc.scenePlan) {
          pc.scenePlan.forEach(function (s, i) {
            md += '  - 场景' + (i + 1) + '（' + s.role + '）：' + s.beat + '；目标：' + s.goal + '；阻碍：' + s.obstacle + '\n';
          });
        }
      });
    });
    md += '\n## 小人物高光时刻\n\n';
    var vigs = project.chapters.filter(function (c) { return c.vignette; });
    if (!vigs.length) md += '（本次已关闭）\n';
    vigs.forEach(function (ch) {
      md += '- 第' + ch.no + '章：' + ch.vignette.little + '（' + ch.vignette.role + '）· ' + ch.vignette.promise + '\n';
    });
    return md;
  }

  return {
    generate: generate, polish: polish, assemble: assemble,
    toTxt: toTxt, toMarkdown: toMarkdown, toOutlineMd: toOutlineMd,
    countChars: countChars, GENRES: GENRES
  };
});
