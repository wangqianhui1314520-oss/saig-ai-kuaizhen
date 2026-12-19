// 深色主题截图：跑一遍评委体验，报告生成后切到深色，截一张整屏。
// 输出到 交付资料/截图/10_深色主题.png（或 SHOTS_OUT 指定的目录）。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = process.env.SHOTS_OUT ? path.resolve(process.env.SHOTS_OUT) : path.join(ROOT, '..', '交付资料', '截图');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8807, URL = 'http://127.0.0.1:' + PORT + '/';

const srv = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore' });
try {
  for (let i = 0; i < 40; i++) { try { await (await fetch(URL + 'api/status')).json(); break; } catch { await sleep(250); } }
  const b = await launch({ port: 9381, width: 1440, height: 900 });
  try {
    await b.go(URL + '#sample0');
    for (let i = 0; i < 240; i++) { if (await b.ev(`!!document.getElementById('reportView')`)) break; await sleep(1000); }
    await sleep(1200);
    await b.ev(`document.getElementById('toast').classList.remove('on')`);
    await b.ev(`document.querySelector('[data-act="theme"]').click()`);
    await sleep(900);
    await b.shot(path.join(OUT, '10_深色主题.png'));
    console.log('深色主题：' + (await b.ev(`document.documentElement.dataset.theme`)));
    console.log('页面错误：' + (b.errors.length ? b.errors.join(' | ') : '无'));
  } finally { b.close(); }
  console.log('截图目录：' + OUT);
} finally { srv.kill(); }
