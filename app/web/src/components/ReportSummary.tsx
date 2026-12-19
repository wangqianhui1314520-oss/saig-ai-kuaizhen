/* 报告画布顶部的屏幕总览：结论卡 + 评分环/雷达 + 价格构成。
 * 只呈现就绪度与投入，不出现任何收益数字（红线）。打印时隐藏，PDF 以报告正文为准。
 * 图表用 ECharts（懒加载，打包进独立 chunk）；评分环是纯 SVG，打印友好。 */
import { Suspense, lazy, useMemo } from 'react';
import { Bot, Coins, Gauge, Radar } from 'lucide-react';
import { K } from '@/lib/engine';
import { useClinic, useSession } from '@/store/clinic';
import { useTheme } from '@/hooks/useTheme';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const EChart = lazy(() => import('@/components/EChart'));

/* 图表与评分环的颜色：SVG / canvas 需要具体色值，按主题给两套 */
const PALETTE = {
  light: {
    track: '#ece8df', unknown: '#c9c4b6', good: '#1d7a69', mid: '#c9700f', bad: '#bf3b2b', ink: '#1a2333',
    axis: '#5f6775', split: '#e1ddd2', area: ['#fbfaf7', '#f4f2ec'], line: '#1f3a5f', fill: 'rgba(31,58,95,.16)',
    bar: '#2c5282', label: '#5f6775', grid: '#eceae3', cat: '#3b4252'
  },
  dark: {
    track: '#2a3646', unknown: '#46566a', good: '#69c7b4', mid: '#f0a94a', bad: '#f08a7a', ink: '#e6ecf4',
    axis: '#9fb0c4', split: '#2a3646', area: ['#161d27', '#1b2430'], line: '#8fb8e8', fill: 'rgba(143,184,232,.18)',
    bar: '#7aa7e6', label: '#9fb0c4', grid: '#2a3646', cat: '#dbe4ef'
  }
};

function Ring({ label, v, known, c }: { label: string; v: number; known: boolean; c: typeof PALETTE.light }) {
  const r = 17, len = 2 * Math.PI * r;
  const p = known ? Math.max(0, Math.min(1, v / 5)) : 0;
  const col = !known ? c.unknown : v >= 4 ? c.good : v >= 2 ? c.mid : c.bad;
  const word = !known ? '待补' : v >= 4 ? '好' : v >= 2 ? '一般' : '偏弱';
  return (
    <div className="flex flex-col items-center gap-0.5">
      <svg viewBox="0 0 46 46" className="size-14" aria-hidden="true">
        <circle cx="23" cy="23" r={r} fill="none" stroke={c.track} strokeWidth="5" />
        {p > 0 && (
          <circle
            cx="23" cy="23" r={r} fill="none" stroke={col} strokeWidth="5" strokeLinecap="round"
            strokeDasharray={(len * p).toFixed(1) + ' ' + len.toFixed(1)}
            transform="rotate(-90 23 23)"
          />
        )}
        <text x="23" y="27.5" textAnchor="middle" fontSize="12" fontWeight="800" fill={c.ink}>{known ? v : '–'}</text>
      </svg>
      <b className="text-2xs leading-tight">{label}</b>
      <span className="text-2xs leading-tight text-muted-foreground">{word}</span>
    </div>
  );
}

export default function ReportSummary() {
  const m = useClinic(s => s.draft);
  const sess = useSession();
  const { theme } = useTheme();
  const c = PALETTE[theme];

  const doneQ = (i: number) => !!sess && (!!K.turnOf(sess, i) || K.isSkipped(sess, i));
  const hasAgents = !!m && m.agents.length > 0 && (doneQ(2) || !!sess?.slots.pains.length);
  const knownDims = m ? m.ready.filter(r => doneQ(r[3])).length : 0;

  const radarOption = useMemo(() => {
    if (!m) return null;
    return {
      animationDuration: 500,
      tooltip: { trigger: 'item' },
      radar: {
        indicator: m.ready.map(r => ({ name: r[0], max: 5 })),
        radius: '66%', splitNumber: 5,
        axisName: { color: c.axis, fontSize: 11 },
        splitArea: { areaStyle: { color: c.area } },
        axisLine: { lineStyle: { color: c.split } },
        splitLine: { lineStyle: { color: c.split } }
      },
      series: [{
        type: 'radar',
        data: [{
          value: m.ready.map(r => (doneQ(r[3]) ? r[1] : 0)),
          name: '就绪度（0–5）',
          areaStyle: { color: c.fill },
          lineStyle: { color: c.line, width: 2 },
          itemStyle: { color: c.line },
          symbolSize: 4
        }]
      }]
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, sess, theme]);

  const priceOption = useMemo(() => {
    if (!m || !doneQ(3)) return null;
    const rows = m.agents.map(a => ({ name: K.clip(a.n, 9), c: K.calcA(a) }));
    return {
      animationDuration: 500,
      grid: { left: 8, right: 86, top: 8, bottom: 26, containLabel: true },
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0].dataIndex;
          return rows[i].name + '：实施 ' + K.wan(rows[i].c.impl) + '（人天 ' + m.agents[i].pd[0] + '–' + m.agents[i].pd[1] + '）';
        }
      },
      xAxis: {
        type: 'value', name: '万元',
        nameTextStyle: { color: c.label, fontSize: 10 },
        axisLabel: { color: c.label, fontSize: 10 },
        splitLine: { lineStyle: { color: c.grid } }
      },
      yAxis: {
        type: 'category', data: rows.map(r => r.name),
        axisLabel: { color: c.cat, fontSize: 11 },
        axisLine: { lineStyle: { color: c.split } }
      },
      series: [{
        type: 'bar', barWidth: 16,
        data: rows.map(r => +(((r.c.impl[0] + r.c.impl[1]) / 2) / 10000).toFixed(2)),
        itemStyle: { color: c.bar, borderRadius: [0, 4, 4, 0] },
        label: {
          show: true, position: 'right', fontSize: 10.5, color: c.label,
          formatter: (p: { dataIndex: number }) => K.wan(rows[p.dataIndex].c.impl)
        }
      }]
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, sess, theme]);

  if (!m || !sess || !sess.turns.length) return null;

  return (
    <div className="space-y-3 p-4 print:hidden">
      {hasAgents && (
        <Card>
          <CardContent>
            <div className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-navy">
              <Bot className="size-4" />结论速览 · 三个可落地的智能体
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {m.agents.map((a, i) => {
                const cost = K.calcA(a);
                return (
                  <div key={i} className="rounded-lg border bg-surface p-2.5">
                    <div className="flex items-start gap-1.5">
                      <span className="grid size-5 shrink-0 place-items-center rounded-md bg-primary text-2xs font-bold text-primary-foreground">
                        {i + 1}
                      </span>
                      <b className="text-sm leading-snug">{a.n}</b>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <Badge variant="warning">{a.tag}</Badge>
                      {doneQ(4) && <Badge variant="secondary">{a.lvl}</Badge>}
                    </div>
                    {doneQ(3)
                      ? <div className="num mt-1.5 text-xs text-navy">{K.wk(cost.weeks)} · 实施 {K.wan(cost.impl)}</div>
                      : <div className="mt-1.5 text-2xs text-muted-foreground">量（第 4 问）答完后算价格</div>}
                  </div>
                );
              })}
            </div>
            {doneQ(3) && (
              <div className="mt-2.5 rounded-lg bg-teal-soft px-3 py-2 text-sm text-noted-fg">
                三个合计实施 <b className="num">{K.wan(m.all.impl)}</b> · 含首年运行 <b className="num">{K.wan(m.all.total)}</b>
                {doneQ(8) && <span className="mt-0.5 block text-xs">{m.phaseNote}</span>}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-bold text-navy">
            <Gauge className="size-4" />现状与就绪度
            {doneQ(6) && <Badge variant="info">{m.stage[0]}</Badge>}
            {doneQ(6) && <span className="text-xs font-semibold text-muted-foreground">就绪度 <b className="num">{m.avg}</b> / 5</span>}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex min-w-64 flex-1 flex-wrap justify-between gap-2">
              {m.ready.map((r, i) => <Ring key={i} label={r[0]} v={r[1]} known={doneQ(r[3])} c={c} />)}
            </div>
            {knownDims >= 3 && radarOption && (
              <div className="w-full sm:w-60">
                <div className="mb-1 flex items-center gap-1 text-2xs text-muted-foreground">
                  <Radar className="size-3.5" />五维雷达（未答按 0 显示）
                </div>
                <Suspense fallback={<Skeleton className="h-[200px] w-full" />}>
                  <EChart option={radarOption} height={200} />
                </Suspense>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {priceOption && (
        <Card>
          <CardContent>
            <div className="mb-1 flex items-center gap-1.5 text-sm font-bold text-navy">
              <Coins className="size-4" />实施费构成（区间中值）
            </div>
            <Suspense fallback={<Skeleton className="h-[150px] w-full" />}>
              <EChart option={priceOption} height={150} />
            </Suspense>
            <p className="mt-1 text-2xs text-muted-foreground">
              条形按区间中值绘制；准确区间、首年运行与价格依据见报告第三节。价格为估算，不是报价单。
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
