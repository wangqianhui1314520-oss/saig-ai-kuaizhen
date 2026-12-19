import { useClinic } from '@/store/clinic';
import { Card } from '@/components/ui/card';
import { Loader2, FileUp } from 'lucide-react';

export function GeneratingOverlay() {
  const { s } = useClinic();
  if (!s.gen.on) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-[#1a1d23]/45 backdrop-blur-[2px]">
      <Card className="w-[min(430px,92vw)] p-6">
        <div className="flex items-center gap-2 text-[15px] font-bold text-navy">
          <Loader2 className="size-5 animate-spin text-amber" />正在生成报告
        </div>
        <ul id="ovList" className="mt-3.5 space-y-2">
          {s.gen.steps.map((st, i) => (
            <li key={i} className={'flex items-center gap-2.5 text-[13.5px] ' + (i < s.gen.i ? 'ok text-teal' : i === s.gen.i ? 'go font-semibold' : 'text-muted-foreground/60')}>
              {i < s.gen.i
                ? <span className="grid size-5 shrink-0 place-items-center rounded-full bg-teal-soft text-[11px] font-bold">✓</span>
                : i === s.gen.i
                  ? <Loader2 className="size-5 shrink-0 animate-spin text-amber" />
                  : <span className="size-5 shrink-0 rounded-full border-2" />}
              {st}
            </li>
          ))}
        </ul>
        {s.gen.note && <p id="ovNote" className="mt-3 text-[12px] leading-relaxed text-muted-foreground">{s.gen.note}</p>}
      </Card>
    </div>
  );
}

export function Toast() {
  const { s } = useClinic();
  return <div id="toast" className={s.toast ? 'on' : ''} role="status">{s.toast}</div>;
}

export function DragOverlay() {
  const { s } = useClinic();
  if (!s.dragOver) return null;
  return (
    <div className="drag-overlay">
      <Card className="pointer-events-none flex items-center gap-3 border-2 border-amber px-6 py-4 shadow-xl">
        <FileUp className="size-7 text-amber" />
        <div>
          <b className="text-[15px]">松开鼠标，导入资料</b>
          <p className="text-[12.5px] text-muted-foreground">Word / PDF / Excel / PPT / 图片 / 文本 / 压缩包</p>
        </div>
      </Card>
    </div>
  );
}