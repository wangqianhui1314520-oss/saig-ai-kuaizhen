import { useClinic } from '@/store/clinic';
import { K } from '@/lib/engine';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import ReportSummary from '@/components/ReportSummary';
import { FileText, Download, FileType2, ExternalLink, Printer, RotateCcw, ShieldCheck } from 'lucide-react';

/* 报告正文按 <h2> 拆段渲染：刚被回答更新的章节橙色高亮（方向 B 第 4 点）。
 * 正文 HTML 来自引擎（与 PDF/Word 同一份），样式沿用 report.css。 */
function Sections({ html, just, justSeq }: { html: string; just: number; justSeq: number }) {
  const parts = String(html).split('<h2>');
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: parts[0] }} />
      {parts.slice(1).map((p, i) => (
        <div
          key={i + (just === i ? '-' + justSeq : '')}
          className={just === i ? 'sec-hl' : undefined}
          dangerouslySetInnerHTML={{ __html: '<h2>' + p }}
        />
      ))}
    </>
  );
}

export default function ReportCanvas() {
  const { s, a } = useClinic();
  const done = s.phase === 'done';
  const r = s.report;
  const m = s.draft;
  const sess = s.session;
  const html = done && r ? r.html : (m ? m.html : '');
  const asked = sess ? K.asked(sess) : 0;

  const pdfHref = r && r.files && r.files.pdf;
  const docHref = r ? (r.files ? r.files.doc : r.localDoc) : '';
  const htmlHref = r ? (r.files ? r.files.html + '?view=1' : r.localHtml) : '';
  const docName = (r && r.name ? r.name : '企业') + '_AI快诊报告.doc';

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b bg-[#fbfaf7] px-4 py-2.5">
        <FileText className="size-4 text-navy" />
        <b className="text-sm">{done ? '诊断报告' : '报告 · 实时写入'}</b>
        {done
          ? <Badge variant="success"><ShieldCheck className="size-3.5" />已完成 · 红线命中 {r.guard.hits.length} 处</Badge>
          : <Badge variant={asked ? 'warning' : 'secondary'}>{asked ? '已答 ' + asked + ' / 10 问' : '等待问诊'}</Badge>}
        {done && (
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {pdfHref ? (
              <Button asChild size="sm" id="dlPdf"><a href={pdfHref} download><Download className="size-3.5" />下载 PDF</a></Button>
            ) : r && r.files ? (
              <Button size="sm" id="dlPdf" variant="secondary" aria-disabled="true">PDF 不可用（未找到浏览器）</Button>
            ) : (
              <Button size="sm" id="dlPdf" onClick={a.print}><Printer className="size-3.5" />打印成 PDF</Button>
            )}
            <Button asChild size="sm" variant="outline" id="dlDoc"><a href={docHref || '#'} download={docName}><FileType2 className="size-3.5" />Word</a></Button>
            <Button asChild size="sm" variant="outline" id="openHtml"><a href={htmlHref || '#'} target="_blank" rel="noopener"><ExternalLink className="size-3.5" />新窗口</a></Button>
            <Button size="sm" variant="outline" data-act="print" onClick={a.print}><Printer className="size-3.5" />打印</Button>
            <Button size="sm" variant="ghost" data-act="new" onClick={a.reset}><RotateCcw className="size-3.5" />新问诊</Button>
          </div>
        )}
        {done && r && <span id="rmeta" className="w-full text-[12px] text-muted-foreground">{r.meta}</span>}
      </div>

      <div id="canvasScroll" className="canvas-scroll scroll-thin min-h-0 flex-1 overflow-y-auto bg-[#f3f2ee]">
        {!sess || !sess.turns.length ? (
          <div className="p-4">
            <Card>
              <div className="p-4">
                <div className="text-[13px] font-bold text-navy">报告草稿 · 实时成形</div>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  开始问诊后，这里会随每个回答长出：企业画像、现状与就绪度、3 个智能体建议、工期与价格区间。问完不用跳页，报告就地定稿。
                </p>
                <div className="skel mt-3 w-4/5" />
                <div className="skel w-3/5" />
                <div className="skel w-7/10" />
              </div>
            </Card>
          </div>
        ) : (
          <section id={done ? 'reportView' : undefined}>
            <ReportSummary />
            <div className="canvas-paper-wrap px-4 pb-6">
              <div id={done ? 'printArea' : undefined}>
                <article id={done ? 'paper' : undefined} className="paper">
                  <Sections html={html} just={done ? -1 : s.just} justSeq={s.justSeq} />
                </article>
              </div>
            </div>
          </section>
        )}
      </div>
    </Card>
  );
}