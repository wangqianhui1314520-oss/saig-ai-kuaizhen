import { useExternalStoreRuntime, ThreadPrimitive } from '@assistant-ui/react';
import { AssistantRuntimeProvider } from '@assistant-ui/core/react';
import { useClinic, elapsed, importedOf, type Msg } from '@/store/clinic';
import { K } from '@/lib/engine';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import Welcome from '@/components/Welcome';
import ChatMessage from '@/components/ChatMessage';
import QuestionCard from '@/components/QuestionCard';
import { ShieldCheck, ShieldAlert, ArrowDown } from 'lucide-react';

/* 顶栏：企业名 + 10 段进度条 + 大计时 + 红线徽标（方向 B 的 1、7 点） */
function WinBar() {
  const { s } = useClinic();
  const sess = s.session, sec = elapsed(s);
  const name = sess ? (sess.name || '贵公司（未填名称）') : '新的问诊';
  const sub = sess ? (sess.contact || (s.mode === 'phone' ? '顾问代问' : '企业自助')) + (sess.startedAt ? '' : ' · 还没开始计时') : '还没开始计时';
  const asked = sess ? K.asked(sess) : 0;
  const imp = sess ? importedOf(sess) : 0;
  const qn = !sess ? '最多 10 问'
    : s.phase === 'asking' ? '第 ' + (asked + 1) + ' 问 · 最多 10 问'
      : (s.phase === 'done' || s.phase === 'generating') ? (imp ? '资料 ' + imp + ' 题 · 追问 ' + (asked - imp) + ' 题' : '共问 ' + asked + ' 题')
        : '已问 ' + asked + ' 题';
  const guard = s.draft ? s.draft.guard : { hits: [] };
  const p = Math.min(1, sec / 1200), r = 15, c = 2 * Math.PI * r;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-[#fbfaf7] px-4 py-2.5">
      <div className="min-w-36">
        <div className="text-sm font-bold leading-tight">{name}</div>
        <small className="block text-[11.5px] leading-tight text-muted-foreground">{sub}</small>
      </div>
      <div className="flex min-w-40 flex-1 items-center gap-2">
        <div className="segbar" aria-label="10 问进度">
          {Array.from({ length: 10 }, (_, i) => {
            const t = sess && K.turnOf(sess, i);
            let cls = '';
            if (t) cls = t.unknown ? 'u' : (t.src === 'import' ? 'i' : 'd');
            else if (sess && K.isSkipped(sess, i)) cls = 's';
            else if (s.phase === 'asking' && s.cur === i) cls = 'c';
            const suffix = cls === 's' ? '（已跳过）' : cls === 'u' ? '（不清楚）' : cls === 'i' ? '（摘自资料）' : '';
            return <i key={i} className={cls} title={'第 ' + (i + 1) + ' 问 · ' + K.QS[i].k + suffix} />;
          })}
        </div>
        <span id="qn" className="whitespace-nowrap text-[12px] text-muted-foreground">{qn}</span>
      </div>
      <div className={'flex items-center gap-2 ' + (sec > 900 ? 'text-red' : '')} id="timer">
        <svg viewBox="0 0 40 40" className="size-10 shrink-0" aria-hidden="true">
          <circle cx="20" cy="20" r={r} fill="none" stroke="#ece8df" strokeWidth="5" />
          {p > 0 && <circle cx="20" cy="20" r={r} fill="none" stroke={p > 0.75 ? '#bf3b2b' : '#d97a14'} strokeWidth="5" strokeLinecap="round"
            strokeDasharray={(c * p).toFixed(1) + ' ' + c.toFixed(1)} transform="rotate(-90 20 20)" />}
        </svg>
        <div>
          <b className="num block text-[26px] font-bold leading-none">{K.mmss(sec)}</b>
          <small className="block text-[10.5px] leading-tight text-muted-foreground">{s.phase === 'done' ? '报告已生成' : '已用 / 20:00 内出报告'}</small>
        </div>
      </div>
      <Badge id="guardBadge" variant={guard.hits.length ? 'danger' : 'success'} title="报告里不写任何收益数字">
        {guard.hits.length ? <ShieldAlert className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
        红线自检 · {guard.hits.length} 处收益承诺
      </Badge>
    </div>
  );
}

export default function ChatPanel() {
  const { s, a } = useClinic();

  /* assistant-ui 外部存储运行时：消息来自问诊状态，渲染完全自定义（回合式记录）。
   * 发送走问题卡的 submit（结构化问诊），runtime 负责线程状态与视口自动滚动。 */
  const runtime = useExternalStoreRuntime<Msg>({
    messages: s.msgs,
    convertMessage: (m, idx) => {
      const role = m.role === 'me' ? 'user' : m.role === 'sys' ? 'system' : 'assistant';
      return {
        role,
        content: [{ type: 'text', text: m.text || ' ' }],
        id: 'm' + idx,
        /* status 仅 assistant 消息可用（assistant-ui 约束） */
        ...(role === 'assistant' ? { status: { type: 'complete' as const, reason: 'stop' as const } } : {}),
        metadata: { custom: { kz: m } }
      };
    },
    isRunning: s.phase === 'thinking' || s.phase === 'generating',
    isSendDisabled: s.phase !== 'asking',
    onNew: async append => {
      const text = append.content.filter(p => p.type === 'text').map(p => (p as any).text).join('\n');
      a.submit(text);
    }
  });

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden">
      <WinBar />
      <AssistantRuntimeProvider runtime={runtime}>
        <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
          <ThreadPrimitive.Viewport
            id="msgs"
            className="aui-thread-viewport scroll-thin relative min-h-0 flex-1 overflow-y-auto px-4 py-4"
            autoScroll
          >
            {s.phase === 'idle' && <Welcome />}
            <ThreadPrimitive.Messages>
              {({ message }) => <ChatMessage m={(message.metadata?.custom as any)?.kz} />}
            </ThreadPrimitive.Messages>
            {s.phase === 'thinking' && (
              <div className="msg">
                <div className="av">快诊</div>
                <div className="bub"><span className="typing"><i /><i /><i /></span> 正在整理您的回答…</div>
              </div>
            )}
            <div className="pointer-events-none sticky bottom-1 z-10 flex justify-end">
              <ThreadPrimitive.ScrollToBottom
                className="pointer-events-auto grid size-9 cursor-pointer place-items-center rounded-full border bg-card text-muted-foreground shadow-md transition hover:text-navy"
                aria-label="回到最新"
              >
                <ArrowDown className="size-4" />
              </ThreadPrimitive.ScrollToBottom>
            </div>
          </ThreadPrimitive.Viewport>
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
      <QuestionCard />
    </Card>
  );
}