// 录制新版介绍视频：真实鼠标轨迹 + CDP 屏幕录制 → ffmpeg 合成 1920×1080 / 30fps MP4。
// 流程：欢迎页 → 评委体验（自动作答到报告）→ 滚动报告 → 深色主题 → 一键导入样例 → 追问到报告。
// 用法：node scripts/record-demo.mjs            （输出 docs/demo.mp4）
//       VIDEO_OUT=xxx.mp4 node scripts/record-demo.mjs
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { CHROME, sleep } from './cdp.mjs';

const require = createRequire(import.meta.url);
const SAMPLES = require('../samples.js');
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = process.env.VIDEO_OUT ? path.resolve(process.env.VIDEO_OUT) : path.join(ROOT, '..', 'docs', 'demo.mp4');
const W = 1920, H = 1080, PORT = 8811, DBG = 9391;
const URL = 'http://127.0.0.1:' + PORT + '/';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-rec-'));
const FRAMES = path.join(TMP, 'frames');
fs.mkdirSync(FRAMES, { recursive: true });
const sp = SAMPLES.find(s => s.key === 'ql') || SAMPLES[0];

/* ---------- 服务与浏览器 ---------- */
const srv = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore'
});
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-cdp-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=' + DBG, '--user-data-dir=' + prof, '--window-size=' + W + ',' + H, 'about:blank'
], { stdio: 'ignore' });

const frames = [];
const errors = [];
let ws, id = 0;
const pend = new Map();

async function connect() {
  let list;
  for (let i = 0; i < 60 && !list; i++) {
    try { const l = await (await fetch('http://127.0.0.1:' + DBG + '/json/list')).json(); if (l.length) list = l; } catch { /* 还没起来 */ }
    if (!list) await sleep(250);
  }
  ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); return; }
    if (d.method === 'Page.screencastFrame') {
      const f = path.join(FRAMES, 'f' + String(frames.length).padStart(6, '0') + '.jpg');
      fs.writeFileSync(f, Buffer.from(d.params.data, 'base64'));
      frames.push({ file: f, ts: d.params.metadata.timestamp });
      ws.send(JSON.stringify({ id: ++id, method: 'Page.screencastFrameAck', params: { sessionId: d.params.sessionId } }));
    }
    if (d.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (d.params.exceptionDetails.exception?.description || '').slice(0, 200));
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('CONSOLE ' + JSON.stringify(d.params.args.map(a => a.value || a.description)).slice(0, 200));
  };
}
const cmd = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise(r => pend.set(i, r)); };
const ev = async e => {
  const r = await cmd('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) { errors.push('EVAL ' + (r.result.exceptionDetails.exception?.description || '').slice(0, 200)); return undefined; }
  return r.result.result.value;
};
const go = async url => { await cmd('Page.navigate', { url }); await sleep(1500); };
async function waitFor(expr, timeout = 240000, step = 500) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (await ev(expr)) return true; await sleep(step); }
  throw new Error('等待超时: ' + expr);
}

/* ---------- 可见鼠标：真实鼠标事件 + 页面内的箭头 ---------- */
let cur = { x: W / 2, y: H / 2 };
const injectCursor = () => ev(`(function(){
  var c=document.createElement('div');c.id='kz-cursor';
  c.innerHTML='<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l14 9-6.3 1.3L15 20l-2.6 1.3-3.1-7.6L4 17z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>';
  c.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 1px 3px rgba(0,0,0,.4))';
  document.body.appendChild(c);window.__kzCursor=c;})()`);
const moveTo = async (x, y) => {
  cur = { x, y };
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await ev(`window.__kzCursor.style.transform='translate(${Math.round(x)}px,${Math.round(y)}px)'`);
};
const glide = async (x, y, steps = 16, ms = 18) => {
  const from = { ...cur };
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await moveTo(from.x + (x - from.x) * t, from.y + (y - from.y) * t);
    await sleep(ms);
  }
};
const centerOf = async sel => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;
  e.scrollIntoView({block:'nearest'});var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
const click = async sel => {
  const c = await centerOf(sel);
  if (!c) throw new Error('找不到元素：' + sel);
  await glide(c.x, c.y);
  await sleep(140);
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
  await sleep(70);
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
  await sleep(250);
};
const scrollCanvasTo = async (sel, offset = 130) => {
  await ev(`(function(){var b=document.getElementById('canvasScroll');var e=document.querySelector(${JSON.stringify(sel)});
    if(!b||!e)return;b.scrollTo({top:e.getBoundingClientRect().top-b.getBoundingClientRect().top+b.scrollTop-${offset},behavior:'smooth'});})()`);
  await sleep(1900);
};
const typeInto = async (text) => {
  const c = await centerOf('#ans');
  if (!c) return false;
  await glide(c.x, c.y, 10, 16);
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
  await sleep(120);
  for (let i = 0; i < text.length; i += 3) {
    await cmd('Input.insertText', { text: text.slice(i, i + 3) });
    await sleep(55);
  }
  await sleep(220);
  await click('[data-act="send"]');
  return true;
};

/* ---------- 录制 ---------- */
try {
  for (let i = 0; i < 40; i++) { try { await (await fetch(URL + 'api/status')).json(); break; } catch { await sleep(250); } }
  await connect();
  await cmd('Runtime.enable'); await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await go(URL);
  await injectCursor();
  await moveTo(W / 2, H / 2);
  await cmd('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  console.log('录制开始');

  /* 1) 欢迎页 */
  await sleep(3200);

  /* 2) 评委体验：虚构企业自动作答到报告 */
  await click('[data-act="sample"][data-v="0"]');
  await waitFor("!!document.getElementById('reportView')", 300000);
  await sleep(2600);

  /* 3) 报告浏览：智能体卡 → 价格 → 附录 → 回到顶部 */
  await scrollCanvasTo('#paper .acard');
  await scrollCanvasTo('#paper h2:nth-of-type(1)');
  await ev(`document.getElementById('canvasScroll').scrollTo({top:document.getElementById('canvasScroll').scrollHeight,behavior:'smooth'})`);
  await sleep(2200);
  await ev(`document.getElementById('canvasScroll').scrollTo({top:0,behavior:'smooth'})`);
  await sleep(1800);

  /* 4) 深色主题看一眼再切回 */
  await click('[data-act="theme"]');
  await sleep(4200);
  await click('[data-act="theme"]');
  await sleep(1500);

  /* 5) 一键导入：青澜物业 Word → 进度 → 只追问缺的 → 报告注明出处 */
  await click('[data-act="new"]');
  await sleep(1200);
  await click('[data-act="impSample"][data-v="0"]');
  await sleep(2500);
  await waitFor("!document.getElementById('impBox')", 240000);
  await sleep(1500);
  let n = 0;
  while (n < 12) {
    const st = await ev(`(function(){var a=document.getElementById('ans');
      if(!a||a.disabled)return {wait:true,done:!!document.getElementById('reportView')};
      var bs=document.querySelectorAll('#msgs .msg:not(.me):not(.sys) .bub');
      var last=bs[bs.length-1].textContent;
      return {qi:window.KZ.QS.findIndex(function(q){return last.indexOf(q.self)>=0;})};})()`);
    if (st.done) break;
    if (st.wait || st.qi == null || st.qi < 0) { await sleep(400); continue; }
    if (!(await typeInto(sp.answers[st.qi]))) { await sleep(400); continue; }
    n++;
    await sleep(700);
  }
  await waitFor("!!document.getElementById('reportView')", 300000);
  await sleep(2600);
  await scrollCanvasTo('#paper .acard');
  await ev(`document.getElementById('canvasScroll').scrollTo({top:document.getElementById('canvasScroll').scrollHeight,behavior:'smooth'})`);
  await sleep(2600);

  await cmd('Page.stopScreencast');
  console.log('录制结束，帧数：' + frames.length + '，页面错误：' + (errors.length ? errors.slice(0, 3).join(' | ') : '无'));
} catch (e) {
  console.log('录制中断：' + e.message);
} finally {
  try { ws && ws.close(); } catch { /* 已关闭 */ }
  try { chrome.kill(); } catch { /* 已退出 */ }
  try { srv.kill(); } catch { /* 已退出 */ }
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch { /* 忽略 */ }
}

/* ---------- 合成视频 ---------- */
if (frames.length > 1) {
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    const dur = i + 1 < frames.length ? Math.max(0.02, frames[i + 1].ts - frames[i].ts) : 2.5;
    lines.push("file '" + path.basename(frames[i].file) + "'");
    lines.push('duration ' + dur.toFixed(3));
  }
  lines.push("file '" + path.basename(frames[frames.length - 1].file) + "'");
  fs.writeFileSync(path.join(FRAMES, 'list.txt'), lines.join('\n'));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const r = spawnSync('ffmpeg', [
    '-y', '-f', 'concat', '-safe', '0', '-i', 'list.txt',
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22',
    '-c:a', 'aac', '-b:a', '96k', '-shortest', '-movflags', '+faststart', OUT
  ], { cwd: FRAMES, stdio: 'inherit' });
  console.log(r.status === 0 ? '视频已生成：' + OUT : 'ffmpeg 失败，退出码 ' + r.status);
} else {
  console.log('帧数不足，未合成视频');
}
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 忽略 */ }
