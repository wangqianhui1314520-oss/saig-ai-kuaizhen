// AI 快诊 · 本机服务
// 提供页面、报告文件（PDF / Word / HTML）和可选的大模型能力（理解回答、润色措辞）。
// 大模型失败或未配置时，全部退回规则引擎，照样出报告。
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

import { extractAll, buildCorpus } from './extract.mjs';
import { initDb } from './db.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const K = require('./engine.js');
const SAMPLES = require('./samples.js');

/* ---------- 配置：.env（app/ 或上一级），环境变量优先 ---------- */
for (const p of [path.join(ROOT, '.env'), path.join(ROOT, '..', '.env')]) {
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] == null) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const PORT = +process.env.PORT || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const LLM = {
  base: (process.env.LLM_BASE_URL || '').replace(/\/+$/, ''),
  key: process.env.LLM_API_KEY || '',
  model: process.env.LLM_MODEL || '',
  fast: process.env.LLM_FAST_MODEL || '',
  off: /^(1|true|yes)$/i.test(process.env.LLM_OFF || '')
};
LLM.enabled = !!(LLM.base && LLM.key && LLM.model) && !LLM.off;

const DATA_DIR = process.env.KZ_DATA || path.join(ROOT, 'data');
const REPORTS = path.join(DATA_DIR, 'reports');
fs.mkdirSync(REPORTS, { recursive: true });
const PUBLIC = path.join(ROOT, 'public');
// SQLite 存档（Node 22.5+ 内置驱动；旧版 Node 自动退回“仅文件”模式）
const DB = await initDb(DATA_DIR);
// 前后端分离部署时设置 ALLOW_ORIGIN（如 http://localhost:5173），允许前端跨域调用 API；默认仅同源
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || '';

/* ---------- 浏览器（用于生成 PDF） ---------- */
const BROWSERS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'),
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean);
const BROWSER = BROWSERS.find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || '';

/* ---------- 大模型 ---------- */
async function chat(model, messages, { timeout = 30000, maxTokens = 1600, retried = false } = {}) {
  // 不传 temperature：部分网关模型（如 kimi-k3.1-pro）不接受自定义 temperature
  const t0 = Date.now();
  const r = await fetch(LLM.base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + LLM.key },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens }),
    signal: AbortSignal.timeout(timeout)
  });
  if (r.status === 429 && !retried && timeout - (Date.now() - t0) > 8000) {   // 网关限流：等 2 秒重试一次
    await new Promise(ok => setTimeout(ok, 2000));
    return chat(model, messages, { timeout: timeout - (Date.now() - t0), maxTokens, retried: true });
  }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return { text: j.choices?.[0]?.message?.content || '', model: j.model || model };
}
function parseJSON(text) {
  const t = String(text || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s < 0 || e <= s) return null;
  try { return JSON.parse(t.slice(s, e + 1)); } catch { return null; }
}
async function chatJSON(models, messages, opts) {
  const errs = [];
  for (const m of models.filter(Boolean)) {
    try { const r = await chat(m, messages, opts); const o = parseJSON(r.text); if (o) return { obj: o, model: r.model, errors: errs }; errs.push(m + '：返回格式不对'); }
    catch (e) { errs.push(m + '：' + (e.name === 'TimeoutError' ? '超时' : e.message)); }
  }
  return { obj: null, error: errs.join('；') };
}
let FAST = LLM.fast;
async function pickFastModel() {
  if (!LLM.enabled || FAST) return;
  try {
    const r = await fetch(LLM.base + '/models', { headers: { Authorization: 'Bearer ' + LLM.key }, signal: AbortSignal.timeout(8000) });
    const ids = ((await r.json()).data || []).map(x => x.id);
    FAST = ['deepseek-v4.1-flash', 'deepseek-flash', 'qwen3.8-flash'].find(x => ids.includes(x)) || LLM.model;
  } catch { FAST = LLM.model; }
}

const IND_LIST = K.IND.map(d => d[0]).join('/');
const SYS_LIST = '企业微信/钉钉/飞书/微信群/个人微信/微信/Excel/WPS/在线文档/收银系统/进销存/ERP/CRM/OA/财务软件/收费系统/MES/业务软件/美团/饿了么/抖音/大众点评/小红书/快手/淘宝/京东/拼多多/有赞/携程/小程序/公众号/官网/电话';
const DATA_LIST = '价目表/历史报价单/产品目录/销量数据/库存表/订单记录/SOP/制度手册/培训资料/工单台账/合同/客户资料/聊天记录/评价截图/排班表/技能表/财务数据/收费标准/菜单价目/图纸/课程资料/常见问题/案例库/模板库';

/* 逐题理解：只抽和当前问题有关的字段，输出短、速度快 */
const FIELDS = [
  'ind（' + IND_LIST + ' 之一）、detail（主营，12 字内）、staff、units、households、sku（数字）、unitWord（门店/小区/项目/校区等）',
  'detail（主营，12 字内）、ind（' + IND_LIST + ' 之一）',
  'pains（最费人的事，数组，最多 3 条，每条 30 字内，尽量用原话）',
  'volumes（数组，元素 {n 数字, unit 量词, per: day|week|month|year, ctx 原话片段 20 字内}）',
  'systems（数组，只能从 ' + SYS_LIST + ' 中选）、exportable（能否导出数据，布尔）',
  'data（数组，只能从 ' + DATA_LIST + ' 中选）、paper（资料是否有纸质的，布尔）',
  'ai（{level: none|personal|company, policy: none|some}）',
  'lead（谁来牵头，原话 20 字内）、tech（none 无技术人员|some 会基本工具|it 有 IT 或技术人员）',
  'budgetLo、budgetHi（第一期预算，单位元，数字）',
  'redlines（不能碰的数据或环节，数组，用原话）'
];
async function understand(body) {
  const q = Math.max(0, Math.min(9, +body.q || 0));
  const sys = '从企业对一个问题的回答里抽取信息。只输出一个 JSON 对象，不要解释；没提到的字段不要输出，不要猜。字段：' + FIELDS[q] +
    '；noted（给企业看的“已记下”标签，2–3 个，每个 14 字内，格式如“系统 · 企业微信”）。';
  const user = '问题：' + String(body.question || '').slice(0, 200) + '\n回答：' + String(body.answer || '').slice(0, 800);
  const t0 = Date.now();
  const r = await chatJSON([FAST, LLM.model], [{ role: 'system', content: sys }, { role: 'user', content: user }], { timeout: 12000, maxTokens: 1500 });
  return { ok: !!r.obj, patch: r.obj, model: r.model || '', ms: Date.now() - t0, error: r.error };
}

/* 报告润色：只改措辞，不改名称、价格、工期；任何字段不合格就用规则版本 */
function numbersIn(s) { return (String(s).match(/\d+(?:\.\d+)?/g) || []); }
async function polish(session, model) {
  const sl = session.slots;
  const facts = {
    企业: model.name, 行业: sl.ind + (sl.detail ? '（' + sl.detail + '）' : ''), 规模: K.scaleText(sl), 流程: sl.flow, 痛点: sl.pains.map(p => p.text),
    量: sl.volumes.map(v => v.ctx), 系统: sl.systems, 资料: sl.data, AI使用: K.aiLevelText(sl.ai.level), 牵头: sl.lead, 技术: K.techText(sl.tech), 预算: sl.budgetText, 节奏: sl.timeline, 红线: sl.redlines
  };
  const agents = model.agents.map(a => ({ 名称: a.n, 定位: a.tag, 痛点原话: a.q, why: a.why, flow: a.flow, doo: a.doo }));
  const sys = '你是企业 AI 落地顾问，正在给一家企业写诊断报告里的几段话。只输出一个 JSON 对象。' +
    '要求：1. 只能使用“企业事实”里出现的信息，不得编造系统、人数、数量或金额；2. 严禁出现任何收益数字或效果承诺，例如提升、节省、降低、缩短多少，回本、ROI、保证、确保；' +
    '3. 不改智能体名称、价格、工期；flow 里出现的系统和渠道名称必须与初稿一致（初稿写企业微信就写企业微信），不要换成别的工具；4. 简体中文，短句，具体到这家企业的岗位和业务；5. 字数：findings 每条 90 字内，why 90 字内，flow 每步 50 字内，doo 40 字内。' +
    '输出格式：{"findings":[3 条],"agents":[{"why":"","flow":["","","",""],"doo":""}, 共 ' + agents.length + ' 个，顺序与输入一致]}';
  const user = '企业事实：' + JSON.stringify(facts) + '\n规则引擎已写好的初稿（请在此基础上改得更贴合这家企业）：' + JSON.stringify({ findings: model.findings, agents });
  const t0 = Date.now();
  const first = process.env.LLM_POLISH_MODEL || FAST;
  const order = [first, first, LLM.model].filter(Boolean);   // 快模型重试一次，再换备用模型
  const r = await chatJSON(order, [{ role: 'system', content: sys }, { role: 'user', content: user }], { timeout: 40000, maxTokens: 4000 });
  if (!r.obj) return { used: false, error: r.error, ms: Date.now() - t0 };
  // 允许出现的数字：企业原话、规则初稿里已有的
  const allowed = new Set(numbersIn(JSON.stringify(session.turns.map(t => t.answer))).concat(numbersIn(JSON.stringify({ f: model.findings, a: agents }))));
  const ok = (s, max) => typeof s === 'string' && s.trim().length >= 4 && s.length <= max && !K.guardScan(s).hits.length && numbersIn(s).every(n => allowed.has(n));
  const out = { findings: null, agents: [], used: true, model: r.model, ms: Date.now() - t0, rejected: 0 };
  if (Array.isArray(r.obj.findings) && r.obj.findings.length === 3 && r.obj.findings.every(f => ok(f, 110))) out.findings = r.obj.findings.map(s => s.trim());
  else out.rejected++;
  (r.obj.agents || []).slice(0, model.agents.length).forEach((a, i) => {
    const o = {};
    if (ok(a && a.why, 110)) o.why = a.why.trim(); else out.rejected++;
    if (a && Array.isArray(a.flow) && a.flow.length === 4 && a.flow.every(f => ok(f, 60))) o.flow = a.flow.map(s => s.trim()); else out.rejected++;
    if (ok(a && a.doo, 50)) o.doo = a.doo.trim(); else out.rejected++;
    out.agents[i] = o;
  });
  return out;
}

/* ---------- 一键导入企业资料 ---------- */
// 图片：除了本机 OCR，再请能看图的大模型抄一遍文字（聊天截图能分清谁说的）
async function visionOCR(buf, mime) {
  const model = process.env.LLM_VISION_MODEL || LLM.model;
  const r = await chat(model, [{ role: 'user', content: [
    { type: 'text', text: '把图片里的文字按阅读顺序完整抄写出来。聊天截图：每条消息一行，前面标出说话人（看不出名字就写“对方”或“我”）。表格：每行一行，单元格用 | 分隔。只输出图片里原有的文字，不要解释、不要总结、不要补充。' },
    { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + buf.toString('base64') } }
  ] }], { timeout: 25000, maxTokens: 3000 });
  return r.text;
}
// 把资料整理成“企业对 10 个问诊问题的回答”：只用资料里写到的；出现资料里没有的数字就不用。
// 提示词越长，快模型的隐藏推理越久，所以写得很短；10 个问题拆成两组并行，更快，也更少漏题。
const ROUTE_Q = ['公司概况：做什么业务、多少人或多少家门店', '客户从哪来、一单生意从接单到交付怎么走', '最费人、易出错、依赖老员工的事（只写资料里说到的问题）', '这些事的量：每天、每周或每月多少单、多少条',
  '在用的系统和工具、能不能导出数据', '现成的资料和数据：只列资料名称，如手册、制度、价目表、台账、历史单据', '公司里用 AI 的情况和规定', '谁来牵头、有没有技术人员', '第一期预算和希望多久用上', '顾虑、不能碰的数据或环节'];
const ROUTE_SYS = '把企业资料整理成企业对问诊问题的回答。资料里表格用 | 分隔，图片是文字识别结果，可能有错字。规则：只用资料里明确写到的；没提到的题不输出；用“我们……”的口吻，每题 80 字内，数字照抄带单位；多件事用分号隔开；不写宣传口径里的效果数字（如提升 30%、直降 20%、几个月回本）；不写“资料里提到”这类说明。只输出 JSON：{"name":"企业名称或null","answers":[{"q":题号,"text":"回答","src":资料编号}]}';
const META = /资料(里|中|上)?(只|仅|未|没有|没|并未)?(明确)?(提到|提及|说明|写到|写明|显示)|未提及|没有提到/;
// 对冲请求：第一次 15 秒还没回来就再发一次，谁先回来用谁；第一次失败则马上重试
function hedge(make, delay) {
  return new Promise(resolve => {
    let done = false, started = 0, finished = 0, last = null, timer;
    const start = () => { started++; make().then(onDone, e => onDone({ obj: null, error: String((e && e.message) || e) })); };
    const onDone = r => {
      finished++;
      if (done) return;
      if (r && r.obj) { done = true; clearTimeout(timer); return resolve(r); }
      last = r;
      if (started < 2) { clearTimeout(timer); start(); }
      else if (finished >= started) { done = true; resolve(last); }
    };
    start();
    timer = setTimeout(() => { if (!done && started < 2) start(); }, delay);
  });
}
async function llmRoute(corpus, nDocs, models) {
  const t0 = Date.now(), nums = new Set(numbersIn(K.normNum(corpus)));
  const half = qs => hedge(() => chatJSON(models || [FAST], [{ role: 'system', content: ROUTE_SYS }, { role: 'user', content: '问题：\n' + qs.map(i => (i + 1) + '. ' + ROUTE_Q[i]).join('\n') + '\n\n资料：\n' + corpus }], { timeout: 30000, maxTokens: 3000 }), 15000);
  const parts = await Promise.all([half([0, 1, 2, 3, 4]), half([5, 6, 7, 8, 9])]);
  if (!parts.some(p => p.obj && Array.isArray(p.obj.answers))) return { error: parts.map(p => p.error).filter(Boolean).join('；') || '返回格式不对', ms: Date.now() - t0 };
  const answers = Array(10).fill(null); let dropped = 0, name = '', model = '';
  parts.forEach((p, k) => {
    if (!p.obj || !Array.isArray(p.obj.answers)) return;
    model ||= p.model;
    if (!name && typeof p.obj.name === 'string') name = p.obj.name.trim();
    for (const a of p.obj.answers) {
      const q = Math.round(+(a && a.q)) - 1;
      if (!(q >= k * 5 && q < k * 5 + 5) || answers[q]) continue;
      const text = String((a && a.text) || '').split(/(?<=[；;。])/).filter(c => !META.test(c)).join('').replace(/[；;，,]\s*$/, '').trim();
      if (text.length < 4 || /^(无|没有|null|不详)$/i.test(text)) continue;
      if (!numbersIn(K.normNum(text)).every(n => nums.has(n)) || !K.answerFits(q, text)) { dropped++; continue; }
      const src = Math.round(+(a && a.src));
      answers[q] = { text: K.clip(text, 220), src: src >= 1 && src <= nDocs ? src : null };
    }
  });
  const flat = corpus.replace(/\s/g, ''), nm = name.replace(/\s/g, '');
  return { answers, name: nm.length >= 2 && nm.length <= 30 && !/^null$/i.test(nm) && flat.includes(nm.replace(/[（(]虚构[）)]$/, '')) ? name : '', model, ms: Date.now() - t0, dropped,
    failed: parts.map((p, k) => p.obj && Array.isArray(p.obj.answers) ? -1 : k).filter(k => k >= 0) };
}
async function importDocs(body) {
  const t0 = Date.now();
  const files = (Array.isArray(body.files) ? body.files : []).slice(0, 30)
    .map(f => ({ name: String((f && f.name) || '资料').replace(/[\\/]/g, '_').slice(0, 120), buf: Buffer.from(String((f && f.data) || ''), 'base64') }))
    .filter(f => f.buf.length);
  const ex = await extractAll({ files, text: String(body.text || '').slice(0, 200000), url: String(body.url || '').slice(0, 2000) },
    { browser: BROWSER, vision: LLM.enabled ? visionOCR : null });
  const view = ex.docs.map(d => ({ name: d.name, kind: d.kind, chars: d.chars, ok: d.ok, note: d.note }));
  const good = ex.docs.filter(d => d.ok && d.text);
  if (!good.length) return { ok: false, docs: view, error: '没有从资料里读到文字', ms: Date.now() - t0 };
  const corpus = buildCorpus(good);
  const byRules = () => {   // 规则兜底：每份资料按关键词分到各题，注明出处
    const answers = Array(10).fill(null);
    good.forEach((d, i) => K.routeText(d.text).answers.forEach((t, q) => {
      if (!t) return;
      if (!answers[q]) answers[q] = { text: t, src: i + 1 };
      else if (answers[q].text.length < 120) answers[q].text = K.clip(answers[q].text + '；' + t, 220);
    }));
    return answers;
  };
  let route = null, llm = { used: false };
  if (LLM.enabled) {
    const r = await llmRoute(corpus, good.length);
    if (r.answers && r.answers.some(Boolean)) {
      route = r; llm = { used: true, model: r.model, ms: r.ms, dropped: r.dropped };
      if (r.failed.length) { const ra = byRules(); r.failed.forEach(k => { for (let q = k * 5; q < k * 5 + 5; q++) if (!r.answers[q]) r.answers[q] = ra[q]; }); llm.partial = true; }
    } else llm = { used: false, error: r.error || '大模型没有整理出内容' };
  }
  if (!route) route = { answers: byRules(), name: '' };
  const answers = route.answers.map(a => a ? { text: a.text, src: a.src ? good[a.src - 1].name : (good.length === 1 ? good[0].name : '') } : null);
  return { ok: true, name: route.name || K.guessName(corpus), answers, docs: view, chars: corpus.length, llm, ms: Date.now() - t0, extractMs: ex.ms };
}

/* ---------- 报告文件 ---------- */
const REPORT_CSS = fs.readFileSync(path.join(PUBLIC, 'report.css'), 'utf8');
function safeName(s) { return String(s || '企业').replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 30) || '企业'; }
function stamp(d = new Date()) { const p = n => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); }
function standalone(m) {
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + K.esc(m.name) + ' · AI 快诊报告</title><style>' + REPORT_CSS + '</style></head><body class="kz-print"><article class="paper">' + m.html + '</article></body></html>';
}
function wordDoc(m) {
  const css = 'body{font-family:"Microsoft YaHei",sans-serif;font-size:10.5pt;line-height:1.6}h1{font-size:18pt}h2{font-size:14pt;color:#1f3a5f;border-bottom:1px solid #ccc}h3{font-size:12pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:4pt 6pt;vertical-align:top}th{background:#f2f0ea}.disc{background:#fbf4e6;padding:6pt}.why{background:#f6f4ee;padding:6pt}.acard{border:1px solid #999;padding:8pt;margin:10pt 0}.lab{font-weight:bold;display:block;margin-top:6pt}.tag{border:1px solid #ccc;padding:0 4pt;margin-right:4pt}.no{font-weight:bold;margin-right:6pt}.basis{background:#f4f6fa;padding:8pt}.phase{background:#def0e9;padding:6pt}.pending{color:#8a8476}.qref{color:#8a8476}';
  return '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>' + K.esc(m.name) + ' AI 快诊报告</title><style>' + css + '</style></head><body>' + m.html + '</body></html>';
}
function runPDF(htmlFile, pdfFile) {
  return new Promise(resolve => {
    if (!BROWSER) return resolve(false);
    const prof = path.join(DATA_DIR, 'chrome-profile');
    const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--no-pdf-header-footer', '--print-to-pdf-no-header', '--virtual-time-budget=4000',
      '--user-data-dir=' + prof, '--print-to-pdf=' + pdfFile, pathToFileURL(htmlFile).href];
    const p = spawn(BROWSER, args, { stdio: 'ignore', windowsHide: true });
    const t = setTimeout(() => { try { p.kill(); } catch {} }, 45000);
    p.on('exit', () => { clearTimeout(t); resolve(fs.existsSync(pdfFile) && fs.statSync(pdfFile).size > 1000); });
    p.on('error', () => { clearTimeout(t); resolve(false); });
  });
}
async function makeReport(session, opts = {}) {
  if (!session || !Array.isArray(session.turns) || !session.slots) throw httpError(400, '会话数据不完整');
  if (session.turns.length > 10) throw httpError(400, '问题数超过 10 个');
  if (opts.name) session.name = String(opts.name).slice(0, 30);
  let model = K.buildModel(session);
  let llm = { used: false }, over;
  if (LLM.enabled && opts.polish !== false) {
    const p = await polish(session, model);
    if (p.used) { llm = { used: true, model: p.model, ms: p.ms, rejected: p.rejected }; over = { findings: p.findings || undefined, agents: p.agents, llm }; }
    else llm = { used: false, error: p.error, ms: p.ms };
  }
  if (!session.sim) session.endedAt = Date.now();   // 问诊用时算到报告生成完成
  model = K.buildModel(session, over);
  if (model.guard.hits.length) {   // 兜底：任何命中都回到规则版本
    llm = { used: false, error: '红线自检未通过，已改用规则版本' };
    model = K.buildModel(session);
  }
  const id = String(session.id || 'KZ').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'KZ';
  const dir = path.join(REPORTS, id);
  await fsp.mkdir(dir, { recursive: true });
  const base = safeName(model.name) + '_AI快诊报告_' + stamp(new Date(session.endedAt || Date.now()));
  const files = { html: base + '.html', doc: base + '.doc', pdf: base + '.pdf', json: '问答记录.json' };
  await fsp.writeFile(path.join(dir, files.html), standalone(model), 'utf8');
  await fsp.writeFile(path.join(dir, files.doc), '\ufeff' + wordDoc(model), 'utf8');
  await fsp.writeFile(path.join(dir, files.json), JSON.stringify({ session, report: { asked: model.asked, skipped: model.skipped, secs: model.secs, guard: model.guard, llm } }, null, 2), 'utf8');
  const pdfOK = await runPDF(path.join(dir, files.html), path.join(dir, files.pdf));
  if (!pdfOK) delete files.pdf;
  const url = name => '/files/' + id + '/' + encodeURIComponent(name);
  const fileUrls = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, url(v)]));
  DB.saveReport({ id, name: model.name, createdAt: session.endedAt || Date.now(), secs: model.secs, asked: model.asked,
    guardN: model.guard.n, guardHits: model.guard.hits.length, llmModel: llm.used ? llm.model : '', files: fileUrls });
  return { id, name: model.name, html: model.html, guard: model.guard, asked: model.asked, secs: model.secs, llm,
    files: fileUrls, dir };
}

/* ---------- HTTP ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.pdf': 'application/pdf', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8' };
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'";
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP, ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit = 1 << 20) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > limit) { reject(httpError(413, '请求太大')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(httpError(400, 'JSON 格式错误')); } });
    req.on('error', reject);
  });
}
function requireObject(b) { if (!b || typeof b !== 'object' || Array.isArray(b)) throw httpError(400, '请求体应为 JSON 对象'); return b; }
async function serveFile(res, file, download) {
  try {
    const st = await fsp.stat(file);
    if (!st.isFile()) throw 0;
    const ext = path.extname(file).toLowerCase();
    const extra = download ? { 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(path.basename(file)) } : {};
    send(res, 200, await fsp.readFile(file), TYPES[ext] || 'application/octet-stream', extra);
  } catch { send(res, 404, { error: '找不到文件' }); }
}
const STATIC = { '/': 'public/index.html', '/index.html': 'public/index.html', '/report.css': 'public/report.css', '/theme-init.js': 'public/theme-init.js', '/engine.js': 'engine.js', '/samples.js': 'samples.js', '/favicon.svg': 'public/favicon.svg' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  // 分离部署：仅当配置了 ALLOW_ORIGIN 且请求来源匹配时，才放开跨域
  if (ALLOW_ORIGIN && req.headers.origin === ALLOW_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', ALLOW_ORIGIN);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }
  try {
    if (req.method === 'GET' && STATIC[u.pathname]) return serveFile(res, path.join(ROOT, STATIC[u.pathname]), false);
    // v2 前端构建产物（Vite → public/assets/）；文件名白名单字符，防目录穿越
    const am = u.pathname.match(/^\/assets\/([A-Za-z0-9._-]+)$/);
    if (req.method === 'GET' && am) return serveFile(res, path.join(PUBLIC, 'assets', am[1]), false);
    if (req.method === 'GET' && u.pathname === '/api/status') {
      return send(res, 200, { version: K.VERSION, llm: { enabled: LLM.enabled, model: LLM.enabled ? LLM.model : '', fast: LLM.enabled ? FAST : '', polish: LLM.enabled ? (process.env.LLM_POLISH_MODEL || FAST) : '' }, pdf: !!BROWSER, db: DB.enabled, samples: SAMPLES.map(s => s.name), import: { ocr: process.platform === 'win32', vision: LLM.enabled } });
    }
    /* 会话存档：刷新页面后可继续上次问诊（SQLite；旧版 Node 无库时返回 not found） */
    if (req.method === 'POST' && u.pathname === '/api/session') {
      const b = requireObject(await readBody(req, 4 << 20));
      const id = String(b.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24);
      if (!id || !b.state || typeof b.state !== 'object') throw httpError(400, '会话存档数据不完整');
      return send(res, 200, { ok: DB.saveSession(id, String(b.name || '').slice(0, 30), String(b.phase || '').slice(0, 12), b.state), db: DB.enabled });
    }
    const sm = u.pathname.match(/^\/api\/session\/([A-Za-z0-9_-]{1,24})$/);
    if (req.method === 'GET' && sm) {
      const r = DB.loadSession(sm[1]);
      return r ? send(res, 200, r) : send(res, 404, { error: '没有这个会话存档' });
    }
    if (req.method === 'GET' && u.pathname === '/api/reports') {
      return send(res, 200, { db: DB.enabled, reports: DB.listReports(+u.searchParams.get('limit') || 50) });
    }
    if (req.method === 'POST' && u.pathname === '/api/import') {
      const b = requireObject(await readBody(req, 120 << 20));
      return send(res, 200, await importDocs(b));
    }
    const im = u.pathname.match(/^\/import-samples\/([^/]+)$/);
    if (req.method === 'GET' && im) {
      const name = decodeURIComponent(im[1]);
      if (name.includes('..') || /[\\/]/.test(name)) return send(res, 400, { error: '文件名不合法' });
      return serveFile(res, path.join(PUBLIC, 'import-samples', name), false);
    }
    if (req.method === 'POST' && u.pathname === '/api/understand') {
      if (!LLM.enabled) return send(res, 200, { ok: false, reason: '未配置大模型' });
      const b = requireObject(await readBody(req));
      return send(res, 200, await understand(b));
    }
    if (req.method === 'POST' && u.pathname === '/api/report') {
      const b = requireObject(await readBody(req, 2 << 20));
      const r = await makeReport(b.session, { name: b.name, polish: b.polish });
      delete r.dir;
      return send(res, 200, r);
    }
    const fm = u.pathname.match(/^\/files\/([A-Za-z0-9_-]{1,24})\/([^/]+)$/);
    if (req.method === 'GET' && fm) {
      const name = decodeURIComponent(fm[2]);
      if (name.includes('..') || /[\\/]/.test(name)) return send(res, 400, { error: '文件名不合法' });
      return serveFile(res, path.join(REPORTS, fm[1], name), u.searchParams.get('view') !== '1');
    }
    send(res, 404, { error: '没有这个地址' });
  } catch (e) {
    const status = e && Number.isInteger(e.status) && e.status >= 400 && e.status < 600 ? e.status : 500;
    send(res, status, { error: String(e && e.message || e) });
  }
});

export { makeReport, understand, importDocs, llmRoute, pickFastModel, LLM, BROWSER };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await pickFastModel();
  server.listen(PORT, HOST, () => {
    const lan = HOST === '0.0.0.0' ? Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => 'http://' + i.address + ':' + PORT + '/') : [];
    console.log('AI 快诊已启动：http://' + (HOST === '0.0.0.0' ? '127.0.0.1' : HOST) + ':' + PORT + '/');
    if (lan.length) console.log('同一局域网的手机可以打开：' + lan.join('  '));
    console.log('大模型：' + (LLM.enabled ? '逐题理解和润色用 ' + (process.env.LLM_POLISH_MODEL || FAST) + '，备用 ' + LLM.model : '未配置，使用规则引擎'));
    console.log('PDF：' + (BROWSER ? '可用（' + path.basename(BROWSER) + '）' : '未找到 Chrome/Edge，只能下载 Word 和 HTML'));
    console.log('存档：' + (DB.enabled ? 'SQLite（' + DB.file + '），刷新页面可继续上次问诊' : '当前 Node 不支持内置 SQLite，报告仍保存为文件（建议 Node 22.5+）'));
    console.log('关闭这个窗口即退出。');
    if (process.env.KZ_OPEN === '1') {
      const url = 'http://127.0.0.1:' + PORT + '/';
      const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
      try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch {}
    }
  });
  server.on('error', e => {
    console.error(e.code === 'EADDRINUSE' ? '端口 ' + PORT + ' 已被占用：可能已经启动过一个，请直接打开 http://127.0.0.1:' + PORT + '/ ，或关闭旧窗口后重试。' : '启动失败：' + e.message);
    process.exitCode = 1;
  });
}
