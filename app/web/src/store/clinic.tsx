/* 问诊状态中枢：完整移植旧 public/app.js 的流程逻辑（计时、跳问、红线提示、导入、评委回放、报告生成），
 * 引擎仍用同一份 engine.js，规则、价格、红线零改动。状态放在可变 ref 里，bump() 触发渲染。 */
import React, { createContext, useContext, useEffect, useReducer, useRef } from 'react';
import { K, SAMPLES, IMPORT_SAMPLES } from '@/lib/engine';
import { fetchJSON, readB64, apiUrl, API_BASE } from '@/lib/api';

export type Msg = {
  role: 'agent' | 'me' | 'sys'; text: string;
  q?: number; n?: number; hint?: string; btn?: [string, string];
  turn?: any; imp?: boolean; src?: string;
};
export type Phase = 'idle' | 'asking' | 'thinking' | 'generating' | 'done';

export interface ClinicState {
  session: any; mode: 'self' | 'phone'; phase: Phase; cur: number; askedAt: number;
  msgs: Msg[]; tick: any; replay: any; report: any;
  server: boolean; llm: boolean; model: string; polish: string; backup: string; fast: string; pdf: boolean;
  just: number; justSeq: number; draft: any; blobUrls: string[];
  toast: string; importOpen: boolean; helpOpen: boolean; mobileTab: 'chat' | 'report'; dragOver: boolean;
  resume: any;
  imp: { files: File[]; busy: boolean; t0: number; token: number; auto: boolean };
  impProg: { on: boolean; steps: string[]; i: number; sec: number; error: string; docs: any[] };
  gen: { on: boolean; steps: string[]; i: number; note: string };
}

const GEN_STEPS = ['整理回答', '诊断现状与就绪度', '匹配 3 个智能体', '润色措辞', '计算工期与价格', '红线自检', '生成 PDF 和 Word'];
/* 问题 → 报告 HTML 章节（一现状 / 二智能体 / 三价格 / 四三件事） */
const REPORT_SEC = [0, 0, 1, 2, 0, 0, 0, 0, 2, 1];

function initialState(): ClinicState {
  return {
    session: null, mode: 'self', phase: 'idle', cur: -1, askedAt: 0,
    msgs: [], tick: null, replay: null, report: null,
    server: false, llm: false, model: '', polish: '', backup: '', fast: '', pdf: false,
    just: -1, justSeq: 0, draft: null, blobUrls: [],
    toast: '', importOpen: false, helpOpen: false, mobileTab: 'chat', dragOver: false,
    resume: null,
    imp: { files: [], busy: false, t0: 0, token: 0, auto: false },
    impProg: { on: false, steps: [], i: 0, sec: 0, error: '', docs: [] },
    gen: { on: false, steps: GEN_STEPS, i: 0, note: '' }
  };
}

export function elapsed(s: ClinicState) {
  const x = s.session;
  if (!x || !x.startedAt) return 0;
  return ((x.endedAt || Date.now()) - x.startedAt) / 1000;
}
export function importedOf(session: any) {
  return session.turns.filter((t: any) => t.src === 'import').length;
}
const $ = (id: string) => document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;

interface ClinicCtx { s: ClinicState; a: Actions; v: number; impTextRef: React.MutableRefObject<string>; impUrlRef: React.MutableRefObject<string> }
const Ctx = createContext<ClinicCtx>(null as any);
export const useClinic = () => useContext(Ctx);

export interface Actions {
  start: (name?: string, contact?: string, opt?: any) => void;
  submit: (text: string, unknown?: boolean) => void;
  chip: (text: string) => void;
  early: () => void;
  finish: (reason?: string) => void;
  reset: () => void;
  setMode: (v: 'self' | 'phone') => void;
  view: (on: boolean) => void;
  print: () => void;
  toast: (t: string) => void;
  openImport: () => void;
  closeImport: () => void;
  pickFiles: (auto: boolean) => void;
  addFiles: (list: FileList | File[]) => number;
  removeFile: (i: number) => void;
  doImport: () => void;
  sampleImport: (i: number) => void;
  startSample: (i: number) => void;
  setHelp: (on: boolean) => void;
  setMobileTab: (t: 'chat' | 'report') => void;
  setImpText: (t: string) => void;
  setImpUrl: (t: string) => void;
  resumeSession: () => void;
  bump: () => void;
}

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const s = useRef<ClinicState>(initialState()).current;
  const [v, bump] = useReducer((x: number) => x + 1, 0);
  const impText = useRef('');
  const impUrl = useRef('');
  const toastTimer = useRef<any>(null);
  const impTimer = useRef<any>(null);
  const genTimer = useRef<any>(null);

  const refreshDraft = () => { s.draft = s.session ? K.buildModel(s.session) : null; };
  const doBump = () => { refreshDraft(); bump(); };

  const toast = (t: string) => {
    s.toast = t; bump();
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => { s.toast = ''; bump(); }, 2800);
  };

  /* ---------- 会话存档（本机 SQLite）：每个回答后自动保存，刷新后可继续 ---------- */
  const saveTimer = useRef<any>(null);
  function saveSoon() {
    if (!s.server || !s.session || s.replay) return;   // 评委回放不存档
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (!s.session) return;
      const report = s.report ? { ...s.report, localDoc: undefined, localHtml: undefined } : null;
      try { localStorage.setItem('kz.sid', s.session.id); } catch {}
      fetchJSON('/api/session', { id: s.session.id, name: s.session.name, phase: s.phase,
        state: { session: s.session, msgs: s.msgs, mode: s.mode, report } }, 15000).catch(() => {});
    }, 500);
  }
  function ensureBlobs(r: any) {
    if (r && !r.files && !r.localDoc) {
      const wordHtml = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"></head><body>' + r.html + '</body></html>';
      const u1 = URL.createObjectURL(new Blob(['\ufeff', wordHtml], { type: 'application/msword' }));
      const u2 = URL.createObjectURL(new Blob(['<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="' + (API_BASE || location.origin) + '/report.css"><article class="paper">' + r.html + '</article>'], { type: 'text/html' }));
      s.blobUrls.push(u1, u2);
      r.localDoc = u1; r.localHtml = u2;
    }
  }
  function resumeSession() {
    const snap = s.resume && s.resume.state;
    if (!snap || !snap.session) return;
    s.resume = null;
    s.session = snap.session; s.msgs = snap.msgs || []; s.mode = snap.mode || 'self';
    s.report = snap.report || null; s.just = -1; s.replay = null;
    try { localStorage.setItem('kz.sid', s.session.id); } catch {}
    if (s.report) {
      ensureBlobs(s.report);
      s.phase = 'done';
      doBump(); view(true);
    } else {
      s.phase = 'asking';
      clearInterval(s.tick);
      s.tick = setInterval(() => {
        bump();
        if (s.phase === 'asking' && elapsed(s) >= 18 * 60) finish('已经 18 分钟，先出报告，没问到的写“待补”');
      }, 1000);
      ask();
    }
    toast('已恢复上次问诊（本机 SQLite 存档）');
  }

  /* ---------- 流程 ---------- */
  function ask() {
    const sess = s.session, qi = K.nextQ(sess);
    if (qi < 0 || K.asked(sess) >= 10) return finish();
    s.cur = qi; s.askedAt = Date.now(); s.phase = 'asking';
    const q = K.QS[qi];
    s.msgs.push({ role: 'agent', q: qi, n: K.asked(sess) + 1, text: s.mode === 'phone' ? '照着问：' + q.phone : q.self, hint: s.mode === 'phone' ? q.hint : '' });
    doBump();
    if (s.replay) s.replay.next(qi);
    else setTimeout(() => $('ans')?.focus(), 30);
  }

  function start(name?: string, contact?: string, opt: any = {}) {
    s.session = K.newSession({ name: (name || '').trim(), contact: contact || '', mode: s.mode });
    s.session.startedAt = opt.t0 || Date.now();
    s.msgs = []; s.report = null; s.phase = 'asking'; s.just = -1;
    clearInterval(s.tick);
    s.tick = setInterval(() => {
      bump();
      if (s.phase === 'asking' && elapsed(s) >= 18 * 60) finish('已经 18 分钟，先出报告，没问到的写“待补”');
    }, 1000);
    if (!opt.noAsk) ask(); else doBump();
    saveSoon();
  }

  function pushSkips(list: any[]) {
    (list || []).forEach(x => s.msgs.push({ role: 'sys', text: '第 ' + (x.q + 1) + ' 问「' + K.QS[x.q].k + '」不用再问：' + x.why + '。' }));
  }

  function submit(text: string, unknown?: boolean) {
    if (s.phase !== 'asking') return;
    text = String(text || '').trim();
    if (!text && !unknown) { toast('先输入回答，或者点“不清楚，先跳过”'); return; }
    const qi = s.cur;
    const r = K.applyAnswer(s.session, qi, unknown ? '' : text, { at: Date.now(), unknown: !!unknown, askedAt: s.askedAt });
    const ansEl = $('ans'); if (ansEl) ansEl.value = '';
    s.msgs.push({ role: 'me', text: unknown ? '不清楚' : text, turn: r.turn });
    if (!unknown && K.expectClauses(text).length) {
      s.msgs.push({ role: 'agent', text: '先说明一点：您提到的效果目标，我记作您的期望。报告不会承诺任何收益数字，只会写清试点期间要测量哪些指标，效果以实际记录为准。' });
    }
    pushSkips(r.skippedNow);
    s.just = REPORT_SEC[qi] ?? 0; s.justSeq++; s.phase = 'thinking';
    doBump();
    saveSoon();
    let moved = false;
    const go = () => { if (moved) return; moved = true; if (s.phase === 'thinking') ask(); };
    if (s.llm && !unknown && text.length >= 2) {
      fetchJSON('/api/understand', { q: qi, question: K.QS[qi].self, answer: text }, 14000).then(j => {
        if (!j || !j.ok || !j.patch) return;
        K.mergePatch(s.session, j.patch);
        r.turn.ai = (Array.isArray(j.patch.noted) ? j.patch.noted : []).map(String)
          .filter((x: string) => x.length <= 18 && !K.guardScan(x).hits.length && (r.turn.noted || []).indexOf(x) < 0).slice(0, 3);
        r.turn.aiModel = j.model;
        if (s.phase === 'thinking') pushSkips(K.autoSkip(s.session));
        doBump();
        saveSoon();
      }).catch(() => {}).then(() => setTimeout(go, 150));
      setTimeout(go, 3000);
    } else setTimeout(go, 450);
  }

  function chip(text: string) {
    const a = $('ans');
    const prev = a && a.value.trim() ? a.value.trim() + '；' : '';
    submit(prev + text);
  }

  /* ---------- 生成报告 ---------- */
  function genOverlay(on: boolean, note?: string) {
    s.gen.on = on;
    if (!on) { clearInterval(genTimer.current); bump(); return; }
    s.gen.note = note || '';
    s.gen.steps = GEN_STEPS.map(x => x === '润色措辞' ? (s.llm ? '大模型润色措辞（' + s.model + '，最多约 45 秒）' : '套用模板写作') : x);
    s.gen.i = 0;
    clearInterval(genTimer.current);
    genTimer.current = setInterval(() => {
      if (s.gen.i < s.gen.steps.length - 1 && (s.gen.i !== 3 || !s.llm || Math.random() < 0.12)) { s.gen.i++; bump(); }
    }, 650);
    bump();
  }

  function showReport(r: any, note?: string) {
    s.gen.i = s.gen.steps.length;
    setTimeout(() => genOverlay(false), 350);
    s.report = r; s.phase = 'done';
    s.blobUrls.forEach(u => URL.revokeObjectURL(u)); s.blobUrls = [];
    if (r.files && API_BASE) Object.keys(r.files).forEach(k => { r.files[k] = apiUrl(r.files[k]); });
    ensureBlobs(r);
    const impN = s.session ? importedOf(s.session) : 0;
    r.meta = '问诊用时 ' + K.mmss(r.secs) + ' · ' + (impN ? '资料覆盖 ' + impN + ' 题 · 追问 ' + (r.asked - impN) + ' 题' : '共问 ' + r.asked + ' 题') + ' · ' + (r.llm && r.llm.used ? '大模型润色：' + r.llm.model : '规则引擎生成' + (r.llm && r.llm.error ? '（' + r.llm.error + '）' : '')) + ' · 红线自检 ' + r.guard.n + ' 句，命中 ' + r.guard.hits.length + ' 处' + (note ? ' · ' + note : '');
    s.msgs.push({ role: 'agent', text: '报告已生成，问诊用时 ' + K.mmss(r.secs) + '。可以下载 PDF 或 Word。', btn: ['view', '查看报告'] });
    clearInterval(s.tick);
    doBump();
    view(true);
    toast('报告已生成 · 用时 ' + K.mmss(r.secs));
    saveSoon();
  }

  function finish(reason?: string) {
    if (s.phase === 'generating' || s.phase === 'done' || !s.session) return;
    s.phase = 'generating'; s.cur = -1; s.replay = null;
    s.msgs.push({ role: 'agent', text: (reason || '问完了') + '，已用 ' + K.mmss(elapsed(s)) + '。现在生成报告。' });
    doBump();
    genOverlay(true, '大模型只润色措辞；如果它慢或出错，会自动改用规则版本，不影响出报告。');
    const local = (why?: string) => {
      s.session.endedAt = Date.now();
      const m = K.buildModel(s.session);
      showReport({ html: m.html, guard: m.guard, asked: m.asked, secs: m.secs, llm: { used: false }, files: null, local: true, name: m.name }, why);
    };
    if (!s.server) { setTimeout(() => local('本机模式'), 600); return; }
    fetchJSON('/api/report', { session: s.session }, 120000).then(r => {
      s.session.endedAt = s.session.startedAt + r.secs * 1000;
      showReport(r);
    }).catch(e => { toast('服务端生成失败（' + e.message + '），改用本机生成'); local(); });
  }

  function view(on: boolean) {
    s.mobileTab = on ? 'report' : 'chat';
    bump();
    setTimeout(() => { document.getElementById('canvasScroll')?.scrollTo({ top: 0 }); window.scrollTo({ top: 0 }); }, 30);
  }

  function reset() {
    clearInterval(s.tick);
    clearTimeout(saveTimer.current);
    try { localStorage.removeItem('kz.sid'); } catch {}
    s.session = null; s.msgs = []; s.phase = 'idle'; s.cur = -1; s.replay = null; s.report = null; s.draft = null; s.just = -1;
    s.resume = null;
    s.blobUrls.forEach(u => URL.revokeObjectURL(u)); s.blobUrls = [];
    s.mobileTab = 'chat';
    doBump();
  }

  function print() {
    const r = s.report;
    if (r && r.files && r.files.html) {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      f.src = r.files.html;
      f.onload = () => {
        try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { window.print(); }
        setTimeout(() => f.remove(), 60000);
      };
      document.body.appendChild(f);
    } else window.print();
  }

  /* ---------- 一键导入 ---------- */
  function openImport() {
    if (s.phase !== 'idle' && !s.imp.busy) reset();
    s.importOpen = true;
    s.impProg = { on: false, steps: [], i: 0, sec: 0, error: '', docs: [] };
    bump();
  }
  function closeImport() {
    if (!s.importOpen) return;
    if (s.imp.busy) { s.imp.token++; s.imp.busy = false; clearInterval(impTimer.current); s.impProg.on = false; toast('已取消导入'); }
    s.importOpen = false; s.imp.files = []; impText.current = ''; impUrl.current = '';
    bump();
  }
  function addFiles(list: FileList | File[]) {
    let n = 0;
    Array.prototype.forEach.call(list || [], (f: File) => {
      if (s.imp.files.length >= 20) return;
      if (f.size > 25 * 1048576) { toast('“' + f.name + '”超过 25 MB，先跳过'); return; }
      if (!f.name || /^image\.(png|jpe?g|gif)$/i.test(f.name)) {
        f = new File([f], '粘贴的截图' + (s.imp.files.length + 1) + '.' + ((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')), { type: f.type });
      }
      s.imp.files.push(f); n++;
    });
    bump();
    return n;
  }
  function impSteps(on: boolean) {
    clearInterval(impTimer.current);
    if (!on) { s.impProg.on = false; bump(); return; }
    const imgs = s.imp.files.filter(f => /^image\//.test(f.type) || /\.(png|jpe?g|gif|bmp|webp|heic)$/i.test(f.name)).length;
    const pdfs = s.imp.files.filter(f => /\.pdf$/i.test(f.name)).length;
    const n = s.imp.files.length + (impText.current.trim() ? 1 : 0) + (impUrl.current.trim() ? 1 : 0);
    const steps = ['读取 ' + n + ' 份资料' + (pdfs ? '（含 PDF）' : '')];
    if (imgs) steps.push('识别 ' + imgs + ' 张图片里的文字（本机 OCR）');
    if (impUrl.current.trim()) steps.push('打开网页链接');
    steps.push(s.llm ? '大模型按 10 个问诊问题整理（约 10–30 秒）' : '按关键词整理到 10 个问题');
    steps.push('开始诊断：只追问资料里没有的');
    s.impProg = { on: true, steps, i: 0, sec: 0, error: '', docs: [] };
    const t0 = Date.now();
    impTimer.current = setInterval(() => {
      if (s.impProg.i < steps.length - 2 && Date.now() - t0 > (s.impProg.i + 1) * 1500) s.impProg.i++;
      s.impProg.sec = Math.round((Date.now() - t0) / 1000);
      bump();
    }, 500);
    bump();
  }
  function impError(r: any) {
    clearInterval(impTimer.current);
    s.impProg = { on: false, steps: [], i: 0, sec: 0, error: (r && r.error) || '导入失败', docs: (r && r.docs) || [] };
    s.imp.busy = false;
    bump();
  }
  function finishImport(r: any) {
    clearInterval(impTimer.current);
    s.impProg.on = false; s.imp.busy = false; s.imp.files = []; impText.current = ''; impUrl.current = '';
    s.importOpen = false;
    const typed = ($('coName')?.value || '').trim();
    start(typed || r.name || '', '', { noAsk: true, t0: s.imp.t0 });
    const sess = s.session;
    const ok = (r.docs || []).filter((d: any) => d.ok), bad = (r.docs || []).filter((d: any) => !d.ok);
    let intro = '我先读了您的资料：' + ok.map((d: any) => '「' + K.clip(d.name, 28) + '」（' + d.kind + '，' + d.chars + ' 字' + (/识别/.test(d.note || '') ? '，' + d.note.replace(/^.*图片文字识别：/, '') : '') + '）').join('、') + '。';
    if (bad.length) intro += '没读出来：' + bad.map((d: any) => '「' + K.clip(d.name, 22) + '」' + (d.note || '')).join('；') + '。';
    intro += (r.llm && r.llm.used ? '已由大模型（' + r.llm.model + '）按问诊问题整理' : '已按关键词整理') + '，每条都注明了出处，有不对的地方可以在后面补充。';
    s.msgs.push({ role: 'agent', text: intro });
    const now = Date.now(); let n = 0, expect = false;
    (r.answers || []).forEach((a: any, qi: number) => {
      if (!a || !a.text || qi > 9 || K.turnOf(sess, qi)) return;
      sess.skipped = sess.skipped.filter((x: any) => x.q !== qi);
      const rr = K.applyAnswer(sess, qi, a.text, { at: now, askedAt: now, src: 'import', srcName: a.src || '' });
      s.msgs.push({ role: 'me', imp: true, q: qi, src: a.src || '', text: a.text, turn: rr.turn });
      if (K.expectClauses(a.text).length) expect = true;
      n++;
    });
    sess.skipped = sess.skipped.filter((x: any) => !K.turnOf(sess, x.q));
    K.autoSkip(sess);
    if (expect) s.msgs.push({ role: 'agent', text: '资料里提到的效果数字，我记作企业的期望。报告不承诺任何收益数字，只写试点期间要测量的指标。' });
    pushSkips(sess.skipped);
    let left = 0;
    for (let i = 0; i < K.QS.length; i++) if (!K.turnOf(sess, i) && !K.isSkipped(sess, i)) left++;
    s.msgs.push({ role: 'agent', text: n ? '资料里已经回答了 ' + n + ' 个问题' + (sess.skipped.length ? '，另有 ' + sess.skipped.length + ' 个可以跳过' : '') + (left ? '。还差 ' + left + ' 个，我快速问一下。' : '。信息已经够了，直接生成报告。') : '资料里没有找到能直接用的信息，我们按问题来，一共不超过 10 个。' });
    doBump();
    saveSoon();
    if (left) ask(); else finish('资料已经覆盖全部问题');
  }
  function doImport() {
    if (s.imp.busy) return;
    const text = impText.current.trim(), url = impUrl.current.trim();
    if (!s.imp.files.length && !text && !url) { toast('先放入文件、粘贴文字或填链接'); return; }
    if (s.phase !== 'idle') reset();
    s.imp.busy = true; s.imp.t0 = Date.now(); bump();
    if (!s.server) {
      if (!text) { impError({ error: '本机模式读不了文件，请把文字粘贴进来，或用启动器打开' }); return; }
      const rr = K.routeText(text);
      finishImport({ ok: true, name: rr.name, answers: rr.answers.map((t: string) => t ? { text: t, src: '粘贴的文字' } : null), docs: [{ name: '粘贴的文字', kind: '文字', chars: text.length, ok: true }], llm: { used: false } });
      return;
    }
    impSteps(true);
    const tok = ++s.imp.token;
    Promise.all(s.imp.files.map(f => readB64(f).then(d => ({ name: f.name, data: d }))))
      .then(files => { if (tok !== s.imp.token) throw 0; return fetchJSON('/api/import', { files, text, url }, 150000); })
      .then(r => { if (tok !== s.imp.token) return; if (!r || !r.ok) return impError(r); finishImport(r); })
      .catch(e => { if (tok === s.imp.token && e !== 0) impError({ error: '导入失败：' + ((e && e.message) || e) }); });
  }
  function sampleImport(i: number) {
    const sp = IMPORT_SAMPLES[i];
    if (!sp || s.imp.busy) return;
    if (!s.server) { toast('样例资料需要用启动器打开（本机服务）'); return; }
    openImport(); s.imp.files = []; bump();
    Promise.all(sp.files.map(fn =>
      fetch(apiUrl('/import-samples/' + encodeURIComponent(fn))).then(r => { if (!r.ok) throw new Error(fn); return r.blob(); }).then(b => new File([b], fn, { type: b.type }))
    )).then(files => { s.imp.files = files; bump(); doImport(); }).catch(e => toast('样例资料读取失败：' + e.message));
  }

  /* ---------- 评委体验 ---------- */
  function startSample(i: number) {
    const sp = SAMPLES[i];
    if (!sp) return;
    reset();
    s.replay = {
      sp,
      next(qi: number) {
        const text = sp.answers[qi];
        let k = 0;
        const step = () => {
          const a = $('ans');
          if (!s.replay || s.phase !== 'asking' || s.cur !== qi || !a) return;
          k = Math.min(text.length, k + 4);
          a.value = text.slice(0, k);
          if (k < text.length) setTimeout(step, 28);
          else setTimeout(() => { if (s.replay && s.cur === qi) submit(text); }, 380);
        };
        setTimeout(step, 450);
      }
    };
    start(sp.name, sp.contact);
  }

  /* ---------- 全局事件 ---------- */
  useEffect(() => {
    fetchJSON('/api/status', null, 8000).then(j => {
      s.server = true; s.llm = !!(j.llm && j.llm.enabled);
      s.model = (j.llm && j.llm.polish) || ''; s.polish = s.model;
      s.backup = (j.llm && j.llm.model) || ''; s.fast = (j.llm && j.llm.fast) || '';
      s.pdf = !!j.pdf; bump();
      // 有存档就在欢迎页提供“继续上次问诊”（评委回放链接除外）
      let sid = '';
      try { sid = localStorage.getItem('kz.sid') || ''; } catch {}
      if (j.db && sid && !/#(sample|demo)/.test(location.hash)) {
        fetchJSON('/api/session/' + encodeURIComponent(sid), null, 8000).then(r => {
          if (r && r.state && r.state.session && s.phase === 'idle') { s.resume = r; bump(); }
        }).catch(() => {});
      }
    }).catch(() => { s.server = false; bump(); });
    const hm = /#(sample|demo)(\d)?/.exec(location.hash);
    if (hm) setTimeout(() => startSample(+(hm[2] || 0)), 600);

    const hasFiles = (e: DragEvent) => e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0;
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (s.phase === 'idle' || s.importOpen) { if (!s.dragOver) { s.dragOver = true; bump(); } }
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget || e.relatedTarget === document.documentElement) { s.dragOver = false; bump(); }
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); s.dragOver = false; bump();
      if (s.imp.busy) return;
      const open = s.importOpen;
      if (!open && s.phase !== 'idle') { toast('问诊进行中。要导入资料，先点“开始新的问诊”'); return; }
      if (!addFiles(e.dataTransfer!.files)) return;
      if (!open) { openImport(); doImport(); }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (s.imp.busy || !e.clipboardData) return;
      const open = s.importOpen, files = e.clipboardData.files;
      if (files && files.length && (open || s.phase === 'idle')) {
        e.preventDefault();
        if (addFiles(files) && !open) { openImport(); doImport(); }
        return;
      }
      const tag = ((e.target as HTMLElement)?.tagName || '').toUpperCase();
      if (!open && s.phase === 'idle' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        const t = e.clipboardData.getData('text');
        if (t && t.trim().length > 20) { e.preventDefault(); openImport(); impText.current = t.trim(); bump(); }
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && t.id === 'ans' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit((t as HTMLTextAreaElement).value); return; }
      if (t && t.id === 'coName' && e.key === 'Enter') { start((t as HTMLInputElement).value); return; }
      if (e.key === 'Escape') { s.helpOpen = false; closeImport(); bump(); return; }
      /* 数字键 1–6 直选快捷回答（方向 B） */
      const tag = (t?.tagName || '').toUpperCase();
      if (s.phase === 'asking' && !s.replay && tag !== 'INPUT' && tag !== 'TEXTAREA' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const n = parseInt(e.key, 10);
        const q = K.QS[s.cur];
        if (q && n >= 1 && n <= q.chips.length) { e.preventDefault(); chip(q.chips[n - 1]); }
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
      clearInterval(s.tick); clearInterval(impTimer.current); clearInterval(genTimer.current); clearTimeout(saveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const a: Actions = {
    start, submit, chip, early: () => finish('您选择先出报告，没问到的写“待补”'), finish, reset,
    setMode: (v) => {
      s.mode = v; if (s.session) s.session.mode = v; bump();
      toast(v === 'phone' ? '顾问代问：问题换成口语问法，并给出追问提示' : '企业自助：企业自己打字回答');
    },
    view, print, toast, openImport, closeImport,
    pickFiles: (auto) => { if (s.imp.busy) return; s.imp.auto = auto; ($('impFile') as HTMLInputElement)?.click(); },
    addFiles, removeFile: (i) => { s.imp.files.splice(i, 1); bump(); },
    doImport, sampleImport, startSample,
    setHelp: (on) => { s.helpOpen = on; bump(); },
    setMobileTab: (t) => { s.mobileTab = t; bump(); },
    setImpText: (t) => { impText.current = t; },
    setImpUrl: (t) => { impUrl.current = t; },
    resumeSession,
    bump
  };

  return <Ctx.Provider value={{ s, a, v, impTextRef: impText, impUrlRef: impUrl }}>{children}</Ctx.Provider>;
}

export { IMPORT_SAMPLES, SAMPLES };