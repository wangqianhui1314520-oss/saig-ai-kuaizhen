import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';

/* ECharts 轻封装：挂载初始化、随容器缩放、选项更新、卸载销毁。
 * 仅屏幕展示用；PDF 仍由服务端 Chrome 打印报告 HTML 生成，不受影响。 */
export default function EChart({ option, height = 220, className }: { option: any; height?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const c = echarts.init(ref.current);
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(ref.current);
    return () => { ro.disconnect(); c.dispose(); chart.current = null; };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option, true);
  }, [option]);

  return <div ref={ref} style={{ height }} className={className} />;
}