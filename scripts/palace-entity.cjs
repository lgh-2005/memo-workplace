/**
 * v5.2.0 记忆宫殿 · 实体细分引擎（离线确定性、零依赖、纯函数）
 *
 * 为什么还要单独一个文件（palace-spec.cjs 已经在判实体了）：
 *   ① `CONCRETE_ANCHORS` 太窄——6045 个考纲词里只有 165 个被判成 entity。
 *      实测漏判分两类：
 *        · 判成动词：boot(使穿靴) / brick(用砖造) / coat(外面覆盖) / chain(用铁练锁住) /
 *          finger(用手指拨弄)——它们的名词义明明排在第一行，但「长靴、砖块、外套、链、
 *          手指」都不在锚点表里，`pickSense` 找不到具体名词义就落到动词行。
 *        · 判成抽象：arrow(箭) / bee(蜜蜂) / cheese(乳酪) / ceiling(天花板) / kettle(茶壶)
 *          …锚点表只有 100 多个词，覆盖不到 ecdict 里成千上万个具体名物的译法。
 *   ② 11 个 shape 内部不再细分：axe / hammer / sword / bowl / barrel / lamp / lock /
 *      needle / scissors / plough 全挤在 `tool` 里，前端分不出谁是谁，只能按词哈希随机挑
 *      一种造型——于是斧头会画成一只桶。本文件给每个具体名物再分一个 `kind`
 *      （`tool` 之下 108 个 kind：axe 就是 axe，hammer 就是 hammer）。
 *
 * 三层判定，全部只吃离线数据，同输入同输出（无随机、无时间、无 I/O）：
 *   ① 具体度：`concretenessExt` —— 4 万字级中文锚点 + 首义项权重 + 抽象义惩罚
 *   ② 粗造型：`nounShapeExt` —— 中文关键词 → 11 类 shape（跨类最长匹配，先长后短）
 *   ③ 细种类：`kindOfEntity` —— 英文词形精确命中优先（最可靠），其次中文关键词
 *
 * 归类原则（为什么这样分）：
 *   · kind 只认「这个中文词指的到底是哪件东西」，不认上位概念。认不出来就返回 ''，
 *     由调用方退回 `stele`（素碑）——宁可立一块碑，也不要把斧头硬塞进桶里。
 *   · shape 与 kind 共用同一张中文关键词表：一个中文词既能提升具体度，也能定位 shape，
 *     还能定位 kind，三处不会打架（避免「同一件事两套真相」）。
 *   · 单个汉字（口 / 手 / 人 / 门 / 鞋）只认词元全等，不做子串匹配——
 *     否则「进口货」会命中「口」变成身体、「人口」会命中「人」变成人物。
 *   · 派生词性单独识别：`用X…` / `给…戴X` / `使…穿X` 这类释义是从名词硬派出来的动词
 *     （boot / brick / coat / chain / finger 全是），不据此把名词判成动词。
 */
'use strict';

/**
 * 复用 palace-spec 的解析层（parseSenses / pickSense / buildSpec / CLUSTER_OF）。
 * 只读引用，不改它一个字——两套引擎必须说同一句话，否则同一个词
 * 世界按 A 摆、面板按 B 显示。这也是为什么新逻辑全放在本文件里做「加壳」。
 */
const specEngine = require('./palace-spec.cjs');
const {
  POS_NOUN, POS_VERB, POS_ADJ, POS_ADV, POS_PREP, POS_CONJ, POS_PRON, POS_NUM,
} = specEngine;

/* ==================================================================== *
 * 一、kind 表：shape → kind → { en, zh, m, p }
 *
 * en  英文词形（含常见同义/变体；**只放真正指这件东西的词**，不放近义上位词）
 * zh  中文关键词（同时供给 shape 判定与具体度判定）
 * m   量词（拼 detail 用）
 * p   姿态/摆位短语（拼 detail 用）
 *
 * 写法：先把整表写成紧凑的 [en, zh, m, p] 四元组，再在下面规范化成
 *      { en:[...], zh:[...], m, p }，省掉几千对引号与空格。
 * ==================================================================== */

const RAW_KINDS = {
  /* ---------------------------- 走兽飞禽 ---------------------------- */
  animal: {
    cattle: ['cattle ox cow bull calf', '牛 公牛 母牛 小牛 牦牛 驴 驴子 骡 骆驼 斑马 蝙蝠 野兽 畜生 兽', '一头', '站在围栏边反刍'],
    horse: ['horse pony mare stallion', '马 骏马 母马 小马驹', '一匹', '系在木桩上甩尾'],
    sheep: ['sheep ewe lamb ram', '羊 绵羊 羔羊 公羊', '一只', '在草坡上低头吃草'],
    goat: ['goat', '山羊 小山羊', '一只', '顶着弯角站在岩上'],
    pig: ['pig swine hog boar piglet', '猪 母猪 小猪 野猪', '一头', '在泥里拱食'],
    deer: ['deer stag doe reindeer', '鹿 公鹿 母鹿 驯鹿', '一头', '竖着角立在林边'],
    dog: ['dog puppy hound pup', '狗 犬 小狗 猎犬', '一条', '蹲在门边摇尾'],
    cat: ['cat kitten pussy', '猫 小猫', '一只', '蜷在窗台上打盹'],
    wolf: ['wolf', '狼', '一匹', '立在雪地里回头'],
    fox: ['fox', '狐狸 狐', '一只', '拖着长尾穿过草丛'],
    lion: ['lion', '狮子 狮', '一头', '伏在岩上昂首'],
    tiger: ['tiger', '老虎 虎', '一头', '踏着石阶低吼'],
    bear: ['bear', '熊 棕熊 黑熊', '一头', '立起来拍打树干'],
    elephant: ['elephant', '大象 象', '一头', '卷着鼻子站在河边'],
    monkey: ['monkey ape chimpanzee gorilla', '猴子 猴 猿 猩猩', '一只', '挂在树枝上荡'],
    rabbit: ['rabbit hare bunny', '兔子 兔 野兔', '一只', '竖起长耳蹲在洞口'],
    mouse: ['mouse rat mice bat mole hedgehog squirrel', '老鼠 鼠 耗子 蝙蝠 鼹鼠 刺猬 松鼠', '一只', '沿着墙根窜过'],
    bird: ['bird fowl sparrow pigeon dove crow parrot swan goose seagull swallow magpie lark crane peacock ostrich penguin', '鸟 麻雀 鸽子 乌鸦 鹦鹉 天鹅 海鸥 燕子 喜鹊 鹤 孔雀', '一只', '停在枝头理羽'],
    eagle: ['eagle hawk falcon vulture', '鹰 老鹰 秃鹰 隼 雕', '一只', '在高处展开双翼'],
    owl: ['owl', '猫头鹰 枭', '一只', '睁圆眼蹲在树桩上'],
    duck: ['duck duckling drake', '鸭 鸭子 野鸭', '一只', '摇着身子走向水边'],
    hen: ['hen chicken cock rooster chick', '母鸡 鸡 小鸡 公鸡', '一只', '低头啄着谷粒'],
    fish: ['fish carp salmon trout cod eel sardine goldfish', '鱼 鲤鱼 鲑鱼 鳟鱼 鳕鱼 鳗鱼 金鱼', '一条', '摆尾悬在水里'],
    snake: ['snake serpent viper cobra python', '蛇 毒蛇 蟒蛇 眼镜蛇', '一条', '盘在暖石上吐信'],
    frog: ['frog toad', '青蛙 蛙 蟾蜍', '一只', '蹲在荷叶上鼓腮'],
    turtle: ['turtle tortoise', '龟 乌龟 海龟 鳖', '一只', '背着圆壳慢慢爬'],
    whale: ['whale dolphin', '鲸 鲸鱼 海豚', '一头', '浮出海面喷水'],
    shark: ['shark', '鲨鱼 鲨', '一条', '露出背鳍划开水面'],
    insect: ['insect bug beetle fly mosquito moth cricket locust dragonfly ladybug termite flea', '昆虫 甲虫 苍蝇 蚊子 蛾 蟋蟀 蝗虫 蜻蜓 瓢虫 白蚁 跳蚤', '一只', '停在叶背抖翅'],
    bee: ['bee wasp hornet', '蜜蜂 蜂 马蜂 黄蜂', '一只', '绕着花心嗡嗡飞'],
    ant: ['ant', '蚂蚁 蚁', '一只', '拖着一粒米爬上土坡'],
    butterfly: ['butterfly', '蝴蝶 蝶', '一只', '停在花上合翅'],
    spider: ['spider', '蜘蛛', '一只', '吊在网心等虫'],
    worm: ['worm earthworm caterpillar silkworm', '蠕虫 蚯蚓 毛虫 蚕', '一条', '在湿土里蠕动'],
    shrimp: ['shrimp prawn lobster crayfish', '虾 对虾 龙虾', '一只', '弓着身在沙底弹跳'],
    crab: ['crab', '蟹 螃蟹', '一只', '横着爬过湿沙'],
  },

  /* ------------------------------ 草木 ------------------------------ */
  plant: {
    tree: ['tree oak elm willow maple birch cedar poplar', '树 树木 橡树 榆树 柳树 枫树 白桦 雪松 杨树', '一棵', '立在坡上撑开树冠'],
    pine: ['pine fir spruce', '松树 松 杉树 枞树', '一棵', '针叶间挂着松果'],
    bush: ['bush shrub hedge', '灌木 矮树丛 树丛', '一丛', '贴着地面长得蓬乱'],
    flower: ['flower blossom bloom', '花 花朵 鲜花 花卉', '一朵', '插在陶瓶里开着'],
    rose: ['rose', '玫瑰 月季', '一枝', '带着露水含苞'],
    grass: ['grass weed herb moss', '草 杂草 青草 牧草 苔藓', '一片', '被风压得伏地'],
    leaf: ['leaf foliage', '叶 树叶 叶子 树皮 树枝 大树枝 枝叶 竹 竹子 藤条', '一片', '叶脉清晰，边缘微卷'],
    seed: ['seed grain kernel pip', '种子 籽 谷粒 豆子 豆', '一粒', '半埋在湿土里'],
    sprout: ['sprout shoot bud seedling', '芽 嫩芽 幼苗 秧苗', '一株', '刚顶开土皮'],
    mushroom: ['mushroom fungus toadstool', '蘑菇 菌 真菌', '一朵', '伞盖湿润，长在树根边'],
    vine: ['vine ivy creeper grapevine', '藤 藤蔓 常春藤 葡萄藤', '一条', '缠着木架往上爬'],
    tobacco: ['tobacco cotton flax hemp', '烟草 烟叶 棉花 亚麻 大麻', '一束', '晾在竹竿上'],
    crop: ['crop', '庄稼 农作物 谷物 收成', '一片', '在田里齐齐抽穗'],
  },

  /* ------------------------------ 食物 ------------------------------ */
  food: {
    fruit: ['fruit', '水果 果实', '一篮', '堆在木桌上'],
    apple: ['apple', '苹果', '一只', '红透，搁在木盘里'],
    orange: ['orange tangerine mandarin', '橙子 橘子 柑 橙', '一只', '皮上还带叶'],
    grape: ['grape', '葡萄', '一串', '垂在藤下透亮'],
    banana: ['banana', '香蕉', '一根', '弯着搁在篮边'],
    peach: ['peach apricot nectarine', '桃子 桃 杏', '一只', '绒毛泛红，压着叶'],
    pear: ['pear', '梨 梨子', '一只', '黄皮上带斑点'],
    lemon: ['lemon lime', '柠檬', '一只', '切开一角，酸香'],
    berry: ['berry strawberry raspberry blueberry cherry plum', '浆果 草莓 覆盆子 蓝莓 樱桃 李子 坚果 核心 坚果仁', '一把', '堆在小碗里'],
    vegetable: ['vegetable veggie', '蔬菜 青菜', '一筐', '带泥堆在竹筐中'],
    cabbage: ['cabbage lettuce spinach', '卷心菜 甘蓝 包心菜 生菜 菠菜', '一棵', '外层叶子翻卷'],
    carrot: ['carrot', '胡萝卜', '一根', '带着绿缨躺在土上'],
    onion: ['onion garlic leek ginger', '洋葱 大蒜 蒜 葱 韭菜 姜 胡椒粉 胡椒 辣椒', '一颗', '外皮干薄，露出芽'],
    potato: ['potato yam', '马铃薯 土豆 洋芋 红薯 山药', '一颗', '带泥，表皮有芽眼'],
    tomato: ['tomato', '西红柿 番茄', '一只', '红亮，蒂还青着'],
    corn: ['corn maize', '玉米 玉蜀黍', '一根', '苞叶剥开露出金粒'],
    rice: ['rice paddy', '米 大米 稻米 米饭', '一碗', '堆成尖，冒着热气'],
    wheat: ['wheat barley oat rye', '小麦 麦子 大麦 燕麦 黑麦', '一束', '麦穗低垂，扎成把'],
    bread: ['bread loaf toast', '面包 吐司', '一块', '切开，露出气孔'],
    cake: ['cake pastry pie tart', '蛋糕 糕点 馅饼 饼 巧克力 布丁', '一块', '抹着奶油，插着烛'],
    biscuit: ['biscuit cookie cracker', '饼干 曲奇 小甜饼', '一块', '边缘烤得焦黄'],
    cheese: ['cheese', '奶酪 乳酪 干酪 芝士', '一块', '切面有孔，包着蜡纸'],
    butter: ['butter margarine', '黄油 奶油 白脱', '一块', '搁在木板上微融'],
    egg: ['egg', '蛋 鸡蛋 蛋卵', '一枚', '立在草窝里'],
    meat: ['meat beef pork mutton steak sausage ham bacon', '肉 牛肉 猪肉 羊肉 牛排 香肠 火腿', '一块', '挂在铁钩上滴油'],
    fishmeat: ['', '鱼肉 鱼片', '一块', '片得薄，摆在冰上'],
    soup: ['soup broth stew', '汤 肉汤 羹', '一碗', '浮着油花冒热气'],
    salt: ['salt', '盐 食盐', '一罐', '颗粒雪白，堆成小丘'],
    sugar: ['sugar candy syrup jam', '糖 白糖 砂糖 糖果 糖浆', '一罐', '晶粒反光，罐口敞开'],
    honey: ['honey preserve jam candy', '蜂蜜 蜜 蜜饯 果酱 糖果', '一罐', '稠得拉丝，泛琥珀色'],
    flour: ['flour dough', '面粉 面团 粉 稻草 麦管 吸管', '一袋', '袋口散着白色粉尘'],
    milk: ['milk yogurt yoghurt', '牛奶 奶 乳', '一罐', '白得发亮，罐壁挂珠'],
    water: ['water', '水 清水 饮用水', '一瓢', '泼在石槽里漾开'],
    tea: ['tea', '茶 茶叶 茶水', '一杯', '浮着几片绿叶'],
    coffee: ['coffee', '咖啡', '一杯', '黑得发亮，冒着热气'],
    wine: ['wine champagne claret', '葡萄酒 酒', '一瓶', '软木塞半开，杯已斟'],
    beer: ['beer ale lager stout', '啤酒 麦酒', '一杯', '杯壁挂着白沫'],
    juice: ['juice beverage drink', '果汁 汁 饮料 饮品', '一杯', '橙黄透亮，插着吸管'],
    liquor: ['liquor spirit whisky whiskey vodka brandy gin rum alcohol', '烈酒 白酒 烧酒 威士忌 伏特加 白兰地 酒精', '一瓶', '瓶身粗陶，封着泥'],
    meal: ['meal breakfast lunch dinner supper feast banquet', '一餐 饭 早餐 午餐 晚餐 宴席', '一桌', '碗碟摆开，热气腾腾'],
    dish: ['dish course', '菜肴 一道菜 菜', '一盘', '摆得齐整，撒着葱花'],
  },

  /* ------------------------------ 屋宇 ------------------------------ */
  building: {
    house: ['house home cottage hut cabin mansion villa residence dwelling bungalow', '房屋 房子 住宅 小屋 别墅 公寓 大厦 宅邸 棚屋', '一栋', '烟囱冒着细烟'],
    castle: ['castle', '城堡', '一座', '石墙厚重，塔尖插旗'],
    palace: ['palace', '宫殿 王宫', '一座', '金顶朱门，阶前立狮'],
    temple: ['temple shrine pagoda', '庙 寺庙 寺院 神殿', '一座', '飞檐下挂着铜铃'],
    church: ['church chapel', '教堂 礼拜堂', '一座', '尖顶立着十字'],
    cathedral: ['cathedral', '大教堂', '一座', '穹顶高耸，彩窗透光'],
    tower: ['tower steeple belfry chimney', '塔 塔楼 钟楼 烟囱 烟道', '一座', '瘦高，顶上一圈窗'],
    bridge: ['bridge viaduct', '桥 桥梁 大桥', '一座', '石拱横跨河面'],
    wall: ['wall fence', '墙 墙壁 围墙', '一堵', '砖缝长着青苔'],
    gate: ['gate', '大门 城门 闸门 门楼', '一道', '铁栅半开，石墩守两侧'],
    door: ['door doorway', '门 房门 门扇 门口', '一扇', '木纹旧了，铜环发暗'],
    roof: ['roof', '屋顶 房顶 屋脊', '一片', '青瓦铺成斜坡'],
    floor: ['floor', '地板 地面 楼层', '一层', '木条磨得发亮'],
    ceiling: ['ceiling', '天花板 顶棚', '一片', '横梁露在外头'],
    stairs: ['stairs staircase steps', '楼梯 台阶 阶梯', '一段', '石阶往上拐进暗处'],
    corridor: ['corridor hallway passage', '走廊 过道 通道', '一条', '窄长，两侧挂灯'],
    balcony: ['balcony', '阳台', '一处', '挑出墙外，摆着花盆'],
    basement: ['basement cellar', '地下室 地窖', '一间', '半截窗透进天光'],
    chamber: ['chamber room', '房间 室 厅', '一间', '空着，只有一张桌'],
    warehouse: ['warehouse storehouse granary', '仓库 货栈 粮仓', '一座', '门大开，堆满麻袋'],
    dock: ['dock', '船坞 修船厂', '一处', '木架托着半条船身'],
    wharf: ['wharf quay', '码头 埠头', '一处', '石阶伸进水里，系着缆'],
    pier: ['pier jetty', '突堤 栈桥 长堤', '一道', '木桩打进水里，铺着板'],
    courtyard: ['courtyard yard patio', '庭院 院子 天井 校园 校区', '一方', '石板铺地，中间一棵树'],
    shed: ['shed barn garage cowshed', '棚 棚屋 谷仓 马厩 车库 车棚 小屋', '一间', '铁皮顶，门半敞'],
    stall: ['stall kiosk booth', '摊位 货摊 售货亭', '一个', '布棚下摆满货'],
    lighthouse: ['lighthouse', '灯塔', '一座', '立在礁上，塔顶一盏灯'],
    fortress: ['fortress citadel stronghold rampart', '要塞 碉堡 城墙', '一座', '石垒厚重，垛口朝外'],
    museum: ['museum gallery', '博物馆 美术馆', '一座', '柱廊前立着展牌'],
    library: ['library', '图书馆 藏书楼', '一座', '长窗透光，书架到顶'],
    school: ['school college university academy institute kindergarten', '学校 大学 学院 中学 小学 幼儿园', '一所', '操场空着，旗杆一根'],
    hospital: ['hospital clinic infirmary', '医院 诊所 医务室', '一所', '白墙绿窗，门前停着车'],
    prison: ['prison jail gaol dungeon', '监狱 牢房 地牢', '一座', '铁窗密密，墙头带刺'],
    bank: ['bank', '银行', '一家', '石柱高门，柜台亮着'],
    shop: ['shop store boutique supermarket', '商店 店铺 超市', '一家', '玻璃橱窗亮着灯'],
    market: ['market bazaar fair', '市场 集市 菜市', '一处', '棚摊连片，人声嘈杂'],
    factory: ['factory mill workshop', '工厂 厂房 车间 磨坊', '一座', '烟囱冒烟，机器轰鸣'],
    farm: ['farm ranch plantation', '农场 庄园 种植园', '一座', '田垄整齐，屋旁有仓'],
    station: ['station terminal', '车站 火车站 总站', '一座', '站台上悬着时钟'],
    airport: ['airport airdrome', '机场 航空港', '一座', '跑道笔直，塔台在侧'],
    harbor: ['harbor harbour', '港湾 海港', '一处', '水静，泊着几条船'],
    garden: ['garden', '花园 菜园 果园', '一座', '花木成行，中间小径'],
    park: ['park', '公园 园林', '一座', '草地开阔，长椅几排'],
    zoo: ['zoo', '动物园', '一座', '铁笼成排，围栏描着兽形'],
    stadium: ['stadium arena gymnasium grandstand', '体育场 竞技场 体育馆 运动场 大型运动场 马戏团 马戏场', '一座', '看台环起，跑道泛红'],
    theater: ['theater theatre cinema', '剧院 戏院 电影院 歌剧院', '一座', '门厅亮着灯，海报挂满'],
    restaurant: ['restaurant cafe cafeteria canteen diner', '餐馆 餐厅 饭馆 食堂 咖啡馆', '一家', '窗内摆着桌椅碗盏'],
    hotel: ['hotel inn motel hostel', '旅馆 酒店 客栈 旅社', '一家', '门口挂着招牌与灯'],
    office: ['office bureau headquarters embassy', '办公室 事务所 总部 本部 大使馆 使馆', '一间', '桌案文件，窗对着街'],
    lab: ['lab laboratory', '实验室', '一间', '长案上摆满玻璃器皿'],
    classroom: ['classroom', '教室', '一间', '木课桌排成行，黑板在前'],
    dormitory: ['dormitory dorm', '宿舍 寝室', '一间', '上下铺，窗台晾着衣'],
  },

  /* ------------------------------ 器物 ------------------------------ */
  tool: {
    axe: ['axe ax hatchet', '斧头 斧子 斧', '一把', '靠在木桩旁'],
    hammer: ['hammer mallet sledge', '锤子 铁锤 锤 钉锤', '一把', '搁在铁砧边'],
    knife: ['knife blade dagger cleaver razor', '刀 小刀 刀子 菜刀 匕首', '一把', '插在砧板上'],
    sword: ['sword saber rapier', '剑 长剑 刀剑 佩剑', '一把', '斜插在石缝里'],
    shield: ['shield buckler', '盾 盾牌 护盾', '一面', '靠在墙根，漆已剥落'],
    spear: ['spear lance javelin pike', '矛 长矛 标枪 梭镖', '一杆', '立在草垛旁'],
    bow: ['bow', '弓 弩 弓身', '一张', '挂在钉上，弦松着'],
    arrow: ['arrow dart', '箭 箭头 箭矢', '一支', '斜插在草靶上'],
    gun: ['gun rifle pistol revolver cannon shotgun musket', '枪 手枪 步枪 火炮 大炮', '一支', '横在木架上'],
    helmet: ['helmet helm headpiece', '头盔 盔 钢盔 防护帽 帽盔', '一顶', '扣在木桩上'],
    armor: ['armor armour cuirass', '盔甲 铠甲 甲胄', '一副', '挂在木架上反光'],
    ring: ['ring', '戒指 指环', '一枚', '套在石指上闪光'],
    necklace: ['necklace pendant', '项链 项圈 挂件', '一条', '摊在绒布上'],
    watch: ['watch wristwatch', '手表 怀表', '一块', '表带松着，指针停住'],
    clock: ['clock timepiece', '时钟 挂钟 闹钟', '一座', '和老钟并排立在架上'],
    candle: ['candle taper', '蜡烛 烛', '一根', '立在铜盘里，火苗晃'],
    lamp: ['lamp bulb', '灯 台灯 灯泡', '一盏', '搁在桌角亮着'],
    lantern: ['lantern', '灯笼 提灯', '一盏', '挂在檐下，透出暖光'],
    torch: ['torch flashlight', '火把 手电筒 火炬', '一支', '插在墙缝里烧'],
    lock: ['lock padlock', '锁 门锁 挂锁', '一把', '扣在木门上'],
    key: ['key', '钥匙', '一串', '插在锁孔边上'],
    chain: ['chain', '链条 链 锁链 铁链', '一条', '盘在地上，一端钉入桩'],
    rope: ['rope cord cable string twine', '绳子 绳 绳索 缆绳', '一卷', '挂在木钉上垂着'],
    net: ['net mesh', '网 鱼网 罗网 网兜', '一张', '摊开晾在竹竿上'],
    basket: ['basket hamper', '篮子 篮 筐 竹篮', '一只', '装着几只蛋'],
    barrel: ['barrel cask keg', '桶 木桶 酒桶', '一只', '箍着铁圈，靠在墙边'],
    bucket: ['bucket pail', '水桶 提桶 吊桶', '一只', '搁在井台，绳子垂着'],
    bowl: ['bowl', '碗 木碗 碗状物', '一只', '盛着半碗粥'],
    cup: ['cup mug', '杯子 杯 茶杯 酒杯 马克杯', '一只', '杯口冒着热气'],
    plate: ['plate saucer', '盘子 碟子 浅盘', '一只', '摆着两块面饼'],
    dish: ['dish', '盘 碟', '一只', '空着搁在桌心'],
    spoon: ['spoon', '匙 调羹 汤匙 勺子', '一把', '横在碗沿上'],
    fork: ['fork', '叉子 餐叉 叉', '一把', '齿尖朝下插着'],
    pot: ['pot saucepan cauldron', '锅 瓦罐 罐 沙锅 广口瓶 花瓶 瓶子 瓶 罐子', '一口', '坐在灶上冒着气'],
    pan: ['pan skillet wok saucepan', '平底锅 煎锅 炒锅 平锅 浅盘 锅', '一口', '搁在灶边，锅底发黑'],
    kettle: ['kettle', '水壶 茶壶 壶', '一把', '壶嘴冒着白汽'],
    oven: ['oven', '烤箱 烘箱 炉', '一台', '门半开，透出红光'],
    stove: ['stove furnace heater', '炉子 火炉 炉灶 暖气', '一座', '火口通红，铁盖掀开'],
    fridge: ['fridge refrigerator freezer', '冰箱 电冰箱 冷柜', '一台', '门缝透着白霜'],
    cupboard: ['cupboard cabinet wardrobe', '碗柜 食橱 橱柜 衣柜 柜子', '一架', '门开着，露出成摞碗'],
    shelf: ['shelf rack', '架子 搁板 书架 货架', '一架', '横档上摆满书'],
    drawer: ['drawer', '抽屉', '一只', '拉开半截，露出纸片'],
    chair: ['chair seat stool armchair', '椅子 椅 凳子 扶手椅', '一把', '靠着桌子放着'],
    table: ['table counter', '桌子 餐桌 工作台 桌', '一张', '四腿方正，摆着碗'],
    bed: ['bed cot mattress', '床 床铺 床垫', '一张', '被褥隆起，床头搁灯'],
    sofa: ['sofa couch settee', '沙发 长椅', '一张', '靠着墙，坐垫塌下去'],
    desk: ['desk', '书桌 写字台 办公桌 课桌', '一张', '堆着纸笔与灯'],
    bench: ['bench', '长凳 长椅 板凳', '一条', '搁在树下等人坐'],
    ladder: ['ladder', '梯子 梯 长梯', '一架', '靠在屋檐上'],
    stair: ['stair step', '梯级 踏步', '一级', '石面磨得凹下去'],
    needle: ['needle pin awl', '针 缝针 别针 大头针 锥子', '一根', '别在布上，线还穿着'],
    scissors: ['scissors shears', '剪刀 剪子 剪', '一把', '张开放在木案上'],
    nail: ['nail tack', '钉子 铁钉 钉', '一根', '钉进木板，头露在外'],
    screw: ['screw bolt fastener', '螺丝 螺钉 螺栓 螺丝钉 螺旋', '一枚', '旋进木头一半'],
    plough: ['plow plough harrow', '犁 犁头 犁铧', '一副', '插在地头，粘着湿土'],
    saw: ['saw', '锯 锯子 手锯', '一把', '卡在木料缝里'],
    drill: ['drill auger', '钻 钻头 钻孔机', '一把', '钻头朝下立着'],
    spade: ['spade shovel trowel', '铲 铁锹 铲子 锹', '一把', '插进土里，土堆在旁'],
    rake: ['rake hoe', '耙 耙子 锄头', '一把', '靠着柴堆，齿朝上'],
    book: ['book volume textbook novel dictionary magazine journal notebook manual', '书 书本 书籍 课本 词典 杂志 笔记本', '一本', '摊在桌上，书脊裂了'],
    pen: ['pen ballpoint fountain', '钢笔 笔 圆珠笔 自来水笔', '一支', '横在纸边，帽摘下'],
    pencil: ['pencil crayon', '铅笔 蜡笔 眉笔', '一支', '削尖了搁在本子上'],
    ruler: ['ruler', '尺 直尺 尺子', '一把', '压在纸上，刻度磨淡'],
    brush: ['brush', '刷子 毛笔 画笔', '一把', '搁在笔墨旁，毛还湿'],
    comb: ['comb', '梳子 头梳', '一把', '落在枕边，齿间缠发'],
    mirror: ['mirror', '镜子 镜', '一面', '挂在墙上，照着半间屋'],
    umbrella: ['umbrella parasol', '伞 雨伞 阳伞', '一把', '撑开靠在门边滴水'],
    bag: ['bag sack purse backpack luggage suitcase knapsack', '包 袋子 书包 手提包 背包 旅行袋', '一只', '塞得鼓胀，扣子敞'],
    box: ['box case crate carton container trunk', '箱子 盒子 木箱 匣子 容器', '一只', '盖子掀开，露出内衬'],
    wallet: ['wallet billfold', '钱包 皮夹', '一只', '摊开，露出几张票'],
    coin: ['coin penny nickel dime shilling', '硬币 铜板 钱币 金币 银币', '一枚', '立在桌面上打转'],
    note: ['note', '纸条 便条 条子', '一张', '压在杯底，写着一行字'],
    letter: ['letter epistle', '信 信件 书信', '一封', '拆开摊在桌上'],
    paper: ['paper newspaper sheet', '纸 纸张 报纸 纸片', '一叠', '摊在案上，边角卷起'],
    map: ['map atlas chart', '地图 图 图表', '一张', '摊开压着四个石子'],
    flag: ['flag banner pennant', '旗 旗帜 旗子 国旗 横幅', '一面', '挂在杆上被风撑满'],
    drum: ['drum tambourine', '鼓 大鼓 鼓面', '一面', '架在木架上，槌搭着'],
    bell: ['bell chime', '铃 铃铛 铜铃', '一只', '挂在檐下轻晃'],
    piano: ['piano', '钢琴', '一架', '琴盖掀开，白键一排'],
    guitar: ['guitar', '吉他 六弦琴', '一把', '靠在椅背，弦还响'],
    violin: ['violin fiddle cello', '小提琴 提琴 大提琴', '一把', '装在琴盒里，弓在旁'],
    camera: ['camera lens telescope binoculars', '相机 照相机 摄影机 摄像头 望远镜 望远镜筒', '一台', '挂在颈上，镜头朝前'],
    phone: ['phone telephone mobile smartphone', '电话 电话机 手机', '一部', '搁在桌上，听筒歪着'],
    computer: ['computer laptop', '电脑 计算机 笔记本电脑', '一台', '屏幕亮着，键盘摊开'],
    machine: ['machine machinery apparatus device appliance instrument robot', '机器 机械 器械 装置 设备 仪器', '一台', '齿轮外露，皮带在转'],
    engine: ['engine motor turbine', '引擎 发动机 马达 涡轮机', '一台', '架在座上，管线缠绕'],
    wheel: ['wheel tyre tire', '轮子 轮 车轮 轮胎', '一只', '斜靠着，辐条断了一根'],
    pipe: ['pipe tube hose', '管子 管道 水管 管 烟斗', '一截', '靠墙立着，接口泛锈'],
    wire: ['wire', '电线 铁丝 金属线 导线', '一捆', '盘成圈，线头翘起'],
    thread: ['thread yarn fibre fiber', '线 丝线 细线 棉线 纱线', '一缕', '穿过针眼垂下来'],
    cloth: ['cloth fabric textile linen', '布 布料 织物 织品 呢绒', '一块', '铺在案上，褶皱未展'],
    silk: ['silk', '丝绸 蚕丝 丝', '一匹', '垂着，光在褶里流动'],
    wool: ['wool fleece', '羊毛 毛线 绒线', '一团', '绕成球，签子插着'],
    leather: ['leather rawhide', '皮革 熟皮 皮', '一张', '摊开，边角卷着'],
    garment: ['garment clothing clothes apparel costume outfit belt strap sash', '衣服 服装 衣裳 衣物 装束 行头 戏服 带子 腰带 束带 皮带', '一件', '搭在椅背上'],
    coat: ['coat', '外套 大衣 上衣', '一件', '挂在门后，袖子垂着'],
    hat: ['hat cap bonnet', '帽子 帽 便帽', '一顶', '扣在木架顶上'],
    shoe: ['shoe footwear slipper sandal', '鞋 鞋子 皮鞋 拖鞋 凉鞋', '一双', '并排搁在门槛边'],
    boot: ['boot', '靴子 靴 长靴 皮靴', '一双', '立在泥地，沾着土'],
    glove: ['glove mitten', '手套 无指手套', '一副', '摊在桌上，指套鼓着'],
    scarf: ['scarf shawl muffler cape cloak', '围巾 头巾 披肩 披风 斗篷 岬 海角', '一条', '绕着木杆垂下'],
    sock: ['sock stocking', '袜子 短袜 长袜', '一双', '卷着搁在床脚'],
    towel: ['towel napkin', '毛巾 手巾 浴巾 餐巾', '一条', '搭在架上滴水'],
    blanket: ['blanket quilt', '毯子 被子 毛毯 棉被', '一条', '叠成方块压着枕'],
    curtain: ['curtain drape blind', '窗帘 帘子 帷幕 幕布', '一幅', '半拉着，光从缝里漏'],
    pillow: ['pillow cushion', '枕头 靠垫 坐垫', '一只', '压出凹痕，套子起皱'],
    carpet: ['carpet rug mat', '地毯 垫子 毡', '一张', '铺在地上，花纹磨浅'],
    soap: ['soap detergent', '肥皂 皂 洗涤剂', '一块', '搁在皂盒里，边角圆'],
    jar: ['jar crock', '广口瓶 罐子 坛子 瓮', '一只', '敞着口，里面装着腌物'],
    vase: ['vase', '花瓶 花器', '一只', '插着几枝将谢的花'],
    anchor: ['anchor', '锚 铁锚 船锚', '一只', '半埋在沙里，爪还张着'],
    hook: ['hook hanger', '钩 钩子 挂钩 吊钩 鱼钩', '一只', '挂在钉上，尖朝外'],
    envelope: ['envelope', '信封 封套 封袋', '一个', '封口撕开，露出一角信纸'],
    diary: ['diary journal', '日记 日记本', '一本', '摊着，页边有墨迹'],
    stamp: ['stamp', '邮票 印章 图章', '一枚', '贴在信封右上角'],
  },

  /* ------------------------------ 舟车 ------------------------------ */
  vehicle: {
    car: ['car automobile sedan taxi motorcar', '汽车 轿车 小汽车 出租车', '一辆', '停在路边，车头朝里'],
    truck: ['truck lorry van pickup', '卡车 货车 卡车车斗 运货车', '一辆', '车厢装着货，蒙着苫布'],
    bus: ['bus minibus', '公共汽车 巴士 公交车 客车', '一辆', '靠站停着，车门开'],
    bicycle: ['bicycle bike cycle', '自行车 单车 脚踏车', '一辆', '斜靠着，链条松了'],
    motorcycle: ['motorcycle motorbike scooter', '摩托车 摩托 机车 踏板车', '一辆', '支起脚架，头盔挂着'],
    train: ['train tram streetcar', '列车 火车 电车 有轨电车', '一列', '停在站台，车头冒汽'],
    locomotive: ['locomotive', '机车 火车头', '一台', '立在转盘上，烟囱冒烟'],
    plane: ['plane airplane aeroplane aircraft jet airliner', '飞机 客机 飞机场上的飞机', '一架', '停在跑道起点，翼展张开'],
    ship: ['ship steamer steamship liner', '船 轮船 大船 舰船 汽船 蒸汽船', '一艘', '泊在港里，桅杆林立'],
    boat: ['boat rowboat sailboat ferry dinghy yacht', '小船 小舟 渔船 帆船 渡船 划艇', '一条', '系在岸边，水波拍舷'],
    vessel: ['vessel craft tanker cargo', '船只 船舶 货轮 油轮 舰艇', '一艘', '船身深，吃水线发黑'],
    canoe: ['canoe kayak', '独木舟 皮划艇 划子', '一条', '拖上滩，桨搁在侧'],
    cart: ['cart trolley barrow handcart', '手推车 板车 小车 独轮车', '一辆', '装着柴草，轮子歪着'],
    wagon: ['wagon waggon buggy', '四轮马车 货车车厢 大篷车', '一辆', '篷布绷着，马已卸下'],
    carriage: ['carriage cab', '马车 车厢 客车厢', '一辆', '漆面锃亮，门阶放下'],
    coach: ['coach', '长途汽车 大马车 客车', '一辆', '车身长，一排窗'],
    tank: ['tank', '坦克 战车', '一辆', '履带压着土，炮口朝前'],
    submarine: ['submarine', '潜艇 潜水艇', '一艘', '浮出一半，舱盖开着'],
  },

  /* ------------------------------ 人物 ------------------------------ */
  person: {
    man: ['man gentleman fellow', '男人 男子 男子汉', '一个', '叉腰站着，披一件短褂'],
    woman: ['woman lady', '女人 妇女 女子 女士', '一个', '提着裙角站在门口'],
    child: ['child kid youngster orphan doll puppet', '孩子 儿童 小孩 小孩儿 孤儿 洋娃娃 玩偶 傀儡', '一个', '蹲在地上玩石子'],
    baby: ['baby infant', '婴儿 宝宝 婴孩', '一个', '裹在襁褓里睁眼'],
    student: ['student pupil', '学生 学员 学童', '一个', '抱着书走过长廊'],
    teacher: ['teacher tutor instructor dean professor principal', '教师 老师 教员 院长 系主任 校长 教授', '一位', '站在黑板前拿粉笔'],
    doctor: ['doctor physician', '医生 大夫 医师', '一位', '脖子上挂着听诊器'],
    nurse: ['nurse', '护士 看护', '一位', '端着托盘走进病房'],
    farmer: ['farmer peasant gardener', '农夫 农民 农人 园丁 花匠 园艺家', '一个', '扛着锄头立在田头'],
    worker: ['worker laborer labourer workman mechanic carpenter blacksmith accountant clerk', '工人 劳动者 技工 工匠 修理工 木匠 铁匠', '一个', '袖口卷起，手握扳手'],
    soldier: ['soldier warrior trooper police policeman fighter', '士兵 军人 战士 兵 警察 警员 斗士 好战者', '一个', '挺枪立在哨位'],
    king: ['king monarch sovereign emperor chancellor colonel commander', '国王 君王 君主 皇帝 囚犯 犯人 战俘 俘虏 大臣 首相 上校 司令官', '一位', '戴着王冠坐在高位'],
    queen: ['queen empress', '王后 女王 皇后 女皇 寡妇 孀妇', '一位', '头戴冠冕，手执权杖'],
    prince: ['prince', '王子 亲王', '一位', '佩剑立在阶前'],
    princess: ['princess', '公主 王妃', '一位', '提着长裙走过回廊'],
    hero: ['hero heroine', '英雄 男主角 女英雄', '一位', '披风扬起，手按剑柄'],
    poet: ['poet bard', '诗人', '一位', '捏着笔，望着一片树影'],
    writer: ['writer novelist journalist editor', '作家 作者 小说家 记者 编者 编辑 主笔', '一位', '伏在案上写稿'],
    author: ['author', '作者 著者', '一位', '在书页上签名'],
    lawyer: ['lawyer attorney solicitor counsel judge', '律师 辩护人 法律顾问 法官 审判官 裁判员 外交官 外交家', '一位', '夹着一叠卷宗站在门前'],
    merchant: ['merchant dealer businessman shopkeeper seller vendor grocer', '商人 商人老板 店主 商贩 买卖人 食品商 杂货商', '一个', '守着货摊，袖子挽起'],
    trader: ['trader', '商人 交易员 商队商人', '一个', '赶着驮队走上道'],
    servant: ['servant maid butler slave beggar', '仆人 佣人 奴仆 女仆 乞丐 叫花子 职员 雇员', '一个', '垂手立在厅角'],
    scholar: ['scholar academic professor', '学者 书生 学问家 教授', '一位', '捧着卷册低头看'],
    dentist: ['dentist', '牙医', '一位', '手边摆着一排器械'],
    surgeon: ['surgeon', '外科医生', '一位', '套着白褂，手已洗净'],
    enemy: ['enemy foe opponent', '敌人 仇人 敌军 小偷 贼 盗贼', '一个', '站在对面，手握兵刃'],
    friend: ['friend ally mate', '朋友 友人 同伴 伙伴', '一个', '并肩坐在台阶上'],
    companion: ['companion comrade', '同伴 伙伴 同行者', '一个', '跟在身侧一起走'],
    cousin: ['cousin', '表亲 堂兄弟 表兄弟', '一个', '提着礼物进屋'],
    human: ['human mortal', '人 人类', '一个', '立在旷野，背影很小'],
    priest: ['priest clergyman pastor minister bishop', '牧师 神父 教士 主教', '一位', '捧着经卷立在堂前'],
    monk: ['monk nun friar', '僧侣 修士 修女 和尚', '一位', '披着灰袍扫地'],
    painter: ['painter artist', '画家 画师 艺术家', '一位', '持着画笔对着画架'],
    musician: ['musician singer composer', '音乐家 乐师 歌手', '一位', '抱着琴，指按在弦上'],
    scientist: ['scientist researcher', '科学家 研究者', '一位', '俯身看一支试管'],
    engineer: ['engineer architect designer', '工程师 建筑师 设计师', '一位', '摊开图纸按着尺'],
    pilot: ['pilot aviator captain', '飞行员 领航员 舵手 船长 舰长 指挥官', '一位', '提着帽子走向机翼'],
    sailor: ['sailor seaman mariner', '水手 海员 船员', '一个', '正在盘缆绳'],
    hunter: ['hunter', '猎人 猎手', '一个', '背着弓藏在树后'],
    fisher: ['fisher fisherman angler', '渔夫 渔民 钓鱼者', '一个', '撑着长竿立在船头'],
    baker: ['baker', '面包师 面包师傅', '一个', '把面团推进炉口'],
    cook: ['cook chef', '厨师 厨子 炊事员', '一个', '在灶前翻锅'],
    barber: ['barber hairdresser', '理发师 剃头匠', '一个', '手边摆着剪子与剃刀'],
    driver: ['driver chauffeur', '司机 驾驶员 赶车夫', '一个', '坐在车辕上握着缰'],
  },

  /* ------------------------------ 身体 ------------------------------ */
  body: {
    head: ['head skull', '头 头部 脑袋 头颅', '一颗', '搁在石座上，眼睛半睁'],
    face: ['face countenance', '脸 面孔 脸庞 面色 颊 脸蛋 额 前额 下巴 颏', '一张', '对着观者，眉眼沉着'],
    eye: ['eye eyeball', '眼睛 眼 眼球', '一只', '睁得很大，瞳仁发亮'],
    ear: ['ear', '耳朵 耳', '一只', '轮廓清楚，耳垂厚'],
    nose: ['nose nostril', '鼻子 鼻', '一只', '鼻梁挺直，悬着一丝气'],
    mouth: ['mouth lip', '嘴 嘴巴 口 唇', '一张', '半开着，露出齿'],
    tooth: ['tooth teeth fang', '牙齿 牙 齿', '一颗', '白得发亮，根还带血'],
    tongue: ['tongue', '舌头 舌', '一条', '伸出来，舌尖发红'],
    hand: ['hand palm fist', '手 手掌 巴掌 拳', '一只', '张开立在案上'],
    finger: ['finger thumb', '手指 指头 手指头 拇指', '一根', '指节分明，微微弯曲'],
    arm: ['arm forearm', '手臂 胳膊 臂 手肘 肘 肘部', '一条', '横在架上，关节外露'],
    leg: ['leg', '腿 腿部 腿骨', '一条', '撑在地上，膝盖突出'],
    foot: ['foot ankle heel', '脚 足 脚掌 脚后跟 踵', '一只', '踩在石板上，趾分开'],
    knee: ['knee', '膝盖 膝 膝关节', '一只', '弯着，绷着一条筋'],
    shoulder: ['shoulder', '肩 肩膀 肩部 腰 腰部 腰身', '一只', '连着半截臂，斜着切下'],
    chest: ['chest breast bosom', '胸部 胸 胸膛', '一片', '鼓着，肋痕隐现'],
    back: ['back', '背 背部 后背', '一片', '背着磨出老皮，脊沟深'],
    skin: ['skin hide', '皮肤 皮 肌肤', '一片', '绷在架上，纹路清楚'],
    hair: ['hair', '头发 毛发 发丝', '一绺', '挂在钉上，末梢卷'],
    blood: ['blood', '血 血液', '一碗', '盛在陶碗里，凝成暗红'],
    bone: ['bone skeleton', '骨头 骨 骨骼', '一根', '立在土中，两端圆着'],
    heart: ['heart', '心脏 心', '一颗', '搁在铜盘里被剖开'],
    brain: ['brain', '脑 大脑 脑子', '一颗', '连着几根细管'],
    lung: ['lung', '肺 肺叶 肺部', '一副', '挂在钩上，面已干瘪'],
    stomach: ['stomach belly abdomen', '胃 胃部 肚子 腹部', '一只', '剖开着，内壁起皱'],
    liver: ['liver', '肝脏 肝', '一块', '搁在盘里，色暗红'],
    kidney: ['kidney', '肾 肾脏 腰子', '一只', '切开露出纹理'],
    nerve: ['nerve vein vessel', '神经 神经元 动脉 静脉 血管 血脉', '一条', '白得发亮，末端分岔'],
    muscle: ['muscle tendon', '肌肉 肌腱 筋', '一条', '绷紧着，两端勒在桩上'],
    neck: ['neck', '脖子 颈 颈部 头颈 脖颈', '一段', '连着肩，喉结凸起'],
    throat: ['throat gullet', '喉咙 咽喉 嗓子 喉 咽', '一段', '张着，深不见底'],
    wrist: ['wrist', '手腕 腕', '一段', '转着，腕骨明显'],
    thigh: ['thigh', '大腿 股', '一段', '肌肉结实，斜插着'],
  },

  /* ------------------------------ 山野 ------------------------------ */
  nature: {
    mountain: ['mountain mount', '山 大山 山峰 山脉 高山', '一座', '山顶压在云里，坡上带雪'],
    hill: ['hill mound knoll', '小山 丘陵 土丘 山坡', '一座', '圆顶起伏，草色发黄'],
    river: ['river', '河 河流 大江 江 江河', '一条', '水色泛绿，河边铺着卵石'],
    lake: ['lake', '湖 湖泊 湖水', '一片', '映着天光，岸边长芦苇'],
    shore: ['shore bank beach strand', '海岸 海滨 海滩 岸边 滩 岸', '一段', '碎石带湿，水正退下去'],
    coast: ['coast coastline seaboard', '海岸 海滨 沿岸 海岸线', '一段', '崖壁贴着海，浪在脚下碎'],
    sea: ['sea', '海 大海 海面 海水', '一片', '翻着白浪，一直涌到脚下'],
    ocean: ['ocean', '洋 大洋 海洋', '一片', '灰蓝无边，面上起白浪'],
    stream: ['stream brook creek', '溪 小溪 溪流 小河', '一条', '在石缝间跳着流'],
    pond: ['pond pool', '池塘 池 水池 潭', '一口', '水面平着，浮着落叶'],
    island: ['island isle', '岛 岛屿 小岛', '一座', '四周都是水，中间一棵树'],
    forest: ['forest woods jungle', '森林 树林 林子 丛林', '一片', '树干密到看不见深处'],
    wood: ['wood grove', '小树林 树林 林地', '一片', '树不高，光从叶间漏'],
    desert: ['desert', '沙漠 荒漠 沙漠地带', '一片', '沙丘起伏，纹路被风梳过'],
    sand: ['sand', '沙 沙子 沙漠的沙 沙土', '一堆', '松软，脚踩上去往下陷'],
    soil: ['soil earth', '土 土壤 泥土 土地', '一捧', '黑得发亮，捏起来成团'],
    mud: ['mud', '泥 泥巴 烂泥 淤泥', '一片', '湿软，表面裂着纹'],
    swamp: ['swamp bog marsh morass quagmire wetland', '沼泽 湿地 沼地 泥沼 沼泽地', '一片', '水面浮着绿萍，草从水里长'],
    marsh: ['marsh swamp fen', '沼泽 湿地 沼泽地', '一片', '泥软积水，芦苇成片'],
    clay: ['clay', '黏土 粘土 陶土', '一团', '搓成条，表面光滑'],
    stone: ['stone pebble cobble', '石头 石 石子 鹅卵石', '一块', '灰白多孔，压在地上'],
    rock: ['rock boulder', '岩石 巨石 岩 礁石', '一块', '棱角硬，一半埋在土里'],
    ice: ['ice iceblock', '冰 冰块 结冰 冰面', '一块', '透明，里面冻着气泡'],
    snow: ['snow', '雪 积雪 雪地', '一片', '厚了，表面有脚印'],
    rain: ['rain rainfall shower', '雨 雨水 降雨', '一阵', '从檐上成线落下来'],
    wind: ['wind breeze gale', '风 大风 微风 狂风', '一阵', '看不见，只把草压弯'],
    cloud: ['cloud', '云 云朵 云层 云彩', '一片', '白里透灰，边被光染亮'],
    fog: ['fog', '雾 大雾 雾气', '一片', '贴地浮着，树只剩影子'],
    mist: ['mist haze', '薄雾 雾气 雾霭', '一层', '薄得透光，横在河上'],
    sun: ['sun sunshine', '太阳 日头 阳光 太阳光', '一轮', '悬在天上，刺得人眯眼'],
    moon: ['moon', '月亮 月 月轮', '一轮', '弯着挂在树梢'],
    star: ['star', '星星 星 星辰 恒星 银河 星系', '一颗', '钉在黑里，四周发白'],
    sky: ['sky heaven', '天空 天 天穹 苍穹', '一片', '蓝到发白，没有一丝云'],
    fire: ['fire blaze bonfire', '火 火堆 烈火 野火', '一堆', '烧得正旺，火星往上飘'],
    flame: ['flame', '火焰 火苗 火舌', '一簇', '舔着木柴往上蹿'],
    water: ['water', '水 水面 水体', '一汪', '平得能照人，边上是湿泥'],
    wave: ['wave breaker', '浪 波浪 海浪 浪头', '一道', '卷起又碎，白沫铺开'],
    waterfall: ['waterfall cascade cataract', '瀑布 飞瀑', '一道', '落下时碎成白雾'],
    valley: ['valley vale dale', '山谷 峡谷 谷地 溪谷', '一条', '两坡夹着一线水'],
    cliff: ['cliff crag precipice', '悬崖 断崖 峭壁 崖', '一处', '石壁直上，缝里长着草'],
    cave: ['cave cavern grotto hollow den', '洞穴 山洞 岩洞 窟 洞 穴 山洞窟', '一处', '洞口朝下，里面滴水'],
    field: ['field farmland', '田野 田地 草原 牧场 场地', '一片', '垄沟整齐，还没收完'],
    lawn: ['lawn', '草坪 草地', '一片', '修得齐平，边上一圈花'],
    meadow: ['meadow pasture', '草甸 牧草地', '一片', '草高到膝，开着散花'],
    glacier: ['glacier', '冰川 冰河', '一条', '裂着蓝缝，慢慢往下挪'],
    volcano: ['volcano crater', '火山', '一座', '山口冒烟，坡上尽是黑壳'],
    rainbow: ['rainbow', '彩虹', '一道', '横跨过去，颜色淡了'],
    lightning: ['lightning thunderbolt', '闪电 电光', '一道', '劈下来，分着叉'],
    metal: ['metal alloy ore', '金属 金属物 合金 矿石', '一块', '断面发亮，沉甸甸'],
    iron: ['iron', '铁 铁器 生铁', '一块', '锈得发红，磁石能吸'],
    steel: ['steel', '钢 钢铁 钢材', '一根', '刃口反光，敲之有声'],
    gold: ['gold', '金 黄金 金子', '一块', '沉甸甸，压出一道凹痕'],
    silver: ['silver', '银 白银 银子', '一块', '亮得发白，擦过就留痕'],
    copper: ['copper bronze brass', '铜 青铜 黄铜 铜器', '一块', '发着暗红，绿锈斑斑'],
    glass: ['glass', '玻璃 玻璃杯 镜片', '一块', '透明，边角磨得圆'],
    concrete: ['concrete cement', '混凝土 水泥', '一块', '灰硬，面上留着板痕'],
    brick: ['brick', '砖 砖块 砖头 砖坯', '一块', '赤褐带棱，角已磨圆'],
    wood_mat: ['lumber timber plank board log material', '木材 木头 木料 木板 木柴 原木', '一段', '断面年轮清楚，还挂着木屑'],
    oil: ['oil', '油 石油 油料', '一罐', '粘稠，浮着一层彩光'],
    gas: ['gas vapour vapor fuel', '气 气体 煤气 燃气 汽油', '一格', '看不见，只在阀口嗤嗤冒'],
    coal: ['coal charcoal', '煤 煤炭 煤块 木炭', '一块', '黑得发亮，蹭手就留印'],
  },

  /* ------------------------------ 场所 ------------------------------ */
  place: {
    place: ['place', '地方 地点 处所 位置 所在 场地', '一处', '空着，四边有界石'],
    spot: ['spot pinpoint', '地点 点位 场点 斑点 污点 处所', '一处', '地上被人踩出一小块'],
    site: ['site venue', '地点 场地 工地 遗址 场所 位置', '一处', '围着绳子，插着木桩'],
    region: ['region area district zone territory', '地区 区域 地带 地域 辖区', '一片', '界线用石块摆出来'],
    country: ['country land state', '国家 国土 国度 邦', '一个', '以界碑为记，插着旗'],
    nation: ['nation', '民族 国家 国民', '一个', '旗与人群围在界碑旁'],
    city: ['city metropolis', '城市 都市 城 市', '一座', '城墙圈着屋宇与街'],
    town: ['town township borough', '城镇 镇 市镇 小镇', '一座', '街一条，铺子几间'],
    village: ['village hamlet', '村庄 村子 村落 村', '一座', '屋舍围着井台铺开'],
    street: ['street avenue', '街道 街 大街 马路', '一条', '石板铺路，两侧挂灯'],
    road: ['road highway route way lane', '路 道路 公路 大道 小路 通道', '一条', '土路被车辙压出两道'],
    path: ['path', '小道 小径 路径 走道', '一条', '踩着碎石，绕进草里'],
    square: ['square plaza', '广场 方形场', '一片', '石砖铺开，中间立着碑'],
    port: ['port seaport', '港口 口岸 港', '一处', '堤上堆着货箱与缆绳'],
    harbor: ['harbor harbour marina', '港湾 港 港口 锚地', '一处', '水面平静，帆落着'],
    camp: ['camp campsite bivouac', '营地 帐篷营地 营 帐篷', '一处', '帐篷围火堆摆开'],
    battlefield: ['battlefield battleground', '战场 战场遗址', '一处', '地上插着断矛与旗'],
    cemetery: ['cemetery graveyard churchyard', '墓地 坟场 公墓 墓园 坟墓 坟 墓', '一处', '石碑成排，草色发灰'],
    palace_area: ['', '宫殿区 宫城', '一片', '殿宇连成院，墙头一个挨一个地起伏'],
    temple_area: ['', '寺庙区 寺区', '一片', '殿塔错落，香烟成缕'],
    isolated_place: ['', '偏远之地 荒地 荒野 边远地区', '一处', '四望无人，风把草吹倒'],
  },

  /* ------------------------------ 兜底 ------------------------------ */
  stele: {},
};

/* 兜底: 认不出 kind/shape 时的「素碑」 */
const STELE_STYLE = { m: '一块', p: '立在那里，碑面平净待刻' };

/* ==================================================================== *
 * 二、跨类补充关键词：不属于某个具体 kind，但仍能定位 shape 的类名词
 *
 * 用途：像 camel(骆驼) / zebra(斑马) / butterfly 之外的冷门动物，或者
 * furniture(家具) / instrument(仪器) 这类类名词，具体 kind 认不出来（返回 ''），
 * 但 shape 认得出来——前端就能把它画成「一只兽」而不是一块碑。
 * 这些词只进 shape 规则与具体度锚点，**不进 kind 表**，避免硬塞。
 * ==================================================================== */

const SHAPE_EXTRA = {
  animal: '动物 家畜 牲畜 走兽 野兽 飞禽 禽鸟 爬行动物 两栖动物 脊椎动物 哺乳动物 骆驼 驴 骡 斑马 长颈鹿 松鼠 蝙蝠 袋鼠 熊猫 海豹 海象 水獭 刺猬 鼹鼠 犀牛 河马 孔雀 鹌鹑 鸵鸟 企鹅 鹧鸪 水鸟 海鸟 幼兽 母兽 雄兽',
  plant: '植物 草木 花卉 幼苗 菌类 藤本 树林 松柏 竹子 竹 芦苇 蕨 棉花 稻 麦 秧苗 花木 树皮 树枝 树干 枝叶 落叶 野草',
  food: '食物 食品 饮料 菜肴 主食 肉类 乳制品 饭菜 点心 糖果 汤菜 饮品 生食 熟食 干粮 口粮 蜜饯',
  building: '建筑 建筑物 屋宇 楼房 桥梁 塔楼 厅堂 房舍 厂房 校舍 站台 堤坝 烟囱 城墙 石阶 楼阁 亭子',
  tool: '工具 器具 器械 用品 家具 餐具 容器 仪器 设备 装置 武器 器皿 文具 衣物 布匹 量具 器 用品?',
  vehicle: '交通工具 车辆 船只 航空器 飞行器 舰艇 车子 轮车 畜力车',
  person: '人 人物 人士 人员 行人 路人 人群 好汉 角色 老者 少年 孩童 女仆 男仆 长官 官员',
  body: '身体 人体 器官 肢体 内脏 骨架 头骨 皮肉 毛发 血脉 关节 手脚 五官',
  nature: '自然景物 天象 矿物 矿物质 气象 山水 地形 岩层 海水 淡水 泥沙 石块 火光 天色 河岸 地表 地貌',
  place: '场所 场地 地域 街区 村落 集镇 城镇 边地 要道 渡口 边关 集市 地界',
  stele: '',
};

/* ==================================================================== *
 * 三、抽象词锚点：出现这些词就往下压具体度
 *
 * 不只「抽象」二字：ECDICT 里大量释义是「性质 / 状态 / 过程 / 关系」这类
 * 纯不可感知名物，它们最容易因为某个具体字混进实体。
 * ==================================================================== */

const ABSTRACT_ANCHORS_EXT = [
  '抽象', '概念', '性质', '特性', '状态', '过程', '关系', '程度', '方式', '方法', '手段', '原则', '理论',
  '学说', '主义', '思想', '观念', '意识', '精神', '心理', '逻辑', '意义', '含义', '价值', '能力', '权力',
  '权利', '自由', '义务', '责任', '命运', '机会', '可能性', '必要性', '重要性', '影响', '作用', '效果',
  '结果', '原因', '理由', '目的', '目标', '计划', '策略', '制度', '体系', '规则', '标准', '态度', '情感',
  '情绪', '感觉', '印象', '判断', '意见', '建议', '决定', '结论', '证据', '证明', '假设', '理由', '条件',
  '趋势', '变化', '增长', '减少', '水平', '数据', '信息', '知识', '经验', '技巧', '天赋', '运气', '荣誉',
  '声誉', '地位', '身份', '资格', '申请', '许可', '许可', '义务', '负担', '压力', '风险', '危机', '冲突',
  '争议', '协议', '合同', '政策', '法规', '条款', '程序', '步骤', '阶段', '时期', '时代', '历史', '文化',
  '传统', '习惯', '风俗', '道德', '伦理', '宗教', '信仰', '哲学', '科学', '艺术', '文学', '数学', '经济',
  '政治', '社会', '教育', '管理', '组织', '机构', '部门', '系统', '网络效应', '信号', '标志', '象征',
  '进化', '演化', '技术', '技巧', '技能', '熟练', '本领', '才能', '才华', '天资', '素质', '修养',
];

/* ==================================================================== *
 * 四、规范化：把紧凑四元组展开成 ENTITY_KINDS 与两张索引
 * ==================================================================== */

const SPLIT_WS = /[\s,，、;；/|]+/;

function words(str) {
  return String(str || '').split(SPLIT_WS).map(s => s.trim()).filter(Boolean);
}

/** shape → kind → { en:[], zh:[] }（对外契约，只放 en/zh 两栏） */
const ENTITY_KINDS = {};
/** shape → kind → { m, p }（拼 detail 用，不对外） */
const KIND_STYLE = {};
/** kind → shape 反查 */
const KIND_SHAPE = {};

for (const shape of Object.keys(RAW_KINDS)) {
  const kinds = {};
  for (const kind of Object.keys(RAW_KINDS[shape])) {
    const [en, zh, m, p] = RAW_KINDS[shape][kind];
    kinds[kind] = { en: words(en), zh: words(zh) };
    KIND_STYLE[kind] = { m: m || '一件', p: p || '搁在那里' };
    KIND_SHAPE[kind] = shape;
  }
  ENTITY_KINDS[shape] = kinds;
}

/** 认不出 kind 时，按 shape 给一句「长什么样」的兜底 */
const SHAPE_FALLBACK = {
  animal: { zh: '走兽', m: '一只', p: '伏在草里，只露个侧影' },
  plant: { zh: '草木', m: '一株', p: '立在土里，枝叶未展开' },
  food: { zh: '食物', m: '一份', p: '摆在木盘里，冒着热气' },
  building: { zh: '屋宇', m: '一座', p: '立在路边，门面平实' },
  tool: { zh: '器物', m: '一件', p: '搁在木案上，形制朴拙' },
  vehicle: { zh: '舟车', m: '一辆', p: '停在空地，轮子压着土' },
  person: { zh: '人物', m: '一个', p: '站在街口，衣角被风掀起' },
  body: { zh: '身体器官', m: '一副', p: '摆在那里，纹理清楚' },
  nature: { zh: '山野之物', m: '一片', p: '铺在地上，带着湿气' },
  place: { zh: '场所', m: '一处', p: '四面开阔，界石为记' },
  stele: { zh: '石碑', m: '一块', p: '立在那里，碑面平净待刻' },
};

/* --- 中文关键词索引：同一中文词在表里只登记一次（先声明者优先） --- */

const MAX_KEY_LEN = 6;
const MAX_EN_LEN = 24;

/**
 * 关键词 → [{shape, kind}]
 *
 * 为什么存「对」而不是单个 kind：kind 清单里 `dish` 同时在 food 和 tool 下、
 * `water` 同时在 food 和 nature 下、`harbor` 同时在 building 和 place 下。
 * 前端按 (shape, kind) 两级分派，所以这里必须成对存，否则 `盘子` 会跑到 `菜肴`。
 */
const EN_INDEX = new Map();
const ZH_INDEX = new Map();
const ZH_INDEX_BY_SHAPE = {};

function pushIndex(idx, key, shape, kind, maxLen) {
  if (!key || key.length > maxLen) return;
  let arr = idx.get(key);
  if (!arr) { arr = []; idx.set(key, arr); }
  if (!arr.some(v => v.shape === shape && v.kind === kind)) arr.push({ shape, kind });
}

for (const shape of Object.keys(ENTITY_KINDS)) {
  const byShape = (ZH_INDEX_BY_SHAPE[shape] = new Map());
  for (const kind of Object.keys(ENTITY_KINDS[shape])) {
    for (const en of ENTITY_KINDS[shape][kind].en) pushIndex(EN_INDEX, en.toLowerCase(), shape, kind, MAX_EN_LEN);
    for (const zh of ENTITY_KINDS[shape][kind].zh) {
      pushIndex(ZH_INDEX, zh, shape, kind, MAX_KEY_LEN);
      pushIndex(byShape, zh, shape, kind, MAX_KEY_LEN);
    }
  }
  for (const zh of words(SHAPE_EXTRA[shape])) {
    pushIndex(ZH_INDEX, zh, shape, '', MAX_KEY_LEN);
    pushIndex(byShape, zh, shape, '', MAX_KEY_LEN);
  }
}

/** 对外导出的「扩充锚点表」：所有中文关键词去重后按长度降序（长词先比） */
const CONCRETE_ANCHORS_EXT = [...ZH_INDEX.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));

/** 对外导出的「中文关键词 → shape」规则：与原 NOUN_SHAPE_RULES 同构（[shape, keys[]]） */
const NOUN_SHAPE_RULES_EXT = Object.keys(ZH_INDEX_BY_SHAPE)
  .filter(s => s !== 'stele')
  .map(s => [s, [...ZH_INDEX_BY_SHAPE[s].keys()]]);

/* ==================================================================== *
 * 五、匹配：最长中文关键词命中
 *
 * 语义与 palace-spec.cjs 的 matchAnchor 保持一致（单字只认全等），
 * 但方向反过来——不是「拿锚点去试每个词元」（锚点上千个，太慢），
 * 而是「把词元切成子串去查表」（每个词元最多 6×6 次查表，快得多）。
 * ==================================================================== */

function tokensOf(text) {
  return String(text || '').split(/[，,;；、\/|]+/).map(t => t.trim()).filter(Boolean);
}

/**
 * 在 text 里找最长中文命中，返回该关键词登记的所有 {shape, kind}。
 * 单字关键词只认「整个词元全等」——否则 `进口货` 命中 `口` 变身体、
 * `人口` 命中 `人` 变人物。这是 palace-spec 已经踩过的坑，这里必须保持一致。
 */
function scanZh(text, index) {
  const toks = tokensOf(text);
  let best = null;
  for (const tok of toks) {
    const L = Math.min(tok.length, MAX_KEY_LEN);
    for (let n = L; n >= 1; n--) {
      if (n === 1 && tok.length !== 1) continue;
      for (let i = 0; i + n <= tok.length; i++) {
        const hit = index.get(tok.slice(i, i + n));
        if (!hit || !hit.length) continue;
        if (!best || n > best.len) best = { len: n, key: tok.slice(i, i + n), hits: hit };
      }
    }
  }
  return best;
}

/**
 * 整行扫描：**把每个词元都扫一遍**，把命中的 pair 按出现顺序收集起来。
 *
 * 为什么要多这一步：`scanZh` 只取「最长的一处」，于是一行里若第一个义项
 * 认得出、后面的认不出（`shed` n.「车棚, 小屋, 脱落之物」→ 车棚 LONGER? 不，
 * 「脱落之物」里的「物」是单字不匹配），长词优先没问题；但反过来
 * `nerve` n.「精神, 勇气, 叶脉, 神经」里「精神」是抽象、真正该取的是「神经」，
 * 只看最长命中就会先撞上抽象义。这里按 token 顺序累积，供调用方做「取最具体的那个」。
 */
function scanZhAll(text, index) {
  const toks = tokensOf(text);
  const out = [];
  for (const tok of toks) {
    const L = Math.min(tok.length, MAX_KEY_LEN);
    let best = null;
    for (let n = L; n >= 1; n--) {
      if (n === 1 && tok.length !== 1) continue;
      for (let i = 0; i + n <= tok.length; i++) {
        const hit = index.get(tok.slice(i, i + n));
        if (hit && hit.length && (!best || n > best.len)) best = { len: n, key: tok.slice(i, i + n), hits: hit };
      }
    }
    if (best) out.push(best);
  }
  return out;
}

/** 英文词形是否登记过（精确或简单复数） */
function scanEn(word) {
  const w = String(word || '').toLowerCase();
  if (!w) return null;
  const direct = EN_INDEX.get(w);
  if (direct) return { len: w.length, key: w, hits: direct };
  for (const cand of [w.replace(/es$/, ''), w.replace(/s$/, '')]) {
    if (cand && cand !== w) {
      const h = EN_INDEX.get(cand);
      if (h) return { len: cand.length, key: cand, hits: h };
    }
  }
  return null;
}

/* ==================================================================== *
 * 六、具体度 concretenessExt
 *
 * 与 palace-spec 的 concretenessOf 相比，覆盖面从 100 多个锚点扩到
 * 1500+，并且：
 *   · 命中「具体名物」一次就够（原名要累计 2 次才到 0.55 门槛，这是漏判主因）
 *   · 抽象词按个数扣分（「状态·过程」两个扣 0.8，直接压到 0）
 *   · 非名词词性封顶：动词 0.45 / 形容词 0.4 / 副词 0.3 / 功能词 0.1，
 *     这样即便动词义的释义里混进「斧」「网」，也过不了 0.4 的实体门槛
 * ==================================================================== */

const ABSTRACT_HIT = 0.4;
const ABSTRACT_CAP = 2;
const CONCRETE_HIT = 0.9;
const CONCRETE_HIT_BODY = 0.75;   // 只在整行里找到（不在首义项）：把握略低一档

const ABSTRACT_INDEX = new Map(ABSTRACT_ANCHORS_EXT.map(a => [a, [{ shape: '', kind: '' }]]));

/**
 * @param {string} primaryGloss 首义项
 * @param {string} pos          词性
 * @param {string} [bodyGloss]  整行（可选）：首义项认不出时兜底，
 *                              例如 pot「n. 盆, 罐, 壶, 坩埚」首义项「盆」未收录、
 *                              第二个义项「罐」才认得出。
 */
function concretenessExt(primaryGloss, pos, bodyGloss) {
  const s = String(primaryGloss || '');
  if (!s) return 0.15;
  // 具体名物：命中一次就够（原名要累计两次才到 0.55，是漏判主因）
  let score = 0.15;
  if (scanZh(s, ZH_INDEX)) score = CONCRETE_HIT;
  else if (bodyGloss && scanZh(bodyGloss, ZH_INDEX)) score = CONCRETE_HIT_BODY;
  // 抽象词：每个扣 0.4，最多扣 0.8
  let abs = 0;
  const toks = tokensOf(s);
  for (const a of ABSTRACT_ANCHORS_EXT) {
    if (toks.some(t => t === a || (a.length >= 2 && t.includes(a)))) { abs++; if (abs >= ABSTRACT_CAP) break; }
  }
  score -= abs * ABSTRACT_HIT;
  if (pos === POS_PREP || pos === POS_CONJ || pos === POS_PRON || pos === POS_NUM) score = Math.min(score, 0.1);
  if (pos === POS_VERB) score = Math.min(score, 0.45);
  if (pos === POS_ADJ) score = Math.min(score, 0.4);
  if (pos === POS_ADV) score = Math.min(score, 0.3);
  return Math.max(0, Math.min(1, Number(score.toFixed(2))));
}

/* ==================================================================== *
 * 七、粗造型 nounShapeExt
 *
 * 先看首义项，再看整行：首义项是「本来指的是什么」，整行只在首义项认不出时兜底。
 * ==================================================================== */

function nounShapeExt(primaryGloss, bodyGloss) {
  for (const src of [primaryGloss, bodyGloss]) {
    const hit = scanZh(src, ZH_INDEX);
    // 命中的是假名物（位置 / 角色 / 技术 / 进化）→ 当作没认出，别硬指 shape
    if (hit && !isFakeConcrete(hit.key)) return hit.hits[0].shape;
  }
  return 'stele';
}

/* ==================================================================== *
 * 八、细种类 kindOfEntity
 *
 * 顺序（可靠性由高到低）：
 *   ① 英文词形精确命中（斧 = axe，绝不会变成桶）
 *   ② 英文复数 / 变体还原（glasses → glass）
 *   ③ shape 已定时，在该 shape 内的中文关键词里找（dish「盘子」不会跑到「菜肴」）
 *   ④ shape 未定时，全局中文关键词里找，再回头补 shape
 * 都认不出 → ''，由调用方退回 stele。
 * ==================================================================== */

function kindOfEntity(word, primaryGloss, shape) {
  const sh = shape && shape !== 'stele' && ENTITY_KINDS[shape] ? shape : nounShapeExt(primaryGloss, '');

  // ① 英文词形精确命中：**必须同 shape**。
  //    harbor 同时是 building 和 place 的 kind；若英文命中落在另一个 shape 上
  //    （词形对应「靠港的屋」而我们判成「地点」），宁可退回中文匹配，也不跨类。
  const en = scanEn(word);
  if (en) {
    const hit = en.hits.find(h => h.shape === sh && h.kind);
    if (hit) return hit.kind;
  }

  // ② shape 内的中文关键词（dish「盘子」不会跑到 food 的「菜肴」）
  if (sh !== 'stele' && ZH_INDEX_BY_SHAPE[sh]) {
    const zh = scanZh(primaryGloss, ZH_INDEX_BY_SHAPE[sh]);
    if (zh) {
      const hit = zh.hits.find(h => h.kind);
      if (hit) return hit.kind;
    }
  }

  // ③ 全局中文关键词：**仍然要求 shape 一致**。
  //    允许跨 shape 会把 scholar 塞进 building、把 child 塞进 animal——
  //    面板上会显示「一栋学堂」用来代表「学者」，比没有 kind 更糟。
  const zhAll = scanZh(primaryGloss, ZH_INDEX);
  if (zhAll) {
    const hit = zhAll.hits.find(h => h.shape === sh && h.kind);
    if (hit) return hit.kind;
  }
  return '';
}

/* ==================================================================== *
 * 九、派生动词义识别 isDenominalVerb
 *
 * 为什么必须单独认：ECDICT 里大量实物词的名词义排第一行、动词义是**从名词派生的**
 * （boot「使穿靴」/ brick「用砖造」/ coat「外面覆盖」/ chain「用铁练锁住」/
 *  finger「用手指拨弄」/ shield「保护、遮蔽」）。原来 `pickSense` 只认锚点表里的
 * 具体名词义，认不出「长靴」就把整行落到动词，词于是被做成动作坪里的一段动画。
 *
 * 三个判据（任一命中即算派生）：
 *   ① 释义里出现「用X」「给…戴/穿/盖/铺/装X」「使…成X/穿X」这类**工具/覆盖**框架
 *      ——这是英语名转动词的典型汉语译法
 *   ② 释义里出现「…的」+ 一个具体名物（「衣肩」「手指部分」），说明在描述名物的部位
 *   ③ 这行动词义本身命中具体锚点（荷、肩、锤、锁、刷），即动作用的是名物本身
 * ==================================================================== */

/** 「用X」「给…穿戴X」「使…成X」「把…X上」这类派生动词的汉语框架 */
const DENOMINAL_FRAMES = [
  /^用.{1,8}(造|砌|铺|盖|捕|锁|筑|作|做|捕|猎|磨|削|钉|切|撬|打|划)/,
  /^用.{1,6}$/,
  /^给.{0,6}(戴|穿|盖|套|铺|装|上|系|围|挂)/,
  /^使.{0,8}(穿|戴|成|变成|就任|入座|屈从|服从)/,
  /^把.{0,8}(穿|戴|盖|套|铺|装|上|钉|锁|系|挂)/,
  /^(在|于).{0,6}(上|里|中)(铺|盖|镶|刻|涂|装|蒙|钉)/,
  /^以.{1,6}(舀|切|钉|锁|盖|捕|刷|梳|舀)/,
  /^(穿|戴|盖|套|铺|装|钉|锁|系|挂)(上|起|在|于)?/,
];

/** 出现在「X的」里说明只是名物的部位/附属，不是动作本身 */
const DENOMINAL_PART = /^.{1,6}(的|部分|状|形|样|似|器|物)$/;

function isDenominalVerb(verbBody) {
  const s = String(verbBody || '').trim();
  if (!s) return false;
  const toks = tokensOf(s);
  for (const t of toks) {
    for (const re of DENOMINAL_FRAMES) if (re.test(t)) return true;
  }
  // 「X的」句尾（衣肩 / 指状物 / 手指部分）：说明在描述名物而非动作
  const head = toks[0] || '';
  if (DENOMINAL_PART.test(head) && scanZh(head, ZH_INDEX)) {
    // 首义项是「X的Y」形态，且 X 是具体名物 → 这一行是名词义误标成动词行
    return /的/.test(head);
  }
  return false;
}

/* ==================================================================== *
 * 十、detail：一句中文描述（≤24 字）
 *
 * 例：「一把斧头靠在木桩旁」——量词 + 名物 + 姿态。
 * 名物的中文叫法优先取**该 kind 自己 zh 里最短的那个**（斧头/斧 → 斧），
 * 这样 detail 短、可读，也不会出现「一把斧头斧」。实在没有就用英文词。
 * ==================================================================== */

const DETAIL_MAX = 24;
const ZH_LABEL = {};   // kind → 展示用中文名（detail 用）

for (const shape of Object.keys(ENTITY_KINDS)) {
  for (const kind of Object.keys(ENTITY_KINDS[shape])) {
    const zh = ENTITY_KINDS[shape][kind].zh;
    if (!zh.length) continue;
    // 优先取**第一个双字以上的常用名**（狮子 / 猫头鹰 / 剪刀 / 水壶），
    // 表里第一个通常是正名；只有一个字时（鹰 / 枭 / 剪）才用单字。
    // 为什么不是「取最短」：取最短会得到「狮 / 枭 / 剪 / 壶」，
    // detail 会写成「一头狮」「一把剪」，读起来像没说完。
    const pick = zh.find(z => z.length >= 2) || zh[0];
    ZH_LABEL[kind] = pick;
  }
}

/** kind → 该 kind 的中文名（detail 与面板都用它）；认不出返回 '' */
function labelOfKind(kind) {
  return ZH_LABEL[kind] || '';
}

function clipDetail(s) {
  const chars = [...String(s || '')];
  return chars.length <= DETAIL_MAX ? chars.join('') : chars.slice(0, DETAIL_MAX).join('');
}

function buildDetail(shape, kind, word) {
  if (shape === 'stele' || !kind) {
    const st = SHAPE_FALLBACK[shape] || STELE_STYLE;
    return clipDetail(`${st.m}${st.zh}${st.p}`);
  }
  const st = KIND_STYLE[kind] || STELE_STYLE;
  const zh = ZH_LABEL[kind];
  // 中文名拿不到就退回英文词，保证 detail 永远不是空串
  const noun = zh || String(word || '').replace(/[^A-Za-z-]/g, '');
  // 姿态短语开头与名物末字相同就去掉一个，避免「水壶壶嘴」「灯灯芯」这种叠字口吃
  let tail = st.p;
  if (noun && tail && noun[noun.length - 1] === tail[0]) tail = tail.slice(1);
  return clipDetail(`${st.m}${noun}${tail}`);
}

/* ==================================================================== *
 * 十一、规格书 buildEntitySpec
 *
 * 输入与 palace-spec 的 buildSpec 完全一致，输出在它之上**新增**四个字段，
 * 原字段一律不动（前端与 server 已按原字段分派，改了就白屏）：
 *   spec.shape  11 类之一
 *   spec.kind   具体种类（认不出 ''）
 *   spec.detail 一句中文描述
 *   type        **只在原本就该是实体时**才改成 entity
 *   denominal   词性是否被派生动词义抢走过（无论是否实体都给）
 *
 * 关键：动词 / 形容词 / 抽象名词**原 type 保持不动**，只把 kind 留空。
 * 为什么——世界里 `animation` 是动作碑、`material` 是色石、`billboard` 是隐喻塔，
 * 把 `hesitate` 判成 entity 会让它变成一件不明所以的石器，比原来更糟。
 * ==================================================================== */

const ABSTRACT_MIN_CONCRETENESS = 0.4;

/**
 * 「可以当本义的具体名物」：整词元命中 kind 表，或命中了跨类补充词
 * （`流水`/`帐篷`/`幕` 这类只是一般名物、没进 kind 表但仍是看得见的东西）。
 */
function tokenConcreteness(tok) {
  const t = String(tok || '').trim();
  if (!t) return 0;
  if (isFakeConcrete(t)) return 0;                    // 假名物：位置/角色/技术/进化 一律不算
  if (ZH_INDEX.has(t)) return 1;                       // 整词元就是名物
  for (const zh of ZH_INDEX.keys()) {
    if (zh.length < 2) continue;
    if (t.startsWith(zh) && (t.length - zh.length) <= 4) return 0.8;   // 名物 + 定语/部位
  }
  return 0;
}

/**
 * 抽象名物的「**假名物**」名单：这些中文词长得像具体东西，实际是抽象概念。
 * 必须在 shape 判定与 kind 判定里**先被排除**，否则：
 *   position「位置」→ place、role「角色」→ person、situation「情形」→ place、
 *   skill「技术」→ person（因为末尾还有「熟练工人」）、evolution 的「放出」→ nature。
 * 判据：问「这东西能被指出来、摸到、搬走吗」。搬不走的就不是实体。
 */
const FAKE_CONCRETE = new Set([
  '角色', '作用', '用途', '职责', '任务', '情形', '境遇', '情境', '处境', '形势',
  '身分', '身份', '职位', '地位', '状态', '姿势', '立场', '阵地', '熟练', '本领',
]);
// 注：地点 / 位置 / 地区 / 场地 这些**不要**放进来——place 类实体本来就该是它们。

/** 另外一组「长得像名物、其实是抽象概念」的词：它们**可以**定 shape（位置→地点没毛病），
 *  但**不该**被升成实体——position / situation / role / skill / evolution 立隐喻塔更合适。
 *  这两件事要分开：`site`「位置, 场所」该是地点实体，`position`「位置, 地位…」不该。 */
const ABSTRACT_NOUN_WORDS = new Set([
  'position', 'situation', 'role', 'skill', 'evolution', 'status', 'condition', 'quality',
  'function', 'purpose', 'value', 'significance', 'meaning', 'aspect', 'respect', 'matter',
  'affair', 'case', 'point', 'degree', 'extent', 'scope', 'range', 'level', 'standard',
  'structure', 'system', 'framework', 'pattern', 'process', 'procedure', 'stage', 'phase',
  'shoot', 'kill', 'reach', 'aim', 'strike', 'beat', 'hit', 'catch', 'throw', 'break',
  'run', 'walk', 'fly', 'swim', 'jump', 'climb', 'dig', 'cut', 'burn', 'pour', 'fill',
]);

/** 一个中文词元是否「假名物」 */
function isFakeConcrete(tok) {
  return FAKE_CONCRETE.has(String(tok || '').trim());
}

/**
 * 逐行具体度。
 *
 * 判断链（要同时满足「`kill`/`shoot` 挡住」与「`wave`/`camp`/`saw` 放行」，
 * 还要挡住 `position`/`role`/`situation`/`skill`/`evolution` 这类**抽象名物**）：
 *
 *   ① **首义项是名物** → 0.9（整行还有第二个名物义则 0.95）。最可靠。
 *   ② **英文词形本身已登记** → 0.9。`saw`（n. 锯子被 vt. 锯压住）、
 *      `lightning`（n. 闪电 / vi. 闪电）靠这条进来；这是「这个名字确定是件东西」的硬证据。
 *   ③ 首义项**抽象**、后面不止两个名物义 → 0.75。
 *      `wave`「波, 波浪, 波动…」、`camp`「露营, 帐篷」属于这种。
 *   ④ 首义项抽象、后面只有 1~2 个名物义 → **不算**。
 *      这一档专挡抽象名物：`position`「位置,地位,身分…,阵地」里「阵地」听起来像物件，
 *      但 position 是抽象概念；`role`「角色,职责,任务」里「角色」同理；
 *      `skill` 末尾的「熟练工人」、`evolution` 的「(气体)放出」也都是冷僻义。
 *      判据：**抽象名物的首义项才是它的本义**，不该被尾部冷僻义翻盘。
 */
function lineConcreteness(sense, word) {
  const toks = tokensOf(sense.body);
  let hits = 0;
  for (const tok of toks) if (tokenConcreteness(tok) >= 0.8) hits++;

  // ② 英文词形在 kind 表里：这个词确定是件东西（`saw` / `lightning` / `flag` / `nerve`
  //    的 n. 义被同形动词义压住时靠这条救回来）。必须在「抽象首义项」之前判，
  //    否则 `flag`「标志, 旗标, 旗子…」会因为「标志」是抽象词而整行作废。
  const enHit = scanEn(word);
  if (enHit && enHit.hits.some(h => h.kind)) return 0.9;

  const firstC = tokenConcreteness(toks[0] || '');
  // ① 首义项具体
  if (firstC >= 0.8) return hits >= 2 ? 0.95 : 0.9;

  // ③ 首义项抽象，但后面名物义很多（≥3）：东西还是东西（wave / camp / spot）
  if (hits >= 3) return 0.75;

  // ④ 只有 1~2 个冷僻名物义：抽象本义优先，不算（kill / shoot / position / role）
  return 0.15;
}

/**
 * 一行里的「主名物义」：决定 shape 与 kind 的那个中文词。
 *
 * 三道优先，谁先认出来算谁（顺序不能换）：
 *   ① **英文词形已登记**：`stall` / `tank` 在 kind 表里有词形，这是最硬的证据，
 *      直接按它定，避免中文释义里的冷僻义抢位
 *      （`stall`「厩, 停车处, **牧师职位**, **货摊**」会被「牧师职位」抢成一位牧师；
 *        `tank`「槽, 箱, 柜, **罐**… **坦克**」会被「罐」抢成一只壶）。
 *   ② 按**词元顺序**第一个能认出 shape 的中文词元——本义排最前，引申义在后。
 *   ③ 全行都认不出 → ''，由调用方退回 stele。
 */
function primaryZhOf(text, index, word) {
  const idx = index || ZH_INDEX;
  const en = word ? scanEn(word) : null;
  const wantShapes = en && en.hits.length ? new Set(en.hits.map(h => h.shape)) : null;

  // 收集行里所有命中的词元（按出现顺序）
  const ordered = [];
  for (const tok of tokensOf(text)) {
    const hit = scanZh(tok, idx);
    if (hit) ordered.push(hit);
  }
  if (!ordered.length) return '';

  // ① 有英文词形时，优先取**与词形同 shape** 的那个词元。
  //    `site`「位置, **场所**, 地点」——第一个「位置」认不出 shape，
  //    但「场所」与 site 的 place 一致，取它才不会掉到 stele。
  if (wantShapes) {
    const match = ordered.find(h => h.hits.some(x => wantShapes.has(x.shape)));
    if (match) return match.key;
  }
  // ② 否则取第一个**能定 shape** 的词元（跳过假名物与认不出 shape 的）
  for (const h of ordered) {
    if (isFakeConcrete(h.key)) continue;
    if (h.hits.some(x => x.shape && x.shape !== 'stele')) return h.key;
  }
  // ③ 都不行就取第一个命中的（可能是假名物，后续 nounShapeExt 会兜住）
  return ordered[0].key;
}

/** 兼容旧名 */
const bestZhOf = primaryZhOf;

/* ==================================================================== *
 * 十、规格书 buildEntitySpec
 *
 * 输入与 palace-spec 的 buildSpec 完全一致，输出在它之上**新增**四个字段，
 * 原字段一律不动（前端与 server 已按原字段分派，改了就白屏）：
 *   spec.shape  11 类之一
 *   spec.kind   具体种类（认不出 ''）
 *   spec.detail 一句中文描述（≤24 字）
 *   denominal   词性是否被派生动词义抢走过（无论是否实体都给）
 *
 * type 只有「名词义确实比动词义具体」时才改成 entity；真动词（pour / refuse /
 * hesitate）保持 animation 不动，否则动作坪会被 2400 个动词里的名词义吞空。
 * ==================================================================== */

const ENTITY_MIN_CONCRETENESS = 0.4;

function buildEntitySpec(input) {
  const src = input || {};
  const word = String(src.word || '').trim();
  const translation = String(src.translation || '');
  const senses = specEngine.parseSenses(translation);
  const picked = specEngine.pickSense(senses);

  // 先照原引擎跑一遍：tier / cluster / caption / 关系连接器 全部以它为准
  const base = specEngine.buildSpec(src);
  const out = { ...base, spec: { ...base.spec } };

  // ---- ① 派生动词义探针（无论后面判成什么都要给） ----
  const verbLine = senses.find(s => s.pos === POS_VERB);
  const denominal = !!verbLine && isDenominalVerb(verbLine.body);

  // ---- ② 选最具体的名词义（这是 165 → 400+ 的核心） ----
  //
  // 只信名词行：`pot` 的「装入盆中」「随手射击」是 vt/vi，不是名物。
  // 名词行逐行算具体度，取最高的；一行内取最具体的义项。
  const nouns = senses.filter(s => s.pos === POS_NOUN || (!s.pos && !verbLine))
    .map(s => {
      const c = isDenominalVerb(s.primary) ? Math.min(lineConcreteness(s, word), 0.2) : lineConcreteness(s, word);
      // 主名物义：**按义项顺序**取第一个认得出的词元（不是最长）
      const zh = primaryZhOf(s.body, ZH_INDEX, word) || s.primary;
      return { ...s, c, zh };
    })
    .filter(s => s.c >= ENTITY_MIN_CONCRETENESS)
    .sort((a, b) => b.c - a.c || a.primary.length - b.primary.length);

  let chosen = picked;
  if (picked.pos !== POS_NOUN) {
    if (nouns.length) {
      chosen = nouns[0];
    } else if (verbLine && denominal) {
      // 没有名词行，但动词义是从名物派生的（boot「使穿靴」/ helmet「给...戴头盔」）：
      // 把名物从中抠出来当首义项，仍判实体。
      const bare = verbLine.body.replace(/^(用|给|使|把|以|在|于)/, '').replace(/[.。]/g, '').trim();
      const zh = primaryZhOf(bare, ZH_INDEX, word);
      if (zh) chosen = { ...verbLine, body: bare, primary: zh };
    }
  } else if (nouns.length && nouns[0].c > lineConcreteness(picked, word) + 0.05) {
    // 已经是名词行，但**别的名词行更具体**——换过去。
    // `flag` / `nerve` 走这条：它们的名词行首义项是「标志」「精神」，
    // 而同为 n. 的义项里还有「旗子」「神经」，换过去才认得出是件东西。
    chosen = nouns[0];
  }

  const picked2 = chosen;
  const pos = picked2.pos || picked.pos || '';
  const primary = picked2.primary || picked.primary || '';
  const body = picked2.body || picked.body || '';
  const primaryOf = (picked2.zh && String(picked2.zh).length >= 1 ? String(picked2.zh) : primary);
  const concreteness = Math.max(
    concretenessExt(primary, pos, body),
    nouns.length ? nouns[0].c : 0,
  );
  // 首义项本身就落在抽象锚点上（evolution「进化」/ skill「技术」/ role「角色」）时，
  // 后面那几个像物件的义项不该翻盘：这个词的**本义**是抽象概念，
  // 世界里给它立隐喻塔比硬雕一件石物诚实。这里压到门槛以下。
  //
  // 例外：**英文词形本身登记在 kind 表里**的词（flag / nerve / site / scientist），
  // 它们的抽象首义项只是 ECDICT 的义项排序问题（flag 的「标志」排第一、
  // nerve 的「精神」排第一），词形已经证明它是件东西，不压。
  const enKnown = scanEn(word);
  const headIsAbstract = !(enKnown && enKnown.hits.some(h => h.kind))
    && ABSTRACT_ANCHORS_EXT.some(a => tokensOf(primary).some(t => t === a || (a.length >= 2 && t.includes(a))));
  const concretenessFinal = headIsAbstract ? Math.min(concreteness, ENTITY_MIN_CONCRETENESS - 0.01) : concreteness;

  // ---- ③ 粗造型 ----
  //
  // 只让**这个词的主名物义**决定 shape，不外扩到整行。
  // 外扩会认错：`artery` 的主义是「动脉」，整行第 2 个「要道」会把它变成地点；
  // `diplomat` 第 2 个义项「有外交手腕的人」里含「手腕」，会把它变成身体；
  // `belt` 第 2 个「地带」会把它变成地点；`donkey` 第 5 个「辅助发动机」会变成机器。
  // 这些词的真正问题不是「shape 认错」，而是「这个词的 kind 表里还没有」——
  // 补表比乱指一个 shape 安全。
  let shapeExt = nounShapeExt(primaryOf, body);
  if (shapeExt === 'stele') shapeExt = nounShapeExt(primary, '');

  out.pos = pos || 'unknown';
  out.posRaw = picked2.posRaw || picked.posRaw || '';
  out.concreteness = Number(concretenessFinal.toFixed(2));
  out.primary = primary.slice(0, 40);
  out.gloss = body.slice(0, 80);

  // ---- ④ 是否升为实体 ----
  const baseType = base.spec.type;
  // 动词义的具体度必须走**词性封顶**那条路（concretenessExt 里动词封 0.45）。
  // 不能直接用 lineConcreteness：`saw` 的 vt.「锯, 锯开」和 `lightning` 的 vi.「闪电」
  // 里的中文词本身就是名物关键词，不给动词封顶就会算出 0.95，反过来压住名词义，
  // 于是「锯子」「闪电」被留在动作坪里。
  const verbConc = verbLine ? concretenessExt(verbLine.primary, POS_VERB, verbLine.body) : 0;
  const concrete = concretenessFinal >= ENTITY_MIN_CONCRETENESS && !ABSTRACT_NOUN_WORDS.has(word.toLowerCase());
  const nounWins = concrete && (pos === POS_NOUN || (!pos && shapeExt !== 'stele'));
  const promotable = baseType === 'billboard' || baseType === 'entity'
    || baseType === 'material'                                 // 形容词义后面常还躺着名词义（gold「黄金」）
    || (baseType === 'animation' && concreteness > verbConc);  // 名词义比动词义更具体才占位

  let type = baseType;
  let shape = base.spec.shape;
  let kind = '';
  let detail = '';

  if (nounWins && promotable && shapeExt !== 'stele') {
    type = 'entity';
    shape = shapeExt;
    kind = kindOfEntity(word, primaryOf, shape);
    detail = buildDetail(shape, kind, word);
    out.spec.caption = primary.slice(0, 60);
  } else if (baseType === 'entity') {
    // 原本就是实体：只补细分，不改 type
    shape = shapeExt !== 'stele' ? shapeExt : base.spec.shape;
    kind = kindOfEntity(word, primaryOf, shape);
    detail = buildDetail(shape, kind, word);
  } else {
    // 动词 / 形容词 / 抽象名词 / 关系 / 连接器：**保持原 type**，kind 留空
    shape = base.spec.shape || 'stele';
    kind = '';
    detail = base.spec.caption || '';
  }

  out.spec.type = type;
  out.spec.shape = shape;
  out.spec.kind = type === 'entity' ? kind : '';
  out.spec.detail = detail;
  out.spec.denominal = denominal;

  // cluster 跟着 shape 走（否则斧头会站在隐喻塔下）
  if (type === 'entity') {
    out.cluster = out.family || specEngine.CLUSTER_OF[shape] || specEngine.CLUSTER_OF[type] || '碑林';
  }
  return out;
}

/* ==================================================================== *
 * 十二、导出
 * ==================================================================== */

module.exports = {
  CONCRETE_ANCHORS_EXT,
  NOUN_SHAPE_RULES_EXT,
  ENTITY_KINDS,
  isDenominalVerb,
  concretenessExt,
  nounShapeExt,
  kindOfEntity,
  buildEntitySpec,
  // 辅助导出（探查脚本与前端调试可用，不影响契约）
  ABSTRACT_ANCHORS_EXT, SHAPE_EXTRA, SHAPE_FALLBACK, KIND_STYLE, KIND_SHAPE,
  ZH_LABEL, labelOfKind, buildDetail, scanZh, scanEn, clipDetail,
  DETAIL_MAX, ENTITY_MIN_CONCRETENESS,
};