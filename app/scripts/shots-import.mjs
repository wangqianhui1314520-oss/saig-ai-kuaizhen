// “一键导入”截图：点样例资料（青澜物业 · Word）→ 读取进度 → 资料覆盖 7 题、只追问缺的 → 报告注明出处。
// 输出到 交付资料/截图/07–09。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { launch, sleep } from './cdp.mjs';

const require = createRequire(import.meta.url);
const SAMPLES = require('../samples.js');
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = process.env.SHOTS_OUT ? path.resolve(process.env.SHOTS_OUT) : path.join(ROOT, '..', '交付资料', '截图');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8806, URL = 'http://127.0.0.1:' + PORT + '/';
const sp = SAMPLES.find(s => s.key === 'ql');

const srv = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore' });
try {
  for (let i = 0; i < 40; i++) { try { await (await fetch(URL + 'api/status')).json(); break; } catch { await sleep(250); } }
  const b = await launch({ port: 9371, width: 1440, height: 900 });
  try {
    await b.go(URL);
    await sleep(800);
    await b.ev(`document.querySelector('[data-act="impSample"][data-v="0"]').click()`);
    for (let i = 0; i < 40; i++) { if (await b.ev(`!!document.querySelector('#impProg li[data-state="go"]')`)) break; await sleep(150); }
    await sleep(1800);
    await b.shot(path.join(OUT, '07_一键导入_读取资料并按10问整理.png'));
    for (let i = 0; i < 120; i++) { if (await b.ev(`!document.getElementById('impBox')`)) break; await sleep(500); }
    await sleep(1500);
    await b.ev(`(function(){var bs=document.querySelectorAll('#msgs .msg.me.imp');var box=document.getElementById('msgs');if(bs.length>2){var el=bs[bs.length-3];box.scrollTop=el.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop-10;}})()`);
    await sleep(300);
    await b.shot(path.join(OUT, '08_一键导入_资料覆盖7题只追问3题.png'));
    let n = 0;
    while (n < 12) {
      const st = await b.ev(`(function(){var a=document.getElementById('ans');if(!a||a.disabled)return {wait:true,done:!!document.getElementById('reportView')||/共问|追问/.test(document.getElementById('qn').textContent)};var bs=document.querySelectorAll('#msgs .msg:not(.me):not(.sys) .bub');var last=bs[bs.length-1].textContent;return {qi:window.KZ.QS.findIndex(function(q){return last.indexOf(q.self)>=0;})};})()`);
      if (st.done) break;
      if (st.wait) { await sleep(300); continue; }
      const text = sp.answers[st.qi];
      for (let k = 6; k <= text.length + 5; k += 6) { await b.ev(`document.getElementById('ans').value = ${JSON.stringify(text)}.slice(0, ${k})`); await sleep(30); }
      await b.ev(`document.querySelector('[data-act="send"]').click()`);
      n++; await sleep(900);
    }
    for (let i = 0; i < 120; i++) { if (await b.ev(`!!document.getElementById('reportView')`)) break; await sleep(1000); }
    await sleep(800);
    await b.ev(`document.getElementById('toast').classList.remove('on')`);
    await sleep(300);
    await b.shot(path.join(OUT, '09_一键导入_报告注明出处.png'));
    console.log('报告：' + await b.ev(`document.getElementById('rmeta').textContent`));
    console.log('页面错误：' + (b.errors.length ? b.errors.join(' | ') : '无'));
  } finally { b.close(); }
  console.log('截图目录：' + OUT);
} finally { srv.kill(); }
