import { useMemo } from 'react';
import { K } from '@/lib/engine';
import { useClinic } from '@/store/clinic';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import EChart from '@/components/EChart';
import { Bot, Coins, Gauge, Radar } from 'lucide-react';

/* 就绪度评分环（Lighthouse 式，纯 SVG，打印友好） */
function Ring({ label, v, known }: { label: string; v: number; known: boolean }) {
  const r = 17, c = 2 * Math.PI * r, p = known ? Math.max(0, Math.min(1, v / 5)) : 0;
  const col = !known ? '#c9c4b6' : v >= 4 ? '#1d7a69' : v >= 2 ? '#d97a14' : '#bf3b2b';
  const word = !known ? '待补' : v >= 4 ? '好' : v >= 2 ? '一般' : '偏弱';
  return (
    <div className="flex flex-col items-center gap-0.5">
      <svg viewBox="0 0 46 46" className="size-14" aria-hidden="true">
        <circle cx="23" cy="23" r={r} fill="none" stroke="#ece8df" strokeWidth="5" />
        {p > 0 && <circle cx="23" cy="23" r={r} fill="none" stroke={col} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={(c * p).toFixed(1) + ' ' + c.toFixed(1)} transform="rotate(-90 23 23)" />}
        <text x="23" y="27.5" textAnchor="middle" fontSize="12" fontWeight="800" fill="#1a2333">{known ? v : '–'}</text>
      </svg>
      <b className="text-[11.5px] leading-tight">{label}</b>
      <span className="text-[10.5px] leading-tight text-muted-foreground">{word}</span>
    </div>
  );
}

/* 报告画布顶部的屏幕总览：结论卡 + 评分环/雷达 + 价格构成。
 * 只呈现就绪度与投入，不出现任何收益数字（红线）。打印时隐藏，PDF 以报告正文为准。 */
export default function ReportSummary() {
  const { s } = useClinic();
  const m = s.draft, sess = s.session;
  const doneQ = (i: number) => !!K.turnOf(sess, i) || K.isSkipped(sess, i);
  const hasAgents = m && m.agents.length && (doneQ(2) || sess.slots.pains.length);
  const knownDims = m ? m.ready.filter((r: any) => doneQ(r[3])).length : 0;

  const radarOption = useMemo(() => {
    if (!m) return null;
    return {
      animationDuration: 500,
      tooltip: { trigger: 'item' },
      radar: {
        indicator: m.ready.map((r: any) => ({ name: r[0], max: 5 })),
        radius: '66%', splitNumber: 5,
        axisName: { color: '#5f6775', fontSize: 11 },
        splitArea: { areaStyle: { color: ['#fbfaf7', '#f4f2ec'] } },
        axisLine: { lineStyle: { color: '#e1ddd2' } },
        splitLine: { lineStyle: { color: '#e1ddd2' } }
      },
      series: [{
        type: 'radar',
        data: [{
          value: m.ready.map((r: any) => doneQ(r[3]) ? r[1] : 0),
          name: '就绪度（0–5）',
          areaStyle: { color: 'rgba(31,58,95,.16)' },
          lineStyle: { color: '#1f3a5f', width: 2 },
          itemStyle: { color: '#1f3a5f' }, symbolSize: 4
        }]
      }]
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, s.justSeq]);

  const priceOption = useMemo(() => {
    if (!m || !doneQ(3)) return null;
    const rows = m.agents.map((a: any) => ({ name: K.clip(a.n, 9), c: K.calcA(a) }));
    return {
      animationDuration: 500,
      grid: { left: 8, right: 86, top: 8, bottom: 26, containLabel: true },
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (ps: any) => {
          const i = ps[0].dataIndex;
          return rows[i].name + '：实施 ' + K.wan(rows[i].c.impl) + '（人天 ' + m.agents[i].pd[0] + '–' + m.agents[i].pd[1] + '）';
        }
      },
      xAxis: { type: 'value', name: '万元', nameTextStyle: { color: '#8a8476', fontSize: 10 }, axisLabel: { color: '#8a8476', fontSize: 10 }, splitLine: { lineStyle: { color: '#eceae3' } } },
      yAxis: { type: 'category', data: rows.map((r: any) => r.name), axisLabel: { color: '#3b4252', fontSize: 11 }, axisLine: { lineStyle: { color: '#e1ddd2' } } },
      series: [{
        type: 'bar', barWidth: 16,
        data: rows.map((r: any) => +(((r.c.impl[0] + r.c.impl[1]) / 2) / 10000).toFixed(2)),
        itemStyle: { color: '#2c5282', borderRadius: [0, 4, 4, 0] },
        label: { show: true, position: 'right', fontSize: 10.5, color: '#5f6775', formatter: (p: any) => K.wan(rows[p.dataIndex].c.impl) }
      }]
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, s.justSeq]);

  if (!m || !sess || !sess.turns.length) return null;

  return (
    <div className="space-y-3 p-4 print:hidden">
      {hasAgents && (
        <Card>
          <CardContent className="p-4">
            <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-bold text-navy">
              <Bot className="size-4" />结论速览 · 三个可落地的智能体
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {m.agents.map((a: any, i: number) => {
                const c = K.calcA(a);
                return (
                  <div key={i} className="rounded-lg border bg-[#fbfaf7] p-2.5">
                    <div className="flex items-start gap-1.5">
                      <span className="grid size-5 shrink-0 place-items-center rounded-md bg-primary text-[11px] font-bold text-white">{i + 1}</span>
                      <b className="text-[13px] leading-snug">{a.n}</b>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <Badge variant="warning">{a.tag}</Badge>
                      {doneQ(4) && <Badge variant="secondary">{a.lvl}</Badge>}
                    </div>
                    {doneQ(3)
                      ? <div className="num mt-1.5 text-[12px] text-navy">{K.wk(c.weeks)} · 实施 {K.wan(c.impl)}</div>
                      : <div className="mt-1.5 text-[11.5px] text-muted-foreground">量（第 4 问）答完后算价格</div>}
                  </div>
                );
              })}
            </div>
            {doneQ(3) && (
              <div className="mt-2.5 rounded-lg bg-teal-soft px-3 py-2 text-[12.5px] text-[#123f37]">
                三个合计实施 <b className="num">{K.wan(m.all.impl)}</b> · 含首年运行 <b className="num">{K.wan(m.all.total)}</b>
                {doneQ(8) && <span className="mt-0.5 block text-[12px]">{m.phaseNote}</span>}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px] font-bold text-navy">
            <Gauge className="size-4" />现状与就绪度
            {doneQ(6) && <Badge variant="info">{m.stage[0]}</Badge>}
            {doneQ(6) && <span className="text-[12px] font-semibold text-muted-foreground">就绪度 <b className="num">{m.avg}</b> / 5</span>}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex min-w-64 flex-1 flex-wrap justify-between gap-2">
              {m.ready.map((r: any, i: number) => <Ring key={i} label={r[0]} v={r[1]} known={doneQ(r[3])} />)}
            </div>
            {knownDims >= 3 && radarOption && (
              <div className="w-full sm:w-60">
                <div className="mb-1 flex items-center gap-1 text-[11px] text-muted-foreground"><Radar className="size-3.5" />五维雷达（未答按 0 显示）</div>
                <EChart option={radarOption} height={200} />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {priceOption && (
        <Card>
          <CardContent className="p-4">
            <div className="mb-1 flex items-center gap-1.5 text-[13px] font-bold text-navy">
              <Coins className="size-4" />实施费构成（区间中值）
            </div>
            <EChart option={priceOption} height={150} />
            <p className="mt-1 text-[11px] text-muted-foreground">条形按区间中值绘制；准确区间、首年运行与价格依据见报告第三节。价格为估算，不是报价单。</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}