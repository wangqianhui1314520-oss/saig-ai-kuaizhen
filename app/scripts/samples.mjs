// 生成 3 份样例报告：用三家虚构企业的回答走一遍完整问诊（和页面同一套引擎与报告接口），
// 输出 PDF / Word / HTML / 问答记录到 交付资料/样例报告/。用时按样例通话时长模拟，报告里有注明。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { makeReport, pickFastModel, LLM } from '../server.mjs';

const require = createRequire(import.meta.url);
const K = require('../engine.js');
const SAMPLES = require('../samples.js');
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, '..', '交付资料', '样例报告');
fs.mkdirSync(OUT, { recursive: true });

await pickFastModel();
console.log('大模型：' + (LLM.enabled ? '已启用（润色失败会自动改用规则版本）' : '未配置，用规则引擎'));
const summary = [];
for (const [i, sp] of SAMPLES.entries()) {
  const s = K.newSession({ name: sp.name, contact: sp.contact, sim: true, id: 'SAMPLE' + (i + 1) });
  let t = Date.parse('2026-12-18T10:00:00+08:00') + i * 3600e3;
  s.createdAt = t; s.startedAt = t;
  let qi;
  while ((qi = K.nextQ(s)) >= 0) { const asked = t; t += sp.secs[qi] * 1000; K.applyAnswer(s, qi, sp.answers[qi], { at: t, askedAt: asked }); }
  s.endedAt = t + sp.gen * 1000;
  const t0 = Date.now();
  const r = await makeReport(s, {});
  const base = '样例报告' + (i + 1) + '_' + sp.name;
  const files = fs.readdirSync(r.dir);
  for (const f of files) {
    const ext = path.extname(f);
    const target = ext === '.json' ? base + '_问答记录.json' : base + ext;
    fs.copyFileSync(path.join(r.dir, f), path.join(OUT, target));
  }
  const line = `${base}：问 ${r.asked} 题，用时 ${K.mmss(r.secs)}（模拟），${r.llm.used ? '大模型润色 ' + r.llm.model + '（' + Math.round(r.llm.ms / 1000) + ' 秒，退回规则 ' + r.llm.rejected + ' 处）' : '规则引擎' + (r.llm.error ? '（' + r.llm.error + '）' : '')}，红线自检 ${r.guard.n} 句命中 ${r.guard.hits.length} 处，PDF ${r.files.pdf ? '有' : '无'}，生成耗时 ${Math.round((Date.now() - t0) / 1000)} 秒`;
  console.log(line); summary.push(line);
}
fs.writeFileSync(path.join(OUT, '生成记录.txt'), summary.join('\n') + '\n', 'utf8');
console.log('输出目录：' + OUT);
