// 极简 CDP 驱动：启动无头 Chrome，执行脚本、截图。仅用于自测和生成比赛截图。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].filter(Boolean);
export const CHROME = CANDIDATES.find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function launch({ port = 9355, width = 1440, height = 900, mobile = false } = {}) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-cdp-'));
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--window-size=' + width + ',' + height, 'about:blank'], { stdio: 'ignore' });
  let list;
  for (let i = 0; i < 60 && !list; i++) { try { const l = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); if (l.length) list = l; } catch {} if (!list) await sleep(250); }
  const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300));
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('CONSOLE ' + JSON.stringify(d.params.args.map(a => a.value || a.description)).slice(0, 300)); };
  const cmd = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise(r => pend.set(i, r)); };
  await cmd('Runtime.enable'); await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  const ev = async e => { const r = await cmd('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) { errors.push('EVAL ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 200)); return undefined; } return r.result.result.value; };
  const go = async url => { await cmd('Page.navigate', { url }); await sleep(1200); };
  const shot = async (file, full = false) => { const p = { format: 'png' }; if (full) { const m = await cmd('Page.getLayoutMetrics'); const c = m.result.cssContentSize || m.result.contentSize; p.clip = { x: 0, y: 0, width: c.width, height: Math.min(c.height, 9000), scale: 1 }; p.captureBeyondViewport = true; } const r = await cmd('Page.captureScreenshot', p); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); return file; };
  const close = () => { try { ws.close(); } catch {} try { proc.kill(); } catch {} try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} };
  return { cmd, ev, go, shot, close, errors };
}
