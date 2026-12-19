/* 报告章节导航：吸顶在报告纸面上方，滚动时高亮当前章节，点击平滑跳转。 */
import { useEffect, useState } from 'react';
import { refs } from '@/store/clinic';

interface Section { i: number; title: string }

export default function ReportNav({ sections }: { sections: Section[] }) {
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const box = refs.canvas;
    if (!box || sections.length < 2) return;
    const els = sections
      .map(s => document.getElementById('sec-' + s.i))
      .filter((el): el is HTMLElement => !!el);
    if (!els.length) return;
    const io = new IntersectionObserver(entries => {
      const hit = entries
        .filter(e => e.isIntersecting)
        .map(e => els.indexOf(e.target as HTMLElement))
        .filter(i => i >= 0);
      if (hit.length) setActive(Math.min(...hit));
    }, { root: box, rootMargin: '0px 0px -70% 0px', threshold: 0 });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [sections]);

  if (sections.length < 2) return null;

  const jump = (i: number) => {
    const box = refs.canvas;
    const el = document.getElementById('sec-' + i);
    if (!box || !el) return;
    box.scrollTo({
      top: el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 12,
      behavior: 'smooth'
    });
  };

  return (
    <nav
      aria-label="报告章节"
      className="sticky top-0 z-10 -mx-4 mb-3 flex gap-1 overflow-x-auto border-b bg-canvas/90 px-4 py-2 backdrop-blur print:hidden"
    >
      {sections.map(s => (
        <button
          key={s.i}
          type="button"
          data-act="sec"
          data-v={s.i}
          data-active={active === s.i}
          onClick={() => jump(s.i)}
          className="shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
        >
          {s.title}
        </button>
      ))}
    </nav>
  );
}
