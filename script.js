/* =========================================================
   氧芙森林 COCOACAI
   1) 中英文切换   2) 产品系列与产品规格展示   3) 交互
   ========================================================= */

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
    'nav.contact': '联系索样',
    'nav.quote': '联系索样',
    'nav.workspace': '工作台',

    'hero.eyebrow': 'AMAZON SUPERFOOD · RAW MATERIAL SUPPLY',
    'hero.title': '甄选亚马逊雨林超级食物<br><span>巴西莓 · 针叶樱桃 · 马黛茶</span>',
    'hero.lede': '从巴西帕拉州产地到中国工厂。我们专注巴西莓、马黛茶等超级食物原料的进口、冷链仓储与定制供应，为现制饮品、烘焙、乳品及健康食品企业提供稳定的 B 端解决方案。',
    'hero.cta1': '查看产品目录',
    'hero.cta2': '联系索样',
    'hero.cta.shop': '进入氧芙商城',
    'hero.lookup.ph': '已索样？输入系统编码或手机号查进度',
    'hero.lookup.btn': '查询进度',

    'sample.kicker': 'SAMPLE REQUEST',
    'sample.title': '填写联系索样单',
    'sample.sub': '提交后销售经理将在 1 个工作日内与您确认样品与运费。',
    'sample.advice': '索样前请优先与销售经理沟通，在销售经理的辅助下索样测试。',
    'sample.manager': '服务销售经理',
    'sample.manager.ph': '选填',
    'sample.purpose': '用途 *',
    'sample.purpose.ph': '如：测试 / 生产 / 打样',
    'sample.company': '品牌 / 公司名称 *',
    'sample.company.ph': '请输入品牌或公司名称',
    'sample.receiver': '收货人姓名 *',
    'sample.receiver.ph': '请输入收货人姓名',
    'sample.phone': '联系电话 *',
    'sample.captcha': '验证码 *',
    'sample.captcha.ph': '4 位数字',
    'sample.note': '需求概述 *',
    'sample.note.ph': '请说明需要的样品、规格或数量',
    'sample.address': '收货地址 *',
    'sample.address.ph': '省 / 市 / 区 及详细地址',
    'sample.submit': '提交申请',
    'sample.submitting': '提交中…',
    'sample.hint': '首次索样样品免费，运费到付；我们不会将您的信息用于其他用途。',
    'sample.doneTitle': '提交成功',
    'sample.doneText': '我们已收到您的申请，工作人员会尽快与您联系。',
    'sample.orderNo': '订单号',
    'sample.doneTip': '请留存订单号；之后凭订单号或下单手机号即可随时查询发货状态与运单号。',
    'sample.track': '查询进度',
    'sample.close': '关闭',
    'sample.errNote': '请填写需求概述',
    'sample.errRequired': '请完整填写：用途、品牌/公司、收货人、电话、收货地址、验证码',
    'sample.errFail': '提交失败，请稍后重试',
    'sample.netErr': '网络异常，请检查网络后重试',

    'track.kicker': 'SAMPLE PROGRESS',
    'track.title': '查询样品进度',
    'track.sub': '输入系统编码（订单号或发样/发货单号）或下单手机号，均可查询样品与发货进度。',
    'track.phone': '下单手机号（选填）',
    'track.phone.ph': '11 位手机号',
    'track.no': '系统编码（订单号 / 发样单号，与手机号任填其一）',
    'track.no.ph': '如 FH179820873275 或 KH20261229151911110',
    'track.btn': '查询',
    'track.querying': '查询中…',
    'track.errEmpty': '请输入订单号或下单手机号',
    'track.errPhone': '请输入正确的 11 位手机号',
    'track.empty': '没有查到该手机号提交的订单，请确认手机号与提交时填写的一致。',
    'track.emptyNo': '没有查到这个编码，请核对后重试。完整订单号可直接查；只记得尾号时请同时填写下单手机号。',
    'track.count': '共 {n} 个订单',
    'track.f.type': '订单类型',
    'track.f.need': '样品需求',
    'track.f.qty': '数量',
    'track.f.receiver': '收货人',
    'track.f.submit': '提交时间',
    'track.f.carrier': '承运公司',
    'track.f.waybill': '运单号',
    'track.f.place': '发出地点',
    'track.f.shipTime': '发货时间',
    'track.st.pending': '已提交，待处理',
    'track.st.ok': '备货中',
    'track.st.done': '已发货',
    'track.st.cancel': '已取消',
    'track.tipPending': '订单已收到，工作人员将尽快与您确认样品与运费。',
    'track.tipOk': '已备货，等待发出；填写运单号后这里会显示运单信息。',
    'track.tipCancel': '该订单已取消，如有疑问请联系销售人员。',
    'track.netErr': '网络异常，请稍后重试',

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
    'prod.lede': '按交付形态与应用场景划分为四个系列，点击系列查看代表产品与规格；完整目录、规格书与批次检测报告请通过联系索样获取。',
    'prod.close': '收起产品',
    'prod.represent': '代表产品',
    'series.raw.name': '工业端原料系列',
    'series.raw.en': 'INDUSTRIAL INGREDIENTS',
    'series.raw.desc': '面向工厂与品牌端的大包装原料：常温浆汁、马黛原叶与浓缩汁、针叶樱桃及多种超级食物原料。',
    'series.powder.name': '成品粉剂系列',
    'series.powder.en': 'FINISHED POWDERS',
    'series.powder.desc': '速溶、冻干与复配粉剂，覆盖巴西莓与针叶樱桃，适配固体饮料、烘焙、乳品与大健康应用。',
    'series.pulp.name': '成品浆系列',
    'series.pulp.en': 'FINISHED PULPS',
    'series.pulp.desc': '冷冻巴西莓浆与 HPP 复合莓浆，适配现制饮品、巴西莓碗、酸奶乳品与烘焙。',
    'series.ice.name': '冰品系列',
    'series.ice.en': 'FROZEN DESSERTS',
    'series.ice.desc': '面向冰淇淋、雪葩与雪泥应用的碗基底与冰品原料，支持口味与规格定制。',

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

    'contact.title': '联系索样',
    'contact.tag': 'CONTACT & SAMPLE',
    'contact.lead': '原料询价 · 样品申请 · 定制开发',
    'contact.desc': '请告诉我们您的产品方向与用量，我们会提供对应规格、报价与样品方案。',
    'contact.advice': '索样前请优先与销售经理沟通，在销售经理的辅助下索样测试。',
    'contact.advice.tel': '销售经理联系方式：唐浩然 15802363030、傅小渝 17600507301',
    'contact.p1': '首次样品免费',
    'contact.p2': '1 个工作日内响应',
    'contact.p3': '-18℃ 冷链 · 运费到付',
    'contact.cta': '填写联系索样单',
    'contact.status': '查询样品进度 →',
    'contact.note': '索样、咨询与商务合作统一通过联系索样单提交，信息将直接进入销售跟进流程。',
    'contact.k1': '公司', 'contact.v1': '氧芙森林（中国）· 海南芙氧国际贸易有限公司',
    'contact.k2': '业务范围', 'contact.v2': '中国 · 东南亚 · 日韩 · 欧美',
    'contact.k3': '主营', 'contact.v3': '巴西莓 · 马黛茶 · 针叶樱桃 · 超级食物原料',
    'contact.k4': '服务', 'contact.v4': '进口贸易 · 冷链仓储 · OEM / ODM',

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
    'nav.contact': 'Contact & Samples',
    'nav.quote': 'Contact & Samples',
    'nav.workspace': 'Workspace',

    'hero.eyebrow': 'AMAZON SUPERFOOD · RAW MATERIAL SUPPLY',
    'hero.title': 'Selected Amazon Superfoods<br><span>Açaí · Acerola · Yerba Mate</span>',
    'hero.lede': 'From Pará, Brazil to factories in China. We import, cold-store and custom-supply açaí, yerba mate and other Amazonian raw materials, providing stable B2B solutions for beverage, bakery, dairy and health-food brands.',
    'hero.cta1': 'View Catalogue',
    'hero.cta2': 'Contact & Samples',
    'hero.cta.shop': 'Enter Cocoacai Shop',
    'hero.lookup.ph': 'Already sampled? Enter your system code or phone to track it',
    'hero.lookup.btn': 'Track',

    'sample.kicker': 'SAMPLE REQUEST',
    'sample.title': 'Request a sample',
    'sample.sub': 'Your account manager will confirm samples and freight within one business day.',
    'sample.advice': 'Please talk to your sales manager first and request samples with their support.',
    'sample.manager': 'Account manager',
    'sample.manager.ph': 'Optional',
    'sample.purpose': 'Application *',
    'sample.purpose.ph': 'e.g. R&D / production / prototyping',
    'sample.company': 'Brand / Company *',
    'sample.company.ph': 'Brand or company name',
    'sample.receiver': 'Recipient name *',
    'sample.receiver.ph': 'Who receives the parcel',
    'sample.phone': 'Phone *',
    'sample.captcha': 'Verification code *',
    'sample.captcha.ph': '4 digits',
    'sample.note': 'What you need *',
    'sample.note.ph': 'Samples, specs or quantity you need',
    'sample.address': 'Shipping address *',
    'sample.address.ph': 'Province / city / district and street',
    'sample.submit': 'Submit request',
    'sample.submitting': 'Submitting…',
    'sample.hint': 'First sample is free, freight collect. Your details are used only for this request.',
    'sample.doneTitle': 'Request received',
    'sample.doneText': 'We have received your request and will contact you shortly.',
    'sample.orderNo': 'Order no.',
    'sample.doneTip': 'Keep the order number; you can also track it any time with your order no. or phone number.',
    'sample.track': 'Track progress',
    'sample.close': 'Close',
    'sample.errNote': 'Please describe what you need',
    'sample.errRequired': 'Please complete: application, brand/company, recipient, phone, address and code',
    'sample.errFail': 'Submission failed, please try again later',
    'sample.netErr': 'Network error, please try again later',

    'track.kicker': 'SAMPLE PROGRESS',
    'track.title': 'Track your sample',
    'track.sub': 'Enter your system code (order no. or sample / shipment no.) or the phone number you used — either one works.',
    'track.phone': 'Phone (optional)',
    'track.phone.ph': '11-digit mobile number',
    'track.no': 'System code (order no. / sample no., or use phone)',
    'track.no.ph': 'e.g. FH179820873275 or KH20261229151911110',
    'track.btn': 'Track',
    'track.querying': 'Searching…',
    'track.errEmpty': 'Please enter an order number or phone number',
    'track.errPhone': 'Please enter a valid 11-digit mobile number',
    'track.empty': 'No orders found for this number. Please check the number used when submitting.',
    'track.emptyNo': 'No order matches this code. The full order no. works on its own; for a tail number, enter the ordering phone number as well.',
    'track.count': '{n} order(s)',
    'track.f.type': 'Type',
    'track.f.need': 'Sample',
    'track.f.qty': 'Quantity',
    'track.f.receiver': 'Recipient',
    'track.f.submit': 'Submitted',
    'track.f.carrier': 'Carrier',
    'track.f.waybill': 'Tracking no.',
    'track.f.place': 'Dispatched from',
    'track.f.shipTime': 'Shipped at',
    'track.st.pending': 'Submitted, pending',
    'track.st.ok': 'Preparing',
    'track.st.done': 'Shipped',
    'track.st.cancel': 'Cancelled',
    'track.tipPending': 'Order received — we will confirm samples and freight shortly.',
    'track.tipOk': 'Packed and waiting for pickup; carrier and tracking number appear here once shipped.',
    'track.tipCancel': 'This order was cancelled. Contact your account manager if you need help.',
    'track.netErr': 'Network error, please try again later',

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
    'prod.lede': 'Four series by format and application. Open a series to view representative products and specifications; full catalogue, spec sheets and batch reports are available via Contact & Samples.',
    'prod.close': 'Collapse',
    'prod.represent': 'Representative',
    'series.raw.name': 'Industrial Ingredients',
    'series.raw.en': 'INDUSTRIAL INGREDIENTS',
    'series.raw.desc': 'Bulk ingredients for factories and brands: ambient pulp and juice, yerba mate leaf and concentrate, acerola and other superfoods.',
    'series.powder.name': 'Finished Powders',
    'series.powder.en': 'FINISHED POWDERS',
    'series.powder.desc': 'Instant, freeze-dried and blended powders of açaí and acerola for powdered drinks, bakery, dairy and health food.',
    'series.pulp.name': 'Finished Pulps',
    'series.pulp.en': 'FINISHED PULPS',
    'series.pulp.desc': 'Frozen açaí pulp and HPP mixed-berry pulp for beverages, açaí bowls, yoghurt, dairy and bakery.',
    'series.ice.name': 'Frozen Desserts',
    'series.ice.en': 'FROZEN DESSERTS',
    'series.ice.desc': 'Bowl bases and ingredients for ice cream, sorbet and slush applications, with custom flavours and formats.',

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

    'contact.title': 'Contact & Samples',
    'contact.tag': 'CONTACT & SAMPLE',
    'contact.lead': 'Pricing · Samples · Custom Development',
    'contact.desc': 'Tell us your product direction and volume, and we will propose matching specifications, pricing and samples.',
    'contact.advice': 'Please talk to your sales manager first and request samples with their support.',
    'contact.advice.tel': 'Sales managers: Tang Haoran +86 158 0236 3030, Fu Xiaoyu +86 176 0050 7301',
    'contact.p1': 'First samples free',
    'contact.p2': 'Reply within 1 business day',
    'contact.p3': '-18°C cold chain · freight collect',
    'contact.cta': 'Open Contact & Sample Form',
    'contact.status': 'Track sample status →',
    'contact.note': 'Samples, enquiries and business cooperation are submitted through one form and go directly into our sales follow-up process.',
    'contact.k1': 'Company', 'contact.v1': 'COCOACAI (China) · Hainan Fuyang International Trading Co., Ltd.',
    'contact.k2': 'Markets', 'contact.v2': 'China · Southeast Asia · Japan & Korea · Europe & US',
    'contact.k3': 'Main Lines', 'contact.v3': 'Açaí · Yerba mate · Acerola · Superfood ingredients',
    'contact.k4': 'Services', 'contact.v4': 'Import trading · Cold-chain storage · OEM / ODM',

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
let PRODUCTS = [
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

/* ---------------- 产品系列（首页默认只展示系列，不展开全部产品） ---------------- */
let SERIES = [
  { id: 'raw', no: '01', colors: ['#2E5B32', '#17301A'] },
  { id: 'powder', no: '02', colors: ['#5A2A6B', '#2A0E33'] },
  { id: 'pulp', no: '03', colors: ['#4C1050', '#2A0726'] },
  { id: 'ice', no: '04', colors: ['#3E6E8C', '#1B3446'] }
];

// 按实际交付形态归档；未列出的其他超级食物统一归入工业端原料
const PRODUCT_SERIES = {
  '巴西莓浆 14%': 'pulp',
  '冷冻巴西莓浆 HPP': 'pulp',
  '巴西莓馥莓浆 HPP': 'pulp',
  '巴西莓汁（常温）': 'raw',
  '巴西莓浆（常温）': 'raw',
  '巴西莓碗基底': 'ice',
  '速溶巴西莓粉': 'powder',
  '巴西莓冻干粉': 'powder',
  '巴西莓花青冻干粉': 'powder',
  '巴西莓馥莓冻干粉': 'powder',
  '针叶樱桃冻干粉': 'powder'
};
PRODUCTS.forEach((p) => { p.series = PRODUCT_SERIES[p.name.zh] || 'raw'; });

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
let currentSeries = null;

const $ = (sel) => document.querySelector(sel);
const dict = () => I18N[currentLang];
const esc = (value) => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const localized = (obj) => String((obj && (obj[currentLang] || obj.zh || obj.en)) || '');
const safeColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;
const safeImage = (value) => {
  const src = String(value || '');
  return /^(?:\/?assets\/|\/api\/public\/product-image\/|https:\/\/)[^<>"']+$/i.test(src) ? src : '';
};

/* ---------------- 渲染产品 ---------------- */
function productCard(p) {
  const t = dict();
  const name = p.name || {};
  const colors = p.colors || [];
  const image = safeImage(p.img);
  const hasSpec = p.spec && (p.spec.zh || p.spec.en);
  const rows = [];
  if (hasSpec) {
    rows.push(`<div><dt>${esc(t['spec.spec'])}</dt><dd>${esc(localized(p.spec))}</dd></div>`);
    rows.push(`<div><dt>${esc(t['spec.ing'])}</dt><dd>${esc(localized(p.ing))}</dd></div>`);
    rows.push(`<div><dt>${esc(t['spec.store'])}</dt><dd>${esc(localized(p.store))}</dd></div>`);
    rows.push(`<div><dt>${esc(t['spec.look'])}</dt><dd>${esc(localized(p.look))}</dd></div>`);
    rows.push(`<div><dt>${esc(t['spec.flavor'])}</dt><dd>${esc(localized(p.flavor))}</dd></div>`);
  }

  const apps = p.apps && p.apps.length ? `<div class="p-apps">${p.apps.map(a => `<span>${esc(localized(a))}</span>`).join('')}</div>` : '';
  const temp = p.temp && (p.temp.zh || p.temp.en) ? `<span class="p-temp">${esc(localized(p.temp))}</span>` : '';
  const primaryName = localized(name);
  const secondaryName = currentLang === 'zh' ? (name.en || name.zh) : (name.zh || name.en);

  return `
    <article class="p-card">
      <div class="p-swatch${image ? ' has-photo' : ''}" style="--c1:${safeColor(colors[0], '#4C1050')};--c2:${safeColor(colors[1], '#2A0726')}">
        ${image ? `<img class="p-photo" src="${esc(image)}" alt="${esc(primaryName)}" loading="lazy">` : ''}
        <span class="p-cat">${esc(localized(p.label))}</span>
        ${temp}
      </div>
      <div class="p-body">
        <h3 class="p-name">${esc(primaryName)}</h3>
        <p class="p-name-en">${esc(secondaryName)}</p>
        ${hasSpec ? `<dl class="p-specs">${rows.join('')}</dl>` : `<p class="p-mini-note">${esc(t.quoteOnly)}</p>`}
        ${apps}
      </div>
    </article>`;
}

/* ---------------- 渲染产品系列 ---------------- */
function seriesProducts(id) {
  return PRODUCTS.filter(p => p.series === id);
}

function seriesText(series, key) {
  const t = dict();
  if (key === 'name' && series.name) return localized(series.name) || series.id;
  if (key === 'desc' && series.desc) return localized(series.desc);
  if (key === 'en' && series.eyebrow) return series.eyebrow;
  return t[`series.${series.id}.${key}`] || '';
}

function renderSeries() {
  const grid = $('#seriesGrid');
  const t = dict();
  const colors = ['#2E5B32', '#17301A'];
  grid.innerHTML = SERIES.map((s, index) => {
    const list = seriesProducts(s.id);
    const names = list.slice(0, 3).map(p => localized(p.name)).join(' · ');
    const palette = s.colors || colors;
    return `
      <button type="button" class="series-card${currentSeries === s.id ? ' is-active' : ''}" data-series="${esc(s.id)}" style="--c1:${safeColor(palette[0], colors[0])};--c2:${safeColor(palette[1], colors[1])}" aria-expanded="${currentSeries === s.id}">
        <span class="series-no">${esc(s.no || String(index + 1).padStart(2, '0'))}</span>
        <span class="series-en">${esc(seriesText(s, 'en'))}</span>
        <span class="series-name">${esc(seriesText(s, 'name'))}</span>
        <span class="series-desc">${esc(seriesText(s, 'desc'))}</span>
        <span class="series-represent"><em>${esc(t['prod.represent'])}</em>${esc(names)}</span>
        <span class="series-meta">
          <span class="series-count">${esc(t.count.replace('{n}', list.length))}</span>
          <span class="series-arrow" aria-hidden="true">→</span>
        </span>
      </button>`;
  }).join('');
}

function renderSeriesDetail(id) {
  const s = SERIES.find(x => x.id === id);
  if (!s) return;
  const list = seriesProducts(id);
  $('#seriesDetailTitle').textContent = `${seriesText(s, 'name')} · ${dict().count.replace('{n}', list.length)}`;
  const grid = $('#catalogGrid');
  grid.innerHTML = list.map(productCard).join('');
  $('#seriesDetail').classList.remove('hidden');
  grid.querySelectorAll('.p-card').forEach((el, i) => {
    el.classList.add('reveal');
    el.style.transitionDelay = Math.min(i * 30, 240) + 'ms';
  });
  observeReveal();
}

function openSeries(id, scroll) {
  currentSeries = id;
  renderSeries();
  renderSeriesDetail(id);
  if (scroll) {
    $('#seriesDetail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function closeSeries() {
  currentSeries = null;
  $('#seriesDetail').classList.add('hidden');
  renderSeries();
}

// 优先读取工作台维护的公开目录；接口未配置或暂不可用时，保留当前页面内置目录。
async function loadPublicCatalog() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch('/api/public/catalog', { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`catalog ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.series) || !Array.isArray(data.products)) throw new Error('invalid catalog');
    SERIES = data.series;
    PRODUCTS = data.products;
    if (currentSeries && !SERIES.some((s) => s.id === currentSeries)) {
      currentSeries = null;
      $('#seriesDetail').classList.add('hidden');
    }
    renderSeries();
    if (currentSeries) renderSeriesDetail(currentSeries);
  } catch (e) {
    console.info('公开产品目录暂不可用，已使用页面内置目录。');
  } finally {
    clearTimeout(timer);
  }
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
  // 无障碍标签（如查询输入框的 aria-label）跟随语言切换
  document.querySelectorAll('[data-i18n-aria]').forEach(el => {
    const k = el.dataset.i18nAria;
    if (t[k] !== undefined) el.setAttribute('aria-label', t[k]);
  });

  document.querySelectorAll('.lang-switch button').forEach(b => {
    b.classList.toggle('is-active', b.dataset.lang === lang);
  });

  renderSeries();
  if (currentSeries) renderSeriesDetail(currentSeries);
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

  /* 系列展开 / 收起 */
  $('#seriesGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.series-card');
    if (!btn) return;
    if (currentSeries === btn.dataset.series) closeSeries();
    else openSeries(btn.dataset.series, true);
  });
  $('#seriesClose').addEventListener('click', closeSeries);

  /* 页脚系列快捷入口 */
  document.querySelectorAll('[data-series-link]').forEach(a => {
    a.addEventListener('click', () => openSeries(a.dataset.seriesLink, false));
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

  /* 初始语言 */
  applyLang(currentLang);
  loadPublicCatalog();

  /* 给静态模块加出现动画 */
  ['#about .about-grid', '#business .biz-grid', '#supply .supply-grid',
   '#origin .origin-grid', '#services .svc-grid', '#services .app-strip', '#contact .contact-panel'].forEach(sel => {
    const el = document.querySelector(sel);
    if (el) el.classList.add('reveal');
  });
  document.querySelectorAll('.sec-head').forEach(el => el.classList.add('reveal'));
  observeReveal();
}

document.addEventListener('DOMContentLoaded', init);

/* ---------------- 弹窗：索样申请 / 样品进度查询（当前页弹出，不跳转） ---------------- */
const SAMPLE_PROFILE_KEY = 'cocoacai_customer_profile';
// 后端签发的消费者 Token（openid 只在 Token 内，页面不再自己存/传 openid）
const SAMPLE_TOKEN_KEY = 'cocoacai_consumer_token';
function sampleConsumerToken() {
  try { return localStorage.getItem(SAMPLE_TOKEN_KEY) || ''; } catch (ex) { return ''; }
}
// 「已完成」是发货申请单（发样历史）里的完成状态，对客户口径与「已发货」一致
const ORDER_STATE_CLASS = { '待处理': 'st-pending', '已确认': 'st-ok', '已发货': 'st-done', '已完成': 'st-done', '已取消': 'st-cancel' };
const ORDER_STATE_KEY = { '待处理': 'pending', '已确认': 'ok', '已发货': 'done', '已完成': 'done', '已取消': 'cancel' };
let sampleCaptchaId = '';
// 幂等键：同一次提交的重试沿用同一个 id（网络失败重试不会重复建单），提交成功后重置
let sampleReqId = '';
function sampleRequestId() {
  if (!sampleReqId) sampleReqId = 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  return sampleReqId;
}
function resetSampleRequestId() { sampleReqId = ''; }

function tOf(key, fallback) {
  const dict = I18N[currentLang] || I18N.zh;
  if (dict[key] !== undefined) return dict[key];
  return fallback === undefined ? key : fallback;
}
const $id = (id) => document.getElementById(id);
function escapeHtml(s) {
  return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function shortTime(v) { return v ? String(v).slice(0, 16).replace('T', ' ') : ''; }

function loadSampleCaptcha() {
  const box = $id('s-capimg');
  if (!box) return;
  box.textContent = '…';
  fetch('/api/public/captcha')
    .then((r) => r.json())
    .then((d) => {
      sampleCaptchaId = d.id || '';
      box.innerHTML = d.svg || '';
    })
    .catch(() => { box.textContent = '点击重试'; });
}

const SAMPLE_PROFILE_MAP = [
  ['s-manager', 'sales-manager'], ['s-purpose', 'purpose'], ['s-company', 'company'],
  ['s-receiver', 'receiver'], ['s-phone', 'phone'], ['s-address', 'address'],
];
function fillSampleProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(SAMPLE_PROFILE_KEY) || 'null'); } catch (e) { p = null; }
  if (!p) return;
  SAMPLE_PROFILE_MAP.forEach(([id, key]) => {
    const input = $id(id);
    if (input && p[key] && !input.value) input.value = p[key];
  });
}
function saveSampleProfile() {
  const p = {};
  SAMPLE_PROFILE_MAP.forEach(([id, key]) => {
    const input = $id(id);
    if (input) p[key] = input.value.trim();
  });
  try { localStorage.setItem(SAMPLE_PROFILE_KEY, JSON.stringify(p)); } catch (e) { /* 隐私模式忽略 */ }
}

function openModal(id) {
  const mask = $id(id);
  if (!mask) return;
  mask.classList.remove('hidden');
  document.body.classList.add('modal-open');
  if (id === 'm-sample') {
    $id('sample-form').classList.remove('hidden');
    $id('sample-done').classList.add('hidden');
    $id('sample-err').textContent = '';
    fillSampleProfile();
    loadSampleCaptcha();
  }
  const focusable = mask.querySelector('input:not([type="hidden"]), textarea');
  if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 60);
}
function closeModal(mask) {
  if (!mask) return;
  mask.classList.add('hidden');
  if (!document.querySelector('.modal-mask:not(.hidden)')) document.body.classList.remove('modal-open');
}
function openTrack(phone, orderNo) {
  openModal('m-track');
  const input = $id('t-phone');
  const val = String(phone || '').replace(/\D/g, '').slice(0, 11);
  if (val) input.value = val;
  const noInput = $id('t-no');
  const no = String(orderNo || '').trim();
  if (no) noInput.value = no;
  if (input.value || noInput.value) submitTrack();
}

async function submitSample(e) {
  e.preventDefault();
  const err = $id('sample-err');
  const btn = $id('sample-btn');
  err.textContent = '';
  const note = $id('s-note').value.trim();
  if (!note) { err.textContent = tOf('sample.errNote'); return; }
  const required = ['s-purpose', 's-company', 's-receiver', 's-phone', 's-address', 's-captcha'];
  if (required.some((id) => !$id(id).value.trim())) { err.textContent = tOf('sample.errRequired'); return; }

  const body = {
    '订单类型': '样品',
    '样品说明': note,
    '服务销售经理': $id('s-manager').value.trim(),
    '用途': $id('s-purpose').value.trim(),
    '品牌公司': $id('s-company').value.trim(),
    '收货人': $id('s-receiver').value.trim(),
    '联系电话': $id('s-phone').value.trim(),
    '收货地址': $id('s-address').value.trim(),
    request_id: sampleRequestId(),
    captcha_id: sampleCaptchaId,
    captcha_code: $id('s-captcha').value.trim(),
  };

  btn.disabled = true;
  btn.textContent = tOf('sample.submitting');
  try {
    const token = sampleConsumerToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = await fetch('/api/public/order', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || tOf('sample.errFail'));
    resetSampleRequestId();
    $id('sample-no').textContent = d['订单号'] || '';
    saveSampleProfile();
    $id('sample-form').classList.add('hidden');
    $id('sample-done').classList.remove('hidden');
  } catch (ex) {
    err.textContent = ex.message || tOf('sample.netErr');
    $id('s-captcha').value = '';
    loadSampleCaptcha();
  } finally {
    btn.disabled = false;
    btn.textContent = tOf('sample.submit');
  }
}

function trackRow(labelKey, value) {
  if (!value) return '';
  return `<div class="m-row"><span class="m-label">${tOf(labelKey)}</span><span class="m-value">${escapeHtml(value)}</span></div>`;
}
function trackCard(d) {
  const state = d['状态'] || '';
  const cls = ORDER_STATE_CLASS[state] || 'st-pending';
  const stKey = ORDER_STATE_KEY[state];
  const need = d['产品名称'] || d['样品说明'] || '';
  const qty = d['数量'] ? `${d['数量']}${d['单位'] || ''}` : '';
  let html = '<div class="m-card">';
  html += `<div class="m-head"><strong>${escapeHtml(d['订单号'] || '')}</strong><span class="m-badge ${cls}">${escapeHtml(stKey ? tOf('track.st.' + stKey) : state)}</span></div>`;
  html += trackRow('track.f.type', d['订单类型']);
  html += trackRow('track.f.need', need);
  html += trackRow('track.f.qty', qty);
  html += trackRow('track.f.receiver', d['收货人']);
  html += trackRow('track.f.submit', shortTime(d['提交时间']));
  if (d['运单号'] || d['承运公司']) {
    html += '<div class="m-sep"></div>';
    html += trackRow('track.f.carrier', d['承运公司']);
    html += trackRow('track.f.waybill', d['运单号']);
    html += trackRow('track.f.place', d['发出地点']);
    html += trackRow('track.f.shipTime', shortTime(d['发货时间']));
  } else if (state === '已确认') {
    html += `<p class="m-tip-sm">${tOf('track.tipOk')}</p>`;
  } else if (state === '待处理') {
    html += `<p class="m-tip-sm">${tOf('track.tipPending')}</p>`;
  } else if (state === '已取消') {
    html += `<p class="m-tip-sm">${tOf('track.tipCancel')}</p>`;
  }
  return `${html}</div>`;
}

async function submitTrack(e) {
  if (e) e.preventDefault();
  const err = $id('track-err');
  const box = $id('track-result');
  const btn = $id('track-btn');
  const phone = $id('t-phone').value.trim();
  const orderNo = $id('t-no').value.trim();
  err.textContent = '';
  if (!phone && !orderNo) { err.textContent = tOf('track.errEmpty'); return; }
  if (phone && !/^1[3-9]\d{9}$/.test(phone)) { err.textContent = tOf('track.errPhone'); return; }

  const origin = tOf('track.btn');
  btn.disabled = true;
  btn.textContent = tOf('track.querying');
  try {
    const qs = [];
    if (phone) qs.push('phone=' + encodeURIComponent(phone));
    if (orderNo) qs.push('no=' + encodeURIComponent(orderNo));
    const r = await fetch('/api/public/my-orders?' + qs.join('&'));
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || tOf('track.netErr'));
    const list = d.orders || [];
    box.classList.remove('hidden');
    if (!list.length) {
      box.innerHTML = `<p class="m-tip-sm">${orderNo ? tOf('track.emptyNo') : tOf('track.empty')}</p>`;
      return;
    }
    box.innerHTML = `<p class="m-count">${tOf('track.count').replace('{n}', String(list.length))}</p>` + list.map(trackCard).join('');
  } catch (ex) {
    err.textContent = ex.message || tOf('track.netErr');
  } finally {
    btn.disabled = false;
    btn.textContent = origin;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const sampleForm = $id('sample-form');
  if (sampleForm) sampleForm.addEventListener('submit', submitSample);
  const trackForm = $id('track-form');
  if (trackForm) trackForm.addEventListener('submit', submitTrack);

  const cap = $id('s-capimg');
  if (cap) cap.addEventListener('click', loadSampleCaptcha);
  [['s-phone', 11], ['s-captcha', 4], ['t-phone', 11]].forEach(([id, len]) => {
    const input = $id(id);
    if (input) input.addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, len); });
  });

  const toTrack = $id('sample-to-track');
  if (toTrack) toTrack.addEventListener('click', () => {
    closeModal($id('m-sample'));
    openTrack($id('s-phone').value);
  });

  // 首屏查询框：原本跳转查询页，现在改为弹窗内查询
  const heroForm = document.querySelector('.hero-lookup');
  if (heroForm) heroForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = heroForm.querySelector('input[name="q"]') || heroForm.querySelector('input');
    const raw = String((input && input.value) || '').trim();
    if (!raw) return;
    const digits = raw.replace(/\D/g, '');
    // 纯手机号就走手机号，其余当作订单号
    if (/^1[3-9]\d{9}$/.test(digits) && digits === raw) openTrack(digits, '');
    else openTrack('', raw);
  });

  // 所有 [data-open] 入口（联系索样单 / 查询样品进度）改为当前页弹窗
  document.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-open]');
    if (opener) {
      e.preventDefault();
      openModal(opener.dataset.open);
      return;
    }
    const closer = e.target.closest('[data-close]');
    if (closer) {
      e.preventDefault();
      closeModal(closer.closest('.modal-mask'));
      return;
    }
    if (e.target.classList && e.target.classList.contains('modal-mask')) closeModal(e.target);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.modal-mask:not(.hidden)').forEach((mask) => closeModal(mask));
  });

  // 商城资源预热：进入滑入层前先把商城文档与静态资源取到缓存，减少首次打开等待
  let shopWarmed = false;
  const warmShop = () => {
    if (shopWarmed) return;
    shopWarmed = true;
    ['/shop', '/shop/shop.css', '/shop/shop.js'].forEach((href) => {
      if (document.head.querySelector(`link[data-warm="${href}"]`)) return;
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = href;
      link.setAttribute('data-warm', href);
      document.head.appendChild(link);
    });
  };

  // 商城入口平滑进入：提前取商城文档与静态资源，配合跨文档 View Transition 淡入淡出
  document.querySelectorAll('a[href^="/shop"]').forEach((a) => {
    a.addEventListener('pointerenter', warmShop, { passive: true });
    a.addEventListener('touchstart', warmShop, { passive: true });
    a.addEventListener('focus', warmShop);
  });
  if ('requestIdleCallback' in window) requestIdleCallback(warmShop, { timeout: 3000 });
  else setTimeout(warmShop, 2500);

  // 内核不支持跨文档 View Transition 时，用品牌遮罩淡出再跳转，避免整页硬切白屏；
  // 支持的内核走原生过渡，不加遮罩以免动画叠加
  const vtSupported = typeof document.startViewTransition === 'function'
    && !!window.CSS && CSS.supports('selector(::view-transition-old(root))');
  if (!vtSupported) {
    document.querySelectorAll('a[href^="/shop"]').forEach((a) => {
      a.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const href = a.getAttribute('href');
        if (!href) return;
        e.preventDefault();
        const veil = document.createElement('div');
        veil.className = 'shop-veil';
        veil.innerHTML = '<div class="shop-veil-inner"><span class="shop-veil-mark">COCOACAI</span>'
          + '<span class="shop-veil-name">氧芙商城</span>'
          + '<span class="shop-veil-tip">正在进入…</span></div>';
        document.body.appendChild(veil);
        requestAnimationFrame(() => veil.classList.add('on'));
        setTimeout(() => { location.href = href; }, 280);
      });
    });
  }
});
