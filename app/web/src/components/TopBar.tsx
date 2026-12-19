/* 顶栏：品牌 · 问诊方式 · 模型状态 · 主题 · 说明 */
import { HelpCircle, Moon, RotateCcw, Sun } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { useClinic, useSession } from '@/store/clinic';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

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
  const { theme, toggle } = useTheme();
  const server = useClinic(s => s.server);
  const llm = useClinic(s => s.llm);
  const polish = useClinic(s => s.polish);
  const backup = useClinic(s => s.backup);
  const fast = useClinic(s => s.fast);
  const mode = useClinic(s => s.mode);
  const phase = useClinic(s => s.phase);
  const setMode = useClinic(s => s.setMode);
  const reset = useClinic(s => s.reset);
  const setHelp = useClinic(s => s.setHelp);
  const sess = useSession();

  const chip = !server
    ? { text: '本机模式 · 规则引擎', variant: 'info' as const, title: '未连接本机服务，仍可用规则引擎完成问诊' }
    : llm
      ? {
        text: '大模型：' + polish + (backup && backup !== polish ? ' · 备用 ' + backup : ''),
        variant: 'success' as const,
        title: '逐题理解：' + fast + '；报告润色：' + polish + '（失败时换 ' + backup + '，再失败用规则引擎）。分数、价格和结构由规则引擎决定。'
      }
      : { text: '规则引擎（未配置大模型）', variant: 'info' as const, title: '分数、价格和报告结构由规则引擎决定' };

  return (
    <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
      <div className="mx-auto flex min-h-14 w-full max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div>
            <h1 className="text-lg leading-tight font-black tracking-wide text-navy">AI 快诊</h1>
            <small className="block text-2xs leading-tight text-muted-foreground">企业 AI 转型快速诊断 · 20 分钟内出报告</small>
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-secondary p-1" role="group" aria-label="问诊方式">
            {(['self', 'phone'] as const).map(v => (
              <button
                key={v}
                data-act="mode"
                data-v={v}
                aria-pressed={mode === v}
                onClick={() => setMode(v)}
                className={
                  'cursor-pointer rounded-md px-3 py-1 text-sm font-semibold transition ' +
                  (mode === v ? 'bg-card text-navy shadow-xs' : 'text-muted-foreground hover:text-foreground')
                }
              >
                {v === 'self' ? '企业自助' : '顾问代问'}
              </button>
            ))}
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <Badge id="modelChip" variant={chip.variant} className="max-w-[260px] justify-start truncate">{chip.text}</Badge>
            </TooltipTrigger>
            <TooltipContent>{chip.title}</TooltipContent>
          </Tooltip>

          {sess && phase !== 'idle' && (
            <Button variant="outline" size="sm" data-act="new" onClick={reset}>
              <RotateCcw />新的问诊
            </Button>
          )}

          <Button
            variant="ghost" size="sm" data-act="theme" onClick={toggle}
            aria-label={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
            title={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}{theme === 'dark' ? '浅色' : '深色'}
          </Button>

          <Button variant="ghost" size="sm" data-act="help" onClick={() => setHelp(true)}>
            <HelpCircle />说明
          </Button>
        </div>
      </div>
    </header>
  );
}
