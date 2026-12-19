// 诊断引擎自测：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const K = require('../engine.js');
const S = require('../samples.js');

function run(answers, opt = {}) {
  const s = K.newSession({ name: opt.name || '测试企业', sim: true });
  let t = Date.UTC(2026, 11, 18, 2, 0, 0); s.startedAt = t; let qi, n = 0;
  while ((qi = K.nextQ(s)) >= 0 && n < 20) {
    n++; t += 60000;
    const a = answers[qi];
    K.applyAnswer(s, qi, a === '不清楚' ? '' : a, { at: t, unknown: a === '不清楚' });
  }
  s.endedAt = t + 20000;
  return { s, m: K.buildModel(s) };
}

test('中文数字与预算解析', () => {
  assert.equal(K.cnNum('三百二十'), 320);
  assert.equal(K.cnNum('一万五'), 15000);
  assert.equal(K.cnNum('七十'), 70);
  assert.match(K.normNum('员工七十来个，九千户'), /70来个，9000户/);
  assert.deepEqual(K.parseBudget('第一期 3 到 5 万吧'), { lo: 30000, hi: 50000 });
  assert.deepEqual(K.parseBudget('5 万以内'), { lo: 0, hi: 50000 });
  assert.equal(K.parseBudget('8 万左右').label, '约 8 万');
  assert.deepEqual(K.parseBudget('两三万'), { lo: 20000, hi: 30000 });
  assert.equal(K.parseBudget('还没想好'), null);
});

test('三家虚构企业：10 问以内、3 个智能体、价格与分期', () => {
  const expect = {
    '巷口早点（虚构）': { agents: ['评价回复助手', '门店备料建议助手', '新员工 SOP 陪练助手'], impl: '3.9–6.6 万元', phase: 2 },
    '青澜物业（虚构）': { agents: ['报事报修分派助手', '业主咨询问答助手', '物业费提醒沟通助手'], impl: '6.7–11.0 万元', phase: 3 },
    '恒固五金建材（虚构）': { agents: ['询价单识别与报价助手', '订单跟单助手', '产品知识与替代型号助手'], impl: '4.8–7.7 万元', phase: 1 }
  };
  for (const sp of S) {
    const { m } = run(sp.answers, { name: sp.name });
    const e = expect[sp.name];
    assert.ok(m.asked <= 10, sp.name + ' 问题数');
    assert.deepEqual(m.agents.map(a => a.n), e.agents, sp.name + ' 智能体');
    assert.equal(K.wan(m.all.impl), e.impl, sp.name + ' 实施费');
    assert.equal(m.phase.idx.length, e.phase, sp.name + ' 第一期个数');
    assert.equal(m.phase.fits, true, sp.name + ' 第一期在预算内');
    assert.equal(m.guard.hits.length, 0, sp.name + ' 红线');
    for (const sec of ['一、现状', '二、三个可落地的智能体', '三、工期与价格区间', '价格怎么算', '红线自检', '本周可以先做的三件事']) assert.ok(m.html.includes(sec), sp.name + ' 缺少 ' + sec);
    for (const a of m.agents) for (const k of ['why', 'connect', 'data', 'guard', 'doo', 'dont', 'verify', 'risk']) assert.ok(a[k] && a[k].length > 4, a.n + ' 缺少 ' + k);
  }
});

test('不同行业、信息很少、大量“不清楚”时也能出报告', () => {
  const cases = [
    ['我们是一家律师事务所，20 个律师。', '老客户介绍为主。', '合同审查量大；客户咨询的问题很多是重复的；案件进度靠 Excel 跟，容易漏。', '每周 30 份合同，咨询每天 50 条。', '用钉钉和 WPS。', '有合同模板库和案例，都是电子版。', '律师自己用 Kimi，没规定。', '合伙人牵头，没有 IT。', '10 万左右，两个月内。', '客户材料不能外传。'],
    ['做外贸的。', '不清楚', '就是忙，事情多。', '不清楚', '用微信和邮件。', '不清楚', '不清楚', '不清楚', '还没想好。', '没有特别的。'],
    ['不清楚', '不清楚', '不清楚', '不清楚', '不清楚', '不清楚', '不清楚', '不清楚', '不清楚', '不清楚']
  ];
  for (const c of cases) {
    const { m } = run(c);
    assert.ok(m.asked <= 10);
    assert.equal(m.agents.length, 3);
    assert.equal(m.guard.hits.length, 0);
    assert.ok(m.all.total[0] > 0 && m.all.total[1] >= m.all.total[0]);
  }
});

test('第一个回答信息量大时自动跳过，问题更少', () => {
  const ans = ['我们是青柠物业，管 5 个小区，员工 120 人，客服都在用企业微信，物业收费系统能导出数据，预算 8 万左右。', '业主打电话或者在业主群里报修。', '报修经常漏单；业主问停车缴费的问题很多；催费靠打电话。', '报修每天 60 单，咨询每天 200 条，欠费 300 户。', '—', '有业主手册、收费标准、维修台账。', '没人用。', '客服主管牵头，没有 IT。', '—', '业主信息不能外泄。'];
  const { m } = run(ans);
  assert.ok(m.asked < 10, '应少于 10 问，实际 ' + m.asked);
  assert.ok(m.skipped.length >= 1);
});

test('红线：收益数字和担保说法被拦截，费用与工期放行', () => {
  const bad = ['上线后客服效率提升 30%', '每年节省人力成本约 5 万元', '预计 3 个月回本', '保证效率提高', '按人月费率估算，可降低 30% 成本', '上线后带来 10 万利润', 'ROI 达到 200%'];
  const ok = ['首版实施约 10–16 人天，工期 2–3 周', '试点期记录每天回复条数，不预设目标值', '我们不承诺具体的收益数字', '1,095 = 武汉软件开发基准人月费率 23,806 元 ÷ 21.75 天（含合理利润）', '第一期含首年运行约 2.5–4.8 万元'];
  for (const s of bad) assert.equal(K.guardScan(s).hits.length, 1, '应拦截：' + s);
  for (const s of ok) assert.equal(K.guardScan(s).hits.length, 0, '应放行：' + s);
});

test('企业自己说出收益期望时：附录标注为期望，正文不出现承诺', () => {
  const ans = S[0].answers.slice();
  ans[9] = '最担心花了钱没效果，你们能不能保证效率提升 30%，三个月回本？顾客信息不能外泄。';
  const { m } = run(ans);
  assert.equal(m.guard.hits.length, 0, '正文红线自检应为 0');
  assert.ok(m.html.includes('这是企业的期望，不是本报告的承诺'), '附录应标注企业期望');
  assert.ok(m.html.includes('顾客信息不能外泄'), '真正的红线要保留');
});

test('企业在任何一问里说出收益数字：正文（含引号里的原话）一律不出现', () => {
  const probes = [
    [1, '我们想把转化率提升 20%，客户主要从抖音来，加微信成交。'],
    [2, '人工太贵了，希望一年节省 10 万；差评回得慢；备料靠经验。'],
    [3, '一天 600 单，每天能省 3 个人就好了。'],
    [7, '老板牵头，要求三个月回本。'],
    [8, '预算 5 万左右，最好半年回本。'],
    [9, '一定要保证效率提高一倍，顾客信息不能外泄。']
  ];
  const BAD = /提升\s*20|节省\s*10|省\s*3\s*个人|三个月回本|半年回本|提高一倍|保证效率/;
  for (const [q, text] of probes) {
    const ans = S[0].answers.slice(); ans[q] = text;
    const { s, m } = run(ans);
    const body = m.html.split('<h2>附录</h2>')[0].replace(/<[^>]+>/g, ' ');
    assert.equal(m.guard.hits.length, 0, '第 ' + (q + 1) + ' 问：红线自检应为 0');
    assert.ok(!BAD.test(body), '第 ' + (q + 1) + ' 问：正文出现了企业的收益期望 → ' + (body.match(BAD) || [''])[0]);
    assert.ok(m.html.includes(text.replace(/。$/, '').slice(0, 8)), '第 ' + (q + 1) + ' 问：附录应保留原话');
    for (const t of s.turns) for (const x of t.noted) assert.equal(K.guardScan(x).hits.length, 0, '聊天标签不应回显收益数字：' + x);
  }
});

test('规则抽取和大模型理解的红线合并后不重复', () => {
  const s = K.newSession({ name: 't', sim: true });
  K.applyAnswer(s, 9, '顾客信息不能外泄，回复里不能乱答应赔钱。', { at: Date.now() });
  K.mergePatch(s, { redlines: ['顾客信息不能外泄', '回复里不能乱答应赔钱', '顾客信息不能外泄。'] });
  assert.deepEqual(s.slots.redlines, ['顾客信息不能外泄，回复里不能乱答应赔钱']);
  const m = K.buildModel(s);
  assert.equal((m.html.match(/顾客信息不能外泄/g) || []).length, (m.html.split('<h2>附录</h2>')[1].match(/顾客信息不能外泄/g) || []).length + 1 + m.agents.length + 1, '现状红线 1 次、发现 1 次、每张卡 1 次');
});

test('红线自检也认中文数字', () => {
  for (const x of ['预计三个月回本', '一年能省两个人', '每天节省两小时', '人力成本降低一半', '效率翻一番', '回本周期三到六个月']) assert.equal(K.guardScan(x).hits.length, 1, '应拦截：' + x);
  for (const x of ['统一的 AI 工具', '一年运行费约 0.5 万元', '试点 2–3 周', '湖北省三家门店', '每天 300 单，效率低']) assert.equal(K.guardScan(x).hits.length, x === '每天 300 单，效率低' ? 1 : 0, '判断有误：' + x);
});

test('价格常数与来源', () => {
  assert.equal(K.R.devDay, 1095);
  assert.equal(K.R.opsDay, 881);
  for (const k of ['csbmk', 'gbt', 'ds', 'ecs', 'mkt']) assert.match(K.SRC[k][1], /^https?:\/\//);
});
