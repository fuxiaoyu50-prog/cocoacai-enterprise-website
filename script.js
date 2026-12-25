/* =========================================================
   氧芙森林 COCOACAI
   1) 中英文切换   2) 产品目录渲染与筛选   3) 交互
   ========================================================= */

/* 商务邮箱：如需接收询价，请替换为贵司实际邮箱 */
const BUSINESS_EMAIL = 'cocoacai.david@foxmail.com';

/* ---------------- 语言包 ---------------- */
const I18N = {
  zh: {
    'brand.name': '氧芙森林',
    'brand.sub': '亚马逊超级食物供应链',

    'nav.about': '关于我们',
    'nav.business': '业务范围',
    'nav.products': '产品中心',
    'nav.shop': '氧芙商城',
    'nav.supply': '供应链与资质',
    'nav.origin': '源头实景',
    'nav.services': '服务与定制',
    'nav.contact': '联系我们',
    'nav.quote': '索取报价',

    'hero.eyebrow': 'AMAZON SUPERFOOD · RAW MATERIAL SUPPLY',
    'hero.title': '甄选亚马逊雨林超级食物<br><span>巴西莓 · 针叶樱桃 · 马黛茶</span>',
    'hero.lede': '从巴西帕拉州产地到中国工厂。我们专注巴西莓、马黛茶等超级食物原料的进口、冷链仓储与定制供应，为现制饮品、烘焙、乳品及健康食品企业提供稳定的 B 端解决方案。',
    'hero.cta1': '查看产品目录',
    'hero.cta2': '商务合作',
    'hero.cta3': '索取样品',
    'hero.cta.shop': '进入氧芙商城',

    'unit.year': '年',
    'unit.sku': '+',
    'fact.1': '专注巴西莓产业',
    'fact.2': '常备超级食物单品',
    'fact.3': '巴西产地直采',
    'fact.4': '冷冻仓储与冷链配送',

    'about.title': '关于我们',
    'about.tag': 'TRADING & SUPPLY CHAIN',
    'about.p1': '氧芙森林（中国）是一家专注亚马逊雨林超级食物的原料贸易与供应链服务公司，主营巴西莓（Açaí）、绿马黛（Yerba Mate）、针叶樱桃及多种超级食物原料的进口、分装与定制供应。',
    'about.p2': '我们在巴西帕拉州与当地种植园、加工厂建立长期合作关系，原料经合同采购、报关入境，配套 -18℃ 冷冻与 0-15℃ 常温两套仓储与配送体系，可为现制饮品、烘焙、乳品、冰淇淋及大健康客户稳定供货。',
    'about.p3': '除标准品之外，我们提供打样、配方应用支持与 OEM / ODM 定制，帮助客户把雨林原料转化为可落地的产品形态与规格。',
    'about.profile': '公司档案',
    'about.k1': '业务年限', 'about.v1': '7 年（巴西莓单品）',
    'about.k2': '运营主体', 'about.v2': '海南芙氧国际贸易 · 成都果匠世家',
    'about.k3': '主营品类', 'about.v3': '巴西莓 · 马黛茶 · 针叶樱桃 · 超级食物',
    'about.k4': '供货形态', 'about.v4': '冷冻原浆 / 常温浆汁 / 冻干粉 / 果泥',
    'about.k5': '服务客户', 'about.v5': '现制饮品 · 烘焙 · 乳品 · 冰淇淋 · 大健康',
    'about.k6': '资质文件', 'about.v6': '报关单 · 原产地证书 · COA',

    'biz.title': '业务范围',
    'biz.tag': 'WHAT WE DO',
    'biz.1.t': '原料进口贸易',
    'biz.1.d': '巴西产地直采、合同采购、报关入境，单证齐全。支持整柜、拼柜与吨级现货，长期协议锁量锁价。',
    'biz.2.t': '冷链仓储与配送',
    'biz.2.d': '-18℃ 冷冻库与 0-15℃ 常温库双温区管理，批次可追溯，覆盖全国主要城市的冷链配送。',
    'biz.3.t': 'OEM / ODM 定制',
    'biz.3.d': '从规格分装、包装贴牌到配方打样，承接 50g–20kg 多规格定制，输出可直接上市的产品。',

    'prod.title': '产品中心',
    'prod.tag': 'PRODUCT CATALOGUE',
    'prod.note': '以上为标准品规格，可按客户需求提供定制分装、复配与贴牌服务。完整规格书与批次检测报告请联系商务索取。',
    'cat.all': '全部产品',
    'cat.pulp': '巴西莓浆 · 汁',
    'cat.powder': '巴西莓粉',
    'cat.mate': '马黛茶 · 针叶樱桃',
    'cat.other': '其他超级食物',

    'supply.title': '供应链与资质',
    'supply.tag': 'FROM ORCHARD TO FACTORY',
    'supply.s1.t': '产地直采',
    'supply.s1.d': '巴西帕拉州种植园与当地加工厂，合同锁定当季产量，人工采摘后当日加工。',
    'supply.s2.t': '报关入境',
    'supply.s2.d': '合同、报关单、原产地证书、航司单齐全可查，全程单证可核验。',
    'supply.s3.t': '冷链仓储',
    'supply.s3.d': '-18℃ 冷冻库与 0-15℃ 常温库分温区存放，批次管理、先进先出。',
    'supply.s4.t': '分装交付',
    'supply.s4.d': '按客户规格分装、贴标，全国冷链配送，支持批次追溯与稳定补货。',
    'supply.docs': '随货单证',
    'supply.d1': '报关单', 'supply.d1s': 'Customs Declaration',
    'supply.d2': '原产地证书', 'supply.d2s': 'Certificate of Origin',
    'supply.d3': 'COA 出厂报告', 'supply.d3s': "Manufacturer's Analysis",
    'supply.d4': '第三方检测', 'supply.d4s': 'On Request',
    'supply.note': '冷冻类产品全程 -18℃ 以下运输；常温浆汁类 0-15℃ 贮存，避免反复冻融。',

    'origin.title': '源头实景',
    'origin.tag': 'FROM PARÁ, BRAZIL',
    'origin.lede': '种植园、加工基地、检测与包装环节实拍 —— 从枝头到成品，全流程在产地完成。',
    'origin.c1': '巴西帕拉州巴西莓种植园（航拍）',
    'origin.c2': '加工厂与仓储基地（航拍）',
    'origin.c3': '实验室质量检测',
    'origin.c4': '自动化包装线',
    'origin.note': '* 图片为产地实拍，画面中涉及第三方标识的部分已作模糊处理。',

    'svc.title': '服务与定制',
    'svc.tag': 'B2B SERVICES',
    'svc.1.t': '打样与应用支持',
    'svc.1.d': '提供样品与配方建议，覆盖巴西莓碗、现制饮品、烘焙、乳品与冰淇淋等应用场景。',
    'svc.2.t': '规格与包装定制',
    'svc.2.d': '100g 小袋至 20kg 整袋、950g 瓶装、1.8kg 盒装，支持贴牌与定制包装设计。',
    'svc.3.t': '稳定供货与锁价',
    'svc.3.d': '提前锁定当季产量，年度框架协议供货，降低原料价格与断货风险。',
    'svc.4.t': '单证与合规支持',
    'svc.4.d': '提供进口全链单证、中文标签与配料合规建议，方便产品快速上架流通。',
    'svc.apps': '应用方向',
    'svc.app1': '现制饮品', 'svc.app2': '巴西莓碗', 'svc.app3': '酸奶 · 乳品',
    'svc.app4': '烘焙 · 慕斯', 'svc.app5': '冰淇淋 · 雪葩', 'svc.app6': 'RTD 饮料',
    'svc.app7': '大健康 · 固体饮料',

    'contact.title': '联系我们',
    'contact.tag': 'ENQUIRY',
    'contact.lead': '原料询价 · 样品申请 · 定制开发',
    'contact.desc': '告诉我们您的产品方向与用量，我们会提供对应规格、报价与样品方案。',
    'contact.k1': '公司', 'contact.v1': '氧芙森林（中国）· 海南芙氧国际贸易有限公司',
    'contact.k2': '业务范围', 'contact.v2': '中国 · 东南亚 · 日韩 · 欧美',
    'contact.k3': '主营', 'contact.v3': '巴西莓 · 马黛茶 · 针叶樱桃 · 超级食物原料',
    'contact.k4': '服务', 'contact.v4': '进口贸易 · 冷链仓储 · OEM / ODM',

    'form.name': '姓名', 'form.namePh': '请输入您的姓名',
    'form.company': '公司名称', 'form.companyPh': '请输入公司名称',
    'form.email': '邮箱', 'form.emailPh': 'name@company.com',
    'form.phone': '电话 / 微信', 'form.phonePh': '便于我们联系您',
    'form.interest': '需求方向',
    'form.opt1': '巴西莓浆 / 汁', 'form.opt2': '巴西莓粉', 'form.opt3': '绿马黛茶',
    'form.opt4': '针叶樱桃', 'form.opt5': '其他超级食物', 'form.opt6': 'OEM / ODM 定制',
    'form.message': '需求说明', 'form.messagePh': '规格、预计用量、交付时间等',
    'form.submit': '提交需求',
    'form.note': '提交后将通过您的邮件客户端发送至我方商务邮箱，我们会在 1 个工作日内回复。',
    'form.ok': '已生成询价邮件，请在邮件客户端中确认发送。',
    'form.err': '请填写姓名与邮箱后再提交。',

    'footer.sub': '亚马逊超级食物原料供应 · 巴西莓 · 马黛茶',
    'footer.c1': '产品', 'footer.c2': '公司', 'footer.c3': '业务',
    'footer.p1': '原料进口贸易', 'footer.p2': '冷链仓储配送', 'footer.p3': 'OEM / ODM 定制',
    'footer.copy': '© 2026 氧芙森林 COCOACAI. 保留所有权利。',
    'footer.note': '图片与资料版权归氧芙森林所有，未经许可请勿转载。',

    'spec.spec': '规格', 'spec.ing': '配料', 'spec.store': '贮存', 'spec.look': '观感',
    'spec.flavor': '风味',
    'count': '共 {n} 款产品',
    'quoteOnly': '可按需询价'
  },

  en: {
    'brand.name': 'COCOACAI',
    'brand.sub': 'Amazon Superfood Supply',

    'nav.about': 'About',
    'nav.business': 'Business',
    'nav.products': 'Products',
    'nav.shop': 'Cocoacai Shop',
    'nav.supply': 'Supply Chain',
    'nav.origin': 'From Brazil',
    'nav.services': 'Services',
    'nav.contact': 'Contact',
    'nav.quote': 'Request Quote',

    'hero.eyebrow': 'AMAZON SUPERFOOD · RAW MATERIAL SUPPLY',
    'hero.title': 'Selected Amazon Superfoods<br><span>Açaí · Acerola · Yerba Mate</span>',
    'hero.lede': 'From Pará, Brazil to factories in China. We import, cold-store and custom-supply açaí, yerba mate and other Amazonian raw materials, providing stable B2B solutions for beverage, bakery, dairy and health-food brands.',
    'hero.cta1': 'View Catalogue',
    'hero.cta2': 'Business Enquiry',
    'hero.cta3': 'Request Sample',
    'hero.cta.shop': 'Enter Cocoacai Shop',

    'unit.year': ' yrs',
    'unit.sku': '+',
    'fact.1': 'Focused on açaí business',
    'fact.2': 'Superfood SKUs in stock',
    'fact.3': 'Sourced directly in Brazil',
    'fact.4': 'Cold-chain storage & delivery',

    'about.title': 'About Us',
    'about.tag': 'TRADING & SUPPLY CHAIN',
    'about.p1': 'COCOACAI (China) is a raw-material trading and supply-chain company focused on Amazonian superfoods. We import, repack and custom-supply açaí, green yerba mate, acerola and a wide range of superfood ingredients.',
    'about.p2': 'We work with long-term plantations and processing plants in Pará, Brazil. Materials are purchased under contract and imported with full customs documentation, supported by two storage systems — frozen at -18°C and ambient at 0-15°C — serving beverage, bakery, dairy, ice-cream and health-food customers.',
    'about.p3': 'Beyond standard products, we offer sampling, application support and OEM / ODM customization, helping customers turn rainforest ingredients into products and specifications ready for the market.',
    'about.profile': 'Company Profile',
    'about.k1': 'Experience', 'about.v1': '7 years (açaí category)',
    'about.k2': 'Entities', 'about.v2': 'Hainan Fuyang Intl. Trading · Chengdu Guomiao Family',
    'about.k3': 'Categories', 'about.v3': 'Açaí · Yerba mate · Acerola · Superfoods',
    'about.k4': 'Formats', 'about.v4': 'Frozen pulp / ambient juice / freeze-dried powder / purée',
    'about.k5': 'Customers', 'about.v5': 'Beverage · Bakery · Dairy · Ice cream · Health food',
    'about.k6': 'Documents', 'about.v6': 'Customs declaration · Certificate of origin · COA',

    'biz.title': 'What We Do',
    'biz.tag': 'WHAT WE DO',
    'biz.1.t': 'Raw Material Import',
    'biz.1.d': 'Direct sourcing in Brazil, contract purchasing and customs clearance with complete documentation. Full-container, LCL and tonnage stock available; annual agreements lock volume and price.',
    'biz.2.t': 'Cold-chain Storage & Delivery',
    'biz.2.d': 'Dual-temperature warehousing (-18°C frozen and 0-15°C ambient) with batch traceability and cold-chain delivery to major cities nationwide.',
    'biz.3.t': 'OEM / ODM Customization',
    'biz.3.d': 'From repacking and private-label packaging to recipe sampling, we handle 50g–20kg specifications and deliver market-ready products.',

    'prod.title': 'Product Catalogue',
    'prod.tag': 'PRODUCT CATALOGUE',
    'prod.note': 'Specifications above are standard items. Custom repacking, blending and private label are available. Please contact our sales team for full spec sheets and batch test reports.',
    'cat.all': 'All Products',
    'cat.pulp': 'Açaí Pulp & Juice',
    'cat.powder': 'Açaí Powder',
    'cat.mate': 'Mate & Acerola',
    'cat.other': 'Other Superfoods',

    'supply.title': 'Supply Chain & Documents',
    'supply.tag': 'FROM ORCHARD TO FACTORY',
    'supply.s1.t': 'Direct Sourcing',
    'supply.s1.d': 'Plantations and processing plants in Pará, Brazil. Seasonal volume secured by contract; hand-harvested and processed the same day.',
    'supply.s2.t': 'Customs Clearance',
    'supply.s2.d': 'Contract, customs declaration, certificate of origin and air-waybill available for verification along the whole chain.',
    'supply.s3.t': 'Cold-chain Storage',
    'supply.s3.d': 'Separate -18°C frozen and 0-15°C ambient warehouses, with batch management and FIFO rotation.',
    'supply.s4.t': 'Repack & Delivery',
    'supply.s4.d': 'Repacked and labelled to your specification, delivered nationwide with batch traceability and stable replenishment.',
    'supply.docs': 'Shipping Documents',
    'supply.d1': 'Customs Declaration', 'supply.d1s': 'Import Record',
    'supply.d2': 'Certificate of Origin', 'supply.d2s': 'Issued in Brazil',
    'supply.d3': 'COA Report', 'supply.d3s': "Manufacturer's Analysis",
    'supply.d4': 'Third-party Testing', 'supply.d4s': 'On Request',
    'supply.note': 'Frozen products are shipped below -18°C throughout; ambient pulp and juice are stored at 0-15°C and should not be repeatedly thawed.',

    'origin.title': 'From the Origin',
    'origin.tag': 'FROM PARÁ, BRAZIL',
    'origin.lede': 'Plantation, processing plant, laboratory and packing line — the whole process happens at origin, from branch to finished product.',
    'origin.c1': 'Açaí plantation, Pará, Brazil (aerial)',
    'origin.c2': 'Processing plant & warehouse (aerial)',
    'origin.c3': 'Laboratory quality control',
    'origin.c4': 'Automated packing line',
    'origin.note': '* Photos taken at origin. Third-party marks visible in the images have been blurred.',

    'svc.title': 'Services & Customization',
    'svc.tag': 'B2B SERVICES',
    'svc.1.t': 'Sampling & Application Support',
    'svc.1.d': 'Samples and formulation advice covering açaí bowls, beverages, bakery, dairy and ice cream applications.',
    'svc.2.t': 'Specification & Packaging',
    'svc.2.d': 'From 100g sachets to 20kg bags, 950g bottles and 1.8kg boxes, with private-label and custom packaging support.',
    'svc.3.t': 'Stable Supply & Price Lock',
    'svc.3.d': 'Seasonal volume reserved in advance with annual framework agreements, reducing price and stock-out risk.',
    'svc.4.t': 'Documents & Compliance',
    'svc.4.d': 'Full import documentation, Chinese labelling and ingredient compliance advice for faster market access.',
    'svc.apps': 'Applications',
    'svc.app1': 'Beverages', 'svc.app2': 'Açaí bowls', 'svc.app3': 'Yoghurt & dairy',
    'svc.app4': 'Bakery & mousse', 'svc.app5': 'Ice cream & sorbet', 'svc.app6': 'RTD drinks',
    'svc.app7': 'Health food & powder drinks',

    'contact.title': 'Contact',
    'contact.tag': 'ENQUIRY',
    'contact.lead': 'Pricing · Samples · Custom Development',
    'contact.desc': 'Tell us your product direction and volume, and we will propose specifications, pricing and samples.',
    'contact.k1': 'Company', 'contact.v1': 'COCOACAI (China) · Hainan Fuyang International Trading Co., Ltd.',
    'contact.k2': 'Markets', 'contact.v2': 'China · Southeast Asia · Japan & Korea · Europe & US',
    'contact.k3': 'Main Lines', 'contact.v3': 'Açaí · Yerba mate · Acerola · Superfood ingredients',
    'contact.k4': 'Services', 'contact.v4': 'Import trading · Cold-chain storage · OEM / ODM',

    'form.name': 'Name', 'form.namePh': 'Your name',
    'form.company': 'Company', 'form.companyPh': 'Company name',
    'form.email': 'Email', 'form.emailPh': 'name@company.com',
    'form.phone': 'Phone / WeChat', 'form.phonePh': 'How we can reach you',
    'form.interest': 'Product Interest',
    'form.opt1': 'Açaí pulp / juice', 'form.opt2': 'Açaí powder', 'form.opt3': 'Green yerba mate',
    'form.opt4': 'Acerola', 'form.opt5': 'Other superfoods', 'form.opt6': 'OEM / ODM customization',
    'form.message': 'Requirements', 'form.messagePh': 'Specification, estimated volume, delivery schedule',
    'form.submit': 'Send Enquiry',
    'form.note': 'Your email client will open with the enquiry prepared for our sales inbox. We reply within one business day.',
    'form.ok': 'Enquiry created — please confirm sending in your email client.',
    'form.err': 'Please fill in your name and email before submitting.',

    'footer.sub': 'Amazon superfood raw materials · Açaí · Yerba mate',
    'footer.c1': 'Products', 'footer.c2': 'Company', 'footer.c3': 'Business',
    'footer.p1': 'Raw material import', 'footer.p2': 'Cold-chain storage', 'footer.p3': 'OEM / ODM',
    'footer.copy': '© 2026 COCOACAI. All rights reserved.',
    'footer.note': 'Images and materials are copyrighted by COCOACAI.',

    'spec.spec': 'Spec', 'spec.ing': 'Ingredients', 'spec.store': 'Storage', 'spec.look': 'Appearance',
    'spec.flavor': 'Flavour',
    'count': '{n} products',
    'quoteOnly': 'Quote on request'
  }
};

/* ---------------- 产品数据 ---------------- */
const PRODUCTS = [
  /* ---------- 巴西莓浆 · 汁 ---------- */
  {
    cat: 'pulp',
    name: { zh: '巴西莓浆 14%', en: 'Açaí Pulp 14%' },
    label: { zh: '巴西莓浆 · 冷冻', en: 'AÇAÍ PULP · FROZEN' },
    temp: { zh: '冷冻 -18℃', en: 'Frozen -18℃' },
    colors: ['#4C1050', '#2A0726'],
    spec: { zh: '100g/袋（6Kg/箱）· 1.02Kg/袋（40.8Kg/整袋）', en: '100g/bag (6kg/carton) · 1.02kg/bag (40.8kg/bag)' },
    ing: { zh: '水、巴西莓（阿萨伊果）', en: 'Water, açaí' },
    store: { zh: '-18℃及以下冷冻保存', en: 'Store frozen at -18℃ or below' },
    look: { zh: '轻微渣感、深紫色液体', en: 'Slightly pulpy, deep purple liquid' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '巴西莓碗', en: 'Açaí bowls' }, { zh: '冰淇淋', en: 'Ice cream' }, { zh: '雪糕', en: 'Bars' }]
  },
  {
    cat: 'pulp',
    name: { zh: '冷冻巴西莓浆 HPP', en: 'Frozen Açaí Pulp (HPP)' },
    label: { zh: '巴西莓浆 · 冷冻', en: 'AÇAÍ PULP · FROZEN' },
    temp: { zh: '冷冻 -18℃', en: 'Frozen -18℃' },
    colors: ['#43124F', '#26081F'],
    spec: { zh: '12 × 950g/瓶（箱）', en: '12 × 950g/bottle' },
    ing: { zh: '巴西莓（阿萨伊果）浆、水', en: 'Açaí pulp, water' },
    store: { zh: '-18℃及以下冷冻保存', en: 'Store frozen at -18℃ or below' },
    look: { zh: '少量果肉纤维、深紫红色液体', en: 'Fine fruit fibre, deep purple-red liquid' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '巴西莓碗', en: 'Açaí bowls' }, { zh: '酸奶乳品', en: 'Yoghurt' }, { zh: '烘焙蛋糕', en: 'Bakery' }]
  },
  {
    cat: 'pulp',
    name: { zh: '巴西莓馥莓浆 HPP', en: 'Açaí Mixed Berry Pulp (HPP)' },
    label: { zh: '巴西莓浆 · 冷冻', en: 'AÇAÍ PULP · FROZEN' },
    temp: { zh: '冷冻 -18℃', en: 'Frozen -18℃' },
    colors: ['#5B1230', '#2C0716'],
    spec: { zh: '12 × 950g/瓶（箱）', en: '12 × 950g/bottle' },
    ing: { zh: '巴西莓浆、冷冻蓝莓、草莓浆、黑莓浆、树莓浆、香蕉浆', en: 'Açaí pulp, frozen blueberry, strawberry, blackberry, raspberry, banana' },
    store: { zh: '-18℃及以下冷冻保存', en: 'Store frozen at -18℃ or below' },
    look: { zh: '果肉纤维、深紫红色液体', en: 'Fruit fibre, deep purple-red liquid' },
    flavor: { zh: '明显甜酸味，复合莓果清香味', en: 'Sweet and tart, mixed berry aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '巴西莓碗', en: 'Açaí bowls' }, { zh: '酸奶乳品', en: 'Yoghurt' }, { zh: '烘焙蛋糕', en: 'Bakery' }]
  },
  {
    cat: 'pulp',
    name: { zh: '巴西莓汁（常温）', en: 'Açaí Juice (Ambient)' },
    label: { zh: '巴西莓汁 · 常温', en: 'AÇAÍ JUICE · AMBIENT' },
    temp: { zh: '冷藏 0-15℃', en: 'Chilled 0-15℃' },
    colors: ['#3E0B44', '#1E051F'],
    spec: { zh: '20Kg/袋', en: '20kg/bag' },
    ing: { zh: '巴西莓（阿萨伊果）浆、水', en: 'Açaí pulp, water' },
    store: { zh: '0-15℃ 贮存', en: 'Store at 0-15℃' },
    look: { zh: '无渣、深紫红色液体', en: 'Smooth, deep purple-red liquid' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: 'RTD 饮料', en: 'RTD drinks' }, { zh: '复配酒精饮料', en: 'Alcoholic blends' }, { zh: '现制咖啡', en: 'Coffee' }]
  },
  {
    cat: 'pulp',
    name: { zh: '巴西莓浆（常温）', en: 'Açaí Pulp (Ambient)' },
    label: { zh: '巴西莓浆 · 常温', en: 'AÇAÍ PULP · AMBIENT' },
    temp: { zh: '冷藏 0-15℃', en: 'Chilled 0-15℃' },
    colors: ['#4E1150', '#25081F'],
    spec: { zh: '20Kg/袋', en: '20kg/bag' },
    ing: { zh: '巴西莓浆、水、柑橘纤维、维生素 C', en: 'Açaí pulp, water, citrus fibre, vitamin C' },
    store: { zh: '0-15℃ 贮存', en: 'Store at 0-15℃' },
    look: { zh: '无渣、深紫红色液体', en: 'Smooth, deep purple-red liquid' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '酸奶碗', en: 'Yoghurt bowls' }, { zh: '酸奶乳品', en: 'Dairy' }, { zh: '烘焙蛋糕', en: 'Bakery' }]
  },
  {
    cat: 'pulp',
    name: { zh: '巴西莓碗基底', en: 'Açaí Bowl Base' },
    label: { zh: '碗基底 · 冷冻', en: 'BOWL BASE · FROZEN' },
    temp: { zh: '冷冻 -20℃', en: 'Frozen -20℃' },
    colors: ['#3A0C42', '#1B0620'],
    spec: { zh: '1.8Kg（3L）/盒 × 4 盒', en: '1.8kg (3L) × 4 boxes' },
    ing: { zh: '巴西莓馥莓浆、饮用水、海藻糖、葡萄糖、复配增稠剂', en: 'Açaí mixed berry pulp, water, trehalose, glucose, stabilizers' },
    store: { zh: '-20℃或以下避光保存', en: 'Store frozen at -20℃ or below, away from light' },
    look: { zh: '深紫色', en: 'Deep purple' },
    flavor: { zh: '明显甜酸味，复合莓果清香味', en: 'Sweet and tart, mixed berry aroma' },
    apps: [{ zh: '雪泥球', en: 'Slush balls' }, { zh: '雪葩球', en: 'Sorbet balls' }]
  },

  /* ---------- 巴西莓粉 ---------- */
  {
    cat: 'powder',
    name: { zh: '速溶巴西莓粉', en: 'Instant Açaí Powder' },
    label: { zh: '巴西莓粉 · 常温', en: 'AÇAÍ POWDER · AMBIENT' },
    temp: { zh: '常温', en: 'Ambient' },
    colors: ['#9C82AA', '#6B5279'],
    spec: { zh: '20Kg/袋', en: '20kg/bag' },
    ing: { zh: '冷冻巴西莓泥、抗性糊精', en: 'Frozen açaí purée, resistant dextrin' },
    store: { zh: '阴凉干燥处，避免阳光直射及高温', en: 'Cool, dry place; avoid direct sunlight and heat' },
    look: { zh: '浅紫色粉末', en: 'Light purple powder' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '慕斯烘焙', en: 'Mousse & bakery' }, { zh: '酸奶碗', en: 'Yoghurt bowls' }, { zh: '酸奶乳品', en: 'Dairy' }, { zh: '现制茶饮', en: 'Tea drinks' }]
  },
  {
    cat: 'powder',
    name: { zh: '巴西莓冻干粉', en: 'Freeze-dried Açaí Powder' },
    label: { zh: '巴西莓粉 · 常温', en: 'AÇAÍ POWDER · AMBIENT' },
    temp: { zh: '常温', en: 'Ambient' },
    colors: ['#4B1B57', '#2A0E33'],
    spec: { zh: '5Kg/箱 · 10Kg/箱', en: '5kg/carton · 10kg/carton' },
    ing: { zh: '巴西莓（阿萨伊果）浆', en: 'Açaí pulp (100%)' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' },
    look: { zh: '深紫色', en: 'Deep purple' },
    flavor: { zh: '无明显甜酸味，特有巴西莓果木清香味', en: 'Neutral sweetness, characteristic açaí aroma' },
    apps: [{ zh: '组合巴西莓粉', en: 'Blended powders' }, { zh: '燕麦杯', en: 'Oat cups' }, { zh: '现制茶饮', en: 'Tea drinks' }]
  },
  {
    cat: 'powder',
    name: { zh: '巴西莓花青冻干粉', en: 'Açaí Anthocyanin Powder' },
    label: { zh: '巴西莓粉 · 常温', en: 'AÇAÍ POWDER · AMBIENT' },
    temp: { zh: '常温', en: 'Ambient' },
    colors: ['#5A1D4E', '#2E0C29'],
    spec: { zh: '20Kg/袋', en: '20kg/bag' },
    ing: { zh: '巴西莓冻干粉、葡萄冻干粉', en: 'Freeze-dried açaí powder, freeze-dried grape powder' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' },
    look: { zh: '深紫红色冻干粉', en: 'Deep purple-red powder' },
    flavor: { zh: '无明显甜酸味，巴西莓与葡萄果木清香味', en: 'Neutral sweetness, açaí and grape aroma' },
    apps: [{ zh: '慕斯烘焙', en: 'Mousse & bakery' }, { zh: '酸奶碗', en: 'Yoghurt bowls' }, { zh: '酸奶乳品', en: 'Dairy' }, { zh: '现制茶饮', en: 'Tea drinks' }]
  },
  {
    cat: 'powder',
    name: { zh: '巴西莓馥莓冻干粉', en: 'Açaí Mixed Berry Powder' },
    label: { zh: '巴西莓粉 · 常温', en: 'AÇAÍ POWDER · AMBIENT' },
    temp: { zh: '常温', en: 'Ambient' },
    colors: ['#6A1A3C', '#330B1B'],
    spec: { zh: '20Kg/袋', en: '20kg/bag' },
    ing: { zh: '巴西莓浆冻干粉、黑莓冻干粉、蓝莓冻干粉、树莓冻干粉', en: 'Freeze-dried açaí, blackberry, blueberry, raspberry powders' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' },
    look: { zh: '深紫色', en: 'Deep purple' },
    flavor: { zh: '明显甜酸味，巴西莓与莓果清香味', en: 'Sweet and tart, mixed berry aroma' },
    apps: [{ zh: '组合巴西莓粉', en: 'Blended powders' }, { zh: '燕麦杯', en: 'Oat cups' }, { zh: '现制茶饮', en: 'Tea drinks' }]
  },

  /* ---------- 马黛茶 · 针叶樱桃 ---------- */
  {
    cat: 'mate',
    name: { zh: '绿马黛原叶', en: 'Green Yerba Mate Leaf' },
    label: { zh: '马黛茶 · 常温', en: 'YERBA MATE · AMBIENT' },
    temp: { zh: '常温', en: 'Ambient' },
    colors: ['#2E5B32', '#17301A'],
    spec: { zh: '10Kg/袋', en: '10kg/bag' },
    ing: { zh: '绿马黛', en: 'Green yerba mate' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' },
    look: { zh: '绿色原叶', en: 'Green leaf' },
    flavor: { zh: '特有马黛清香味', en: 'Characteristic mate aroma' },
    apps: [{ zh: '现制茶饮', en: 'Tea drinks' }, { zh: '茶包', en: 'Tea bags' }, { zh: '茶叶', en: 'Loose tea' }, { zh: '冻干粉剂', en: 'Powder drinks' }]
  },
  {
    cat: 'mate',
    name: { zh: '绿马黛冷萃浓缩汁', en: 'Cold-brew Yerba Mate Concentrate' },
    label: { zh: '马黛茶 · 浓缩', en: 'YERBA MATE · CONCENTRATE' },
    temp: { zh: '按批次标签', en: 'Per batch label' },
    colors: ['#3E7A3C', '#1E3F1F'],
    spec: { zh: '定制规格（浓缩汁）', en: 'Custom specification (concentrate)' },
    ing: { zh: '绿马黛', en: 'Green yerba mate' },
    store: { zh: '贮存条件以批次标签为准', en: 'Storage per batch label' },
    look: { zh: '深绿色浓缩液', en: 'Dark green liquid' },
    flavor: { zh: '马黛清香，冷萃风味干净', en: 'Clean cold-brew mate profile' },
    apps: [{ zh: '现制茶饮', en: 'Tea drinks' }, { zh: '咖啡', en: 'Coffee' }, { zh: 'RTD 饮料', en: 'RTD drinks' }]
  },
  {
    cat: 'mate',
    name: { zh: '巴西针叶樱桃', en: 'Brazilian Acerola' },
    label: { zh: '针叶樱桃 · 冷冻', en: 'ACEROLA · FROZEN' },
    temp: { zh: '冷冻 -18℃', en: 'Frozen -18℃' },
    colors: ['#C9A227', '#8E6E14'],
    spec: { zh: '180Kg/桶', en: '180kg/drum' },
    ing: { zh: '针叶樱桃浆', en: 'Acerola pulp' },
    store: { zh: '-18℃及以下冷冻保存', en: 'Store frozen at -18℃ or below' },
    look: { zh: '浅黄色浆体', en: 'Pale yellow pulp' },
    flavor: { zh: '明显酸味，特有针叶樱桃清香味', en: 'Pronounced acidity, acerola aroma' },
    apps: [{ zh: '现制茶饮', en: 'Tea drinks' }, { zh: '食品饮料', en: 'Food & beverage' }, { zh: '烘焙', en: 'Bakery' }, { zh: '大健康', en: 'Health food' }]
  },
  {
    cat: 'mate',
    name: { zh: '针叶樱桃冻干粉', en: 'Freeze-dried Acerola Powder' },
    label: { zh: '针叶樱桃 · 常温', en: 'ACEROLA · AMBIENT' },
    temp: { zh: '常温', en: 'Ambient' },
    colors: ['#D9BE63', '#A98C2E'],
    spec: { zh: '10Kg/袋', en: '10kg/bag' },
    ing: { zh: '针叶樱桃', en: 'Acerola' },
    store: { zh: '常温避热、避光、密封、干燥通风贮存', en: 'Sealed, dry, ventilated; away from heat and light' },
    look: { zh: '浅黄色粉体', en: 'Pale yellow powder' },
    flavor: { zh: '明显酸味，特有针叶樱桃清香味', en: 'Pronounced acidity, acerola aroma' },
    apps: [{ zh: '冻干粉剂', en: 'Powder drinks' }, { zh: '压片糖果', en: 'Tablets' }, { zh: '固体饮料', en: 'Solid beverages' }, { zh: '大健康', en: 'Health food' }]
  },

  /* ---------- 其他超级食物 ---------- */
  { cat: 'other', name: { zh: '野樱莓（不老莓）', en: 'Wild Chokeberry' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#3A1230', '#1E0818'] },
  { cat: 'other', name: { zh: '蔓越莓', en: 'Cranberry' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#8E1B2A', '#4E0D16'] },
  { cat: 'other', name: { zh: '生姜汁', en: 'Ginger Juice' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#C08A2E', '#7C5312'] },
  { cat: 'other', name: { zh: '生可可', en: 'Raw Cocoa Powder' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#5B3A21', '#2E1A0C'] },
  { cat: 'other', name: { zh: '石榴汁', en: 'Pomegranate Juice' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#A02437', '#57121D'] },
  { cat: 'other', name: { zh: '牛油果', en: 'Avocado' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#4E6B2C', '#263617'] },
  { cat: 'other', name: { zh: '釜山 88 番茄', en: 'Busan 88 Tomato' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#B33A2B', '#5E1A12'] },
  { cat: 'other', name: { zh: '奇异果', en: 'Kiwi' }, label: { zh: '超级食物', en: 'SUPERFOOD' }, colors: ['#7B9E3A', '#3D511B'] }
];

/* ---------------- 产品配图（取自产品手册） ---------------- */
const PRODUCT_IMAGES = {
  '巴西莓浆 14%': 'pulp-14',
  '冷冻巴西莓浆 HPP': 'pulp-hpp',
  '巴西莓馥莓浆 HPP': 'pulp-berry-hpp',
  '巴西莓汁（常温）': 'juice-ambient',
  '巴西莓浆（常温）': 'pulp-ambient',
  '巴西莓碗基底': 'bowl-base',
  '速溶巴西莓粉': 'instant-powder',
  '巴西莓冻干粉': 'freeze-dried',
  '巴西莓花青冻干粉': 'anthocyanin',
  '巴西莓馥莓冻干粉': 'berry-powder',
  '巴西针叶樱桃': 'acerola',
  '针叶樱桃冻干粉': 'acerola-powder',
  '野樱莓（不老莓）': 'chokeberry',
  '蔓越莓': 'cranberry',
  '生姜汁': 'ginger',
  '生可可': 'cocoa',
  '石榴汁': 'pomegranate',
  '牛油果': 'avocado',
  '釜山 88 番茄': 'tomato',
  '奇异果': 'kiwi'
};

PRODUCTS.forEach((p) => {
  const key = PRODUCT_IMAGES[p.name.zh];
  if (key) p.img = 'assets/products/' + key + '.jpg';
});

/* ---------------- 状态 ---------------- */
const store = {
  get(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  },
  set(k, v) {
    try { localStorage.setItem(k, v); } catch (e) { /* 忽略隐私模式限制 */ }
  }
};

let currentLang = store.get('cocoacai-lang') === 'en' ? 'en' : 'zh';
let currentCat = 'all';

const $ = (sel) => document.querySelector(sel);
const dict = () => I18N[currentLang];

/* ---------------- 渲染产品 ---------------- */
function productCard(p) {
  const t = dict();
  const L = (obj) => (obj && obj[currentLang]) || '';
  const isMini = !p.spec;

  const rows = [];
  if (p.spec) {
    rows.push(`<div><dt>${t['spec.spec']}</dt><dd>${L(p.spec)}</dd></div>`);
    rows.push(`<div><dt>${t['spec.ing']}</dt><dd>${L(p.ing)}</dd></div>`);
    rows.push(`<div><dt>${t['spec.store']}</dt><dd>${L(p.store)}</dd></div>`);
    rows.push(`<div><dt>${t['spec.look']}</dt><dd>${L(p.look)}</dd></div>`);
    rows.push(`<div><dt>${t['spec.flavor']}</dt><dd>${L(p.flavor)}</dd></div>`);
  }

  const apps = p.apps ? `<div class="p-apps">${p.apps.map(a => `<span>${L(a)}</span>`).join('')}</div>` : '';
  const temp = p.temp ? `<span class="p-temp">${L(p.temp)}</span>` : '';

  return `
    <article class="p-card">
      <div class="p-swatch${p.img ? ' has-photo' : ''}" style="--c1:${p.colors[0]};--c2:${p.colors[1]}">
        ${p.img ? `<img class="p-photo" src="${p.img}" alt="${L(p.name)}" loading="lazy">` : ''}
        <span class="p-cat">${L(p.label)}</span>
        ${temp}
      </div>
      <div class="p-body">
        <h3 class="p-name">${L(p.name)}</h3>
        <p class="p-name-en">${currentLang === 'zh' ? p.name.en : p.name.zh}</p>
        ${isMini
          ? `<p class="p-mini-note">${t.quoteOnly}</p>`
          : `<dl class="p-specs">${rows.join('')}</dl>`}
        ${apps}
      </div>
    </article>`;
}

function renderProducts() {
  const grid = $('#catalogGrid');
  const list = currentCat === 'all' ? PRODUCTS : PRODUCTS.filter(p => p.cat === currentCat);
  grid.innerHTML = list.map(productCard).join('');
  $('#catalogCount').textContent = dict().count.replace('{n}', list.length);
  grid.querySelectorAll('.p-card').forEach((el, i) => {
    el.classList.add('reveal');
    el.style.transitionDelay = Math.min(i * 30, 240) + 'ms';
  });
  observeReveal();
}

/* ---------------- 语言切换 ---------------- */
function applyLang(lang) {
  currentLang = lang;
  store.set('cocoacai-lang', lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';

  const t = I18N[lang];
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const k = el.dataset.i18n;
    if (t[k] !== undefined) el.textContent = t[k];
  });
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    const k = el.dataset.i18nHtml;
    if (t[k] !== undefined) el.innerHTML = t[k];
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const k = el.dataset.i18nPlaceholder;
    if (t[k] !== undefined) el.placeholder = t[k];
  });

  document.querySelectorAll('.lang-switch button').forEach(b => {
    b.classList.toggle('is-active', b.dataset.lang === lang);
  });

  renderProducts();
}

/* ---------------- 滚动出现 ---------------- */
let revealObserver;
function observeReveal() {
  if (!revealObserver) {
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          revealObserver.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  }
  document.querySelectorAll('.reveal:not(.in)').forEach(el => revealObserver.observe(el));
}

/* ---------------- 交互初始化 ---------------- */
function init() {
  /* 语言按钮 */
  document.querySelectorAll('.lang-switch button').forEach(btn => {
    btn.addEventListener('click', () => applyLang(btn.dataset.lang));
  });

  /* 分类筛选 */
  $('#tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    currentCat = btn.dataset.cat;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('is-active', t === btn));
    renderProducts();
  });

  /* 移动端菜单 */
  const menuBtn = $('#menuBtn');
  const nav = $('#mainNav');
  menuBtn.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  nav.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => {
      nav.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    });
  });

  /* 头部滚动阴影 */
  const header = $('#siteHeader');
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* 询价表单 → 邮件 */
  const form = $('#enquiryForm');
  const status = $('#formStatus');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = dict();
    const data = new FormData(form);
    const name = (data.get('name') || '').toString().trim();
    const email = (data.get('email') || '').toString().trim();

    if (!name || !email) {
      status.textContent = t['form.err'];
      status.classList.add('is-error');
      return;
    }

    const lines = currentLang === 'zh'
      ? [
          `姓名：${name}`,
          `公司：${data.get('company') || '-'}`,
          `邮箱：${email}`,
          `电话/微信：${data.get('phone') || '-'}`,
          `需求方向：${data.get('interest') || '-'}`,
          '',
          `需求说明：${data.get('message') || '-'}`
        ]
      : [
          `Name: ${name}`,
          `Company: ${data.get('company') || '-'}`,
          `Email: ${email}`,
          `Phone/WeChat: ${data.get('phone') || '-'}`,
          `Interest: ${data.get('interest') || '-'}`,
          '',
          `Requirements: ${data.get('message') || '-'}`
        ];

    const subject = currentLang === 'zh'
      ? `原料询价｜${name}${data.get('company') ? ' · ' + data.get('company') : ''}`
      : `Enquiry | ${name}${data.get('company') ? ' · ' + data.get('company') : ''}`;

    window.location.href = `mailto:${BUSINESS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;

    status.classList.remove('is-error');
    status.textContent = t['form.ok'];
  });

  /* 初始语言 */
  applyLang(currentLang);

  /* 给静态模块加出现动画 */
  ['#about .about-grid', '#business .biz-grid', '#supply .supply-grid',
   '#origin .origin-grid', '#services .svc-grid', '#services .app-strip', '#contact .contact-grid'].forEach(sel => {
    const el = document.querySelector(sel);
    if (el) el.classList.add('reveal');
  });
  document.querySelectorAll('.sec-head').forEach(el => el.classList.add('reveal'));
  observeReveal();
}

document.addEventListener('DOMContentLoaded', init);
