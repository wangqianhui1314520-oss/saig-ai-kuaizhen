/* 当前问题卡：大字问题 + 数字键快捷选项 + “不清楚”常驻 + 回答框。
 * 回答框保持非受控（id="ans"），与自动化脚本和评委回放的 DOM 写入兼容；
 * 引用通过 refs.answer 登记，不再 document.getElementById。 */
import { FileOutput, Eye, PhoneCall, RotateCcw, SendHorizontal } from 'lucide-react';
import { K } from '@/lib/engine';
import { refs, useClinic, useSession } from '@/store/clinic';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export default function QuestionCard() {
  const phase = useClinic(s => s.phase);
  const cur = useClinic(s => s.cur);
  const mode = useClinic(s => s.mode);
  const replaying = useClinic(s => !!s.replay);
  const submit = useClinic(s => s.submit);
  const chip = useClinic(s => s.chip);
  const early = useClinic(s => s.early);
  const view = useClinic(s => s.view);
  const reset = useClinic(s => s.reset);
  const sess = useSession();

  if (phase === 'asking' || phase === 'thinking') {
    const q = K.QS[cur] || K.QS[0];
    const dis = phase === 'thinking' || replaying;
    const phone = mode === 'phone';
    return (
      <div className="border-t bg-surface p-3">
        <div className="rounded-xl border bg-card p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-2 text-2xs font-bold tracking-wide text-amber">
            第 {sess ? K.asked(sess) + 1 : 1} 问 · {q.k}
            {phone && <Badge variant="warning"><PhoneCall />顾问代问</Badge>}
            {replaying && <Badge variant="info">评委体验 · 自动作答中</Badge>}
          </div>
          <div className="mt-1 text-lg leading-snug font-semibold">{phone ? q.phone : q.self}</div>
          {phone && q.hint && <div className="hint mt-2">追问提示：{q.hint}</div>}

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {q.chips.map((c, i) => (
              <Button
                key={i} variant="outline" size="sm" data-act="chip" disabled={dis} onClick={() => chip(c)}
                className="border-chip-border bg-amber-soft/60 text-accent-foreground hover:bg-amber-soft"
              >
                <span className="keycap">{i + 1}</span>{c}
              </Button>
            ))}
            <Button variant="secondary" size="sm" data-act="unknown" disabled={dis} onClick={() => submit('', true)}>
              不清楚，先跳过
            </Button>
          </div>

          <div className="mt-2.5 flex items-end gap-2">
            <Textarea
              id="ans" rows={2} placeholder={q.ph} disabled={dis}
              ref={el => { refs.answer = el; }}
              className="max-h-36 min-h-[52px] flex-1 resize-y"
            />
            <Button data-act="send" disabled={dis} onClick={() => submit(refs.answer?.value || '')} className="h-[52px] px-5">
              <SendHorizontal />发送
            </Button>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <Button variant="ghost" size="sm" data-act="early" disabled={!sess || K.asked(sess) < 3 || dis} onClick={early}>
              <FileOutput />先出报告
            </Button>
            <span className="ml-auto">
              回车发送 · Shift+回车换行{q.chips.length ? ' · 数字键直选' : ''}{replaying ? ' · 正在自动作答' : ''}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'generating') {
    return <div className="border-t bg-surface p-4 text-sm text-muted-foreground">正在生成报告……</div>;
  }

  if (phase === 'done') {
    return (
      <div className="flex flex-wrap gap-2 border-t bg-surface p-3">
        <Button data-act="view" onClick={() => view(true)}><Eye />查看报告</Button>
        <Button variant="outline" data-act="new" onClick={reset}><RotateCcw />开始新的问诊</Button>
      </div>
    );
  }

  return (
    <div className="border-t bg-surface p-3.5 text-sm text-muted-foreground">
      填好企业名称（可不填），点“开始问诊”；有现成资料也可以直接一键导入。
    </div>
  );
}
