/* 主题：浅色 / 深色。首屏由 public/theme-init.js 写入（避免闪烁），
 * 这里负责切换与记忆。data-theme 保留给旧脚本，.dark 供 Tailwind 变体使用。 */
import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'aikuaizhen-theme';

function current(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function applyTheme(t: Theme) {
  const el = document.documentElement;
  el.dataset.theme = t;
  el.classList.toggle('dark', t === 'dark');
  try { localStorage.setItem(KEY, t); } catch { /* 无痕模式等 */ }
  document.dispatchEvent(new CustomEvent('themechange', { detail: t }));
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(current);

  useEffect(() => {
    const sync = () => setTheme(current());
    document.addEventListener('themechange', sync);
    return () => document.removeEventListener('themechange', sync);
  }, []);

  const toggle = useCallback(() => {
    const next: Theme = current() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  }, []);

  return { theme, toggle };
}
