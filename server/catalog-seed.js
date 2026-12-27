'use strict';

// 首次创建官网内容表时导入现有官网目录；后续以工作台维护的数据为准。
const PRODUCTS = [
  {
    cat: 'pulp', name: { zh: '巴西莓浆 14%', en: 'Açaí Pulp 14%' },
    label: { zh: '巴西莓浆 · 冷冻', en: 'AÇAÍ PULP · FROZEN' }, temp: { zh: '冷冻 -18℃', en: 'Frozen -18℃' },
    colors: ['#4C1050', '#2A0726'],
    spec: { zh: '100g/袋（6Kg/箱）· 1.02Kg/袋（40.8Kg/整袋）', en: '100g/bag (6kg/carton) · 1.02kg/bag (40.8kg/bag)' },
    ing: { zh: '水、巴西莓（阿萨伊果）', en: 'Water, açaí' }, store: { zh: '-18℃及以下冷冻保存', en: 'Store frozen at -18℃ or below' },
    look: { zh: '轻微渣感、深紫色液体', en: 'Slightly pulpy, deep purple liquid' }, flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '巴西莓碗', en: 'Açaí bowls' }, { zh: '冰淇淋', en: 'Ice cream' }, { zh: '雪糕', en: 'Bars' }]
  },
  {
    cat: 'pulp', name: { zh: '冷冻巴西莓浆 HPP', en: 'Frozen Açaí Pulp (HPP)' },
    label: { zh: '巴西莓浆 · 冷冻', en: 'AÇAÍ PULP · FROZEN' }, temp: { zh: '冷冻 -18℃', en: 'Frozen -18℃' },
    colors: ['#43124F', '#26081F'],
    spec: { zh: '12 × 950g/瓶（箱）', en: '12 × 950g/bottle' }, ing: { zh: '巴西莓（阿萨伊果）浆、水', en: 'Açaí pulp, water' },
    store: { zh: '-18℃及以下冷冻保存', en: 'Store frozen at -18℃ or below' }, look: { zh: '少量果肉纤维、深紫红色液体', en: 'Fine fruit fibre, deep purple-red liquid' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '巴西莓碗', en: 'Açaí bowls' }, { zh: '酸奶乳品', en: 'Yoghurt' }, { zh: '烘焙蛋糕', en: 'Bakery' }]
  },
  {
    cat: 'pulp', name: { zh: '巴西莓馥莓浆 HPP', en: 'Açaí Mixed Berry Pulp (HPP)' },
    label: { zh: '巴西莓浆 · 冷冻', en: 'AÇAÍ PULP · FROZEN' }, temp: { zh: '冷冻 -18℃', en: 'Frozen -18℃' },
    colors: ['#5B1230', '#2C0716'],
    spec: { zh: '12 × 950g/瓶（箱）', en: '12 × 950g/bottle' },
    ing: { zh: '巴西莓浆、冷冻蓝莓、草莓浆、黑莓浆、树莓浆、香蕉浆', en: 'Açaí pulp, frozen blueberry, strawberry, blackberry, raspberry, banana' },
    store: { zh: '-18℃及以下冷冻保存', en: 'Store frozen at -18℃ or below' }, look: { zh: '果肉纤维、深紫红色液体', en: 'Fruit fibre, deep purple-red liquid' },
    flavor: { zh: '明显甜酸味，复合莓果清香味', en: 'Sweet and tart, mixed berry aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '巴西莓碗', en: 'Açaí bowls' }, { zh: '酸奶乳品', en: 'Yoghurt' }, { zh: '烘焙蛋糕', en: 'Bakery' }]
  },
  {
    cat: 'pulp', name: { zh: '巴西莓汁（常温）', en: 'Açaí Juice (Ambient)' },
    label: { zh: '巴西莓汁 · 常温', en: 'AÇAÍ JUICE · AMBIENT' }, temp: { zh: '冷藏 0-15℃', en: 'Chilled 0-15℃' },
    colors: ['#3E0B44', '#1E051F'], spec: { zh: '20Kg/袋', en: '20kg/bag' }, ing: { zh: '巴西莓（阿萨伊果）浆、水', en: 'Açaí pulp, water' },
    store: { zh: '0-15℃ 贮存', en: 'Store at 0-15℃' }, look: { zh: '无渣、深紫红色液体', en: 'Smooth, deep purple-red liquid' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: 'RTD 饮料', en: 'RTD drinks' }, { zh: '复配酒精饮料', en: 'Alcoholic blends' }, { zh: '现制咖啡', en: 'Coffee' }]
  },
  {
    cat: 'pulp', name: { zh: '巴西莓浆（常温）', en: 'Açaí Pulp (Ambient)' },
    label: { zh: '巴西莓浆 · 常温', en: 'AÇAÍ PULP · AMBIENT' }, temp: { zh: '冷藏 0-15℃', en: 'Chilled 0-15℃' },
    colors: ['#4E1150', '#25081F'], spec: { zh: '20Kg/袋', en: '20kg/bag' }, ing: { zh: '巴西莓浆、水、柑橘纤维、维生素 C', en: 'Açaí pulp, water, citrus fibre, vitamin C' },
    store: { zh: '0-15℃ 贮存', en: 'Store at 0-15℃' }, look: { zh: '无渣、深紫红色液体', en: 'Smooth, deep purple-red liquid' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '酸奶碗', en: 'Yoghurt bowls' }, { zh: '酸奶乳品', en: 'Dairy' }, { zh: '烘焙蛋糕', en: 'Bakery' }]
  },
  {
    cat: 'pulp', name: { zh: '巴西莓碗基底', en: 'Açaí Bowl Base' },
    label: { zh: '碗基底 · 冷冻', en: 'BOWL BASE · FROZEN' }, temp: { zh: '冷冻 -20℃', en: 'Frozen -20℃' },
    colors: ['#3A0C42', '#1B0620'], spec: { zh: '1.8Kg（3L）/盒 × 4 盒', en: '1.8kg (3L) × 4 boxes' },
    ing: { zh: '巴西莓馥莓浆、饮用水、海藻糖、葡萄糖、复配增稠剂', en: 'Açaí mixed berry pulp, water, trehalose, glucose, stabilizers' },
    store: { zh: '-20℃或以下避光保存', en: 'Store frozen at -20℃ or below, away from light' }, look: { zh: '深紫色', en: 'Deep purple' },
    flavor: { zh: '明显甜酸味，复合莓果清香味', en: 'Sweet and tart, mixed berry aroma' }, apps: [{ zh: '雪泥球', en: 'Slush balls' }, { zh: '雪葩球', en: 'Sorbet balls' }]
  },
  {
    cat: 'powder', name: { zh: '速溶巴西莓粉', en: 'Instant Açaí Powder' },
    label: { zh: '巴西莓粉 · 常温', en: 'AÇAÍ POWDER · AMBIENT' }, temp: { zh: '常温', en: 'Ambient' },
    colors: ['#9C82AA', '#6B5279'], spec: { zh: '20Kg/袋', en: '20kg/bag' }, ing: { zh: '冷冻巴西莓泥、抗性糊精', en: 'Frozen açaí purée, resistant dextrin' },
    store: { zh: '阴凉干燥处，避免阳光直射及高温', en: 'Cool, dry place; avoid direct sunlight and heat' }, look: { zh: '浅紫色粉末', en: 'Light purple powder' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '慕斯烘焙', en: 'Mousse & bakery' }, { zh: '酸奶碗', en: 'Yoghurt bowls' }, { zh: '酸奶乳品', en: 'Dairy' }, { zh: '现制茶饮', en: 'Tea drinks' }]
  },
  {
    cat: 'powder', name: { zh: '巴西莓冻干粉', en: 'Freeze-dried Açaí Powder' },
    label: { zh: '巴西莓粉 · 常温', en: 'AÇAÍ POWDER · AMBIENT' }, temp: { zh: '常温', en: 'Ambient' },
    colors: ['#4B1B57', '#2A0E33'], spec: { zh: '5Kg/箱 · 10Kg/箱', en: '5kg/carton · 10kg/carton' }, ing: { zh: '巴西莓（阿萨伊果）浆', en: 'Açaí pulp (100%)' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' }, look: { zh: '深紫色', en: 'Deep purple' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '组合巴西莓粉', en: 'Blended powders' }, { zh: '燕麦杯', en: 'Oat cups' }, { zh: '现制茶饮', en: 'Tea drinks' }]
  },
  {
    cat: 'powder', name: { zh: '巴西莓花青冻干粉', en: 'Açaí Anthocyanin Powder' },
    label: { zh: '巴西莓粉 · 常温', en: 'AÇAÍ POWDER · AMBIENT' }, temp: { zh: '常温', en: 'Ambient' },
    colors: ['#5A1D4E', '#2E0C29'], spec: { zh: '20Kg/袋', en: '20kg/bag' }, ing: { zh: '巴西莓冻干粉、葡萄冻干粉', en: 'Freeze-dried açaí powder, freeze-dried grape powder' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' }, look: { zh: '深紫红色冻干粉', en: 'Deep purple-red powder' },
    flavor: { zh: '无明显甜酸味，巴西莓与葡萄果木清香味', en: 'Neutral sweetness, açaí and grape aroma' },
    apps: [{ zh: '慕斯烘焙', en: 'Mousse & bakery' }, { zh: '酸奶碗', en: 'Yoghurt bowls' }, { zh: '酸奶乳品', en: 'Dairy' }, { zh: '现制茶饮', en: 'Tea drinks' }]
  },
  {
    cat: 'powder', name: { zh: '巴西莓馥莓冻干粉', en: 'Açaí Mixed Berry Powder' },
    label: { zh: '巴西莓粉 · 常温', en: 'AÇAÍ POWDER · AMBIENT' }, temp: { zh: '常温', en: 'Ambient' },
    colors: ['#6A1A3C', '#330B1B'], spec: { zh: '20Kg/袋', en: '20kg/bag' },
    ing: { zh: '巴西莓浆冻干粉、黑莓冻干粉、蓝莓冻干粉、树莓冻干粉', en: 'Freeze-dried açaí, blackberry, blueberry, raspberry powders' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' }, look: { zh: '深紫色', en: 'Deep purple' },
    flavor: { zh: '明显甜酸味，巴西莓与莓果清香味', en: 'Sweet and tart, mixed berry aroma' },
    apps: [{ zh: '组合巴西莓粉', en: 'Blended powders' }, { zh: '燕麦杯', en: 'Oat cups' }, { zh: '现制茶饮', en: 'Tea drinks' }]
  },
  {
    cat: 'mate', name: { zh: '绿马黛原叶', en: 'Green Yerba Mate Leaf' },
    label: { zh: '马黛茶 · 常温', en: 'YERBA MATE · AMBIENT' }, temp: { zh: '常温', en: 'Ambient' }, colors: ['#2E5B32', '#17301A'],
    spec: { zh: '10Kg/袋', en: '10kg/bag' }, ing: { zh: '绿马黛', en: 'Green yerba mate' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' }, look: { zh: '绿色原叶', en: 'Green leaf' },
    flavor: { zh: '特有马黛清香味', en: 'Characteristic mate aroma' },
    apps: [{ zh: '现制茶饮', en: 'Tea drinks' }, { zh: '茶包', en: 'Tea bags' }, { zh: '茶叶', en: 'Loose tea' }, { zh: '冻干粉剂', en: 'Powder drinks' }]
  },
  {
    cat: 'mate', name: { zh: '绿马黛冷萃浓缩汁', en: 'Cold-brew Yerba Mate Concentrate' },
    label: { zh: '马黛茶 · 浓缩', en: 'YERBA MATE · CONCENTRATE' }, temp: { zh: '按批次标签', en: 'Per batch label' }, colors: ['#3E7A3C', '#1E3F1F'],
    spec: { zh: '定制规格（浓缩汁）', en: 'Custom specification (concentrate)' }, ing: { zh: '绿马黛', en: 'Green yerba mate' },
    store: { zh: '贮存条件以批次标签为准', en: 'Storage per batch label' }, look: { zh: '深绿色浓缩液', en: 'Dark green liquid' },
    flavor: { zh: '马黛清香，冷萃风味干净', en: 'Clean cold-brew mate profile' },
    apps: [{ zh: '现制茶饮', en: 'Tea drinks' }, { zh: '咖啡', en: 'Coffee' }, { zh: 'RTD 饮料', en: 'RTD drinks' }]
  },
  {
    cat: 'mate', name: { zh: '巴西针叶樱桃', en: 'Brazilian Acerola' },
    label: { zh: '针叶樱桃 · 冷冻', en: 'ACEROLA · FROZEN' }, temp: { zh: '冷冻 -18℃', en: 'Frozen -18℃' }, colors: ['#C9A227', '#8E6E14'],
    spec: { zh: '180Kg/桶', en: '180kg/drum' }, ing: { zh: '针叶樱桃浆', en: 'Acerola pulp' }, store: { zh: '-18℃及以下冷冻保存', en: 'Store frozen at -18℃ or below' },
    look: { zh: '浅黄色浆体', en: 'Pale yellow pulp' }, flavor: { zh: '明显酸味，特有针叶樱桃清香味', en: 'Pronounced acidity, acerola aroma' },
    apps: [{ zh: '现制茶饮', en: 'Tea drinks' }, { zh: '食品饮料', en: 'Food & beverage' }, { zh: '烘焙', en: 'Bakery' }, { zh: '大健康', en: 'Health food' }]
  },
  {
    cat: 'mate', name: { zh: '针叶樱桃冻干粉', en: 'Freeze-dried Acerola Powder' },
    label: { zh: '针叶樱桃 · 常温', en: 'ACEROLA · AMBIENT' }, temp: { zh: '常温', en: 'Ambient' }, colors: ['#D9BE63', '#A98C2E'],
    spec: { zh: '10Kg/袋', en: '10kg/bag' }, ing: { zh: '针叶樱桃', en: 'Acerola' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' }, look: { zh: '浅黄色粉体', en: 'Pale yellow powder' },
    flavor: { zh: '明显酸味，特有针叶樱桃清香味', en: 'Pronounced acidity, acerola aroma' },
    apps: [{ zh: '冻干粉剂', en: 'Powder drinks' }, { zh: '压片糖果', en: 'Tablets' }, { zh: '固体饮料', en: 'Solid beverages' }, { zh: '大健康', en: 'Health food' }]
  },
  { cat: 'other', name: { zh: '野樱莓（不老莓）', en: 'Wild Chokeberry' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#3A1230', '#1E0818'] },
  { cat: 'other', name: { zh: '蔓越莓', en: 'Cranberry' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#8E1B2A', '#4E0D16'] },
  { cat: 'other', name: { zh: '生姜汁', en: 'Ginger Juice' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#C08A2E', '#7C5312'] },
  { cat: 'other', name: { zh: '生可可', en: 'Raw Cocoa Powder' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#5B3A21', '#2E1A0C'] },
  { cat: 'other', name: { zh: '石榴汁', en: 'Pomegranate Juice' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#A02437', '#57121D'] },
  { cat: 'other', name: { zh: '牛油果', en: 'Avocado' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#4E6B2C', '#263617'] },
  { cat: 'other', name: { zh: '釜山 88 番茄', en: 'Busan 88 Tomato' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#B33A2B', '#5E1A12'] },
  { cat: 'other', name: { zh: '奇异果', en: 'Kiwi' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#7B9E3A', '#3D511B'] }
];

const PRODUCT_IMAGES = {
  '巴西莓浆 14%': 'pulp-14', '冷冻巴西莓浆 HPP': 'pulp-hpp', '巴西莓馥莓浆 HPP': 'pulp-berry-hpp',
  '巴西莓汁（常温）': 'juice-ambient', '巴西莓浆（常温）': 'pulp-ambient', '巴西莓碗基底': 'bowl-base',
  '速溶巴西莓粉': 'instant-powder', '巴西莓冻干粉': 'freeze-dried', '巴西莓花青冻干粉': 'anthocyanin',
  '巴西莓馥莓冻干粉': 'berry-powder', '巴西针叶樱桃': 'acerola', '针叶樱桃冻干粉': 'acerola-powder',
  '野樱莓（不老莓）': 'chokeberry', '蔓越莓': 'cranberry', '生姜汁': 'ginger', '生可可': 'cocoa',
  '石榴汁': 'pomegranate', '牛油果': 'avocado', '釜山 88 番茄': 'tomato', '奇异果': 'kiwi'
};
const PRODUCT_SERIES = {
  '巴西莓浆 14%': 'pulp', '冷冻巴西莓浆 HPP': 'pulp', '巴西莓馥莓浆 HPP': 'pulp',
  '巴西莓汁（常温）': 'raw', '巴西莓浆（常温）': 'raw', '巴西莓碗基底': 'ice',
  '速溶巴西莓粉': 'powder', '巴西莓冻干粉': 'powder', '巴西莓花青冻干粉': 'powder',
  '巴西莓馥莓冻干粉': 'powder', '针叶樱桃冻干粉': 'powder'
};

const SERIES = [
  {
    id: 'raw', name: { zh: '工业端原料系列', en: 'Industrial Ingredients' }, eyebrow: 'INDUSTRIAL INGREDIENTS',
    desc: { zh: '面向工厂与品牌端的大包装原料：常温浆汁、马黛原叶与浓缩汁、针叶樱桃及多种超级食物原料。', en: 'Bulk ingredients for factories and brands: ambient pulp and juice, yerba mate leaf and concentrate, acerola and other superfoods.' },
    colors: ['#2E5B32', '#17301A'], sort: 10
  },
  {
    id: 'powder', name: { zh: '成品粉剂系列', en: 'Finished Powders' }, eyebrow: 'FINISHED POWDERS',
    desc: { zh: '速溶、冻干与复配粉剂，覆盖巴西莓与针叶樱桃，适配固体饮料、烘焙、乳品与大健康应用。', en: 'Instant, freeze-dried and blended powders of açaí and acerola for powdered drinks, bakery, dairy and health food.' },
    colors: ['#5A2A6B', '#2A0E33'], sort: 20
  },
  {
    id: 'pulp', name: { zh: '成品浆系列', en: 'Finished Pulps' }, eyebrow: 'FINISHED PULPS',
    desc: { zh: '冷冻巴西莓浆与 HPP 复合莓浆，适配现制饮品、巴西莓碗、酸奶乳品与烘焙。', en: 'Frozen açaí pulp and HPP mixed-berry pulp for beverages, açaí bowls, yoghurt, dairy and bakery.' },
    colors: ['#4C1050', '#2A0726'], sort: 30
  },
  {
    id: 'ice', name: { zh: '冰品系列', en: 'Frozen Desserts' }, eyebrow: 'FROZEN DESSERTS',
    desc: { zh: '面向冰淇淋、雪葩与雪泥应用的碗基底与冰品原料，支持口味与规格定制。', en: 'Bowl bases and ingredients for ice cream, sorbet and slush applications, with custom flavours and formats.' },
    colors: ['#3E6E8C', '#1B3446'], sort: 40
  }
];

PRODUCTS.forEach((p, index) => {
  p.series = PRODUCT_SERIES[p.name.zh] || 'raw';
  p.sort = (index + 1) * 10;
  p.status = '上架';
  const key = PRODUCT_IMAGES[p.name.zh];
  if (key) p.img = `/assets/products/${key}.jpg`;
});

module.exports = { PRODUCTS, SERIES };
