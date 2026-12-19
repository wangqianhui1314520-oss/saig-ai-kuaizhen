/* 欢迎卡：开始问诊 / 继续上次 / 一键导入 / 评委体验 */
import { FileUp, Paperclip, Sparkles } from 'lucide-react';
import { IMPORT_SAMPLES, SAMPLES } from '@/lib/engine';
import { refs, useClinic } from '@/store/clinic';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function Welcome() {
  const start = useClinic(s => s.start);
  const pickFiles = useClinic(s => s.pickFiles);
  const openImport = useClinic(s => s.openImport);
  const sampleImport = useClinic(s => s.sampleImport);
  const startSample = useClinic(s => s.startSample);
  const resumeSession = useClinic(s => s.resumeSession);
  const resume = useClinic(s => s.resume);
  const turns = resume?.state?.session?.turns?.length || 0;

  return (
    <div className="mb-5 rounded-2xl bg-gradient-to-br from-hero-from to-hero-to p-5 text-white shadow-pop">
      <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-hero-accent">
        <Sparkles className="size-4" />AI 快诊 · 对话问诊
      </div>
      <h2 className="mt-1.5 text-2xl leading-snug font-black">20 分钟，弄清楚公司怎么用 AI</h2>
      <p className="mt-1.5 text-sm leading-relaxed opacity-85">
        我会问 10 个以内的问题，一次一个。问完给您一份报告：现状、3 个可以先做的智能体、工期和价格区间，可以下载 PDF 和 Word。报告不写任何收益数字。
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <Input
          id="coName" maxLength={30} placeholder="企业名称（可不填）" aria-label="企业名称"
          ref={el => { refs.coName = el; }}
          className="h-11 min-w-40 flex-1 border-0 bg-card text-foreground"
        />
        <Button variant="amber" size="lg" data-act="start" onClick={() => start(refs.coName?.value || '')}>
          开始问诊
        </Button>
      </div>

      {resume && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg bg-white/10 px-3 py-2">
          <Button variant="secondary" size="sm" data-act="resume" onClick={resumeSession} className="shrink-0">
            继续上次问诊
          </Button>
          <small className="text-xs opacity-80">
            {resume.name || '未命名企业'} · 已回答 {turns} 题{resume.phase === 'done' ? ' · 报告已生成' : ''}（本机 SQLite 存档，刷新不丢）
          </small>
        </div>
      )}

      <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/15 pt-3.5">
        <Button variant="secondary" data-act="importPick" onClick={() => pickFiles(true)} className="shrink-0">
          <Paperclip />一键导入企业资料
        </Button>
        <small className="min-w-52 flex-1 text-sm leading-relaxed opacity-75">
          Word、PDF、Excel、PPT、图片截图、网页、文本、压缩包都行，也可以直接拖进来 ·{' '}
          <button
            data-act="importOpen" onClick={openImport}
            className="min-h-6 cursor-pointer font-semibold text-hero-accent underline underline-offset-4"
          >
            粘贴文字或链接
          </button>
        </small>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1 text-sm opacity-85">
        <FileUp className="size-3.5 text-hero-accent" />样例资料 · 一键导入：
        {IMPORT_SAMPLES.map((sp, i) => (
          <button
            key={i} data-act="impSample" data-v={i} onClick={() => sampleImport(i)}
            className="min-h-6 cursor-pointer rounded-md px-1.5 py-0.5 font-semibold text-hero-accent underline underline-offset-4 hover:bg-white/10"
          >
            {sp.label}
          </button>
        ))}
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-1 text-sm opacity-85">
        <Sparkles className="size-3.5 text-hero-accent" />评委体验 · 用虚构企业自动作答（约 1 分钟）：
        {SAMPLES.map((sp, i) => (
          <button
            key={i} data-act="sample" data-v={i} onClick={() => startSample(i)}
            className="min-h-6 cursor-pointer rounded-md px-1.5 py-0.5 font-semibold text-hero-accent underline underline-offset-4 hover:bg-white/10"
          >
            {sp.name.replace('（虚构）', '')}
          </button>
        ))}
      </div>
    </div>
  );
}
