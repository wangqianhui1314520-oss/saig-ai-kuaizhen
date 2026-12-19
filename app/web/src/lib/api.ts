/* 前后端分离：默认同源（后端直接托管前端产物）；独立部署前端时设 VITE_API_BASE 指向后端，
 * 后端配 ALLOW_ORIGIN 允许该来源跨域。开发模式走 Vite 代理，无需配置。 */
export const API_BASE = ((import.meta as any).env?.VITE_API_BASE || '').replace(/\/+$/, '');
export const apiUrl = (p: string) => (/^https?:/.test(p) ? p : API_BASE + p);

export async function fetchJSON(url: string, body?: any, timeout = 90000): Promise<any> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(apiUrl(url), body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal }
      : { signal: ctl.signal });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
    return j;
  } finally {
    clearTimeout(t);
  }
}

export function fmtSize(n: number) {
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}

export function readB64(f: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(new Error('读不了“' + f.name + '”'));
    r.readAsDataURL(f);
  });
}