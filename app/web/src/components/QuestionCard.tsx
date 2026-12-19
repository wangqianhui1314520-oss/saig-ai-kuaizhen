import { useClinic } from '@/store/clinic';
import { K } from '@/lib/engine';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/primitives';
import { SendHorizontal, FileOutput, Eye, RotateCcw, PhoneCall } from 'lucide-react';

const $ = (id: string) => document.getElementById(id) as HTMLTextAreaElement | null;

/* 当前问题卡（方向 B）：大字问题 + 数字键快捷选项 + “不清楚”常驻。
 * 回答框保持非受控（id="ans"），与自动化脚本和评委回放的 DOM 写入兼容。 */
export default function QuestionCard() {
  const { s, a } = useClinic();

  if (s.phase === 'asking' || s.phase === 'thinking') {
    const q = K.QS[s.cur] || K.QS[0];
    const dis = s.phase === 'thinking' || !!s.replay;
    const phone = s.mode === 'phone';
    return (
      <div className="border-t bg-[#fbfaf7] p-3">
        <div className="rounded-xl border bg-card p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold tracking-wide text-amber">
            第 {K.asked(s.session) + 1} 问 · {q.k}
            {phone && <Badge variant="warning"><PhoneCall className="size-3" />顾问代问</Badge>}
            {s.replay && <Badge variant="info">评委体验 · 自动作答中</Badge>}
          </div>
          <div className="mt-1 text-[16.5px] font-semibold leading-snug">{phone ? q.phone : q.self}</div>
          {phone && q.hint && <div className="hint mt-2">追问提示：{q.hint}</div>}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {q.chips.map((c: string, i: number) => (
              <Button key={i} variant="outline" size="sm" data-act="chip" disabled={dis} onClick={() => a.chip(c)}
                className="border-[#f0cc95] bg-amber-soft/60 text-accent-foreground hover:bg-amber-soft">
                <span className="keycap">{i + 1}</span>{c}
              </Button>
            ))}
            <Button variant="secondary" size="sm" data-act="unknown" disabled={dis} onClick={() => a.submit('', true)}>
              不清楚，先跳过
            </Button>
          </div>
          <div className="mt-2.5 flex items-end gap-2">
            <Textarea id="ans" rows={2} placeholder={q.ph} disabled={dis} className="max-h-36 min-h-[52px] flex-1 resize-y" />
            <Button data-act="send" disabled={dis} onClick={() => a.submit($('ans')?.value || '')} className="h-[52px] px-5">
              <SendHorizontal className="size-4" />发送
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground">
            <Button variant="ghost" size="sm" data-act="early" disabled={K.asked(s.session) < 3 || dis} onClick={a.early}>
              <FileOutput className="size-3.5" />先出报告
            </Button>
            <span className="ml-auto">
              回车发送 · Shift+回车换行{q.chips.length ? ' · 数字键直选' : ''}{s.replay ? ' · 正在自动作答' : ''}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (s.phase === 'generating') {
    return <div className="border-t bg-[#fbfaf7] p-4 text-sm text-muted-foreground">正在生成报告……</div>;
  }

  if (s.phase === 'done') {
    return (
      <div className="flex flex-wrap gap-2 border-t bg-[#fbfaf7] p-3">
        <Button data-act="view" onClick={() => a.view(true)}><Eye className="size-4" />查看报告</Button>
        <Button variant="outline" data-act="new" onClick={a.reset}><RotateCcw className="size-4" />开始新的问诊</Button>
      </div>
    );
  }

  return <div className="border-t bg-[#fbfaf7] p-3.5 text-[13px] text-muted-foreground">填好企业名称（可不填），点“开始问诊”；有现成资料也可以直接一键导入。</div>;
}