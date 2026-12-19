import { useEffect, useState } from 'react';
import { useClinic } from '@/store/clinic';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/primitives';
import { HelpCircle, RotateCcw, Moon, Sun } from 'lucide-react';

function Logo() {
  return (
    <svg viewBox="0 0 40 40" className="size-9 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#1f3a5f" />
      <circle cx="20" cy="21" r="11.5" fill="none" stroke="#fcebd3" strokeWidth="2.4" strokeDasharray="48 72" transform="rotate(-90 20 21)" />
      <path d="M20 21V13.5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M20 21l5 3" stroke="#d97a14" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="16.5" y="4.5" width="7" height="4" rx="2" fill="#d97a14" />
    </svg>
  );
}

export default function TopBar() {
  const { s, a } = useClinic();
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));
  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    document.addEventListener('themechange', sync);
    return () => document.removeEventListener('themechange', sync);
  }, []);
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('aikuaizhen-theme', next); } catch (e) { /* 无痕模式等 */ }
    setTheme(next);
    document.dispatchEvent(new CustomEvent('themechange', { detail: next }));
  };
  const chip = !s.server
    ? { text: '本机模式 · 规则引擎', variant: 'info' as const, title: '未连接本机服务，仍可用规则引擎完成问诊' }
    : s.llm
      ? { text: '大模型：' + s.polish + (s.backup && s.backup !== s.polish ? ' · 备用 ' + s.backup : ''), variant: 'success' as const, title: '逐题理解：' + s.fast + '；报告润色：' + s.polish + '（失败时换 ' + s.backup + '，再失败用规则引擎）。分数、价格和结构由规则引擎决定。' }
      : { text: '规则引擎（未配置大模型）', variant: 'info' as const, title: '分数、价格和报告结构由规则引擎决定' };
  return (
    <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
      <div className="mx-auto flex min-h-14 w-full max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div>
            <h1 className="text-lg font-black leading-tight tracking-wide text-navy">AI 快诊</h1>
            <small className="block text-[11px] leading-tight text-muted-foreground">企业 AI 转型快速诊断 · 20 分钟内出报告</small>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-secondary p-1" role="group" aria-label="问诊方式">
            {(['self', 'phone'] as const).map(v => (
              <button
                key={v}
                data-act="mode" data-v={v}
                aria-pressed={s.mode === v}
                onClick={() => a.setMode(v)}
                className={'cursor-pointer rounded-md px-3 py-1 text-[13px] font-semibold transition ' + (s.mode === v ? 'bg-card text-navy shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                {v === 'self' ? '企业自助' : '顾问代问'}
              </button>
            ))}
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge id="modelChip" variant={chip.variant} className="max-w-[260px] truncate cursor-default">{chip.text}</Badge>
            </TooltipTrigger>
            <TooltipContent>{chip.title}</TooltipContent>
          </Tooltip>
          {s.session && s.phase !== 'idle' && (
            <Button variant="outline" size="sm" data-act="new" onClick={a.reset}>
              <RotateCcw className="size-3.5" />新的问诊
            </Button>
          )}
          <Button variant="ghost" size="sm" data-act="theme" data-theme-toggle onClick={toggleTheme}
            aria-label={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
            title={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}>
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}{theme === 'dark' ? '浅色' : '深色'}
          </Button>
          <Button variant="ghost" size="sm" data-act="help" onClick={() => a.setHelp(true)}>
            <HelpCircle className="size-4" />说明
          </Button>
        </div>
      </div>
    </header>
  );
}