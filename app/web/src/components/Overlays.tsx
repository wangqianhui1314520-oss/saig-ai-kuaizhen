/* 浮层：生成报告进度 · 轻提示 · 拖拽导入高亮 */
import { FileUp, Loader2 } from 'lucide-react';
import { useClinic } from '@/store/clinic';

export function GeneratingOverlay() {
  const gen = useClinic(s => s.gen);
  if (!gen.on) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-foreground/45 backdrop-blur-[2px]">
      <div className="w-[min(430px,92vw)] rounded-xl border bg-card p-6 shadow-pop">
        <div className="flex items-center gap-2 text-md font-bold text-navy">
          <Loader2 className="size-5 animate-spin text-amber" />正在生成报告
        </div>
        <ul id="ovList" className="mt-3.5 space-y-2">
          {gen.steps.map((st, i) => (
            <li
              key={i}
              className={'flex items-center gap-2.5 text-base ' + (i < gen.i ? 'text-teal' : i === gen.i ? 'font-semibold' : 'text-muted-foreground/60')}
            >
              {i < gen.i
                ? <span className="grid size-5 shrink-0 place-items-center rounded-full bg-teal-soft text-xs font-bold">✓</span>
                : i === gen.i
                  ? <Loader2 className="size-5 shrink-0 animate-spin text-amber" />
                  : <span className="size-5 shrink-0 rounded-full border-2" />}
              {st}
            </li>
          ))}
        </ul>
        {gen.note && <p id="ovNote" className="mt-3 text-xs leading-relaxed text-muted-foreground">{gen.note}</p>}
      </div>
    </div>
  );
}

export function Toast() {
  const toast = useClinic(s => s.toast);
  return <div id="toast" className={toast ? 'on' : ''} role="status">{toast}</div>;
}

export function DragOverlay() {
  const dragOver = useClinic(s => s.dragOver);
  if (!dragOver) return null;
  return (
    <div className="drag-overlay">
      <div className="pointer-events-none flex items-center gap-3 rounded-xl border-2 border-amber bg-card px-6 py-4 shadow-pop">
        <FileUp className="size-7 text-amber" />
        <div>
          <b className="text-md">松开鼠标，导入资料</b>
          <p className="text-sm text-muted-foreground">Word / PDF / Excel / PPT / 图片 / 文本 / 压缩包</p>
        </div>
      </div>
    </div>
  );
}
