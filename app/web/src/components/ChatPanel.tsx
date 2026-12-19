/* 左栏：会话条（企业名 · 10 段进度 · 计时 · 红线徽标）+ 消息流 + 当前问题卡 */
import { ArrowDown, ShieldAlert, ShieldCheck } from 'lucide-react';
import { K } from '@/lib/engine';
import { useAutoScroll } from '@/hooks/useAutoScroll';
import { importedOf, useClinic, useElapsed, useSession } from '@/store/clinic';
import { Badge } from '@/components/ui/badge';
import Welcome from '@/components/Welcome';
import ChatMessage from '@/components/ChatMessage';
import QuestionCard from '@/components/QuestionCard';

const RING_R = 15;
const RING_C = 2 * Math.PI * RING_R;

function SessionBar() {
  const sess = useSession();
  const sec = useElapsed();
  const phase = useClinic(s => s.phase);
  const cur = useClinic(s => s.cur);
  const mode = useClinic(s => s.mode);
  const draft = useClinic(s => s.draft);

  const asked = sess ? K.asked(sess) : 0;
  const imp = importedOf(sess);
  const name = sess ? (sess.name || '贵公司（未填名称）') : '新的问诊';
  const sub = sess
    ? (sess.contact || (mode === 'phone' ? '顾问代问' : '企业自助')) + (sess.startedAt ? '' : ' · 还没开始计时')
    : '还没开始计时';
  const qn = !sess ? '最多 10 问'
    : phase === 'asking' ? '第 ' + (asked + 1) + ' 问 · 最多 10 问'
      : phase === 'done' || phase === 'generating'
        ? (imp ? '资料 ' + imp + ' 题 · 追问 ' + (asked - imp) + ' 题' : '共问 ' + asked + ' 题')
        : '已问 ' + asked + ' 题';
  const hits = draft ? draft.guard.hits.length : 0;
  const p = Math.min(1, sec / 1200);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-surface px-4 py-2.5">
      <div className="min-w-36">
        <div className="text-base leading-tight font-bold">{name}</div>
        <small className="block text-2xs leading-tight text-muted-foreground">{sub}</small>
      </div>

      <div className="flex min-w-40 flex-1 items-center gap-2">
        <div className="segbar" aria-label="10 问进度">
          {Array.from({ length: 10 }, (_, i) => {
            const t = sess ? K.turnOf(sess, i) : null;
            let s = '';
            if (t) s = t.unknown ? 'unknown' : t.src === 'import' ? 'import' : 'done';
            else if (sess && K.isSkipped(sess, i)) s = 'skip';
            else if (phase === 'asking' && cur === i) s = 'current';
            const suffix = s === 'skip' ? '（已跳过）' : s === 'unknown' ? '（不清楚）' : s === 'import' ? '（摘自资料）' : '';
            return <i key={i} data-s={s || undefined} title={'第 ' + (i + 1) + ' 问 · ' + K.QS[i].k + suffix} />;
          })}
        </div>
        <span id="qn" className="text-xs whitespace-nowrap text-muted-foreground">{qn}</span>
      </div>

      <div id="timer" className={'flex items-center gap-2 ' + (sec > 900 ? 'text-red' : '')}>
        <svg viewBox="0 0 40 40" className="size-10 shrink-0" aria-hidden="true">
          <circle cx="20" cy="20" r={RING_R} fill="none" stroke="currentColor" className="text-track" strokeWidth="5" />
          {p > 0 && (
            <circle
              cx="20" cy="20" r={RING_R} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round"
              className={p > 0.75 ? 'text-red' : 'text-amber'}
              strokeDasharray={(RING_C * p).toFixed(1) + ' ' + RING_C.toFixed(1)}
              transform="rotate(-90 20 20)"
            />
          )}
        </svg>
        <div>
          <b className="num block text-2xl leading-none font-bold">{K.mmss(sec)}</b>
          <small className="block text-2xs leading-tight text-muted-foreground">
            {phase === 'done' ? '报告已生成' : '已用 / 20:00 内出报告'}
          </small>
        </div>
      </div>

      <Badge id="guardBadge" variant={hits ? 'danger' : 'success'} title="报告里不写任何收益数字">
        {hits ? <ShieldAlert /> : <ShieldCheck />}
        红线自检 · {hits} 处收益承诺
      </Badge>
    </div>
  );
}

function MessageList() {
  const msgs = useClinic(s => s.msgs);
  const phase = useClinic(s => s.phase);
  const { ref, atBottom, toBottom } = useAutoScroll(msgs.length + (phase === 'thinking' ? 1 : 0));

  return (
    <div id="msgs" ref={ref} className="scroll-thin relative min-h-0 flex-1 overflow-y-auto px-4 py-4">
      {phase === 'idle' && <Welcome />}
      {msgs.map((m, i) => <ChatMessage key={i} m={m} />)}
      {phase === 'thinking' && (
        <div className="msg">
          <div className="av">快诊</div>
          <div className="bub"><span className="typing"><i /><i /><i /></span> 正在整理您的回答…</div>
        </div>
      )}
      {!atBottom && (
        <div className="pointer-events-none sticky bottom-1 z-10 flex justify-end">
          <button
            type="button"
            onClick={() => toBottom()}
            aria-label="回到最新"
            className="pointer-events-auto grid size-9 cursor-pointer place-items-center rounded-full border bg-card text-muted-foreground shadow-md transition hover:text-navy"
          >
            <ArrowDown className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function ChatPanel() {
  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card shadow-card">
      <SessionBar />
      <MessageList />
      <QuestionCard />
    </section>
  );
}
