/* 右栏：报告画布。回答过程中实时成形，问完就地定稿（不跳页），可下载 PDF / Word。 */
import { useMemo } from 'react';
import { Download, ExternalLink, FileText, FileType2, Printer, RotateCcw, ShieldCheck } from 'lucide-react';
import { K } from '@/lib/engine';
import { refs, useClinic, useSession } from '@/store/clinic';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import ReportSummary from '@/components/ReportSummary';
import ReportNav from '@/components/ReportNav';
import ReportPaper, { parseSections } from '@/components/ReportPaper';

function DraftPlaceholder() {
  return (
    <div className="p-4">
      <div className="rounded-xl border bg-card p-4 shadow-card">
        <div className="text-sm font-bold text-navy">报告草稿 · 实时成形</div>
        <p className="mt-1 text-sm text-muted-foreground">
          开始问诊后，这里会随每个回答长出：企业画像、现状与就绪度、3 个智能体建议、工期与价格区间。问完不用跳页，报告就地定稿。
        </p>
        <Skeleton className="mt-3 h-2.5 w-4/5" />
        <Skeleton className="mt-2 h-2.5 w-3/5" />
        <Skeleton className="mt-2 h-2.5 w-7/10" />
      </div>
    </div>
  );
}

export default function ReportCanvas() {
  const phase = useClinic(s => s.phase);
  const report = useClinic(s => s.report);
  const draft = useClinic(s => s.draft);
  const just = useClinic(s => s.just);
  const justSeq = useClinic(s => s.justSeq);
  const print = useClinic(s => s.print);
  const reset = useClinic(s => s.reset);
  const sess = useSession();

  const done = phase === 'done' && !!report;
  const html = done ? report!.html : (draft ? draft.html : '');
  const asked = sess ? K.asked(sess) : 0;
  const sections = useMemo(() => parseSections(html), [html]);

  const pdfHref = report?.files?.pdf;
  const docHref = report ? (report.files ? report.files.doc : report.localDoc) : '';
  const htmlHref = report ? (report.files ? report.files.html + '?view=1' : report.localHtml) : '';
  const docName = (report?.name || '企业') + '_AI快诊报告.doc';

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b bg-surface px-4 py-2.5">
        <FileText className="size-4 text-navy" />
        <b className="text-base">{done ? '诊断报告' : '报告 · 实时写入'}</b>
        {done && report
          ? <Badge variant="success"><ShieldCheck />已完成 · 红线命中 {report.guard.hits.length} 处</Badge>
          : <Badge variant={asked ? 'warning' : 'secondary'}>{asked ? '已答 ' + asked + ' / 10 问' : '等待问诊'}</Badge>}

        {done && report && (
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {pdfHref ? (
              <Button asChild size="sm" id="dlPdf"><a href={pdfHref} download><Download />下载 PDF</a></Button>
            ) : report.files ? (
              <Button size="sm" id="dlPdf" variant="secondary" aria-disabled="true">PDF 不可用（未找到浏览器）</Button>
            ) : (
              <Button size="sm" id="dlPdf" onClick={print}><Printer />打印成 PDF</Button>
            )}
            <Button asChild size="sm" variant="outline" id="dlDoc">
              <a href={docHref || '#'} download={docName}><FileType2 />Word</a>
            </Button>
            <Button asChild size="sm" variant="outline" id="openHtml">
              <a href={htmlHref || '#'} target="_blank" rel="noopener"><ExternalLink />新窗口</a>
            </Button>
            <Button size="sm" variant="outline" data-act="print" onClick={print}><Printer />打印</Button>
            <Button size="sm" variant="ghost" data-act="new" onClick={reset}><RotateCcw />新问诊</Button>
          </div>
        )}
        {done && report && <span id="rmeta" className="w-full text-xs text-muted-foreground">{report.meta}</span>}
      </div>

      <div
        id="canvasScroll"
        ref={el => { refs.canvas = el; }}
        className="canvas-scroll scroll-thin min-h-0 flex-1 overflow-y-auto bg-canvas"
      >
        {!sess || !sess.turns.length ? (
          <DraftPlaceholder />
        ) : (
          <section id={done ? 'reportView' : undefined}>
            <ReportSummary />
            <div className="canvas-paper-wrap px-4 pb-6">
              <ReportNav sections={sections} />
              <div id={done ? 'printArea' : undefined}>
                <article id={done ? 'paper' : undefined} className="paper">
                  <ReportPaper html={html} just={done ? -1 : just} justSeq={justSeq} />
                </article>
              </div>
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
