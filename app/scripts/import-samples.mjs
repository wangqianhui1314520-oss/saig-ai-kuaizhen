// 生成“一键导入”的样例资料（企业、人物、数据均为虚构）：
// 青澜物业 · Word 情况介绍；巷口早点 · Excel 经营表 + 老板聊天截图；恒固五金建材 · PDF 宣传册。
// 输出到 public/import-samples/（页面里一键试用）和 交付资料/导入样例/。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zipWrite } from '../extract.mjs';
import { BROWSER } from '../server.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'public', 'import-samples');
const COPY = path.join(ROOT, '..', '交付资料', '导入样例');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(COPY, { recursive: true });
const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const save = (name, buf) => { fs.writeFileSync(path.join(OUT, name), buf); fs.copyFileSync(path.join(OUT, name), path.join(COPY, name)); console.log('已生成：' + name + '（' + Math.round(buf.length / 1024) + ' KB）'); };

/* ---------- Word：青澜物业 ---------- */
function docx(blocks) {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const run = (t, o = {}) => '<w:r><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:hAnsi="Microsoft YaHei"/>' + (o.b ? '<w:b/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') + '<w:sz w:val="' + (o.sz || 22) + '"/></w:rPr><w:t xml:space="preserve">' + x(t) + '</w:t></w:r>';
  const para = (t, o = {}) => '<w:p><w:pPr><w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after ?? 120) + '"/>' + (o.center ? '<w:jc w:val="center"/>' : '') + '</w:pPr>' + run(t, o) + '</w:p>';
  const cell = (t, o = {}) => '<w:tc><w:tcPr><w:tcW w:w="' + (o.w || 4500) + '" w:type="dxa"/>' + (o.head ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F0EA"/>' : '') + '</w:tcPr>' + para(t, { b: o.head, after: 40 }) + '</w:tc>';
  const table = rows => '<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => '<w:' + b + ' w:val="single" w:sz="4" w:color="BBBBBB"/>').join('') + '</w:tblBorders></w:tblPr>' +
    rows.map((r, i) => '<w:tr>' + r.map(c => cell(c, { head: i === 0 })).join('') + '</w:tr>').join('') + '</w:tbl>';
  const body = blocks.map(b => b.table ? table(b.table) : para(b.t, b)).join('');
  return zipWrite([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
    { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>公司情况介绍（虚构）</dc:title><dc:creator>AI 快诊样例</dc:creator></cp:coreProperties>' },
    { name: 'word/document.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + W + '><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1300" w:bottom="1440" w:left="1300" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>' }
  ]);
}
const H = t => ({ t, b: true, sz: 26, color: '1F3A5F', before: 200 });
save('青澜物业（虚构）_公司情况介绍.docx', docx([
  { t: '青澜物业（虚构）公司情况介绍', b: true, sz: 36, center: true, after: 80 },
  { t: '说明：本资料中的企业、人物、数据均为虚构，仅用于演示。', sz: 18, color: '8A8476', center: true, after: 240 },
  H('一、公司概况'),
  { t: '青澜物业（虚构）是一家住宅物业服务企业，目前在管 12 个住宅小区，约 9000 户，员工约 320 人，其中客服 18 人、维修 40 人。' },
  H('二、日常服务流程'),
  { t: '业主有报修、咨询等需求时，会拨打客服电话、在小区业主群留言，或到前台登记。客服记录后派单给维修师傅，维修完成后由客服回访。' },
  H('三、目前遇到的问题'),
  { t: '1. 报修派单比较乱：电话、业主群、纸条多个渠道都有，经常漏单或重复派单。' },
  { t: '2. 业主咨询重复度高：停车、缴费、装修规定等问题反复问，客服接不过来。' },
  { t: '3. 催缴物业费全靠打电话，话术不统一，容易和业主起冲突。' },
  H('四、业务量（2026 年 11 月）'),
  { table: [['项目', '数量'], ['报修工单', '每天约 150 单'], ['业主咨询（电话 + 微信）', '每天约 400 条'], ['欠费户数', '约 900 户'], ['业主群', '30 多个']] },
  H('五、现有系统和资料'),
  { t: '物业收费系统可以导出 Excel；客服统一使用企业微信；维修台账是 Excel，近一年约 4 万条。' },
  { t: '另有《业主手册》、装修管理规定、收费标准，以及维修工技能表和排班表。' },
  H('六、项目对接'),
  { t: '本项目由客服部王经理（虚构）牵头，集团信息部有 2 名 IT 人员可以配合。' }
]));

/* ---------- Excel：巷口早点 ---------- */
function xlsx(sheets) {
  const col = i => String.fromCharCode(65 + i);
  const cellXml = (v, r, c, head) => {
    const ref = col(c) + r, s = head ? ' s="1"' : '';
    if (typeof v === 'number') return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>';
    return '<c r="' + ref + '" t="inlineStr"' + s + '><is><t xml:space="preserve">' + x(v) + '</t></is></c>';
  };
  const sheetXml = rows => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetFormatPr defaultRowHeight="18"/><cols>' +
    rows[0].map((_, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (i === 0 ? 22 : 16) + '" customWidth="1"/>').join('') + '</cols><sheetData>' +
    rows.map((r, i) => '<row r="' + (i + 1) + '">' + r.map((v, c) => v === '' ? '' : cellXml(v, i + 1, c, i === 0)).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map((s, i) => '<sheet name="' + x(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><name val="Microsoft YaHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F0EA"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>' }
  ];
  sheets.forEach((s, i) => files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s.rows) }));
  return zipWrite(files);
}
save('巷口早点（虚构）_门店经营数据.xlsx', xlsx([
  { name: '门店', rows: [
    ['门店（虚构）', '员工数', '日均外卖单', '堂食高峰', '备注'],
    ['汉正街店', 10, 90, '7:00-9:00', ''], ['江汉路店', 9, 85, '7:00-9:00', ''], ['光谷店', 11, 110, '7:00-9:30', '学生多'], ['徐东店', 8, 70, '7:00-9:00', ''],
    ['王家湾店', 8, 65, '7:00-9:00', ''], ['街道口店', 9, 75, '7:00-9:00', ''], ['积玉桥店', 7, 55, '7:00-8:30', ''], ['后湖店', 8, 50, '7:00-9:00', '新店'],
    ['合计', 70, 600, '', '堂食为主，外卖约占三成']] },
  { name: '外卖评价', rows: [
    ['周次（2026 年）', '美团评价', '饿了么评价', '差评和留言', '当天回复'],
    ['11 月第 1 周', 310, 180, 76, 38], ['11 月第 2 周', 295, 172, 81, 35], ['11 月第 3 周', 322, 190, 84, 40], ['11 月第 4 周', 301, 176, 79, 36]] },
  { name: '在用工具', rows: [
    ['工具', '用途', '能否导出'],
    ['收银系统', '堂食收银、每天销量', '能导出 Excel'], ['美团、饿了么商家后台', '外卖订单和评价', '后台查看'], ['抖音来客', '团购券', '后台查看'],
    ['微信群', '门店之间沟通', '—'], ['Excel', '备料表、排班表', '—']] }
]));

/* ---------- 浏览器渲染：聊天截图、PDF 宣传册 ---------- */
function render(html, file, args) {
  const tmp = path.join(os.tmpdir(), 'kz-sample-' + Date.now() + '.html'), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-prof-'));
  fs.writeFileSync(tmp, html, 'utf8');
  spawnSync(BROWSER, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--virtual-time-budget=3000', '--user-data-dir=' + prof, ...args(file), pathToFileURL(tmp).href], { timeout: 60000 });
  fs.rmSync(tmp, { force: true }); fs.rmSync(prof, { recursive: true, force: true });
  return fs.readFileSync(file);
}
if (!BROWSER) { console.log('没找到 Chrome / Edge，跳过截图和 PDF 样例'); process.exit(0); }
const chat = [
  ['顾问', '陈总好，想先了解一下，现在店里最头疼的是哪几件事？'],
  ['陈老板（虚构）', '最头疼三件事。第一是外卖差评回得慢，店长晚上才统一回，经常漏。'],
  ['陈老板（虚构）', '第二是备料全凭店长经验，周末一下雨，不是断货就是剩一堆。'],
  ['陈老板（虚构）', '第三是新员工培训靠老员工带，SOP 都是纸的，一共 12 份。每个月要招五到八个新人。'],
  ['顾问', '明白。店里现在有人用 AI 吗？谁来牵头比较合适？'],
  ['陈老板（虚构）', '运营小周用豆包写过活动文案，公司没什么规定。小周可以牵头，但她不懂技术，我们没有 IT。'],
  ['顾问', '第一期预算和时间有考虑吗？'],
  ['陈老板（虚构）', '第一期 3 到 5 万吧，最好一个月内先用上一个。'],
  ['陈老板（虚构）', '还有，顾客信息不能外泄，回复里不能乱答应赔钱。']
];
const chatHtml = '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#ededed;font:15px/1.55 "Microsoft YaHei",sans-serif;color:#111}header{background:#f7f7f7;border-bottom:1px solid #ddd;padding:14px;text-align:center;font-weight:600}' +
  '.m{display:flex;gap:9px;margin:14px 12px;align-items:flex-start}.m.me{flex-direction:row-reverse}.av{width:38px;height:38px;border-radius:6px;background:#8fa9c9;color:#fff;display:grid;place-items:center;font-size:13px;flex:none}.me .av{background:#c08a3e}' +
  '.b{max-width:270px;background:#fff;border-radius:6px;padding:8px 11px}.me .b{background:#a9e17b}.n{font-size:11px;color:#888;margin:0 0 3px}.t{text-align:center;color:#999;font-size:12px;margin:12px 0}</style>' +
  '<header>陈老板（虚构）· 巷口早点</header><div class="t">12 月 16 日 21:08（虚构）</div>' +
  chat.map(([who, t]) => '<div class="m' + (who === '顾问' ? ' me' : '') + '"><div class="av">' + (who === '顾问' ? '顾问' : '陈') + '</div><div><p class="n">' + x(who) + '</p><div class="b">' + x(t) + '</div></div></div>').join('');
const pngFile = path.join(OUT, '巷口早点（虚构）_老板聊天截图.png');
// 无头浏览器的窗口最小约 500 宽，按 520 排版，避免右侧气泡被裁掉
save(path.basename(pngFile), render(chatHtml.replace('max-width:270px', 'max-width:330px'), pngFile, f => ['--window-size=520,1000', '--force-device-scale-factor=2', '--screenshot=' + f]));

const brochure = '<!doctype html><meta charset="utf-8"><style>@page{size:A4;margin:0}body{margin:0;font:14px/1.7 "Microsoft YaHei",sans-serif;color:#1d2430}.pg{height:297mm;box-sizing:border-box;padding:22mm 20mm;page-break-after:always;position:relative}' +
  '.cover{background:linear-gradient(160deg,#23395b,#3b5f8f);color:#fff}.cover h1{font-size:40px;margin:60mm 0 6mm}.cover p{font-size:18px;opacity:.9}.tag{display:inline-block;border:1px solid #fff8;border-radius:20px;padding:4px 14px;margin:4px 6px 0 0;font-size:14px}' +
  'h2{color:#23395b;border-left:6px solid #e08a1e;padding-left:10px;margin:8mm 0 4mm}.grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}.card{background:#f3f1eb;border-radius:10px;padding:10px 12px}.flow{display:flex;gap:6px}.flow div{flex:1;background:#eaf0f7;border-radius:10px;padding:10px;text-align:center}' +
  '.slogan{background:#fff4e3;border-radius:12px;padding:12px 16px;font-size:16px;color:#8a4b00;margin-top:6mm}.foot{position:absolute;bottom:14mm;left:20mm;right:20mm;font-size:11px;color:#888}</style>' +
  '<div class="pg cover"><p>汉阳 · 五金建材批发</p><h1>恒固五金建材（虚构）</h1><p>一站式五金建材供应，装修公司和工地的老朋友</p><div style="margin-top:10mm"><span class="tag">常备商品约 2600 种</span><span class="tag">微信下单</span><span class="tag">自有车辆配送</span><span class="tag">月结对账</span></div><div class="foot" style="color:#ffffffb0">本宣传册中的企业、人物、数据均为虚构，仅用于演示。</div></div>' +
  '<div class="pg"><h2>关于我们</h2><p>恒固五金建材（虚构）扎根武汉汉阳，团队 35 人，常备商品约 2600 种，主要服务装修公司和工地客户，常合作客户三百余家。</p>' +
  '<h2>产品品类</h2><div class="grid"><div class="card">水暖管件</div><div class="card">电工电料</div><div class="card">五金工具</div><div class="card">紧固件</div><div class="card">防水材料</div><div class="card">瓷砖辅料</div></div>' +
  '<h2>服务流程</h2><div class="flow"><div>① 微信发清单</div><div>② 销售报价</div><div>③ 仓库配货</div><div>④ 自有车辆送货</div><div>⑤ 月结对账</div></div>' +
  '<p style="margin-top:4mm">客户用微信把文字清单或手写清单照片发给对接销售，销售按客户等级价报价，确认后仓库配货、司机送货，每月对账结算。</p>' +
  '<div class="slogan">选择恒固，采购成本直降 20%！当日下单，次日送达。</div>' +
  '<h2>联系我们</h2><p>地址：武汉市汉阳区（虚构地址）　电话：027-0000-0000（虚构）</p><div class="foot">恒固五金建材（虚构）· 宣传册 · 2026</div></div>';
const pdfFile = path.join(OUT, '恒固五金建材（虚构）_企业宣传册.pdf');
save(path.basename(pdfFile), render(brochure, pdfFile, f => ['--no-pdf-header-footer', '--print-to-pdf=' + f]));
console.log('输出目录：' + OUT + '\n另存一份：' + COPY);
