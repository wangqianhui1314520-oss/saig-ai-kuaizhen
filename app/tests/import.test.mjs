// 一键导入自测：各种格式读成文字、规则整理到 10 个问题、导入后的报告标注与红线
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { extractAll, extractFile, zipWrite, unzip, buildCorpus, ocrSpaces, fixRadicals } from '../extract.mjs';

const require = createRequire(import.meta.url);
const K = require('../engine.js');
const DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAMPLE = n => fs.readFileSync(path.join(DIR, 'public', 'import-samples', n));
const one = async (name, buf) => (await extractAll({ files: [{ name, buf }] }, {})).docs[0];

const DOCX = zipWrite([
  { name: '[Content_Types].xml', data: '<Types/>' },
  { name: 'word/document.xml', data: '<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>公司简介</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">我们有 8 家门店，</w:t></w:r><w:r><w:t>员工 70 人。</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>门店</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>日单量</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>光谷店</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>120</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>' }
]);

test('zip 读写：中文文件名、压缩与解压', () => {
  const z = zipWrite([{ name: '资料/说明.txt', data: '你好，AI 快诊' }, { name: 'a.bin', data: Buffer.alloc(5000, 7) }]);
  const e = unzip(z);
  assert.deepEqual(e.map(x => x.name), ['资料/说明.txt', 'a.bin']);
  assert.equal(e[0].read().toString('utf8'), '你好，AI 快诊');
  assert.equal(e[1].read().length, 5000);
});

test('Word / Excel / PPT / OpenDocument', async () => {
  const w = await one('简介.docx', DOCX);
  assert.equal(w.kind, 'Word'); assert.match(w.text, /我们有 8 家门店，员工 70 人。/); assert.match(w.text, /光谷店 \| 120/);
  const x = await one('经营.xlsx', SAMPLE('巷口早点（虚构）_门店经营数据.xlsx'));
  assert.equal(x.kind, 'Excel'); assert.match(x.text, /【表：门店】/); assert.match(x.text, /合计 \| 70 \| 600/); assert.match(x.text, /【表：在用工具】/);
  const p = await one('介绍.pptx', zipWrite([
    { name: 'ppt/presentation.xml', data: '<p/>' },
    { name: 'ppt/slides/slide2.xml', data: '<p:sld><a:p><a:r><a:t>第二页：报修每天 150 单</a:t></a:r></a:p></p:sld>' },
    { name: 'ppt/slides/slide1.xml', data: '<p:sld><a:p><a:r><a:t>第一页：青澜物业</a:t></a:r></a:p></p:sld>' }
  ]));
  assert.equal(p.kind, 'PPT'); assert.ok(p.text.indexOf('第一页') < p.text.indexOf('第二页'), '按页码顺序');
  const o = await one('a.odt', zipWrite([{ name: 'mimetype', data: 'application/vnd.oasis.opendocument.text' }, { name: 'content.xml', data: '<office:document-content><office:body><text:p>这是开放文档<text:s/>格式的公司简介</text:p></office:body></office:document-content>' }]));
  assert.match(o.text, /这是开放文档 ?格式的公司简介/);
});

test('PDF：浏览器生成的中文 PDF 能读出文字，部首字符换回常用字', async () => {
  const d = await one('宣传册.pdf', SAMPLE('恒固五金建材（虚构）_企业宣传册.pdf'));
  assert.equal(d.ok, true); assert.match(d.text, /恒固五金建材/); assert.match(d.text, /2600/); assert.match(d.note, /共 2 页/);
  assert.equal(fixRadicals('⻘澜物业 ⻓江 ⻔店'), '青澜物业 长江 门店');
});

test('网页、RTF、GBK 编码的 CSV、JSON、邮件、压缩包', async () => {
  assert.match((await one('a.html', Buffer.from('<html><head><title>官网</title><script>var x=1</script></head><body><p>我们是&nbsp;恒固五金</p><table><tr><td>品类</td><td>2600 种</td></tr></table></body></html>'))).text, /官网[\s\S]*我们是 ?恒固五金[\s\S]*品类 \| 2600 种/);
  const rtf = await one('a.rtf', Buffer.from('{\\rtf1\\ansi\\ansicpg936{\\fonttbl{\\f0 \\\'cb\\\'ce\\\'cc\\\'e5;}}\\f0 \\\'d6\\\'d0\\\'ce\\\'c4\\\'d7\\\'ca\\\'c1\\\'cf\\par \\u21326?\\u27849?\\u29289?\\u19994?\\u20844?\\u21496?\\u31616?\\u20171?}', 'latin1'));
  assert.equal(rtf.text, '中文资料\n华泉物业公司简介');
  const csv = await one('a.csv', Buffer.from(new Uint8Array([0xC3, 0xC5, 0xB5, 0xEA, 0x2C, 0xB5, 0xA5, 0xC1, 0xBF, 0x0A, 0xB9, 0xE2, 0xB9, 0xC8, 0x2C, 0x31, 0x32, 0x30])));
  assert.match(csv.text, /门店 \| 单量\n光谷 \| 120/);
  assert.match((await one('a.json', Buffer.from(JSON.stringify({ 公司: '青澜物业', 小区: [{ 名称: '一号院' }] })))).text, /公司：青澜物业[\s\S]*小区\[1\]\.名称：一号院/);
  const eml = 'From: a@b.c\r\nSubject: =?UTF-8?B?' + Buffer.from('合作资料').toString('base64') + '?=\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="XX"\r\n\r\n--XX\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + Buffer.from('附件是公司介绍。').toString('base64') + '\r\n--XX\r\nContent-Type: application/octet-stream; name="jj.docx"\r\nContent-Disposition: attachment; filename="jj.docx"\r\nContent-Transfer-Encoding: base64\r\n\r\n' + DOCX.toString('base64') + '\r\n--XX--\r\n';
  const r = await extractAll({ files: [{ name: '邮件.eml', buf: Buffer.from(eml) }] }, {});
  assert.match(r.docs[0].text, /主题：合作资料[\s\S]*附件是公司介绍/);
  assert.ok(r.docs.some(d => /jj\.docx$/.test(d.name) && /8 家门店/.test(d.text)), '邮件附件也读出来');
  const z = await extractAll({ files: [{ name: '资料包.zip', buf: zipWrite([{ name: '简介.docx', data: DOCX }, { name: '说明.txt', data: '预算 3 到 5 万' }, { name: '程序.exe', data: 'MZ....' }]) }] }, {});
  assert.deepEqual(z.docs.map(d => d.name), ['资料包.zip/简介.docx', '资料包.zip/说明.txt']);
});

test('旧版 Office 尽力读取；音视频和压缩格式给出说明', async () => {
  const head = Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
  const ole = Buffer.concat([head, Buffer.alloc(500), Buffer.from('Times New Roman', 'utf16le'), Buffer.alloc(20), Buffer.from('我们是一家物业公司，管 12 个小区。', 'utf16le'), Buffer.alloc(300, 0xFF)]);
  const d = await one('旧.doc', ole);
  assert.equal(d.kind, 'Word（旧版）'); assert.match(d.text, /我们是一家物业公司，管 12 个小区/); assert.doesNotMatch(d.text, /Times New Roman/);
  assert.match((await one('录音.m4a', Buffer.from('\0\0\0 ftypM4A '))).note, /暂不支持录音/);
  assert.match((await one('a.rar', Buffer.from('Rar!\x1a\x07'))).note, /只支持 zip/);
  assert.equal((await one('x.bin', zlib.deflateSync(Buffer.alloc(9000, 3)))).ok, false);
});

test('Windows 中文 OCR 的空格整理', () => {
  assert.equal(ocrSpaces('一 共 1 2 份 SOP 都 是 纸 的'), '一共12份SOP都是纸的');
  assert.equal(ocrSpaces('Shift + 回 车 发 送'), 'Shift+回车发送');
  assert.equal(ocrSpaces('Hello World'), 'Hello World');
});

test('图片：本机 OCR 读出聊天截图里的文字', { skip: process.platform !== 'win32' }, async () => {
  const d = await one('聊天.png', SAMPLE('巷口早点（虚构）_老板聊天截图.png'));
  assert.equal(d.ok, true, d.note);
  assert.match(d.text, /差评|备料|预算/);
  assert.match(d.note, /本机 OCR/);
});

test('没有大模型时按关键词整理：对得上题才用，虚构声明不当资料', async () => {
  const d = await one('情况介绍.docx', SAMPLE('青澜物业（虚构）_公司情况介绍.docx'));
  const r = K.routeText(d.text);
  assert.equal(r.name, '青澜物业（虚构）');
  assert.match(r.answers[0], /12 个住宅小区|员工约 320 人/);
  assert.match(r.answers[3], /每天约 150 单/);
  assert.doesNotMatch(r.answers.join('|'), /仅用于演示/);
  assert.equal(K.answerFits(4, '我们用微信接单'), true);
  assert.equal(K.answerFits(5, '我们常备商品约 2600 种，团队 35 人'), false);
  assert.equal(K.answerFits(3, '报修每天约 150 单'), true);
  assert.equal(K.answerFits(9, '顾客信息不能外泄'), true);
  assert.match(buildCorpus([d]), /^【资料 1：情况介绍\.docx · Word】/);
});

test('导入后的报告：注明出处、不转述宣传口径里的效果数字、10 问以内', () => {
  const s = K.newSession({ name: '恒固五金建材（虚构）', sim: true });
  let t = Date.UTC(2026, 11, 18, 2, 0, 0); s.startedAt = t;
  const imp = ['我们做五金建材批发，团队 35 人，常备商品约 2600 种。', '客户用微信发清单，销售报价、仓库配货、司机送货、月结。', null, null, '我们用微信接单，选择我们采购成本直降 20%。'];
  imp.forEach((a, qi) => { if (a) K.applyAnswer(s, qi, a, { at: t, src: 'import', srcName: '企业宣传册.pdf' }); });
  const S = require('../samples.js')[2];
  let qi, n = 0;
  while ((qi = K.nextQ(s)) >= 0 && n++ < 12) { t += 60000; K.applyAnswer(s, qi, S.answers[qi], { at: t }); }
  s.endedAt = t;
  const m = K.buildModel(s);
  assert.ok(m.asked <= 10);
  assert.equal(m.imported, 3);
  assert.match(m.html, /资料覆盖 3 题 · 追问 \d+ 题/);
  assert.match(m.html, /诊断方式：导入资料（企业宣传册\.pdf） \+ 对话追问/);
  assert.match(m.html, /（摘自导入资料：企业宣传册\.pdf）/);
  assert.match(m.html, /这是资料里的说法，不是本报告的承诺/);
  assert.equal(m.guard.hits.length, 0);
  assert.doesNotMatch(m.html.split('<h2>附录</h2>')[0], /直降/);
});
