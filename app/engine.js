/* AI 快诊 · 诊断引擎（浏览器与 Node 共用，无依赖）
 * 负责：10 个问题、规则抽取、跳问、就绪度、智能体匹配、工期与价格、红线自检、报告 HTML。
 * 大模型只做“理解回答”和“润色措辞”，分数、价格、结构都由这里的规则决定。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KZ = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = '1.0.0';

  /* ================= 价格常数与来源 ================= */
  var R = {devMonth: 23806, opsMonth: 19167, days: 21.75, tokIn: [1, 2], tokOut: [4, 8], server: [673, 4188], team: 2};
  R.devDay = Math.round(R.devMonth / R.days);   // 1095 元/人天
  R.opsDay = Math.round(R.opsMonth / R.days);   // 881 元/人天
  var SRC = {
    csbmk: ['《2025 年中国软件行业基准数据》CSBMK-202510', 'http://www.csbmk.com/uploads/soft/251031/%E3%80%8A2025%E5%B9%B4%E4%B8%AD%E5%9B%BD%E8%BD%AF%E4%BB%B6%E8%A1%8C%E4%B8%9A%E5%9F%BA%E5%87%86%E6%95%B0%E6%8D%AE%E3%80%8B.pdf'],
    gbt: ['GB/T 36964-2018《软件工程 软件开发成本度量规范》', 'https://codeofchina.com/standard/GBT36964-2018.html'],
    ds: ['DeepSeek API 官方价格页', 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing'],
    ecs: ['阿里云开发者社区 2026 年 4 核 8G 价格整理', 'https://developer.aliyun.com/article/1793424'],
    mkt: ['搜狐：AI 智能体定制一般多少钱？中小企业报价全解析', 'https://www.sohu.com/a/1108209679_122661285']
  };

  /* ================= 十个问题 ================= */
  var QS = [
    {k: '公司概况', self: '您好，我是 AI 快诊。先简单介绍一下公司：做什么业务？大概多少人，或多少家门店？', phone: '先请您简单介绍一下公司：做什么业务？大概多少人、多少家门店或项目？', hint: '只要行业和规模，营收不用问。', feeds: '画像', ph: '例如：我们做社区早点，8 家门店，七十来个人', chips: []},
    {k: '业务流程', self: '客户主要从哪来？一单生意从接单到交付，大致怎么走？', phone: '客户主要从哪来？一单生意从接单到交付，大概怎么走？', hint: '听出主要渠道和交付环节，后面判断智能体接在哪一步。', feeds: '画像 · 落地位置', ph: '例如：堂食为主，外卖三成；客户微信发清单，我们报价、送货', chips: []},
    {k: '最头疼的事', self: '现在最费人、最容易出错、或者最依赖老员工的 2–3 件事是什么？', phone: '现在最费人、最容易出错，或者最依赖老员工的两三件事是什么？', hint: '让对方讲具体场景，可以追问“举个最近的例子”。不要替对方总结。', feeds: '智能体候选', ph: '说两三件具体的事，用分号隔开，例如：差评回得慢；备料靠经验；新人培训靠老员工带', chips: []},
    {k: '量有多大', self: '这些事大概有多大量？比如每天多少单、每周多少条消息，现在几个人在做？', phone: '这几件事大概有多大量？每天多少单、多少条消息？现在几个人在做？', hint: '只记对方说的数，不替对方估。这些数用来算调用费和排优先级，不用来承诺效果。', feeds: '运行费 · 优先级', ph: '例如：外卖一天 600 单，差评一周 80 条，3 个人在做', chips: []},
    {k: '系统工具', self: '日常用哪些系统和工具？比如收银、进销存、企业微信、Excel、平台后台……能不能导出数据？', phone: '平时用哪些系统和工具？比如收银、进销存、企业微信、Excel？能导出数据吗？', hint: '问清“能不能导出”，决定首版是手动导入还是接口。', feeds: '对接方式', ph: '例如：收银系统能导出 Excel；门店用微信群；没有企业微信', chips: []},
    {k: '资料数据', self: '有哪些现成的资料或数据？比如价目表、制度 SOP、历史单据，是电子版吗？', phone: '手上有哪些现成的资料？价目表、制度 SOP、历史单据，是电子版吗？', hint: '纸质资料要拍照转文字，会计入人天。', feeds: '数据准备 · 人天', ph: '例如：近半年销量表、价目表、12 份纸质 SOP', chips: []},
    {k: 'AI 现状', self: '公司里现在有人用 AI 吗？对用 AI 有没有规定？', phone: '公司里现在有人用 AI 吗？有没有相关规定？', hint: '有人用个人账号处理客户信息，要写进风险。', feeds: '现状阶段 · 风险', ph: '例如：运营用豆包写过文案，公司没规定', chips: ['没人用过', '有人自己在用，公司没规定', '公司有统一的 AI 工具和使用规定']},
    {k: '谁来牵头', self: '如果要做，谁来牵头？有没有懂技术、能维护的人？', phone: '如果要做，谁来牵头？有没有懂技术、能维护的人？', hint: '决定运维人天和交接方式。', feeds: '运维 · 交接', ph: '例如：运营主管牵头，没有 IT', chips: ['老板亲自牵头，没有技术人员', '有懂 Excel 的同事可以牵头', '有专门的 IT 人员']},
    {k: '预算节奏', self: '第一期大概能投入多少？希望多久先用上第一个？', phone: '第一期大概能投入多少？希望多久先用上第一个？', hint: '预算不够就分期，人工把关不能砍。', feeds: '分期建议', ph: '例如：3 到 5 万，一个月内先用上一个', chips: ['1 万以内', '1–3 万', '3–5 万', '5–10 万', '10 万以上', '还没想好']},
    {k: '顾虑红线', self: '最后一个问题：最担心什么？有没有绝对不能碰的数据或环节？', phone: '最后一个问题：您最担心什么？有没有绝对不能碰的数据或环节？', hint: '把对方的原话写进每个智能体的“人工把关”。', feeds: '把关 · 风险', ph: '例如：客户信息不能外泄；回复里不能乱承诺赔偿', chips: ['客户信息不能外泄', '不能自动对外发消息', '价格和合同必须人工确认', '没有特别的']}
  ];

  /* ================= 小工具 ================= */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  function uniq(a) { var o = [], seen = {}; (a || []).forEach(function (x) { var k = typeof x === 'string' ? x : JSON.stringify(x); if (x != null && x !== '' && !seen[k]) { seen[k] = 1; o.push(x); } }); return o; }
  function clip(s, n) { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function trimP(s) { return String(s || '').replace(/^[\s，,、。；;：:]+|[\s，,、。；;：:]+$/g, ''); }
  function fill(tpl, ctx) { return String(tpl).replace(/\{(\w+)\}/g, function (m, k) { return ctx[k] != null ? ctx[k] : ''; }); }
  function mmss(s) { s = Math.max(0, Math.round(s || 0)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  function fmtN(n) { return Math.round(n).toLocaleString('en-US'); }
  function wl(x) { return (Math.floor(x / 1000) / 10).toFixed(1); }
  function wh(x) { return (Math.ceil(x / 1000) / 10).toFixed(1); }
  function wan(r) { return wl(r[0]) + '–' + wh(r[1]) + ' 万元'; }
  function wk(w) { return w[0] === w[1] ? w[0] + ' 周' : w[0] + '–' + w[1] + ' 周'; }
  function stars(v) { v = Math.max(0, Math.min(5, v | 0)); return '●●●●●'.slice(0, v) + '○○○○○'.slice(0, 5 - v); }

  /* ---- 中文数字 → 阿拉伯数字（只用于抽取，不用于展示） ---- */
  var CN_D = {'零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9};
  function cnNum(s) {
    var total = 0, sec = 0, num = 0, last = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch in CN_D) { num = CN_D[ch]; continue; }
      var u = ch === '十' ? 10 : ch === '百' ? 100 : ch === '千' ? 1000 : ch === '万' ? 10000 : 0;
      if (!u) continue;
      if (u === 10000) { total += (sec + num) * 10000; sec = 0; num = 0; last = 10000; }
      else { sec += (num || (u === 10 ? 1 : 0)) * u; num = 0; last = u; }
    }
    if (num && last >= 100) num = num * last / 10;   // 一万五、两千五、三百二
    return total + sec + num;
  }
  var UNIT_CH = '个人家条单次户件份笔张位行万千百元块天周月年岁层栋间台辆车批篇种款桌';
  function normNum(text) {
    var t = String(text || '').replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    t = t.replace(/([一二两三四五六七八九])([二两三四五六七八九])十/g, function (m, a, b) { return (CN_D[a] * 10) + '-' + (CN_D[b] * 10); });
    t = t.replace(new RegExp('([一二两三四五六七八九])([二两三四五六七八九])(?=[百千万' + UNIT_CH + '])', 'g'), function (m, a, b) { return CN_D[a] + '-' + CN_D[b]; });
    t = t.replace(/([一二两三四五六七八九十]+)(?=\s*(?:到|至|~|～|—)\s*[\d一二两三四五六七八九十])/g, function (m) { return String(cnNum(m)); });
    t = t.replace(new RegExp('[零〇一二两三四五六七八九十百千万]+(?=(?:来|多|余|几|左右)?[' + UNIT_CH + '])|[零〇一二两三四五六七八九]*[十百千][零〇一二两三四五六七八九十百千]*', 'g'), function (m) { var n = cnNum(m); return n ? String(n) : m; });
    return t;
  }

  /* ================= 词典 ================= */
  var IND = [
    ['餐饮', /餐饮|饭店|餐厅|早点|早餐|热干面|小吃|奶茶|咖啡|火锅|面馆|食堂|外卖|烘焙|快餐|酒楼|烧烤|茶饮|面包/],
    ['物业', /物业|小区|业主|楼盘|写字楼管理/],
    ['批发贸易', /批发|贸易|经销|代理商|五金|建材|进出口|供应链|商贸|分销/],
    ['零售', /零售|超市|便利店|服装店|母婴|专卖店|网店|电商|淘宝店|门市/],
    ['制造', /制造|工厂|生产|车间|加工|产线|机械|零部件|模具|注塑|厂/],
    ['专业服务', /律所|律师|会计|财税|代账|咨询公司|设计公司|广告|装修公司|事务所|人力资源|猎头/],
    ['教育培训', /培训|教育|学校|幼儿园|托管|辅导|课程|早教|琴行|舞蹈|学员|学生/],
    ['医疗健康', /诊所|医院|口腔|牙科|体检|康复|药房|药店|养老|护理|中医|门诊/],
    ['物流', /物流|快递|货运|仓储|配送|运输|车队/],
    ['酒店民宿', /酒店|民宿|宾馆|客栈|公寓/],
    ['汽车服务', /汽修|4s|汽车|洗车|车行|维修厂|保养|轮胎/i],
    ['家政服务', /家政|保洁|月嫂|育儿嫂|搬家|维修师傅上门|开锁/],
    ['美业', /美容|美发|美甲|理发|养生馆|足浴|spa|医美/i],
    ['互联网软件', /软件|互联网|app|系统开发|it公司|saas/i],
    ['社区服务', /社区|居委会|街道|志愿者|社工/]
  ];
  var SYS = [
    ['企业微信', /企业微信|企微/], ['钉钉', /钉钉/], ['飞书', /飞书/],
    ['微信群', /微信群|业主群|客户群|门店群|工作群|群里/], ['个人微信', /个人微信|私人微信|自己的微信/], ['微信', /(?<!企业)微信(?!群)/],
    ['Excel', /excel|表格|电子表/i], ['WPS', /wps/i], ['在线文档', /腾讯文档|石墨|金山文档|在线表格|多维表格/],
    ['收银系统', /收银/], ['进销存', /进销存|管家婆|秦丝/], ['ERP', /\berp\b|erp系统|金蝶|用友/i], ['CRM', /\bcrm\b|客户管理系统/i],
    ['OA', /\boa\b|办公系统/i], ['财务软件', /财务软件|记账软件/], ['收费系统', /收费系统|物业系统|缴费系统/], ['MES', /\bmes\b|生产管理系统/i],
    ['业务软件', /(?<!收费|物业|缴费|生产|办公)(管理软件|管理系统|业务系统|排课系统|预约系统|管理平台|门店系统)/],
    ['美团', /美团/], ['饿了么', /饿了么/], ['抖音', /抖音/], ['大众点评', /大众点评/], ['小红书', /小红书/], ['快手', /快手/],
    ['淘宝', /淘宝|天猫/], ['京东', /京东/], ['拼多多', /拼多多/], ['有赞', /有赞/], ['携程', /携程|飞猪/], ['小程序', /小程序/], ['公众号', /公众号/], ['官网', /官网|网站/], ['电话', /电话|座机/]
  ];
  var IM_SET = ['企业微信', '钉钉', '飞书'];
  var PLATFORM_SET = ['美团', '饿了么', '抖音', '大众点评', '小红书', '快手', '淘宝', '京东', '拼多多', '有赞', '携程'];
  var BIZ_SET = ['收银系统', '进销存', 'ERP', 'CRM', '收费系统', '财务软件', 'MES', 'OA', '业务软件'];
  var INTERNAL_SET = IM_SET.concat(['微信群', '个人微信', '微信', 'Excel', 'WPS', '在线文档']).concat(BIZ_SET);
  var DATA = [
    ['价目表', /价目表|价格表|报价表|价格清单/], ['历史报价单', /历史报价|报价单/], ['产品目录', /产品目录|产品手册|说明书|样册/],
    ['销量数据', /销量|销售数据|营业额|流水|日销/], ['库存表', /库存/], ['订单记录', /订单记录|历史订单|订单数据/],
    ['SOP', /sop|操作手册|作业指导|流程文件|标准流程/i], ['制度手册', /手册|制度|管理规定|装修规定|规范|管理办法/], ['培训资料', /培训资料|课件|题库|教材/],
    ['工单台账', /台账|工单记录|维修记录|报修记录/], ['合同', /合同|协议/], ['客户资料', /客户资料|客户名单|客户信息|会员/],
    ['聊天记录', /聊天记录/], ['评价截图', /差评.*截图|评价.*截图|截图/], ['排班表', /排班/], ['技能表', /技能表/], ['财务数据', /账本|账目|财务数据|发票/],
    ['收费标准', /收费标准/], ['菜单价目', /菜单/], ['图纸', /图纸|cad/i],
    ['课程资料', /课程介绍|课程资料|课程表|教案|课件/], ['常见问题', /常见问题|faq|问答文档/i], ['案例库', /案例|判例/], ['模板库', /模板/]
  ];
  var CUE_PAIN = /慢|乱|漏|错|麻烦|头疼|费人|费时|累|难|靠|重复|接不过来|跟不上|不及时|不统一|容易|总是|经常|没人|缺|浪费|断货|积压|投诉|差评|手抄|到处问/;

  /* ================= 会话与槽位 ================= */
  function emptySlots() {
    return {name: '', ind: '', industry: '', detail: '', staff: null, units: null, unitWord: '', households: null, sku: null,
      flow: '', channels: [], pains: [], volumes: [], systems: [], exportable: false, paper: false, data: [],
      ai: {level: 'unknown', tools: [], policy: 'unknown'}, lead: '', leadName: '', tech: 'unknown', bossLead: false,
      budget: null, budgetText: '', timeline: '', weeks: null, redlines: []};
  }
  function newSession(o) {
    o = o || {};
    var s = {v: VERSION, id: o.id || ('KZ' + Date.now().toString(36).toUpperCase()), name: o.name || '', contact: o.contact || '', mode: o.mode || 'self',
      createdAt: o.now || Date.now(), startedAt: null, endedAt: null, turns: [], skipped: [], slots: emptySlots(), sim: !!o.sim, llm: []};
    if (s.name) s.slots.name = s.name;
    return s;
  }
  function turnOf(s, i) { for (var k = 0; k < s.turns.length; k++) if (s.turns[k].q === i) return s.turns[k]; return null; }
  function isSkipped(s, i) { return s.skipped.some(function (x) { return x.q === i; }); }
  function nextQ(s) { for (var i = 0; i < QS.length; i++) if (!turnOf(s, i) && !isSkipped(s, i)) return i; return -1; }
  function asked(s) { return s.turns.length; }

  /* ---- 解析各类信息 ---- */
  function pickIndustry(t) {
    var best = null, bestN = 0;
    IND.forEach(function (d) { var m = t.match(new RegExp(d[1].source, 'g' + (d[1].flags || ''))); var n = m ? m.length : 0; if (n > bestN) { best = d[0]; bestN = n; } });
    return best;
  }
  function parseSystems(t) { var o = []; SYS.forEach(function (d) { if (d[1].test(t)) o.push(d[0]); }); return tidySystems(o); }
  function tidySystems(o) {
    if (o.indexOf('企业微信') >= 0 || o.indexOf('个人微信') >= 0) o = o.filter(function (x) { return x !== '微信'; });
    var rank = function (x) { return BIZ_SET.indexOf(x) >= 0 ? 0 : IM_SET.indexOf(x) >= 0 ? 1 : INTERNAL_SET.indexOf(x) >= 0 ? 2 : PLATFORM_SET.indexOf(x) >= 0 ? 3 : 4; };
    return uniq(o).sort(function (a, b) { return rank(a) - rank(b); });
  }
  function parseData(t) { var o = []; DATA.forEach(function (d) { if (d[1].test(t)) o.push(d[0]); }); return o; }
  function splitPains(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    t = t.replace(/^[^：:]{0,16}(?:头疼|麻烦|问题|痛点|难题|难处)[^：:]{0,10}[：:]/, '');
    var parts = t.split(/[；;。！!？?\n]|(?:还有就是|还有|另外|其次|再就是|第[一二三四五]|[一二三四五]是|[①②③④⑤]|(?:^|\s)\d[、.．)）])/).map(trimP).filter(function (x) { return x.length >= 4; });
    if (parts.length <= 1) {
      var c = t.split(/[，,、]/).map(trimP).filter(function (x) { return x.length >= 3 && CUE_PAIN.test(x); });
      if (c.length >= 2) parts = c;
    }
    return parts.slice(0, 4).map(function (p) { return {text: clip(p, 64), short: clip(p.split(/[，,]/)[0], 20)}; });
  }
  var VOL_UNIT = '单|条|个|人|次|户|件|行|份|笔|张|通|位|家|批|台|辆|车|篇|桌|种|款';
  function parseVolumes(text) {
    var out = [], SPLIT = /[，,。；;！!？?\n]/, orig = String(text || '').split(SPLIT);
    normNum(text).split(SPLIT).forEach(function (c, i) {
      if (guardSentence(orig[i] || c)) return;   // “每天能省 5 个人”是期望，不是业务量
      var re = new RegExp('(\\d+(?:\\.\\d+)?)(?:\\s*(?:-|到|至|~|～)\\s*(\\d+(?:\\.\\d+)?))?\\s*(?:来|多|余|左右|上下)?\\s*(' + VOL_UNIT + ')', 'g'), m;
      while ((m = re.exec(c))) {
        var n = parseFloat(m[2] || m[1]);
        if (!(n >= 2)) continue;
        var per = /天|日/.test(c) ? 'day' : (/周|星期|礼拜/.test(c) ? 'week' : (/月/.test(c) ? 'month' : (/年/.test(c) ? 'year' : '')));
        out.push({n: n, unit: m[3], per: per, ctx: clip(trimP(orig[i] || c), 30)});
      }
    });
    return out;
  }
  function monthly(v) { return v.per === 'day' ? v.n * 30 : v.per === 'week' ? v.n * 4.3 : v.per === 'month' ? v.n : v.per === 'year' ? v.n / 12 : null; }
  function parseBudget(text) {
    var t = normNum(text).replace(/\s+/g, ''), m;
    if (/没想好|不确定|看情况|不知道|没预算|还没定/.test(t) && !/\d/.test(t)) return null;
    if ((m = t.match(/(\d+(?:\.\d+)?)万?(?:到|至|-|–|—|~|～)(\d+(?:\.\d+)?)万/))) return {lo: parseFloat(m[1]) * 1e4, hi: parseFloat(m[2]) * 1e4};
    if ((m = t.match(/(\d+(?:\.\d+)?)(?:来|几)万/))) return {lo: parseFloat(m[1]) * 1e4, hi: parseFloat(m[1]) * 1.5e4, label: parseFloat(m[1]) + ' 多万'};
    if ((m = t.match(/(?:不超过|最多|顶多)(\d+(?:\.\d+)?)万/))) return {lo: 0, hi: parseFloat(m[1]) * 1e4};
    if ((m = t.match(/(\d+(?:\.\d+)?)万(以内|以下|之内|左右|上下|出头)?/))) {
      var v = parseFloat(m[1]) * 1e4, u = m[2];
      if (u === '以内' || u === '以下' || u === '之内') return {lo: 0, hi: v};
      if (u) return {lo: v * 0.8, hi: v * 1.2, label: '约 ' + parseFloat(m[1]) + ' 万'};
      return {lo: v, hi: v};
    }
    if ((m = t.match(/(\d{3,})(?:元|块)/))) return {lo: parseFloat(m[1]), hi: parseFloat(m[1])};
    return null;
  }
  function parseTimeline(text) {
    var t = normNum(text), m = t.match(/(\d+(?:\.\d+)?|半)\s*个?\s*(月|周|星期|礼拜|天)\s*(内|以内|之内|左右)?/);
    var weeks = null, txt = '';
    if (m) { var n = m[1] === '半' ? 0.5 : parseFloat(m[1]); weeks = Math.max(1, Math.round(m[2] === '月' ? n * 4.3 : (m[2] === '天' ? n / 7 : n))); txt = m[0].replace(/\s+/g, ''); }
    var m2 = String(text).match(/过年前|春节前|年前|年底前|下个月|月底前|尽快|越快越好|不急/);
    if (m2) txt = txt ? txt + '，' + m2[0] : m2[0];
    return {weeks: weeks, text: txt};
  }
  function parseAI(t) {
    var tools = uniq((t.match(/豆包|kimi|deepseek|chatgpt|gpt|通义|千问|文心|元宝|智谱|copilot|讯飞|星火|即梦|可灵|秘塔|claude|gemini/gi) || []).map(function (x) { var l = x.toLowerCase(); return l === 'kimi' ? 'Kimi' : l === 'deepseek' ? 'DeepSeek' : l === 'chatgpt' || l === 'gpt' ? 'ChatGPT' : x; }));
    var level = 'unknown';
    if (/没(有)?人用|没用过|不用|没接触|还没用|从来没|没人在用/.test(t)) level = 'none';
    if (tools.length || /(有人|员工|同事|老板|我|自己|个人|运营|客服|销售|老师)[^，。；]{0,6}(在用|用过|试过|用ai|用 ai|用它)/i.test(t)) level = 'personal';
    if (/(公司|统一)[^，。；]{0,6}(买了|采购|开通|部署|上了|引入|提供)|企业版|统一的?[^，。；]{0,4}(ai|工具)/i.test(t)) level = 'company';
    var policy = /没(有)?(什么|啥)?(规定|制度|要求|规范)|没规定|没管|不管/.test(t) ? 'none' : (/规定|制度|规范|不允许|禁止/.test(t) ? 'some' : 'unknown');
    return {level: level, tools: tools, policy: policy};
  }
  function parseLead(t, loose) {
    var clauses = String(t).split(/[，,。；;！!\n]/), lead = '', name = '';
    var cue = loose ? /牵头|负责|主抓|管|对接|来做|来抓/ : /牵头|负责|主抓|来管|管信息化|对接|来做|来抓/;
    for (var i = 0; i < clauses.length; i++) {
      var c = trimP(clauses[i]);
      if (cue.test(c)) {
        lead = c.replace(/^(我们|我司|公司)?(这个项目|本项目|项目|这件事)?(打算|准备|计划)?(由|是|让)/, '');
        var m = lead.match(/^(.{1,10}?)(?:可以|能|来|会|也|亲自)?(?:牵头|负责|主抓|来管|(?<![主经总监保])管|对接|来做|来抓)/); if (m) name = trimP(m[1]);
        break;
      }
    }
    var negIT = /没有?[^，。；]{0,6}(it|技术|程序员|开发)|不懂技术/i.test(t);
    var posIT = /(?<!没)(有|配了|招了|请了)[^，。；]{0,6}(it|技术|程序员|开发|信息部)/i.test(t);
    var some = /会\s*excel|懂\s*excel|懂点|会点|会用表格|公式|会写代码|懂电脑|会编程/i.test(t);
    var tech = posIT ? 'it' : (some ? 'some' : (negIT ? 'none' : 'unknown'));
    return {lead: lead, name: name, tech: tech, boss: /老板|总经理|我自己|我亲自|一把手|董事长|我来|自己管|我管/.test(t)};
  }
  function parseRedlines(t, strongOnly) {
    var cue = strongOnly ? /(不能|不得|禁止|绝对不|不允许)[^，。；]{0,12}(外泄|外传|泄露|泄漏|公开|大模型|承诺|发给客户|发出去)/ : /不能|不得|不允许|禁止|不要|别|不可|必须|一定要|不准|担心|怕/;
    if (!strongOnly && /^(没有|没|无)(什么)?(特别|特殊)?的?$/.test(trimP(t))) return [];
    var out = [];
    String(t).split(/[；;。！!？?\n]/).map(trimP).forEach(function (s) {
      if (s.length < 4 || !cue.test(s)) return;
      if (!guardSentence(s)) { out.push(s); return; }
      // 带收益数字或担保说法的句子不是红线，是期望：只留下其中真正的顾虑
      s.split(/[，,]/).map(trimP).forEach(function (c) { if (c.length >= 4 && cue.test(c) && !guardSentence(c)) out.push(c); });
    });
    return out.map(function (s) { return clip(s, 44); });
  }
  /* 企业原话写进报告正文前，去掉带收益数字或担保说法的子句（原话完整保留在附录）。
     只删“单独看就像收益承诺”的子句；事实描述（如“效率低，每天 200 条”）保留，正文里用引号标明是企业原话。 */
  var ASK_PROMISE = /^(你们)?(能不能|能否|可不可以|可以|敢不敢|能)?(保证|确保|承诺)(一下|得了)?(吗|么|不|没有)?$/;
  function safeEcho(text) {
    var parts = String(text || '').split(/([；;。！!？?\n])/), out = '';
    for (var i = 0; i < parts.length; i += 2) {
      var s = parts[i], d = parts[i + 1] || '';
      if (guardSentence(s)) s = s.split(/[，,]/).map(trimP).filter(function (c) { return c && !guardSentence(c) && !ASK_PROMISE.test(c); }).join('，');
      if (trimP(s)) out += s + d;
    }
    return trimP(out);
  }
  /* 回答里“单独看就像收益承诺”的子句：用于问诊时当场提醒、附录里标注为企业期望 */
  function expectClauses(text) {
    var out = [];
    String(text || '').split(/[；;。！!？?\n]/).forEach(function (s) {
      if (!guardSentence(s)) return;
      s.split(/[，,]/).map(trimP).forEach(function (c) { if (c && (guardSentence(c) || ASK_PROMISE.test(c))) out.push(c); });
    });
    return out;
  }
  /* 去掉被另一条包含的重复项（规则抽取“A，B”与大模型拆出的“A”“B”只留一份） */
  function dedupeLines(list) {
    var norm = function (x) { return String(x).replace(/[\s，,。；;、！!？?…“”"]/g, ''); };
    var a = uniq((list || []).filter(Boolean));
    return a.filter(function (x, i) {
      var nx = norm(x);
      return nx && !a.some(function (y, j) { var ny = norm(y); return j !== i && (ny.length > nx.length ? ny.indexOf(nx) >= 0 : ny === nx && j < i); });
    });
  }
  function cleanPains(list) {
    return (list || []).map(function (p) { var t = trimP(safeEcho(p.text)); return {text: clip(t, 64), short: clip(t.split(/[，,；;]/)[0], 20)}; }).filter(function (p) { return p.text.length >= 2; });
  }
  /* 出报告用的槽位副本：凡是会回显到正文的企业原话，都先过一遍 safeEcho */
  function cleanSlots(sl) {
    var c = JSON.parse(JSON.stringify(sl));
    ['flow', 'detail', 'lead', 'leadName', 'budgetText', 'timeline'].forEach(function (k) { if (typeof c[k] === 'string') c[k] = safeEcho(c[k]); });
    c.pains = cleanPains(c.pains);
    c.volumes = (c.volumes || []).filter(function (v) { return !guardSentence(v.ctx || ''); });
    c.redlines = dedupeLines((c.redlines || []).map(safeEcho).filter(function (x) { return x.length >= 4; }));
    return c;
  }
  function parseScale(t) {
    var n = normNum(t), o = {}, m;
    var ROLE = '员工|律师|老师|教师|医生|护士|技师|师傅|工人|销售|店员|司机|阿姨|员';
    if ((m = n.match(/员工\s*(?:有|大概|约|差不多|总共)?\s*(\d+)/)) || (m = n.match(/(\d+)\s*(?:来|多|余)?\s*(?:个)?\s*(?:人|名员工|名)(?!民币)/)) ||
        (m = n.match(new RegExp('(\\d+)\\s*(?:来|多|余)?\\s*(?:个|名|位)?\\s*(?:' + ROLE + ')'))) || (m = n.match(new RegExp('(?:' + ROLE + ')\\s*(?:有|大概|约)?\\s*(\\d+)\\s*(?:个|名|位|人)')))) o.staff = parseInt(m[1], 10);
    if ((m = n.match(/(\d+)\s*(?:来|多|余)?\s*(?:个|家)\s*(?:住宅|商业|直营|加盟|连锁|早点|社区|自营|在管)?\s*(门店|分店|店|小区|项目|工厂|厂区|仓库|网点|校区|分公司|园区|楼盘|档口|车间)/))) { o.units = parseInt(m[1], 10); o.unitWord = /店/.test(m[2]) ? '门店' : m[2]; }
    if ((m = n.match(/(\d+)\s*(?:多|来)?\s*户/))) o.households = parseInt(m[1], 10);
    if ((m = n.match(/(\d+)\s*(?:多|来)?\s*(?:种|个品种|个sku|款)/i))) o.sku = parseInt(m[1], 10);
    return o;
  }
  function parseName(t) {
    var m = String(t).match(/(?:我们|我司|本公司|这边)?(?:是|叫)\s*[“"「]?([一-龥A-Za-z0-9·]{2,16}?(?:公司|集团|物业|超市|酒店|民宿|诊所|医院|学校|幼儿园|事务所|工作室|餐厅|饭店|面馆|门店|工厂|中心|机构|商行|门诊|五金|建材|商贸|贸易|科技|家政|养老院|药房))/);
    if (m && !/^(做|搞|开|干|卖|一家|个)/.test(m[1])) return m[1];
    return '';
  }

  /* ---- 导入资料：没有大模型时，按关键词把资料里的句子分到 10 个问题 ---- */
  var ROUTE = [
    /公司|企业|集团|成立|主营|主要(做|从事|经营)|经营|门店|分店|员工|人数|规模|家店|小区|校区|位于|总部|品牌|业务范围|简介|概况/g,
    /客户|顾客|业主|学员|患者|会员|来源|渠道|下单|接单|派单|流程|到店|外卖|转介绍|线上|线下|获客|交付|送货|配送|上门|回访/g,
    /麻烦|头疼|头痛|费时|费人|费劲|太慢|很慢|慢|乱|漏|出错|错|重复|靠人|手工|手抄|加班|投诉|差评|痛点|难题|困难|依赖|经验|接不过来|忙不过来|跟不上/g,
    /每天|每日|每周|每月|每年|一天|一周|一个月|日均|月均|单量|多少单/g,
    /系统|软件|ERP|CRM|OA|SaaS|Excel|表格|WPS|企业微信|钉钉|飞书|微信|收银|进销存|小程序|公众号|导出|接口|后台|金蝶|用友|管家婆/gi,
    /资料|数据|台账|手册|SOP|制度|价目|价格表|报价单|记录|档案|知识库|文档|合同|模板|目录|清单|历史/gi,
    /AI|人工智能|豆包|ChatGPT|GPT|Kimi|DeepSeek|通义|千问|文心|元宝|大模型|智能体|机器人/gi,
    /牵头|负责人|负责|对接人|总经理|IT|技术人员|信息部|信息化|程序员|开发|运维/gi,
    /预算|投入|万元|费用|多少钱|上线|多久|月内|年底|年前|春节|尽快|一期|第一期/g,
    /不能|不得|禁止|不允许|担心|顾虑|怕|安全|隐私|保密|泄露|外泄|外传|合规|红线|必须人工/g
  ];
  function guessName(text) {
    var t = String(text || ''), m, n = '';
    if ((m = t.match(/(?:公司名称|企业名称|单位名称|商户名称|店名|名称)[:：]\s*([^\n，。,；;|]{2,30})/))) n = trimP(m[1]);
    else if ((m = t.match(/([一-龥A-Za-z0-9·]{2,16}?(?:有限责任公司|股份有限公司|有限公司|集团|物业|事务所|五金建材|五金|建材|餐饮|早点|超市|酒店|民宿|学校|培训学校|医院|诊所|门诊|工作室|商贸|贸易|科技)(?:（虚构）|\(虚构\))?)/))) n = m[1];
    else n = parseName(t) || '';
    n = n.replace(/^(我们(是)?|我司|本公司|这里是|这是|是|一家|一个|欢迎来到|关于)+/, '');
    return n.length >= 3 ? n : '';
  }
  /* 整理出的回答要和题目对得上（例如第 5 题必须提到系统或工具），对不上就不用，留给对话追问 */
  function answerFits(qi, t) {
    t = String(t || '');
    if (/仅用于演示|仅供演示|均为虚构|免责声明|版权所有/.test(t)) return false;
    switch (qi) {
      case 2: return /慢|乱|漏|错|重复|靠|手工|手抄|加班|投诉|差评|难|费|累|忙|跟不上|接不过来|冲突|麻烦|头疼|依赖|经验|不统一|不及时/.test(t);
      case 3: return parseVolumes(t).length > 0;
      case 4: return parseSystems(t).length > 0 || /系统|软件|ERP|CRM|OA|导出|接口|后台|表格|Excel|WPS/i.test(t);
      case 5: return parseData(t).length > 0 || /资料|台账|手册|SOP|制度|单据|目录|档案|报价单|价目|记录|规定|标准|模板|知识库/i.test(t);
      case 6: return /AI|人工智能|豆包|kimi|deepseek|chatgpt|gpt|通义|千问|文心|元宝|智谱|大模型|智能体/i.test(t);
      case 7: return /牵头|负责|对接|主抓|来管|IT|技术|程序员|信息部|信息化/i.test(t);
      case 8: return !!parseBudget(t) || !!parseTimeline(t).text || /预算|投入/.test(t);
      case 9: return parseRedlines(t, false).length > 0 || /安全|隐私|保密|泄露|外泄|外传|合规/.test(t);
      default: return true;
    }
  }
  function routeText(text) {
    var sents = String(text || '').replace(/【[^】]*】/g, '\n').split(/[\n。！？!?；;]+/).map(trimP).filter(function (x) { return x.length >= 4 && x.length <= 240 && !/仅用于演示|仅供演示|均为虚构|免责声明|版权所有/.test(x); });
    var buckets = QS.map(function () { return []; }), volRe = new RegExp('\\d+(?:\\.\\d+)?\\s*(?:来|多|余|左右)?\\s*(?:' + VOL_UNIT + ')');
    sents.forEach(function (s) {
      var n = normNum(s), best = -1, bs = 0;
      ROUTE.forEach(function (re, qi) {
        var sc = (s.match(re) || []).length;
        if (qi === 3) sc = volRe.test(n) && /每|天|周|月|日均|月均/.test(s) ? sc + 2 : 0;
        if (qi === 8 && !/预算|投入|万|上线|多久|月内|年底|年前|春节|尽快|一期/.test(s)) sc = 0;
        if (sc > bs) { bs = sc; best = qi; }
      });
      if (best >= 0) buckets[best].push(s);
    });
    return {name: guessName(text), answers: buckets.map(function (b, qi) { var t = ''; for (var i = 0; i < b.length && t.length < 150; i++) t += (t ? '；' : '') + b[i]; return t && answerFits(qi, t) ? clip(t, 200) : ''; })};
  }

  /* ---- 一次回答：抽取 → 更新槽位 → 跳问 ---- */
  function applyAnswer(s, qi, text, opt) {
    opt = opt || {};
    var t = String(text || '').trim(), sl = s.slots, before = JSON.stringify(sl), at = opt.at || Date.now();
    if (!s.startedAt) s.startedAt = opt.askedAt || at;
    var turn = {q: qi, question: QS[qi][s.mode === 'phone' ? 'phone' : 'self'], answer: t, unknown: !!opt.unknown, at: at, noted: []};
    if (opt.src) { turn.src = String(opt.src); turn.srcName = String(opt.srcName || '').slice(0, 80); }   // 来自导入资料
    s.turns.push(turn);
    if (opt.unknown || !t) { turn.unknown = true; turn.noted = ['记为待补']; return {turn: turn, skippedNow: autoSkip(s)}; }
    var n = normNum(t), noted = [];
    var sysFound = parseSystems(t);
    if (qi <= 1 || !sl.ind) {
      var ind = pickIndustry(t);
      if (ind && (!sl.ind || qi === 0)) { sl.ind = ind; }
      var md = t.match(/(?:做|开|经营|搞)([^，,。；;]{2,24}?)(?:的|生意|，|,|。|；|$)/);
      if (md && qi <= 1 && !sl.detail) sl.detail = trimP(safeEcho(md[1]));
      if (sl.ind && noted.indexOf('行业 · ' + sl.ind) < 0 && qi === 0) noted.push('行业 · ' + (sl.detail ? clip(sl.detail, 12) : sl.ind));
    }
    if (qi === 0 || qi === 1) {
      var sc = parseScale(t);
      ['staff', 'units', 'unitWord', 'households', 'sku'].forEach(function (k) { if (sc[k] != null && (sl[k] == null || sl[k] === '')) sl[k] = sc[k]; });
      if (qi === 0) { var sz = scaleText(sl); if (sz) noted.push('规模 · ' + sz); }
      var nm = parseName(t); if (nm && !sl.name) { sl.name = nm; if (!s.name) s.name = nm; }
    }
    if (qi === 1) {
      sl.flow = clip(safeEcho(t), 90);
      sl.channels = uniq(sl.channels.concat(sysFound.filter(function (x) { return PLATFORM_SET.concat(['电话', '小程序', '公众号', '官网', '微信', '微信群']).indexOf(x) >= 0; })).concat(/门店|到店|堂食/.test(t) ? ['到店'] : []));
      noted.push('流程 · ' + clip((safeEcho(t) || t).split(/[，,。；]/)[0], 18));
      if (sl.channels.length) noted.push('渠道 · ' + sl.channels.slice(0, 4).join('、'));
    }
    if (qi === 2 || (qi < 2 && !sl.pains.length)) {
      var pains = cleanPains(splitPains(t));
      if (qi === 2) { sl.pains = pains.length ? pains : cleanPains([{text: clip(t, 64)}]); sl.pains.forEach(function (p, i) { noted.push('痛点' + '①②③④'[i] + ' ' + p.short); }); }
      else if (pains.filter(function (p) { return CUE_PAIN.test(p.text); }).length >= 2) sl.pains = pains;
    }
    var vols = parseVolumes(t);
    if (vols.length) {
      sl.volumes = sl.volumes.concat(vols.map(function (v) { v.q = qi; return v; }));
      if (qi === 3) uniq(vols.map(function (v) { return clip(v.ctx, 18); })).slice(0, 4).forEach(function (x) { noted.push(x); });
    }
    if (sysFound.length) {
      sl.systems = tidySystems(sl.systems.concat(sysFound));
      if (qi === 4) noted.push('系统 · ' + sysFound.slice(0, 5).join('、'));
    }
    if (/能导出|可以导出|可导出|导出|有接口|api/i.test(t)) { sl.exportable = true; if (qi === 4) noted.push('可以导出'); }
    if ((qi === 5 && /纸质|纸的|纸上|手写|本子上|打印的/.test(t)) || /(sop|手册|资料|单据|台账|记录|制度|文件)[^，。；]{0,6}(纸质|纸的|纸上|手写)|(纸质|手写)[^，。；]{0,4}(sop|手册|资料|单据|台账|记录|制度|文件)/i.test(t)) sl.paper = true;
    var dt = qi >= 2 && qi <= 5 ? parseData(t) : [];
    if (dt.length) { sl.data = uniq(sl.data.concat(dt)); if (qi === 5) noted.push('资料 · ' + dt.slice(0, 5).join('、') + (sl.paper ? '（含纸质）' : '')); }
    if (qi === 6 || /豆包|kimi|deepseek|chatgpt|通义|文心|元宝/i.test(t)) {
      var ai = parseAI(t);
      if (qi === 6 || ai.level !== 'unknown') { sl.ai = {level: ai.level, tools: uniq(sl.ai.tools.concat(ai.tools)), policy: ai.policy !== 'unknown' ? ai.policy : sl.ai.policy}; }
      if (qi === 6) noted.push('AI 使用 · ' + aiLevelText(sl.ai.level) + (sl.ai.tools.length ? '（' + sl.ai.tools.join('、') + '）' : ''), '规定 · ' + policyText(sl.ai.policy, true));
    }
    if (qi === 7 || /牵头|主抓|来管/.test(t)) {
      var ld = parseLead(t, qi === 7);
      if (ld.lead && safeEcho(ld.lead)) { sl.lead = safeEcho(ld.lead); sl.leadName = ld.name; }
      if (qi === 7) { if (ld.tech !== 'unknown') sl.tech = ld.tech; sl.bossLead = ld.boss; noted.push('牵头 · ' + (ld.name || (ld.boss ? '老板' : clip(ld.lead || t, 12))), '技术 · ' + techText(sl.tech)); }
    }
    if (qi === 8 || /预算|投入|能花|准备花/.test(t)) {
      var bg = parseBudget(t), tl = parseTimeline(t);
      if (bg) { sl.budget = [bg.lo, bg.hi]; sl.budgetText = bg.label || budgetText(sl.budget); }
      else if (qi === 8 && !sl.budgetText) sl.budgetText = /没想好|不确定|看情况|不知道|还没定/.test(t) ? '还没想好' : clip(safeEcho(t), 20);
      if (tl.text) { sl.timeline = tl.text; sl.weeks = tl.weeks; }
      if (qi === 8) noted.push('预算 · ' + (sl.budgetText || '未定'), '节奏 · ' + (sl.timeline || '未定'));
    }
    var rl = qi === 9 ? parseRedlines(t, false) : parseRedlines(t, true);
    if (rl.length) { sl.redlines = dedupeLines(sl.redlines.concat(rl)); if (qi === 9) rl.slice(0, 3).forEach(function (r) { noted.push('红线 · ' + clip(r, 16)); }); }
    if (qi === 9 && !rl.length) noted.push('没有特别的红线');
    if (!noted.length) noted.push('已记下 · ' + clip(t, 16));
    noted = noted.filter(function (x) { return !guardSentence(x); });   // 收益数字只当企业期望，不回显成“已记下”
    if (!noted.length) noted.push('已记下（作为企业期望）');
    turn.noted = uniq(noted).slice(0, 5);
    turn.changed = JSON.stringify(sl) !== before;
    return {turn: turn, skippedNow: autoSkip(s)};
  }
  /* 已经从前面的回答里拿到的，就不再问 */
  function covered(s, i) {
    var sl = s.slots, internal = sl.systems.filter(function (x) { return INTERNAL_SET.indexOf(x) >= 0; });
    switch (i) {
      case 1: return sl.flow ? '前面已讲清业务流程' : '';
      case 2: return sl.pains.length >= 2 ? '前面已经讲了最头疼的事' : '';
      case 3: return sl.volumes.some(function (v) { return v.per; }) ? '前面已经给出了量' : '';
      case 4: return (internal.length >= 2 && sl.exportable) || internal.filter(function (x) { return BIZ_SET.indexOf(x) >= 0; }).length >= 1 && internal.length >= 3 ? '前面已经讲了在用的系统' : '';
      case 5: return sl.data.length >= 3 ? '前面已经讲了现有资料' : '';
      case 6: return sl.ai.level !== 'unknown' ? '前面已经提到 AI 的使用情况' : '';
      case 7: return sl.lead ? '前面已经说了谁来牵头' : '';
      case 8: return sl.budget ? '前面已经说了预算' : '';
      case 9: return sl.redlines.length ? '前面已经讲了红线' : '';
      default: return '';
    }
  }
  function autoSkip(s) {
    var now = [];
    for (var i = 1; i < QS.length; i++) {
      if (turnOf(s, i) || isSkipped(s, i)) continue;
      var why = covered(s, i);
      if (why) { s.skipped.push({q: i, why: why}); now.push({q: i, why: why}); }
    }
    return now;
  }
  /* 大模型理解结果并入（只补充，不覆盖用户原话） */
  function mergePatch(s, p) {
    if (!p || typeof p !== 'object') return false;
    var sl = s.slots, before = JSON.stringify(sl);
    var indKeys = IND.map(function (d) { return d[0]; });
    if (p.ind && indKeys.indexOf(p.ind) >= 0 && !sl.ind) sl.ind = p.ind;
    if (p.detail && !sl.detail) sl.detail = clip(safeEcho(p.detail), 24);
    ['staff', 'units', 'households', 'sku'].forEach(function (k) { if (sl[k] == null && typeof p[k] === 'number' && p[k] > 0) sl[k] = Math.round(p[k]); });
    if (p.unitWord && !sl.unitWord) sl.unitWord = clip(p.unitWord, 6);
    if (Array.isArray(p.pains) && p.pains.length && sl.pains.length < 2) { var cp = cleanPains(p.pains.slice(0, 4).map(function (x) { return {text: clip(String(x), 64)}; })); if (cp.length) sl.pains = cp; }
    if (Array.isArray(p.systems)) sl.systems = tidySystems(sl.systems.concat(p.systems.map(String).filter(function (x) { return SYS.some(function (d) { return d[0] === x; }); })));
    if (Array.isArray(p.data)) sl.data = uniq(sl.data.concat(p.data.map(String).filter(function (x) { return DATA.some(function (d) { return d[0] === x; }); })));
    if (p.exportable === true) sl.exportable = true;
    if (p.paper === true) sl.paper = true;
    if (Array.isArray(p.volumes)) p.volumes.forEach(function (v) { if (v && v.n >= 2 && /^(day|week|month|year)?$/.test(v.per || '') && !guardSentence(String(v.ctx || '')) && !sl.volumes.some(function (x) { return x.n === v.n && x.unit === v.unit; })) sl.volumes.push({n: +v.n, unit: String(v.unit || '').slice(0, 2), per: v.per || '', ctx: clip(v.ctx || '', 30), llm: true}); });
    if (p.ai && sl.ai.level === 'unknown' && /^(none|personal|company)$/.test(p.ai.level)) sl.ai.level = p.ai.level;
    if (p.ai && sl.ai.policy === 'unknown' && /^(none|some)$/.test(p.ai.policy)) sl.ai.policy = p.ai.policy;
    if (p.lead && !sl.lead) sl.lead = clip(safeEcho(p.lead), 30);
    if (p.tech && sl.tech === 'unknown' && /^(none|some|it)$/.test(p.tech)) sl.tech = p.tech;
    if (!sl.budget && typeof p.budgetHi === 'number' && p.budgetHi > 0) { sl.budget = [Math.max(0, +p.budgetLo || 0), +p.budgetHi]; sl.budgetText = budgetText(sl.budget); }
    if (Array.isArray(p.redlines)) sl.redlines = dedupeLines(sl.redlines.concat(p.redlines.map(function (x) { return clip(safeEcho(String(x)), 44); }).filter(function (x) { return x.length >= 4; }))).slice(0, 5);
    return JSON.stringify(sl) !== before;
  }

  /* ================= 文本小片段 ================= */
  function aiLevelText(l) { return {none: '还没人用', personal: '员工个人零散在用', company: '公司统一提供', unknown: '待确认'}[l] || '待确认'; }
  function policyText(p, short) { return {none: short ? '无' : '公司没有使用规定', some: short ? '有' : '已有使用规定', unknown: short ? '待确认' : '是否有使用规定待确认'}[p]; }
  function techText(t) { return {none: '无技术人员', some: '有人会 Excel 等基本工具', it: '有 IT 或技术人员', unknown: '待确认'}[t]; }
  function budgetText(b) { if (!b) return ''; if (!b[0]) return (b[1] / 1e4) + ' 万以内'; if (b[0] === b[1]) return '约 ' + (b[0] / 1e4) + ' 万'; return (b[0] / 1e4) + '–' + (b[1] / 1e4) + ' 万'; }
  function scaleText(sl) {
    var a = [];
    if (sl.units) a.push(sl.units + ' ' + (sl.unitWord === '门店' ? '家门店' : '个' + (sl.unitWord || '单位')));
    if (sl.households) a.push('约 ' + fmtN(sl.households) + ' 户');
    if (sl.staff) a.push('约 ' + sl.staff + ' 人');
    if (sl.sku) a.push('约 ' + fmtN(sl.sku) + ' 种商品');
    return a.join('，');
  }
  function context(sl) {
    var ind = sl.ind || '其他';
    var im = IM_SET.filter(function (x) { return sl.systems.indexOf(x) >= 0; })[0];
    var plats = sl.systems.filter(function (x) { return PLATFORM_SET.indexOf(x) >= 0; });
    var biz = sl.systems.filter(function (x) { return BIZ_SET.indexOf(x) >= 0; })[0];
    var unitWord = sl.unitWord || ({'餐饮': '门店', '零售': '门店', '美业': '门店', '物业': '小区', '酒店民宿': '门店'}[ind] || '部门');
    var pilot = (sl.units || 0) >= 3 ? (unitWord === '门店' ? '2 家店' : unitWord === '校区' || unitWord === '分公司' ? '1 个' + unitWord : '2 个' + unitWord) : '1 个小组';
    var owner = {'餐饮': '店长', '零售': '店长', '美业': '店长', '酒店民宿': '店长', '物业': '客服', '批发贸易': '销售', '制造': '主管', '教育培训': '老师', '医疗健康': '前台', '物流': '调度', '家政服务': '客服', '汽车服务': '前台', '专业服务': '负责人'}[ind] || '负责人';
    var customer = {'物业': '业主', '教育培训': '家长', '医疗健康': '患者', '餐饮': '顾客', '零售': '顾客', '美业': '顾客', '酒店民宿': '顾客', '汽车服务': '车主'}[ind] || '客户';
    var chans = sl.channels.length ? sl.channels.join('、') : '各渠道';
    return {ind: ind, im: im || '企业微信（建议开通）', imShort: im || '企业微信', platforms: plats.length ? plats.join('、') : '各平台', sys: biz || 'Excel', export: sl.exportable ? '导出' : '整理',
      unit: unitWord, pilot: pilot, owner: owner, customer: customer, boss: (sl.staff || 0) >= 200 ? '管理层' : '老板', channels: chans,
      crm: sl.systems.indexOf('CRM') >= 0 ? '（或现有 CRM）' : '', data: sl.data.length ? sl.data.slice(0, 4).join('、') : '现有资料'};
  }

  /* ================= 智能体模板库 ================= */
  var T = [
    {id: 'review', name: '评价回复助手', tag: '速赢', lvl: '轻量', pd: [10, 16], trial: 1, tin: 2000, tout: 400, ckw: /评|留言/, cdef: 300,
      kw: {'差评': 3, '评价': 3, '点评': 2, '留言': 2, '回评': 3, '好评': 1, '口碑': 1, '评分': 1}, ind: {'餐饮': 2, '酒店民宿': 2, '美业': 1, '零售': 1, '汽车服务': 1},
      why: '评价回复很看时效，回复口径可以先统一，几乎不依赖系统对接，适合第一个上线。',
      flow: ['{owner}每天把{platforms}上的新评价复制或导出给助手（首版不接平台接口）', '助手按问题类型分类并写回复草稿；涉及退款、赔偿、安全的标红转人工', '{owner}在{imShort}里确认或修改后，再发布到平台', '每周汇总问题类型排行，发给{boss}'],
      connect: '{platforms}商家后台（复制或导出）；{im}（推送与确认）', data: '近 3 个月差评与回复样例约 100 条；一页《回复口径》（能说什么、赔偿由谁决定）',
      guard: '所有回复经{owner}确认才发布；草稿不写赔偿金额和承诺；{customer}联系方式发给模型前先脱敏', doo: '差评和留言的回复草稿、问题分类、每周汇总；{pilot}试点', dont: '不自动发布，不接平台接口，不处理退款',
      plan: ['第 1 周：定回复口径，整理样例，搭建助手和提示词', '第 2 周：{pilot}试用，每天复盘被改得最多的草稿', '第 3 周：推广到全部{unit}，交接维护说明'],
      verify: '试点两周每天记录：新评价条数、当天回复条数、人工改写的比例、标红转人工的条数；和试点前两周对比，不预设目标值。', risk: '平台规则变化可能要调整导出方式；回复口径要先由{boss}拍板。', prep: '定一页《回复口径》，整理近 3 个月的差评和回复样例'},
    {id: 'qa', name: '{customer}咨询问答助手', tag: '速赢', lvl: '中等', pd: [15, 25], trial: 1, tin: 3000, tout: 400, ckw: /咨询|问|电话|消息|客服/, cdef: 3000,
      kw: {'咨询': 3, '问的问题': 2, '重复': 2, '客服': 2, '接不过来': 3, '常见问题': 3, '售前': 1, '售后': 1, '解答': 2, '答疑': 2, '问答': 3, '回答': 1, '回不过来': 3}, ind: {'物业': 2, '教育培训': 2, '医疗健康': 1, '零售': 1, '酒店民宿': 1, '家政服务': 1},
      rx: [[/问.{0,12}问题|问题.{0,6}(很多|多|重复)|老是问|总有人问|经常问|天天问/, 4]],
      why: '答案大多已经写在现有文件里，整理成知识库就能上线；先答常见问题，难的转人工。',
      flow: ['把{data}等资料整理成知识库', '{customer}在{imShort}或客服入口提问，助手按原文回答并附出处', '投诉、纠纷和涉及个人账单的问题直接转人工', '每周汇总高频问题和答不上来的问题，由负责人补充知识库'],
      connect: '{im}（客服入口）；知识库放在企业自己的服务器', data: '现有手册、规定、价格或收费标准；客服整理的常见问答 50 条',
      guard: '只答文件里有的内容；不在对话里报个人账单或敏感信息；不确定就转人工', doo: '三类最常见问题的问答，{pilot}先上线', dont: '不查个人账户，不受理投诉，不在群里自动发言',
      plan: ['第 1 周：整理文件和常见问答', '第 2 周：搭建，用 100 条脱敏后的真实问题测试', '第 3 周：{pilot}上线', '第 4 周：推广'],
      verify: '记录每日咨询量、助手直接回答的占比、转人工条数、{customer}追问“答得不对”的条数。', risk: '规定更新不及时会答错，需要指定专人维护知识库。', prep: '让客服整理 50 条最常被问到的问题和标准答案'},
    {id: 'quote', name: '报价核算助手', alt: [/清单|照片|拍照|图片/, '询价单识别与报价助手'], tag: '核心业务', lvl: '中等', pd: [20, 30], trial: 1, tin: 4000, tout: 1500, ckw: /询价|报价|清单/, cdef: 600, owner: '销售',
      kw: {'报价': 3, '询价': 3, '价目表': 2, '价格表': 2, '算价': 2, '核价': 2, '报错价': 3, '漏项': 2, '清单': 2, '报价单': 2}, ind: {'批发贸易': 2, '制造': 1, '专业服务': 1},
      why: '报价是最耗销售时间的一步；价目表和历史报价都是现成资料，数据条件好。',
      flow: ['{owner}把客户发来的文字或照片清单转给助手', '助手识别品名、规格、数量，匹配价目表和该客户的价格等级，标出缺货、近似型号和需要确认的行', '生成报价单，低于底价或匹配不上的行标红', '{owner}核对确认后再发给客户；确认后的报价存档，作为后续订单依据'],
      connect: '价目表与库存表（每天{export}一次）；{im}', data: '价目表（含客户等级价）；库存表；历史报价单（用来整理常见写法和别名）',
      guard: '报价必须{owner}确认后才能发出；价目表只放企业自己的服务器，发给模型的只有当次清单行和候选商品；底价不出现在给客户的报价单上', doo: '高频商品的清单识别和报价单生成', dont: '不自动发给客户，不改进销存数据，不覆盖全部商品',
      plan: ['第 1 周：整理高频商品和别名表，确定报价单模板', '第 2 周：搭建识别与匹配，用历史询价单内部测试', '第 3 周：2 名{owner}试用', '第 4 周：根据错配记录补别名，扩大商品范围'],
      verify: '试点期记录每单从收到清单到发出报价的时间、人工修改的行数、标红行数、客户反馈的报价错误；和试点前抽样对比，不预设目标值。', risk: '照片字迹潦草时会识别错误，必须保留人工确认；价目表要有人每天更新。', prep: '挑出最常报价的 300 个商品，整理常见别名'},
    {id: 'order', name: '订单跟单助手', tag: '管理提效', lvl: '中等', pd: [16, 26], trial: 1, tin: 1500, tout: 400, ckw: /发货|订单|送货|出库/, cdef: 600, owner: '销售',
      kw: {'订单': 3, '跟单': 3, '发货': 2, '送货': 2, '手抄': 2, '送没送': 2, '到处问': 2, '物流': 1, '对账': 1, '出库': 1, '回款': 1}, ind: {'批发贸易': 2, '制造': 1, '物流': 2, '零售': 1},
      why: '订单状态散在聊天记录里，汇总靠人问；先把确认的订单记到一张表里，状态就清楚了。',
      flow: ['{owner}确认的订单一键转成订单记录（在线表格）', '仓库和送货人员在表格里更新配货、出库、送达状态', '每天早上汇总待发货、待回款和超期未回款清单，发给{boss}和{owner}', '客户问“货到哪了”，助手按记录写回复草稿，{owner}确认后发出'],
      connect: '在线表格；{im}；{sys}（只读导出）', data: '客户清单和账期；送货人员名单；近 3 个月订单样例',
      guard: '回款金额以财务对账为准；回复草稿由{owner}确认', doo: '订单登记、状态更新、每日汇总', dont: '不写入{sys}，不做开票',
      plan: ['第 1 周：设计订单表和状态', '第 2 周：搭建汇总与提醒', '第 3 周：全员试用', '第 4 周：根据使用情况调整'],
      verify: '记录每天录入的订单数、状态是否当天更新、超期未回款单数。', risk: '依赖员工养成更新状态的习惯。', prep: '列出订单从确认到回款的所有状态，统一叫法'},
    {id: 'dispatch', name: '工单分派助手', alts: {'物业': '报事报修分派助手', '汽车服务': '维修工单分派助手', '家政服务': '上门服务派单助手'}, tag: '核心业务', lvl: '较重', pd: [35, 55], trial: 2, tin: 2500, tout: 500, ckw: /报修|工单|维修|派单|上门/, cdef: 1500, owner: '客服',
      kw: {'报修': 3, '派单': 3, '工单': 3, '维修': 2, '上门': 2, '漏单': 2, '重复派': 2, '调度': 2, '分派': 3, '派活': 2}, ind: {'物业': 3, '家政服务': 2, '汽车服务': 1, '物流': 1},
      why: '入口分散、派单靠记忆，漏单和重复派单没有记录可查；先把入口统一，再按规则推荐派单。',
      flow: ['{customer}在{imShort}或客服入口提交需求，助手追问地址、时间和照片', '自动判断类别和紧急程度；紧急情况提示客服立即电话处理', '按人员技能表和当天排班推荐派单人选，客服一键确认', '超时未完成提醒主管；完成后发回访，结果写入工单台账'],
      connect: '{im}（{customer}入口和内部派单）；在线表格作工单台账；不改动{sys}', data: '近一年工单或维修台账（清洗出类别字段）；人员技能表、排班表；地址或房号清单',
      guard: '派单由客服确认；紧急类不等 AI，直接电话；地址、手机号发给模型前替换成代号；时限按合同执行，助手不对{customer}承诺时间', doo: '{pilot}试点：受理、分类、派单推荐、超时提醒、回访', dont: '不做巡检，不做收费，不替换现有系统',
      plan: ['第 1–2 周：定分类和派单规则，清洗台账，搭建台账表', '第 3–4 周：搭建助手与派单流程，接入{imShort}', '第 5–6 周：{pilot}试运行，每天复盘分错和派错', '第 7–8 周：修正规则，准备推广'],
      verify: '试点期记录每日工单数、客服改动分类的比例、派单后超时单数、回访评价分布；和试点前台账同期对比，不预设目标值。', risk: '历史台账的数据质量决定分类效果；需要客服坚持在系统里确认派单。', prep: '统一工单分类（10 类以内），导出近一年台账检查字段'},
    {id: 'stock', name: '备货建议助手', alts: {'餐饮': '门店备料建议助手', '零售': '门店补货建议助手', '制造': '物料备货建议助手'}, tag: '核心业务', lvl: '中等', pd: [18, 30], trial: 2, tin: 3000, tout: 600, ckw: null, cdef: 300,
      kw: {'备料': 3, '备货': 3, '断货': 3, '剩料': 2, '剩一堆': 2, '补货': 3, '库存': 2, '采购量': 2, '订货': 2, '缺货': 2, '积压': 2, '浪费': 1}, ind: {'餐饮': 2, '零售': 2, '制造': 1, '批发贸易': 1},
      why: '{sys}能{export}历史销量，数据已经具备；建议值附理由、由人确认，不替人做决定。',
      flow: ['每晚把{sys}导出的当日销量上传给助手（首版手动上传）', '助手结合星期、节假日和天气预报，按{unit}给出主力品类的建议量和理由', '{owner}调整并确认，作为次日备料或补货单', '记录实际销量、剩余和缺货，用来复盘规则'],
      connect: '{sys}导出；公开天气预报；{im}推送', data: '近 6 个月分{unit}日销量；主力品类的单份用量；营业时间与活动日历',
      guard: '建议值只作参考，{owner}确认后才生效；活动日、新品由人工标注；每个建议都显示依据', doo: '3 个主力品类、{pilot}、次日建议加理由', dont: '不自动下采购单，不做全品类，不对接供应商',
      plan: ['第 1–2 周：清洗销量数据，确定用量标准，搭建建议规则', '第 3 周：{pilot}试运行，每天确认', '第 4–5 周：根据偏差调整规则，评估是否推广'],
      verify: '试点期记录每天的建议值、实际备货、实际销量、剩余和缺货次数，和试点前同期对比；只看趋势，不预设目标值。', risk: '活动和突发事件会让历史规律失效；需要每天有人确认。', prep: '导出近 6 个月分{unit}的日销量，确定主力品类的单份用量'},
    {id: 'sop', name: '新员工 SOP 陪练助手', tag: '速赢', lvl: '轻量', pd: [8, 14], trial: 1, tin: 2500, tout: 400, ckw: null, cdef: 300,
      kw: {'培训': 3, '新员工': 3, '新人': 3, '带教': 2, 'SOP': 3, 'sop': 3, '老员工带': 2, '上手慢': 2, '流程不熟': 2, '考核': 1}, ind: {'餐饮': 1, '零售': 1, '美业': 1, '家政服务': 1, '制造': 1},
      why: '新人问题高度重复；SOP 和手册整理成知识库就能用，几乎不依赖系统对接。',
      flow: ['把 SOP 和制度文件整理成知识库（纸质的先拍照转文字），负责人校对', '新员工在{imShort}里直接提问', '助手只按 SOP 原文回答并标出处；答不上来提示问负责人', '每周生成 10 道小测，负责人看新人答题情况'],
      connect: '{im}（员工入口）', data: 'SOP 与制度文件（纸质的拍照）；岗位清单；常见问题',
      guard: '只答 SOP 范围内的问题；安全相关条款原文引用；SOP 更新由负责人确认后入库', doo: '一个岗位的 SOP 问答和每周小测', dont: '不做考勤绩效，不做视频课程',
      plan: ['第 1 周：SOP 拍照转文字、校对、建库', '第 2 周：新员工试用，收集答不上来的问题', '第 3 周：补齐知识库，交给负责人维护'],
      verify: '记录新人提问次数、答不上来的问题数、小测答题情况，并收集带教老员工的反馈。', risk: 'SOP 本身过时会被放大，上线前先更新 SOP。', prep: '把 SOP 和制度文件收齐（纸质的拍照），找出需要更新的部分'},
    {id: 'product', name: '产品知识问答助手', alts: {'批发贸易': '产品知识与替代型号助手'}, tag: '速赢', lvl: '轻量', pd: [8, 14], trial: 1, tin: 2500, tout: 500, ckw: null, cdef: 300, owner: '销售',
      kw: {'替代': 3, '型号': 2, '参数': 2, '规格': 1, '不熟产品': 3, '产品知识': 3, '选型': 2, '配件': 1}, ind: {'批发贸易': 2, '制造': 1, '零售': 1},
      why: '产品目录和历史单据是现成的；新人随时能查，老员工只需定期补充答不上来的问题。',
      flow: ['把产品目录和历史单据里的商品整理成知识库', '{owner}提问，比如某个型号没货有什么能替代', '助手给出可替代型号、规格差异和库存，并标出处', '答不上来的问题记录下来，由老员工每周补充'],
      connect: '{im}', data: '产品目录；库存表；老员工整理的常见替代关系约 30 条',
      guard: '替代建议须{owner}确认后再推荐给客户；涉及安全规范的产品不做替代推荐', doo: '高频品类的产品问答和替代建议', dont: '不直接面向客户',
      plan: ['第 1 周：整理目录和替代关系', '第 2 周：试用并补充知识库'],
      verify: '记录提问数、答不上来的问题数、被老员工纠正的次数。', risk: '产品目录更新不及时会给出过时的型号。', prep: '请老员工写下最常用的 30 条替代关系'},
    {id: 'collect', name: '回款提醒助手', alts: {'物业': '物业费提醒沟通助手'}, tag: '管理提效', lvl: '轻量', pd: [12, 20], trial: 1, tin: 1500, tout: 300, ckw: /欠|应收|逾期|催/, cdef: 500,
      kw: {'催': 3, '催缴': 3, '欠费': 3, '物业费': 2, '回款': 2, '收款': 2, '应收': 2, '逾期': 2, '账期': 1, '催款': 3}, ind: {'物业': 3, '专业服务': 1, '批发贸易': 1},
      why: '目标是统一口径、减少冲突，不追求催回多少钱；只在内部使用，风险可控。',
      flow: ['每月从{sys}导出欠费或应收清单，只在内部使用', '按逾期时长和以往沟通记录分层，生成首次提醒、再次提醒、有争议三类沟通稿', '人工审核后一对一发送，或打电话时参考', '记录对方回复和约定日期，生成下周跟进清单'],
      connect: '{sys}导出；{im}', data: '欠费或应收清单（导出）；以往沟通记录；合规话术要求',
      guard: '话术由负责人审定；不出现威胁性语言；不公开欠费信息；不自动外呼；发送前人工确认', doo: '分层沟通稿和跟进清单', dont: '不自动发送，不做外呼，不做法律催收',
      plan: ['第 1 周：确定合规话术和分层规则', '第 2 周：搭建并内部测试', '第 3 周：{pilot}试用'],
      verify: '记录发出的提醒数、对方回复数、约定日期数和投诉数（重点看是否出现投诉），不预设回款数字。', risk: '欠费争议常源于服务问题，需要和服务记录一起看。', prep: '审定三类提醒话术的底线：不威胁、不公开'},
    {id: 'content', name: '营销内容助手', tag: '速赢', lvl: '轻量', pd: [8, 14], trial: 1, tin: 2000, tout: 800, ckw: /篇|条内容|视频/, cdef: 200,
      kw: {'文案': 3, '朋友圈': 3, '小红书': 3, '抖音': 2, '短视频': 2, '宣传': 2, '推广': 2, '海报': 2, '内容': 1, '获客': 1, '种草': 2, '直播': 1}, ind: {'零售': 2, '教育培训': 2, '美业': 2, '餐饮': 1, '酒店民宿': 1},
      why: '内容生产重复、耗时；草稿交给助手，人负责把关和发布。',
      flow: ['负责人每周给出主题、产品和活动信息', '助手按平台写文案草稿和配图建议，标出需要核实的事实', '负责人修改确认后发布（不自动发布）', '每周记录发布内容和互动情况，作为下周选题参考'],
      connect: '{im}；各内容平台（人工发布）', data: '品牌介绍、产品清单、价格和活动规则、过往反响好的内容 20 篇',
      guard: '不编造功效和优惠；价格、活动以负责人确认为准；使用{customer}照片须征得同意', doo: '朋友圈、小红书或短视频脚本草稿', dont: '不自动发布，不代运营账号',
      plan: ['第 1 周：整理品牌资料和优质内容样例', '第 2 周：试写两周内容，每篇人工改定'],
      verify: '记录每周产出篇数、人工改写比例、发布篇数和互动情况，不预设目标值。', risk: '内容容易同质化；事实与合规需要人工把关。', prep: '挑出过往 20 篇反响好的内容作样例'},
    {id: 'progress', name: '进度跟踪助手', alts: {'专业服务': '案件与项目进度助手'}, tag: '管理提效', lvl: '中等', pd: [14, 24], trial: 1, tin: 2000, tout: 500, ckw: /进度|项目|案件|节点/, cdef: 400,
      kw: {'进度': 3, '跟进度': 3, '项目': 1, '案件': 2, '节点': 2, '延期': 2, '截止': 2, '拖': 1, '忘了': 2}, ind: {'专业服务': 2, '制造': 1, '互联网软件': 1},
      why: '进度散在表格和聊天里，到期靠人记；先把事项和节点记进一张表，到期自动提醒。',
      flow: ['把在办事项统一登记到在线表格（负责人、节点、截止日）', '负责人在{imShort}里一句话更新进度，助手自动写回表格', '每天早上汇总临期和逾期事项，发给负责人和{boss}', '每周生成进度周报，列出卡住的事项和原因'],
      connect: '{im}；在线表格（替代 Excel 进度表）', data: '现有进度表；事项清单和节点模板',
      guard: '进度和结论以负责人确认为准；涉及客户的内容先脱敏；助手不对外发送', doo: '一类事项的进度登记、临期提醒和周报', dont: '不替换现有业务系统，不自动对外通知',
      plan: ['第 1 周：统一事项字段和节点模板', '第 2 周：搭建登记、更新和提醒', '第 3 周：{pilot}试用', '第 4 周：调整提醒规则'],
      verify: '记录登记事项数、按时更新的比例、临期提醒次数、逾期事项数。', risk: '需要大家养成随手更新进度的习惯。', prep: '整理一份在办事项清单，统一节点和截止日的写法'},
    {id: 'leads', name: '销售线索跟进助手', alt: [/回访/, '客户回访助手'], tag: '核心业务', lvl: '中等', pd: [16, 26], trial: 1, tin: 2000, tout: 500, ckw: /线索|客户|咨询/, cdef: 600, owner: '销售',
      kw: {'线索': 3, '跟进': 3, '漏跟': 3, '回访': 2, '意向': 2, '成交': 1, '客户资料': 2, 'CRM': 2, '商机': 2, '跟丢': 2}, ind: {'专业服务': 2, '教育培训': 2, '汽车服务': 1, '批发贸易': 1, '互联网软件': 1},
      why: '线索散在聊天和电话里，跟进靠记忆；先把线索和下一步记清楚，再提醒跟进。',
      flow: ['把来自{channels}的新线索汇总到一张线索表', '助手根据聊天或通话记录整理客户需求、意向和下一步', '每天早上给{owner}发待跟进清单和建议话术', '跟进结果记回线索表，超期未跟进提醒负责人'],
      connect: '{im}；在线表格作线索表{crm}', data: '近 3 个月线索和成交记录样例；常见问题与报价口径',
      guard: '客户联系方式发给模型前脱敏；话术由{owner}确认后才发出；不对客户承诺价格和效果', doo: '线索登记、需求摘要、每日跟进清单', dont: '不自动群发，不外呼，不替换现有 CRM',
      plan: ['第 1 周：设计线索表和状态', '第 2 周：搭建需求摘要与跟进提醒', '第 3 周：{owner}试用', '第 4 周：调整话术和提醒规则'],
      verify: '记录每天新增线索数、按时跟进的比例、超期未跟进数，不预设成交目标。', risk: '需要销售坚持把跟进结果记回表里。', prep: '导出近 3 个月的线索和成交记录，统一状态叫法'},
    {id: 'contract', name: '合同与单据审查助手', tag: '管理提效', lvl: '中等', pd: [15, 25], trial: 1, tin: 6000, tout: 800, ckw: /合同|单据|发票|报销/, cdef: 200,
      kw: {'合同': 3, '条款': 3, '审核': 2, '审查': 3, '单据': 2, '票据': 2, '发票': 2, '报销': 2, '核对': 2}, ind: {'专业服务': 2, '批发贸易': 1, '制造': 1, '物业': 1},
      why: '合同和单据审核重复、容易漏看；先让助手按清单逐条比对，人做最后判断。',
      flow: ['把待审合同或单据上传给助手（Word、PDF 或照片）', '助手按企业的审核清单逐条比对，标出缺失条款、金额和日期不一致、风险条款', '审核人逐条确认或修改，生成审核意见', '审核结果存档，常见问题每月汇总'],
      connect: '{im}；企业文件夹或网盘', data: '标准合同模板；审核清单（必查条款）；近期已审合同 20 份',
      guard: '只做提示，不做法律结论；最终意见由审核人确认；合同只在企业自己的服务器处理，敏感信息先脱敏', doo: '一类常用合同的条款比对和审核意见草稿', dont: '不出具法律意见，不自动签署',
      plan: ['第 1 周：整理审核清单和模板', '第 2 周：用已审合同测试比对', '第 3 周：审核人试用', '第 4 周：补充规则'],
      verify: '记录每份合同的审核时长、助手标出的问题数、人工确认的问题数和漏标数。', risk: '合同类型多时要分批建清单；审核清单需要专业人员把关。', prep: '整理一份必查条款清单和标准合同模板'},
    {id: 'report', name: '经营日报助手', tag: '管理提效', lvl: '中等', pd: [12, 22], trial: 1, tin: 4000, tout: 800, ckw: null, cdef: 60,
      kw: {'报表': 3, '日报': 3, '周报': 2, '统计': 2, '汇总': 2, '数据分析': 2, '经营数据': 3, '对账': 2, '看数': 2, '做表': 2}, ind: {'零售': 1, '餐饮': 1, '制造': 1, '物流': 1},
      why: '经营数据分散在{sys}和表格里，汇总靠人工；先自动出一份日报，异常一眼可见。',
      flow: ['每天从{sys}和表格导出经营数据（首版手动上传）', '助手按固定口径汇总关键数据，并与上周同期对比', '自动写一段异常说明，标出需要关注的{unit}或项目', '推送给{boss}，问题记入待办清单'],
      connect: '{sys}导出；{im}推送', data: '近 3 个月经营数据；指标口径说明',
      guard: '数据口径由负责人确认；助手只描述数据，不做经营结论；原始数据不外传', doo: '每日经营日报和异常提示', dont: '不做预测，不接入财务做账',
      plan: ['第 1 周：确定指标口径和日报模板', '第 2 周：搭建汇总和异常说明', '第 3 周：试运行并调整'],
      verify: '记录日报是否每天按时生成、与原表核对的差异、管理层提出的修改点。', risk: '原始数据口径不统一会导致汇总出错，需要先统一口径。', prep: '确定日报要看的 5–8 个指标及口径'},
    {id: 'schedule', name: '预约与排班助手', tag: '核心业务', lvl: '中等', pd: [15, 25], trial: 1, tin: 2000, tout: 400, ckw: /预约|课|约/, cdef: 1000,
      kw: {'排班': 3, '预约': 3, '约课': 3, '约时间': 2, '档期': 2, '调课': 2, '排期': 2, '冲突': 2, '改约': 2, '爽约': 2, '撞时间': 2}, ind: {'教育培训': 2, '医疗健康': 2, '美业': 2, '家政服务': 1, '汽车服务': 1},
      why: '预约和排班靠人工来回沟通，容易冲突；先把规则写清楚，让助手给出可选时间。',
      flow: ['{customer}通过{imShort}或电话提出预约，助手追问需求和可选时间', '助手按人员排班、技能和已有预约给出可选时间', '前台确认后登记，并给{customer}和人员发提醒', '改约和取消走同一流程，每天汇总次日安排'],
      connect: '{im}；在线表格作预约和排班表', data: '人员排班表、技能或课程清单、服务时长、营业时间',
      guard: '最终时间由前台确认；不收集与预约无关的个人信息；提醒只发给已同意的{customer}', doo: '预约登记、可选时间推荐、提醒', dont: '不做在线支付，不自动改人员排班',
      plan: ['第 1 周：整理排班规则和服务时长', '第 2 周：搭建预约流程和提醒', '第 3 周：试运行', '第 4 周：调整'],
      verify: '记录预约量、时间冲突次数、改约和取消次数、爽约次数。', risk: '排班规则复杂时需要先简化；临时调班要及时更新。', prep: '把排班规则和各项服务时长写成一页纸'},
    {id: 'inspect', name: '巡检记录助手', tag: '管理提效', lvl: '中等', pd: [15, 25], trial: 1, tin: 2500, tout: 500, ckw: /巡检|检查|点位/, cdef: 600,
      kw: {'巡检': 3, '检查': 2, '隐患': 3, '整改': 3, '拍照记录': 2, '巡店': 3, '安全检查': 3, '点检': 3, '质检': 2}, ind: {'物业': 2, '制造': 2, '零售': 1, '餐饮': 1},
      why: '巡检记录靠纸笔和照片，整改跟踪难；先让记录标准化，问题能追到底。',
      flow: ['巡检人员在{imShort}里按清单拍照、说明情况', '助手整理成巡检记录，按问题类型和紧急程度分类', '自动生成整改单，推送给责任人', '整改完成拍照回传，超期未整改提醒主管'],
      connect: '{im}；在线表格作巡检台账', data: '巡检清单和标准；点位清单；责任人名单',
      guard: '问题判断以巡检人员为准；安全隐患直接电话上报，不等助手', doo: '一类巡检的记录、分类和整改跟踪', dont: '不接监控和传感器，不做自动判定',
      plan: ['第 1 周：统一巡检清单和问题分类', '第 2 周：搭建记录与整改流程', '第 3 周：{pilot}试运行'],
      verify: '记录巡检次数、发现问题数、按期整改数、超期数。', risk: '巡检人员需要习惯用手机记录。', prep: '统一一份巡检清单和问题分类'},
    {id: 'hiring', name: '招聘初筛助手', tag: '速赢', lvl: '轻量', pd: [8, 14], trial: 1, tin: 3000, tout: 500, ckw: /简历|招/, cdef: 300,
      kw: {'招聘': 3, '简历': 3, '面试': 2, '招人': 3, '筛选': 2, '人员流动': 2, '缺人': 2}, ind: {'家政服务': 1, '餐饮': 1, '零售': 1, '制造': 1},
      why: '招聘量大、筛简历重复；先让助手按岗位要求初筛，人做面试决定。',
      flow: ['把岗位要求写成一页筛选标准', '收到的简历或报名信息交给助手，按标准打标签并给出理由', '负责人确认邀约名单，助手生成面试通知草稿', '记录面试结果，定期复盘筛选标准'],
      connect: '{im}；招聘平台（人工导出）', data: '岗位说明；过往录用人员的共同点；面试问题',
      guard: '不按性别、年龄等歧视性条件筛选；是否录用由人决定；简历信息不外传', doo: '一个高频岗位的简历初筛和通知草稿', dont: '不自动拒绝候选人，不做背景调查',
      plan: ['第 1 周：写筛选标准', '第 2 周：用过往简历测试', '第 3 周：试用'],
      verify: '记录收到的简历数、初筛通过数、人工推翻的数量、到面人数。', risk: '筛选标准不清会导致误筛，需要定期复盘。', prep: '把最常招的岗位要求写成一页标准'},
    {id: 'minutes', name: '会议纪要与待办助手', tag: '速赢', lvl: '轻量', pd: [6, 12], trial: 1, tin: 6000, tout: 800, ckw: /会/, cdef: 60,
      kw: {'会议': 3, '纪要': 3, '开会': 2, '待办': 2, '跟进事项': 2, '汇报': 1}, ind: {'专业服务': 1, '互联网软件': 1, '社区服务': 1},
      why: '会议多、记录和跟进靠人；会后自动出纪要和待办，跟进不再靠记忆。',
      flow: ['会议录音或文字记录交给助手', '助手整理纪要、结论和待办（负责人、期限）', '主持人确认后推送到{imShort}', '到期未完成的待办自动提醒'],
      connect: '{im}；会议录音转文字（可用现有工具）', data: '纪要模板；常用参会人名单',
      guard: '纪要由主持人确认后才发出；涉密会议不上传', doo: '例会纪要和待办跟踪', dont: '不录制涉密会议',
      plan: ['第 1 周：确定纪要模板并试用', '第 2 周：推广到例会'],
      verify: '记录纪要生成数、人工修改比例、待办按期完成数。', risk: '录音质量差时转写会出错。', prep: '确定一份纪要模板'},
    {id: 'general', name: '流程梳理助手', tag: '管理提效', lvl: '中等', pd: [15, 25], trial: 1, tin: 2500, tout: 600, ckw: null, cdef: 300,
      kw: {}, ind: {},
      why: '这件事的规则还没写清楚；先把规则写下来，再让助手按规则生成草稿或清单。',
      flow: ['把“{pain}”涉及的资料、规则和例外情况整理出来', '助手按规则处理，生成草稿、清单或提醒', '负责人确认后执行', '每周复盘例外情况，补充规则'],
      connect: '{im}；在线表格', data: '相关资料和近期样例 20 份',
      guard: '所有输出由负责人确认；涉及客户信息的先脱敏', doo: '一个环节的草稿生成和提醒', dont: '不改动现有系统',
      plan: ['第 1 周：梳理规则和样例', '第 2 周：搭建', '第 3 周：试用'],
      verify: '记录处理件数、人工修改比例、例外情况数。', risk: '规则不清时要先由负责人定规则。', prep: '把这件事的规则和例外情况写下来'}
  ];
  var TMAP = {}; T.forEach(function (t) { TMAP[t.id] = t; });
  var IND_DEFAULT = {'餐饮': ['review', 'stock', 'sop'], '零售': ['qa', 'content', 'stock'], '物业': ['dispatch', 'qa', 'collect'], '批发贸易': ['quote', 'order', 'product'],
    '制造': ['inspect', 'report', 'sop'], '专业服务': ['contract', 'leads', 'minutes'], '教育培训': ['schedule', 'qa', 'content'], '医疗健康': ['schedule', 'qa', 'sop'],
    '物流': ['dispatch', 'order', 'report'], '酒店民宿': ['review', 'qa', 'schedule'], '汽车服务': ['schedule', 'dispatch', 'leads'], '家政服务': ['dispatch', 'schedule', 'hiring'],
    '美业': ['schedule', 'review', 'content'], '互联网软件': ['qa', 'leads', 'minutes'], '社区服务': ['qa', 'dispatch', 'minutes'], '其他': ['qa', 'sop', 'report']};

  function scoreT(t, text, ind) {
    var s = 0;
    Object.keys(t.kw).forEach(function (k) { if (text.indexOf(k) >= 0) s += t.kw[k]; });
    (t.rx || []).forEach(function (r) { if (r[0].test(text)) s += r[1]; });
    if (s > 0 && t.ind[ind]) s += t.ind[ind];
    return s;
  }
  function specific(p) { return p.text.length >= 8 && CUE_PAIN.test(p.text) && !/^(就是)?(很)?(忙|事情多|累|乱)/.test(p.text); }
  function pickAgents(sl) {
    var ind = sl.ind || '其他', used = {}, out = [];
    sl.pains.forEach(function (p, pi) {
      if (out.length >= 3) return;
      var ranked = T.map(function (t) { return {t: t, s: scoreT(t, p.text, ind)}; }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; });
      for (var i = 0; i < ranked.length; i++) if (!used[ranked[i].t.id]) { used[ranked[i].t.id] = 1; out.push({t: ranked[i].t, pain: p, pi: pi, matched: true}); return; }
      if (out.length < 3 && specific(p) && !used.general) { used.general = 1; out.push({t: TMAP.general, pain: p, pi: pi, matched: true}); }
    });
    var defs = (IND_DEFAULT[ind] || IND_DEFAULT['其他']).concat(IND_DEFAULT['其他']);
    for (var j = 0; j < defs.length && out.length < 3; j++) if (!used[defs[j]]) { used[defs[j]] = 1; out.push({t: TMAP[defs[j]], pain: null, pi: 9, matched: false}); }
    return out;
  }
  function findVol(t, sl) {
    if (!t.ckw) return null;
    for (var i = 0; i < sl.volumes.length; i++) { var v = sl.volumes[i]; if (t.ckw.test(v.ctx) && (v.per || (t.id === 'collect' && /户|家|笔|个/.test(v.unit)))) return v; }
    return null;
  }
  function monthlyCalls(t, sl) {
    if (t.id === 'stock' && sl.units) return sl.units * 30;
    if (t.id === 'report') return Math.max(30, (sl.units || 1) * 30);
    if (t.id === 'sop' && sl.staff) return Math.max(300, sl.staff * 8);
    var v = findVol(t, sl);
    if (v) { if (t.id === 'collect' && !v.per) return v.n * 2; var mo = monthly(v); if (mo) return Math.max(10, Math.round(mo / 10) * 10); }
    return t.cdef;
  }
  function agentName(t, sl, pain, ctx) {
    var n = t.name;
    if (t.alts && t.alts[sl.ind]) n = t.alts[sl.ind];
    if (t.alt && pain && t.alt[0].test(pain.text)) n = t.alt[1];
    return fill(n, ctx);
  }
  function buildAgent(pick, sl) {
    var t = pick.t, ctx = context(sl);
    if (t.owner && ['批发贸易', '制造', '专业服务', '互联网软件', '物流', '其他', ''].indexOf(sl.ind || '') >= 0) ctx.owner = t.owner;
    if (t.id === 'dispatch') ctx.owner = '客服';
    ctx.pain = pick.pain ? pick.pain.short : '';
    var fv = findVol(t, sl), vol = fv ? fv.ctx : '';
    var calls = monthlyCalls(t, sl);
    var a = {id: t.id, n: agentName(t, sl, pick.pain, ctx), tag: t.tag, lvl: t.lvl, pd: t.pd.slice(), trial: t.trial, tin: t.tin, tout: t.tout, calls: calls,
      matched: pick.matched, q: pick.pain ? pick.pain.text : '',
      why: (vol ? '量：“' + vol + '”。' : '') + fill(t.why, ctx),
      flow: t.flow.map(function (f) { return fill(f, ctx); }), connect: fill(t.connect, ctx), data: fill(t.data, ctx),
      guard: fill(t.guard, ctx) + (sl.redlines.length ? '；您特别要求：' + sl.redlines.slice(0, 3).join('；') : ''),
      doo: fill(t.doo, ctx), dont: fill(t.dont, ctx), plan: t.plan.map(function (p) { return fill(p, ctx); }),
      verify: fill(t.verify, ctx), risk: fill(t.risk, ctx), prep: fill(t.prep, ctx)};
    if (sl.paper && (t.id === 'sop' || t.id === 'qa') && a.data.indexOf('拍照') < 0) a.data += '（纸质资料先拍照转文字）';
    return a;
  }

  /* ================= 工期与价格 ================= */
  function opsRange(sl, agents) { return agents.some(function (a) { return a.lvl === '较重'; }) || (sl.staff || 0) >= 200 ? [1, 2] : [0.5, 1]; }
  function calcFor(agents, idx, sl) { return calcSet(agents, idx, opsRange(sl, idx.map(function (i) { return agents[i]; }))); }
  function calcA(a) {
    return {impl: [a.pd[0] * R.devDay, a.pd[1] * R.devDay],
      model: [a.calls * (a.tin * R.tokIn[0] + a.tout * R.tokOut[0]) / 1e6 * 12, a.calls * (a.tin * R.tokIn[1] + a.tout * R.tokOut[1]) / 1e6 * 12],
      weeks: [Math.ceil(a.pd[0] / (R.team * 5)) + a.trial, Math.ceil(a.pd[1] / (R.team * 5)) + a.trial]};
  }
  function calcSet(agents, idx, ops) {
    var pd = [0, 0], impl = [0, 0], model = [0, 0];
    idx.forEach(function (i) { var a = agents[i], c = calcA(a); pd[0] += a.pd[0]; pd[1] += a.pd[1]; impl[0] += c.impl[0]; impl[1] += c.impl[1]; model[0] += c.model[0]; model[1] += c.model[1]; });
    var o = [ops[0] * 12 * R.opsDay, ops[1] * 12 * R.opsDay], run = [R.server[0] + model[0] + o[0], R.server[1] + model[1] + o[1]];
    return {pd: pd, impl: impl, model: model, ops: o, run: run, total: [impl[0] + run[0], impl[1] + run[1]]};
  }
  function choosePhase(agents, sl) {
    var all = [0, 1, 2].slice(0, agents.length), max = sl.budget ? sl.budget[1] : null, best = null;
    if (max) {
      for (var mask = 1; mask < (1 << all.length); mask++) {
        var idx = all.filter(function (i) { return mask & (1 << i); }), c = calcFor(agents, idx, sl);
        if (c.total[1] > max) continue;
        var score = idx.length * 10 + idx.reduce(function (s, i) { return s + (3 - i) + (agents[i].tag === '速赢' ? 0.5 : 0); }, 0);
        if (!best || score > best.score || (score === best.score && c.total[1] < best.c.total[1])) best = {idx: idx, c: c, score: score};
      }
      if (best) return {idx: best.idx, c: best.c, fits: true};
      var cheapest = all.map(function (i) { return {i: i, c: calcFor(agents, [i], sl)}; }).sort(function (a, b) { return a.c.total[1] - b.c.total[1]; })[0];
      return {idx: [cheapest.i], c: cheapest.c, fits: false};
    }
    var quick = all.filter(function (i) { return agents[i].tag === '速赢'; });
    var idx2 = quick.length ? quick.slice(0, 2) : [0];
    return {idx: idx2, c: calcFor(agents, idx2, sl), fits: null};
  }
  function phaseNote(agents, ph, sl) {
    var names = function (idx) { return idx.map(function (i) { return '「' + agents[i].n + '」'; }).join(''); };
    var rest = [0, 1, 2].slice(0, agents.length).filter(function (i) { return ph.idx.indexOf(i) < 0; });
    var s;
    if (ph.idx.length === agents.length) {
      var order = ph.idx.slice().sort(function (a, b) { return calcA(agents[a]).weeks[1] - calcA(agents[b]).weeks[1]; });
      s = '三个都在预算内，可以一起做。建议先上线工期最短的「' + agents[order[0]].n + '」，同时推进「' + agents[order[order.length - 1]].n + '」。';
    } else {
      s = '第一期先做' + names(ph.idx) + '。' + (rest.length ? names(rest) + '放第二期，等第一期验收后再定。' : '');
    }
    s += ' 第一期含首年运行约 ' + wan(ph.c.total);
    if (ph.fits === true) s += '，没有超出您说的预算（' + sl.budgetText + '）。';
    else if (ph.fits === false) s += '，上限超出您说的预算（' + sl.budgetText + '），建议再收窄首版范围，或把日常运维交给自己人。';
    else s += '（您还没给出预算，先按两个速赢项目估算）。';
    var first = calcA(agents[ph.idx[0]]).weeks;
    if (sl.weeks && first[1] > sl.weeks) s += ' 您希望 ' + sl.timeline + '用上，第一个智能体的工期上限是 ' + first[1] + ' 周，可以先上线最小范围再逐步补齐。';
    return s;
  }

  /* ================= 现状与就绪度 ================= */
  function readiness(sl, s, costs) {
    costs = costs || {};
    var t = function (i) { var x = s ? turnOf(s, i) : null; return x && !x.unknown; };
    var vol = sl.volumes.filter(function (v) { return v.per; });
    var p = sl.pains.length ? 2 + (sl.pains.length >= 2 ? 1 : 0) + (vol.length ? 1 : 0) + (sl.pains.some(function (x) { return x.text.length >= 18; }) ? 1 : 0) : 1;
    var d = 1 + (sl.data.length ? 1 : 0) + (sl.data.length >= 3 ? 1 : 0) + (sl.data.length && !sl.paper ? 1 : 0) + (sl.data.some(function (x) { return /销量|台账|报价|订单|库存/.test(x); }) ? 1 : 0) - (sl.paper && sl.data.length <= 2 ? 1 : 0);
    var internal = sl.systems.filter(function (x) { return INTERNAL_SET.indexOf(x) >= 0; });
    var hasIM = sl.systems.some(function (x) { return IM_SET.indexOf(x) >= 0; }), biz = sl.systems.filter(function (x) { return BIZ_SET.indexOf(x) >= 0; });
    var y = 1 + (internal.length ? 1 : 0) + (hasIM ? 1 : 0) + (biz.length && sl.exportable ? 1 : 0) + (biz.length >= 2 || (hasIM && sl.systems.indexOf('在线文档') >= 0) ? 1 : 0);
    var o = 1 + (sl.lead ? 1 : 0) + (sl.tech === 'some' ? 1 : sl.tech === 'it' ? 2 : 0) + (sl.bossLead ? 1 : 0);
    var bmax = sl.budget ? sl.budget[1] : 0;
    var b = 1 + (sl.budget ? 1 : 0) + (sl.timeline ? 1 : 0) + (bmax && costs.minLower && bmax >= costs.minLower ? 1 : 0) + (bmax && costs.allUpper && bmax >= costs.allUpper ? 1 : 0);
    var cl = function (v) { return Math.max(1, Math.min(5, v)); };
    var volText = vol.slice(0, 2).map(function (v) { return '“' + v.ctx + '”'; }).join('，');
    return [
      ['痛点清晰度', cl(p), sl.pains.length ? sl.pains.length + ' 件具体的事' + (volText ? '，并给出了量：' + volText : '，但还没有量') + '。' : '还没有说出具体的痛点。', 2, t(2)],
      ['数据与资料', cl(d), sl.data.length ? '现有：' + sl.data.join('、') + (sl.paper ? '；部分是纸质，需要拍照转文字' : '') + '。' : '没有提到现成的资料或数据。', 5, t(5)],
      ['系统与工具', cl(y), sl.systems.length ? '在用：' + sl.systems.slice(0, 6).join('、') + (sl.exportable ? '；可以导出数据' : '') + (IM_SET.some(function (x) { return sl.systems.indexOf(x) >= 0; }) ? '' : '；没有企业微信等工作平台') + '。' : '没有提到在用的系统。', 4, t(4)],
      ['人员与组织', cl(o), (sl.lead ? '牵头：“' + clip(sl.lead, 24) + '”' : '还没有明确牵头人') + '；' + techText(sl.tech) + (sl.tech === 'none' || sl.tech === 'unknown' ? '，首版必须简单、好交接' : '') + '。', 7, t(7)],
      ['投入与节奏', cl(b), (sl.budgetText ? '预算 ' + sl.budgetText : '预算未定') + '；' + (sl.timeline ? '希望' + sl.timeline + '用上' : '时间未定') + '。', 8, t(8)]
    ];
  }
  function stage(sl) {
    var l = sl.ai.level, tools = sl.ai.tools.length ? '（' + sl.ai.tools.join('、') + '）' : '';
    if (l === 'company' || l === 'project') return ['试点期', '公司已经统一提供 AI 工具' + tools + '，' + policyText(sl.ai.policy) + '。'];
    if (l === 'personal') return ['起步期', '员工个人零散使用 AI' + tools + '，' + policyText(sl.ai.policy) + '。'];
    if (l === 'none') return ['起步期', '公司里还没有人用 AI，' + policyText(sl.ai.policy) + '。'];
    return ['起步期', 'AI 使用情况待确认。'];
  }
  function findings(sl, agents) {
    var f = [], p = sl.pains;
    if (p.length) {
      var v = sl.volumes.filter(function (x) { return x.per; })[0];
      f.push('最费人的是“' + clip(p[0].text, 40) + '”' + (v ? '，量约“' + v.ctx + '”' : '') + '；' + (p.length > 1 ? '另外“' + clip(p[1].short, 16) + '”' + (p[2] ? '和“' + clip(p[2].short, 16) + '”' : '') + '也是重复劳动。' : '这是第一个要解决的问题。'));
    } else f.push('还没有说出具体的痛点，建议先选一个每天都发生、最耗人的环节试点。');
    var im = IM_SET.some(function (x) { return sl.systems.indexOf(x) >= 0; });
    f.push('现有基础：' + (sl.data.length ? sl.data.slice(0, 5).join('、') : '暂无现成资料') + '；系统：' + (sl.systems.length ? sl.systems.slice(0, 5).join('、') : '未提到') + (sl.exportable ? '，可以导出数据，首版手动导入即可' : '') + '。' + (sl.paper ? '部分资料还是纸质，首版要先拍照转文字。' : '') + (!im && sl.systems.length ? '对外沟通在个人微信或群里，记录难留存、难交接。' : ''));
    f.push('AI 使用：' + aiLevelText(sl.ai.level) + (sl.ai.tools.length ? '（' + sl.ai.tools.join('、') + '）' : '') + '，' + policyText(sl.ai.policy) + '。' + (sl.lead ? '牵头：“' + clip(sl.lead, 20) + '”' : '牵头人未定') + (sl.tech === 'none' ? '，没有技术人员' : '') + '。' + (sl.redlines.length ? '您的红线：' + sl.redlines.slice(0, 3).join('；') + '。' : ''));
    return f;
  }
  function security(sl, s) {
    var all = sl.redlines.join('；') + (s ? s.turns.map(function (x) { return x.answer; }).join('；') : ''), out = [];
    if (/个人信息|隐私|大模型|数据安全|客户信息|业主信息|顾客信息|患者信息|学员信息|手机号|身份证|客户材料|客户资料|病历/.test(all) || /(信息|材料|资料|数据)[^，。；]{0,6}(不能|不得|别)[^，。；]{0,4}(外传|外泄|泄露|泄漏)/.test(all)) out.push('涉及' + context(sl).customer + '信息：方案按“去标识化 + 境内云服务器 + 国内模型接口”设计，费用已计入区间；如果要求模型也部署在本地，需要另配 GPU 服务器，费用另行评估，不含在本区间内。');
    if (/价格|价目|底价|报价/.test(sl.redlines.join('；')) || /(价格表|价目表|底价|报价)[^，。；]{0,6}(不能|不得|别|泄露|外泄|外传)/.test(all)) out.push('价目表不外泄：价目表和历史报价只放在企业自己的服务器，发给模型的只有当次需要的行，不上传整张价目表。');
    return out.join(' ');
  }
  function nextSteps(sl, agents, ctx) {
    var a = [agents[0] ? '为「' + agents[0].n + '」做准备：' + agents[0].prep + '。' : '选一个每天都发生、最耗人的环节作为试点。'];
    a.push(sl.ai.policy === 'some' ? '把现有的 AI 使用规定发给每位参与试点的员工。' : '发一条临时规定：' + ctx.customer + '信息、价格等敏感内容不得粘贴到个人 AI 工具里。');
    var who = sl.leadName && !/^我/.test(sl.leadName) ? sl.leadName : '牵头人';
    a.push(IM_SET.some(function (x) { return sl.systems.indexOf(x) >= 0; }) ? '由' + who + '负责，选定' + ctx.pilot + '作为试点，定好每周复盘的时间。' : '开通企业微信（或钉钉、飞书），让对外沟通留在公司账号里，便于留存和交接。');
    return a;
  }

  /* ================= 报告模型 ================= */
  function buildModel(s, over) {
    over = over || {};
    var sl = cleanSlots(s.slots), ctx = context(sl);
    var picks = pickAgents(sl), agents = picks.map(function (p) { return buildAgent(p, sl); });
    (over.agents || []).forEach(function (o, i) { if (o && agents[i]) Object.keys(o).forEach(function (k) { if (o[k] != null) agents[i][k] = o[k]; }); });
    var ops = opsRange(sl, agents), all = calcSet(agents, agents.map(function (_, i) { return i; }), ops), ph = choosePhase(agents, sl);
    var asked = s.turns.length, end = s.endedAt || (s.turns.length ? s.turns[s.turns.length - 1].at : Date.now());
    var secs = s.startedAt ? (end - s.startedAt) / 1000 : 0;
    var prof = [
      ['企业', s.name || sl.name || '（未提供名称）', -1], ['行业', sl.ind ? sl.ind + (sl.detail && sl.detail !== sl.ind ? '（' + sl.detail + '）' : '') : '', 0], ['规模', scaleText(sl), 0],
      ['业务流程', sl.flow, 1], ['系统工具', sl.systems.length ? sl.systems.join('、') + (sl.exportable ? '（可以导出数据）' : '') : '', 4],
      ['资料数据', sl.data.length ? sl.data.join('、') + (sl.paper ? '（部分为纸质）' : '') : '', 5], ['AI 使用', sl.ai.level !== 'unknown' ? aiLevelText(sl.ai.level) + (sl.ai.tools.length ? '（' + sl.ai.tools.join('、') + '）' : '') + '；' + policyText(sl.ai.policy) : '', 6],
      ['牵头与技术', sl.lead || sl.tech !== 'unknown' ? (sl.lead ? '“' + clip(sl.lead, 30) + '”；' : '') + techText(sl.tech) : '', 7],
      ['预算与节奏', sl.budgetText || sl.timeline ? (sl.budgetText || '预算未定') + '；' + (sl.timeline || '时间未定') : '', 8], ['红线', sl.redlines.join('；'), 9]
    ].map(function (r) { if (!r[1]) { var tq = turnOf(s, r[2]); r[1] = tq && tq.unknown ? '待补（第 ' + (r[2] + 1) + ' 问答“不清楚”）' : (r[2] >= 0 ? '待补' : r[1]); r.push(true); } return r; });
    var minLower = Math.min.apply(null, agents.map(function (_, i) { return calcFor(agents, [i], sl).total[0]; }));
    var rd = readiness(sl, s, {minLower: minLower, allUpper: all.total[1]}), avg = (rd.reduce(function (x, r) { return x + r[1]; }, 0) / rd.length).toFixed(1);
    var m = {v: VERSION, id: s.id, name: s.name || sl.name || '贵公司', contact: s.contact || '', mode: s.mode, date: new Date(s.createdAt || Date.now()),
      asked: asked, skipped: s.skipped.slice(), unknown: s.turns.filter(function (x) { return x.unknown; }).map(function (x) { return x.q; }), secs: secs, sim: !!s.sim,
      imported: s.turns.filter(function (x) { return x.src === 'import'; }).length, srcNames: uniq(s.turns.filter(function (x) { return x.src === 'import'; }).map(function (x) { return x.srcName; })),
      profile: prof, stage: stage(sl), ready: rd, avg: avg, findings: over.findings || findings(sl, agents), agents: agents, ops: ops, all: all, phase: ph,
      phaseNote: phaseNote(agents, ph, sl), security: security(sl, s), next: nextSteps(sl, agents, ctx), qa: s.turns.slice(), llm: over.llm || null, ctx: ctx};
    m.html = reportHTML(m);
    m.guard = reportGuard(m.html);
    return m;
  }
  /* 报告级自检：不扫附录里的企业原话，引号里的原话也不算我们的承诺 */
  function reportGuard(html) {
    var body = String(html).split('<h2>附录</h2>')[0].replace(/“[^”]{0,80}”/g, '“”');
    return guardScan(body);
  }

  /* ================= 红线：不承诺收益数字 ================= */
  var BEN = /(提升|提高|增长|增加|增收|降低|减少|节省|节约|缩短|回本|回报|收益|利润|营收|毛利|ROI|转化率|复购率|效率|能省|省下|省掉|省出|少招|减员|翻倍|翻番|翻一番|直降|下降|降本|降到|降至|省钱)/;
  var NUMX = /(\d+(?:\.\d+)?\s*(?:%|％|倍|万元|万|元|个?小时|分钟|天|个?月|年|个?人|名|位|单|条|户))|([一二两三四五六七八九十百千几]+\s*(?:成|倍|个?小时|分钟))|半天|半个月|半年|一半|翻倍|翻番|翻一番|成倍/;
  var PROMISE = /(?:^|[^不])(保证|确保|一定能|必然|承诺)/;
  var STRONG = /(提升|提高|增长|增加|增收|降低|减少|节省|节约|缩短|回本|带来|能省|省下|省掉|省出|少招|减员|翻倍|翻番|直降|下降|降本|降到|降至|省钱)/;
  var COSTCTX = /(人月费率|人天|基准|实施费|运行费|报价|单价|费率|预算|工期)/;
  /* 先把中文数字转成阿拉伯数字再判断（“三个月回本”“一年能省两个人”也要拦） */
  function guardSentence(s) { s = normNum(s); return (BEN.test(s) && NUMX.test(s) && !(COSTCTX.test(s) && !STRONG.test(s))) || (PROMISE.test(s) && BEN.test(s)); }
  function guardScan(text) {
    var parts = String(text).replace(/<[^>]+>/g, '\n').split(/[。！？!?；;\n]/), hits = [], n = 0;
    parts.forEach(function (s) { s = s.trim(); if (!s) return; n++; if (guardSentence(s)) hits.push(s); });
    return {n: n, hits: hits};
  }
  function guardText(s, fallback) { return guardScan(s).hits.length ? fallback : s; }

  /* ================= 报告 HTML ================= */
  function link(k) { return '<a href="' + SRC[k][1] + '" target="_blank" rel="noopener">' + SRC[k][0] + '</a>'; }
  function reportHTML(m) {
    var h = '', d = m.date, ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var srcs = (m.srcNames || []).filter(Boolean), imp = m.imported || 0;
    h += '<div class="rhead"><b>AI 快诊报告</b><span>编号 ' + esc(m.id) + ' · ' + ds + ' · 问诊用时 ' + mmss(m.secs) + ' · ' + (imp ? '资料覆盖 ' + imp + ' 题 · 追问 ' + (m.asked - imp) + ' 题' : '共问 ' + m.asked + ' 题') + (m.skipped.length ? '（自动跳过 ' + m.skipped.length + ' 题）' : '') + '</span></div>';
    h += '<h1>' + esc(m.name) + ' AI 转型快速诊断报告</h1>';
    h += '<p class="rsub">' + (m.contact ? '受访人：' + esc(m.contact) + '　' : '') + '诊断方式：' + (imp ? '导入资料' + (srcs.length ? '（' + esc(srcs.slice(0, 3).map(function (x) { return clip(x, 24); }).join('、')) + (srcs.length > 3 ? ' 等 ' + srcs.length + ' 份' : '') + '）' : '') + (m.asked > imp ? ' + 对话追问' : '') : (m.mode === 'phone' ? '电话问诊（顾问代问）' : '对话问诊')) + (m.llm && m.llm.used ? '　大模型：' + esc(m.llm.model) + '（理解回答、润色措辞）' : '　生成方式：规则引擎') + '</p>';
    h += '<p class="disc">本报告不写任何收益数字（如节省多少钱、效率提高多少），也不预设试点目标值，效果以试点期间的实际记录为准。价格是估算区间，不是报价单。' + (imp ? '其中 ' + imp + ' 个问题的回答由导入的资料整理而成，附录逐条注明出处。' : '') + (m.sim ? '本样例由脚本回放虚构企业的回答生成，用时按样例通话时长模拟。' : '') + '</p>';
    h += '<h2>一、现状</h2><table class="kvt"><tbody>';
    m.profile.forEach(function (p) { h += '<tr><th>' + p[0] + '</th><td' + (p[3] ? ' class="pending"' : '') + '>' + esc(p[1]) + '</td></tr>'; });
    h += '</tbody></table>';
    h += '<h3>AI 应用阶段：' + m.stage[0] + '　｜　就绪度 ' + m.avg + ' / 5</h3><p class="small">' + esc(m.stage[1]) + '阶段名称沿用 T/ISC 0158-2026《人工智能应用水平评价指南》。就绪度表示开展 AI 的基础条件，不代表 AI 应用水平。</p>';
    h += '<table><thead><tr><th style="width:96px">维度</th><th style="width:112px">评分</th><th>依据（来自问诊回答）</th></tr></thead><tbody>';
    m.ready.forEach(function (r) { h += '<tr><td>' + r[0] + '</td><td><span class="stars">' + stars(r[1]) + '</span> ' + r[1] + '/5</td><td>' + esc(r[2]) + '<span class="qref"> · 第 ' + (r[3] + 1) + ' 问</span></td></tr>'; });
    h += '</tbody></table>';
    h += '<h3>三个关键发现</h3><ol>' + m.findings.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ol>';
    h += '<h2>二、三个可落地的智能体</h2>';
    m.agents.forEach(function (a, i) {
      var c = calcA(a);
      h += '<div class="acard"><div class="ahead"><span class="no">' + (i + 1) + '</span><h3>' + esc(a.n) + '</h3><span class="tag a">' + a.tag + '</span><span class="tag">' + a.lvl + '</span><span class="tag n">工期 ' + wk(c.weeks) + '</span><span class="tag n">实施 ' + wan(c.impl) + '</span></div>';
      h += '<p class="why"><b>为什么是它：</b>' + (a.q ? '您说“' + esc(a.q) + '”。' : '（根据' + esc(m.ctx.ind) + '行业的常见情况补充）') + esc(a.why) + '</p>';
      h += '<span class="lab">怎么运转</span><table class="flow"><tr>' + a.flow.map(function (f, j) { return '<td><b>' + ['① 触发', '② 处理', '③ 输出', '④ 闭环'][j] + '</b>' + esc(f) + '</td>'; }).join('') + '</tr></table>';
      h += '<table style="margin-top:8px"><tr><th>接哪些系统</th><th>需要准备</th><th>人工把关</th></tr><tr><td>' + esc(a.connect) + '</td><td>' + esc(a.data) + '</td><td>' + esc(a.guard) + '</td></tr></table>';
      h += '<table style="margin-top:8px"><tr><th style="width:50%">第一版做</th><th>第一版不做</th></tr><tr><td>' + esc(a.doo) + '</td><td>' + esc(a.dont) + '</td></tr></table>';
      h += '<span class="lab">上线计划</span><ul>' + a.plan.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
      h += '<span class="lab">试点怎么验证</span><p>' + esc(a.verify) + '</p><span class="lab">风险与前提</span><p>' + esc(a.risk) + '</p></div>';
    });
    h += '<h2>三、工期与价格区间</h2><table><thead><tr><th>智能体</th><th>工作量</th><th>实施费</th><th>首年模型调用</th><th>工期</th></tr></thead><tbody>';
    m.agents.forEach(function (a) { var c = calcA(a); h += '<tr><td>' + esc(a.n) + '</td><td class="num">' + a.pd[0] + '–' + a.pd[1] + ' 人天</td><td class="num">' + fmtN(c.impl[0]) + '–' + fmtN(c.impl[1]) + ' 元</td><td class="num">' + fmtN(c.model[0]) + '–' + fmtN(c.model[1]) + ' 元<br><span class="small">约 ' + fmtN(a.calls) + ' 次/月</span></td><td>' + wk(c.weeks) + '</td></tr>'; });
    h += '<tr><th>三个合计</th><th class="num">' + m.all.pd[0] + '–' + m.all.pd[1] + ' 人天</th><th class="num">' + wan(m.all.impl) + '</th><th class="num">' + fmtN(m.all.model[0]) + '–' + fmtN(m.all.model[1]) + ' 元</th><th></th></tr>';
    h += '<tr><td colspan="2">首年运行：服务器 ' + fmtN(R.server[0]) + '–' + fmtN(R.server[1]) + ' 元 + 模型调用 + 运维 ' + fmtN(m.all.ops[0]) + '–' + fmtN(m.all.ops[1]) + ' 元（每月 ' + m.ops[0] + '–' + m.ops[1] + ' 人天）</td><td class="num" colspan="3">' + wan(m.all.run) + '</td></tr>';
    h += '<tr><th colspan="2">全部做完，含首年运行</th><th class="num" colspan="3">' + wan(m.all.total) + '</th></tr></tbody></table>';
    h += '<p class="phase"><b>按预算分期：</b>' + esc(m.phaseNote) + '</p>';
    if (m.security) h += '<p class="phase sec"><b>数据安全：</b>' + esc(m.security) + '</p>';
    h += '<div class="basis"><b>价格怎么算</b>';
    h += '<p>实施费 = 人天 × <b>' + fmtN(R.devDay) + ' 元/人天</b>。' + fmtN(R.devDay) + ' = 武汉软件开发基准人月费率 ' + fmtN(R.devMonth) + ' 元 ÷ 21.75 天（P50，含人力成本、管理分摊和合理利润，含税）。来源：' + link('csbmk') + '。计价方式参照 ' + link('gbt') + '：费用 = 工作量 × 人月费率 + 直接非人力成本。</p>';
    h += '<p>人天怎么来：每个智能体按“需求梳理、资料整理、搭建与提示词、系统对接、测试、培训试运行、项目管理”七项估算。轻量 8–16 人天，中等 16–32 人天，较重 32–60 人天，再按第一版范围取值。</p>';
    h += '<p>首年运行 = 云服务器 ' + fmtN(R.server[0]) + '–' + fmtN(R.server[1]) + ' 元/年（4 核 8G，多个智能体共用；' + link('ecs') + '）+ 模型调用（每月次数 × 每次 tokens × 单价；按 ' + link('ds') + ' deepseek-flash：输入 1–2 元/百万 tokens，输出 4–8 元/百万 tokens，空闲到高峰）+ 运维（每月 ' + m.ops[0] + '–' + m.ops[1] + ' 人天 × ' + R.opsDay + ' 元；' + R.opsDay + ' = 武汉软件运维基准 ' + fmtN(R.opsMonth) + ' 元 ÷ 21.75 天）。调用次数来自问诊中您给出的量；没有给出的按模板默认值估算。</p>';
    h += '<p>工期 = 人天 ÷（' + R.team + ' 人 × 每周 5 天），向上取整，再加 1–2 周试运行。万元金额下限向下、上限向上取整到 0.1 万。</p>';
    h += '<p>市场对照：服务商公开文章称中小企业轻量 Demo 约 5–15 万元、中等复杂度项目约 15–50 万元（' + link('mkt') + '）。本报告按武汉基准人天单价估算，并把第一版范围收窄，所以低于品牌服务商的整包价；找外部服务商时，可以用这张表核对对方报价的构成。</p></div>';
    h += '<h2>四、本周可以先做的三件事</h2><ol>' + m.next.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>';
    var g = reportGuard(h);
    h += '<h2>附录</h2><h3>A. 问答记录（企业原话，原样记录' + (imp ? '；摘自导入资料的已注明出处' : '') + '）</h3><table><thead><tr><th style="width:34px">#</th><th style="width:36%">问</th><th>答</th></tr></thead><tbody>';
    m.qa.forEach(function (x, i) {
      var fromDoc = x.src === 'import';
      h += '<tr><td>' + (i + 1) + '</td><td>' + esc(x.question) + '</td><td>' + (x.unknown ? '<span class="pending">不清楚（记为待补）</span>' : esc(x.answer) +
        (fromDoc ? '<br><span class="pending">（摘自导入资料' + (x.srcName ? '：' + esc(x.srcName) : '') + '）</span>' : '') +
        (expectClauses(x.answer).length ? '<br><span class="pending">（这是' + (fromDoc ? '资料里的说法' : '企业的期望') + '，不是本报告的承诺；报告只列试点要测量的指标）</span>' : '')) + '</td></tr>';
    });
    m.skipped.forEach(function (x) { h += '<tr><td>—</td><td>' + esc(QS[x.q].self) + '</td><td class="pending">自动跳过：' + esc(x.why) + '</td></tr>'; });
    h += '</tbody></table>';
    h += '<h3>B. 红线自检</h3><p>已逐句扫描正文 ' + g.n + ' 句，命中 ' + g.hits.length + ' 处。</p><p>判定规则：同一句里同时出现收益类词语和数字，或者出现担保效果的说法，就拦截并改写；只讲费用、人天、工期的句子不拦。企业原话和附录不计入。</p>';
    h += '<p class="rfoot">AI 快诊 v' + VERSION + ' · 价格依据链接需联网打开 · 企业信息仅用于本次诊断</p>';
    return h;
  }

  return {VERSION: VERSION, R: R, SRC: SRC, QS: QS, T: T, IND: IND, newSession: newSession, applyAnswer: applyAnswer, mergePatch: mergePatch, autoSkip: autoSkip, nextQ: nextQ, turnOf: turnOf, isSkipped: isSkipped, asked: asked,
    buildModel: buildModel, reportHTML: reportHTML, guardScan: guardScan, guardText: guardText, reportGuard: reportGuard, expectClauses: expectClauses, safeEcho: safeEcho, calcA: calcA, calcSet: calcSet, wan: wan, wk: wk, mmss: mmss, esc: esc, clip: clip,
    routeText: routeText, guessName: guessName, answerFits: answerFits, normNum: normNum, cnNum: cnNum, parseBudget: parseBudget, parseVolumes: parseVolumes, splitPains: splitPains, parseAI: parseAI, parseLead: parseLead, parseRedlines: parseRedlines, parseScale: parseScale, pickIndustry: pickIndustry,
    context: context, pickAgents: pickAgents, aiLevelText: aiLevelText, techText: techText, scaleText: scaleText, emptySlots: emptySlots};
}));
