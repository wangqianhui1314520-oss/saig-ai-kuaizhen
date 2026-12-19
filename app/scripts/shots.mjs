// 生成 5 张关键截图：自动启动本机服务，像真实用户一样逐题打字作答（巷口早点，虚构），
// 依次截取：开场、问到第 6 问、智能体落地卡、价格与依据、下载与红线自检。另附 1 张手机版。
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
const PORT = 8796, URL = 'http://127.0.0.1:' + PORT + '/';
const sp = SAMPLES[+(process.argv[2] || 0)];

const srv = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore' });
try {
  for (let i = 0; i < 40; i++) { try { await (await fetch(URL + 'api/status')).json(); break; } catch { await sleep(250); } }
  const b = await launch({ port: 9357, width: 1440, height: 900 });
  try {
    await b.go(URL);
    await b.ev(`document.getElementById('coName').value = ${JSON.stringify(sp.name)}; document.querySelector('[data-act="start"]').click();`);
    await sleep(1500);
    await b.shot(path.join(OUT, '01_开场_计时与第1问.png'));
    let n = 0;
    while (n < 12) {
      const st = await b.ev(`(function(){var a=document.getElementById('ans');if(!a||a.disabled)return {wait:true,done:!!document.getElementById('reportView')||/共问/.test(document.getElementById('qn').textContent)};var bs=document.querySelectorAll('#msgs .msg:not(.me):not(.sys) .bub');var last=bs[bs.length-1].textContent;var qi=window.KZ.QS.findIndex(function(q){return last.indexOf(q.self)>=0||last.indexOf(q.phone)>=0;});return {qi:qi,asked:document.querySelectorAll('#msgs .msg.me').length};})()`);
      if (st.done) break;
      if (st.wait) { await sleep(300); continue; }
      if (st.asked === 6) { await sleep(3500); await b.shot(path.join(OUT, '02_问到第7问_右侧报告实时成形.png')); }
      const text = sp.answers[st.qi];
      for (let k = 6; k <= text.length + 5; k += 6) { await b.ev(`document.getElementById('ans').value = ${JSON.stringify(text)}.slice(0, ${k})`); await sleep(40); }
      await b.ev(`document.querySelector('[data-act="send"]').click()`);
      n++; await sleep(900);
    }
    for (let i = 0; i < 120; i++) { if (await b.ev(`!!document.getElementById('reportView')`)) break; await sleep(1000); }
    await sleep(800);
    await b.ev(`document.getElementById('toast').classList.remove('on')`);
    await sleep(400);
    await b.shot(path.join(OUT, '05_报告已生成_下载与红线自检.png'));
    await b.ev(`(function(){var box=document.getElementById('canvasScroll');var c=document.querySelector('#paper .acard');box.scrollTo(0, c.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 140);})()`);
    await sleep(400);
    await b.shot(path.join(OUT, '03_报告_智能体落地卡.png'));
    await b.ev(`(function(){var box=document.getElementById('canvasScroll');var h=[].find.call(document.querySelectorAll('#paper h2'),function(x){return x.textContent.indexOf('工期与价格')>=0;});box.scrollTo(0, h.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 130);})()`);
    await sleep(400);
    await b.shot(path.join(OUT, '04_报告_价格区间与依据.png'));
    const meta = await b.ev(`document.getElementById('rmeta').textContent`);
    console.log('报告：' + meta);
    console.log('页面错误：' + (b.errors.length ? b.errors.join(' | ') : '无'));
  } finally { b.close(); }
  // 手机版
  const m = await launch({ port: 9358, width: 390, height: 844, mobile: true });
  try {
    await m.go(URL + '#sample' + (process.argv[2] || 0));
    await sleep(14000);
    await m.shot(path.join(OUT, '06_手机版_问诊中.png'));
  } finally { m.close(); }
  console.log('截图目录：' + OUT);
} finally { srv.kill(); }
