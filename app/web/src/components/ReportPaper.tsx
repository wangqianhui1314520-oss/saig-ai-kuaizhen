/* 报告正文：按 <h2> 拆段渲染，刚被回答更新的章节橙色高亮。
 * 正文 HTML 来自引擎（与 PDF / Word 同一份），样式沿用 report.css。
 * memo + useMemo：只有 html / 高亮变化时才重新解析，计时器跳动不会触发重排。 */
import { memo, useMemo } from 'react';

/** 取出各章标题（<h2>…</h2>），给章节导航用；i 是章节在拆分数组里的下标 */
export function parseSections(html: string): { i: number; title: string }[] {
  return String(html).split('<h2>').slice(1).map((p, i) => {
    const m = /^([^<]{0,40})<\/h2>/.exec(p);
    return { i, title: m ? m[1].trim() : '' };
  }).filter(s => s.title);
}

const ReportPaper = memo(function ReportPaper({
  html, just, justSeq
}: { html: string; just: number; justSeq: number }) {
  const parts = useMemo(() => String(html).split('<h2>'), [html]);
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: parts[0] }} />
      {parts.slice(1).map((p, i) => (
        <div
          key={i + (just === i ? '-' + justSeq : '')}
          id={'sec-' + i}
          data-sec={i}
          className={just === i ? 'sec-flash' : undefined}
          dangerouslySetInnerHTML={{ __html: '<h2>' + p }}
        />
      ))}
    </>
  );
});

export default ReportPaper;
