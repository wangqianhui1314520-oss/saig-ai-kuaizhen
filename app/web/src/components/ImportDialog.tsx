import { useClinic, IMPORT_SAMPLES } from '@/store/clinic';
import { fmtSize } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/primitives';
import { Upload, X, FileText, Loader2, CircleAlert } from 'lucide-react';

export default function ImportDialog() {
  const { s, a, impTextRef, impUrlRef } = useClinic();
  const prog = s.impProg;
  return (
    <Dialog open={s.importOpen} onOpenChange={o => { if (!o) a.closeImport(); }}>
      <DialogContent id="impBox" className="w-[min(680px,94vw)]">
        <DialogHeader>
          <DialogTitle>一键导入企业资料</DialogTitle>
          <DialogDescription>放入文件、粘贴文字或填链接。资料里有的直接写进报告，只追问没有的。</DialogDescription>
        </DialogHeader>

        <button
          data-act="impPick"
          onClick={() => a.pickFiles(false)}
          className="w-full cursor-pointer rounded-xl border-2 border-dashed border-input bg-[#fbfaf7] px-4 py-6 text-center transition hover:border-amber hover:bg-amber-soft/40"
        >
          <Upload className="mx-auto size-6 text-amber" />
          <div className="mt-1.5 text-sm font-semibold">把文件拖到这里，或点击选择</div>
          <small className="mt-0.5 block text-[12px] text-muted-foreground">Word / PDF / Excel / PPT / 图片截图 / 文本 / 压缩包 · 单个 ≤ 25 MB · 最多 20 个</small>
        </button>

        {s.imp.files.length > 0 && (
          <ul id="impList" className="space-y-1.5">
            {s.imp.files.map((f, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-[13px]">
                <FileText className="size-4 shrink-0 text-navy2" />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="num shrink-0 text-[11.5px] text-muted-foreground">{fmtSize(f.size)}</span>
                <Button variant="ghost" size="icon" className="size-7" data-act="impDel" onClick={() => a.removeFile(i)} aria-label={'移除 ' + f.name}>
                  <X className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-2">
          <Textarea
            id="impText" rows={3}
            placeholder="也可以直接粘贴：企业介绍、和老板的聊天记录、经营数据……"
            defaultValue={impTextRef.current}
            onChange={e => a.setImpText(e.target.value)}
          />
          <Input
            id="impUrl"
            placeholder="或粘贴网页链接（https://…）"
            defaultValue={impUrlRef.current}
            onChange={e => a.setImpUrl(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[12.5px] text-muted-foreground">
          试试样例资料（虚构企业）：
          {IMPORT_SAMPLES.map((sp, i) => (
            <button key={i} data-act="impSample" data-v={i} onClick={() => a.sampleImport(i)}
              className="cursor-pointer rounded-md px-1.5 py-0.5 font-semibold text-navy2 underline underline-offset-4 hover:bg-secondary min-h-6">
              {sp.label}
            </button>
          ))}
        </div>

        {prog.on && (
          <div id="impProg" className="rounded-xl border bg-[#fbfaf7] p-3.5">
            <ul className="space-y-1.5">
              {prog.steps.map((st, i) => (
                <li key={i} className={'flex items-center gap-2 text-[13px] ' + (i < prog.i ? 'ok text-teal' : i === prog.i ? 'go font-semibold' : 'text-muted-foreground/70')}>
                  {i < prog.i ? <span className="grid size-4.5 place-items-center rounded-full bg-teal-soft text-[10px]">✓</span>
                    : i === prog.i ? <Loader2 className="size-4 animate-spin text-amber" />
                      : <span className="size-4.5 rounded-full border" />}
                  {st}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11.5px] text-muted-foreground">已用 {prog.sec} 秒 · 资料越多越久，大模型整理通常 10–30 秒，请勿关闭页面</p>
          </div>
        )}

        {!!prog.error && (
          <div className="rounded-xl border border-[#ecc8c1] bg-red-soft p-3.5 text-[13px] text-red">
            <div className="flex items-center gap-1.5 font-bold"><CircleAlert className="size-4" />{prog.error}</div>
            {prog.docs.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 text-[12px]">
                {prog.docs.map((d: any, i: number) => <li key={i}>「{d.name}」{d.ok ? '已读出 ' + d.chars + ' 字' : d.note || '读取失败'}</li>)}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={a.closeImport}>取消</Button>
          <Button id="impGo" data-act="doImport" onClick={a.doImport} disabled={s.imp.busy}>
            {s.imp.busy ? <><Loader2 className="size-4 animate-spin" />导入中…</> : '导入并开始诊断'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}