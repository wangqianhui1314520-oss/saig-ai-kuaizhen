/* 全局事件：启动自检、拖拽导入、粘贴导入、键盘快捷键。
 * 只在 App 挂载时挂一次；读写状态一律走 useClinic.getState()。 */
import { useEffect } from 'react';
import { K } from '@/lib/engine';
import { useClinic } from '@/store/clinic';

const hasFiles = (e: DragEvent) =>
  !!e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0;

export function useClinicEvents() {
  const bootstrap = useClinic(s => s.bootstrap);

  useEffect(() => { bootstrap(); }, [bootstrap]);

  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      const s = useClinic.getState();
      if (s.phase === 'idle' || s.importOpen) s.setDragOver(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget || e.relatedTarget === document.documentElement) {
        useClinic.getState().setDragOver(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      const s = useClinic.getState();
      s.setDragOver(false);
      if (s.imp.busy) return;
      const open = s.importOpen;
      if (!open && s.phase !== 'idle') {
        s.showToast('问诊进行中。要导入资料，先点“开始新的问诊”');
        return;
      }
      if (!s.addFiles(e.dataTransfer!.files)) return;
      if (!open) { s.openImport(); s.doImport(); }
    };
    const onPaste = (e: ClipboardEvent) => {
      const s = useClinic.getState();
      if (s.imp.busy || !e.clipboardData) return;
      const open = s.importOpen, files = e.clipboardData.files;
      if (files && files.length && (open || s.phase === 'idle')) {
        e.preventDefault();
        if (s.addFiles(files) && !open) { s.openImport(); s.doImport(); }
        return;
      }
      const tag = ((e.target as HTMLElement)?.tagName || '').toUpperCase();
      if (!open && s.phase === 'idle' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        const t = e.clipboardData.getData('text');
        if (t && t.trim().length > 20) {
          e.preventDefault();
          s.openImport();
          s.setImpText(t.trim());
        }
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const s = useClinic.getState();
      if (t && t.id === 'ans' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        s.submit((t as HTMLTextAreaElement).value);
        return;
      }
      if (t && t.id === 'coName' && e.key === 'Enter') {
        s.start((t as HTMLInputElement).value);
        return;
      }
      if (e.key === 'Escape') {
        s.setHelp(false);
        s.closeImport();
        return;
      }
      /* 数字键 1–6 直选快捷回答 */
      const tag = (t?.tagName || '').toUpperCase();
      if (s.phase === 'asking' && !s.replay && tag !== 'INPUT' && tag !== 'TEXTAREA' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const n = parseInt(e.key, 10);
        const q = K.QS[s.cur];
        if (q && n >= 1 && n <= q.chips.length) {
          e.preventDefault();
          s.chip(q.chips[n - 1]);
        }
      }
    };

    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    document.addEventListener('paste', onPaste);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('dragleave', onDragLeave);
      document.removeEventListener('drop', onDrop);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
}
