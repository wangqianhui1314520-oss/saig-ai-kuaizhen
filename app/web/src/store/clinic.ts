/* 问诊状态中枢（zustand）。
 *
 * 与旧版的差别只有三点，流程与规则完全不变（引擎仍是同一份 engine.js）：
 *   1. 状态放在 store 里，组件按选择器订阅——计时器每秒只让计时组件重渲染，
 *      不再整树重渲染；报告模型只在回答变化时重建（旧版每秒重建一次）。
 *   2. 输入框、文件选择器、报告滚动容器用 ref 登记，不再 document.getElementById。
 *   3. 会话对象由引擎原地修改（applyAnswer / mergePatch），所以用 rev 版本号触发渲染，
 *      store 里始终只有这一份会话对象，不会出现两份分叉。
 */
import { create } from 'zustand';
import { K, SAMPLES, IMPORT_SAMPLES } from '@/lib/engine';
import { fetchJSON, readB64, apiUrl, API_BASE } from '@/lib/api';
import type {
  DocInfo, Mode, Msg, Phase, ReportModel, ReportResult, ResumeSnapshot, Sample, Session, Skip
} from '@/types';

/* ---------- 模块级：计时器、下载 blob、输入框引用 ---------- */
const timers = {
  tick: 0 as ReturnType<typeof setInterval>,
  imp: 0 as ReturnType<typeof setInterval>,
  gen: 0 as ReturnType<typeof setInterval>,
  toast: 0 as ReturnType<typeof setTimeout>,
  save: 0 as ReturnType<typeof setTimeout>
};
const blobUrls: string[] = [];

/* 由组件挂载时登记，取代 document.getElementById */
export const refs: {
  answer: HTMLTextAreaElement | null;
  coName: HTMLInputElement | null;
  impFile: HTMLInputElement | null;
  canvas: HTMLDivElement | null;
} = { answer: null, coName: null, impFile: null, canvas: null };

const GEN_STEPS = ['整理回答', '诊断现状与就绪度', '匹配 3 个智能体', '润色措辞', '计算工期与价格', '红线自检', '生成 PDF 和 Word'];
/* 问题 → 报告 HTML 章节（一现状 / 二智能体 / 三价格 / 四三件事） */
const REPORT_SEC = [0, 0, 1, 2, 0, 0, 0, 0, 2, 1];
const SOFT_LIMIT_SEC = 18 * 60;

export interface ImpState { files: File[]; busy: boolean; t0: number; token: number; auto: boolean }
export interface ImpProg { on: boolean; steps: string[]; i: number; sec: number; error: string; docs: DocInfo[] }
export interface GenState { on: boolean; steps: string[]; i: number; note: string }
interface Replay { sp: Sample; next(qi: number): void }
interface ImportResult {
  ok?: boolean; error?: string; name?: string; docs?: DocInfo[];
  answers?: ({ text: string; src?: string } | null)[];
  llm?: { used?: boolean; model?: string };
}

export interface ClinicActions {
  bootstrap(): void;
  start(name?: string, contact?: string, opt?: { noAsk?: boolean; t0?: number }): void;
  ask(): void;
  submit(text: string, unknown?: boolean): void;
  chip(text: string): void;
  early(): void;
  finish(reason?: string): void;
  reset(): void;
  setMode(v: Mode): void;
  view(on: boolean): void;
  print(): void;
  showToast(t: string): void;
  openImport(): void;
  closeImport(): void;
  pickFiles(auto: boolean): void;
  onFilesChosen(list: FileList | File[]): void;
  addFiles(list: FileList | File[]): number;
  removeFile(i: number): void;
  doImport(): void;
  sampleImport(i: number): void;
  startSample(i: number): void;
  setHelp(on: boolean): void;
  setMobileTab(t: 'chat' | 'report'): void;
  setImpText(t: string): void;
  setImpUrl(t: string): void;
  setDragOver(on: boolean): void;
  resumeSession(): void;
}

export interface ClinicState extends ClinicActions {
  /* 会话 */
  session: Session | null;
  rev: number;                 // 会话被引擎修改一次就 +1（组件靠它重渲染）
  msgs: Msg[];
  mode: Mode;
  phase: Phase;
  cur: number;
  askedAt: number;
  draft: ReportModel | null;   // 实时报告模型：只在回答变化时重建
  report: ReportResult | null;
  just: number;                // 刚被回答更新的报告章节
  justSeq: number;
  replay: Replay | null;
  now: number;                 // 每秒一跳，只给计时器用
  /* 服务 */
  server: boolean; llm: boolean; model: string; polish: string; backup: string; fast: string; pdf: boolean;
  /* 界面 */
  toast: string; importOpen: boolean; helpOpen: boolean; mobileTab: 'chat' | 'report'; dragOver: boolean;
  resume: ResumeSnapshot | null;
  imp: ImpState;
  impProg: ImpProg;
  impText: string;
  impUrl: string;
  gen: GenState;
}

export function elapsedOf(s: Session | null, now: number) {
  if (!s || !s.startedAt) return 0;
  return ((s.endedAt || now) - s.startedAt) / 1000;
}
export function importedOf(s: Session | null) {
  return s ? s.turns.filter(t => t.src === 'import').length : 0;
}

export const useClinic = create<ClinicState>()((set, get) => {
  /* ---------- 内部工具 ---------- */
  /** 会话变化后调用：重建报告模型（只在有回答时），并让订阅会话的组件重渲染 */
  const commitSession = (sess: Session | null, extra: Partial<ClinicState> = {}) => {
    set({
      session: sess,
      rev: get().rev + 1,
      draft: sess && sess.turns.length ? K.buildModel(sess) : null,
      ...extra
    });
  };

  const pushSkips = (msgs: Msg[], list: Skip[]) => {
    (list || []).forEach(x => {
      msgs.push({ role: 'sys', text: '第 ' + (x.q + 1) + ' 问「' + K.QS[x.q].k + '」不用再问：' + x.why + '。' });
    });
  };

  /* 会话存档（本机 SQLite）：每个回答后自动保存，刷新后可继续 */
  const saveSoon = () => {
    const s = get();
    if (!s.server || !s.session || s.replay) return;   // 评委回放不存档
    clearTimeout(timers.save);
    timers.save = setTimeout(() => {
      const cur = get();
      if (!cur.session) return;
      const report = cur.report ? { ...cur.report, localDoc: undefined, localHtml: undefined } : null;
      try { localStorage.setItem('kz.sid', cur.session.id); } catch { /* 无痕模式 */ }
      fetchJSON('/api/session', {
        id: cur.session.id, name: cur.session.name, phase: cur.phase,
        state: { session: cur.session, msgs: cur.msgs, mode: cur.mode, report }
      }, 15000).catch(() => {});
    }, 500);
  };

  const ensureBlobs = (r: ReportResult) => {
    if (r.files || r.localDoc) return;
    const wordHtml = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"></head><body>' + r.html + '</body></html>';
    const u1 = URL.createObjectURL(new Blob(['\ufeff', wordHtml], { type: 'application/msword' }));
    const u2 = URL.createObjectURL(new Blob([
      '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="' + (API_BASE || location.origin) + '/report.css"><article class="paper">' + r.html + '</article>'
    ], { type: 'text/html' }));
    blobUrls.push(u1, u2);
    r.localDoc = u1;
    r.localHtml = u2;
  };

  const startTick = () => {
    clearInterval(timers.tick);
    set({ now: Date.now() });
    timers.tick = setInterval(() => {
      const s = get();
      const now = Date.now();
      set({ now });
      if (s.phase === 'asking' && elapsedOf(s.session, now) >= SOFT_LIMIT_SEC) {
        get().finish('已经 18 分钟，先出报告，没问到的写“待补”');
      }
    }, 1000);
  };

  /* ---------- 生成报告 ---------- */
  const genOverlay = (on: boolean, note?: string) => {
    if (!on) {
      clearInterval(timers.gen);
      set({ gen: { ...get().gen, on: false } });
      return;
    }
    const s = get();
    const steps = GEN_STEPS.map(x => x === '润色措辞'
      ? (s.llm ? '大模型润色措辞（' + s.model + '，最多约 45 秒）' : '套用模板写作')
      : x);
    set({ gen: { on: true, steps, i: 0, note: note || '' } });
    clearInterval(timers.gen);
    timers.gen = setInterval(() => {
      const g = get().gen;
      if (g.i < g.steps.length - 1 && (g.i !== 3 || !get().llm || Math.random() < 0.12)) {
        set({ gen: { ...g, i: g.i + 1 } });
      }
    }, 650);
  };

  const showReport = (r: ReportResult, note?: string) => {
    const s = get();
    set({ gen: { ...s.gen, i: s.gen.steps.length } });
    setTimeout(() => genOverlay(false), 350);
    blobUrls.forEach(u => URL.revokeObjectURL(u));
    blobUrls.length = 0;
    if (r.files && API_BASE) {
      (Object.keys(r.files) as (keyof NonNullable<ReportResult['files']>)[]).forEach(k => {
        const v = r.files![k];
        if (v) r.files![k] = apiUrl(v);
      });
    }
    ensureBlobs(r);
    const impN = importedOf(s.session);
    r.meta = '问诊用时 ' + K.mmss(r.secs) + ' · '
      + (impN ? '资料覆盖 ' + impN + ' 题 · 追问 ' + (r.asked - impN) + ' 题' : '共问 ' + r.asked + ' 题') + ' · '
      + (r.llm && r.llm.used ? '大模型润色：' + r.llm.model : '规则引擎生成' + (r.llm && r.llm.error ? '（' + r.llm.error + '）' : ''))
      + ' · 红线自检 ' + r.guard.n + ' 句，命中 ' + r.guard.hits.length + ' 处'
      + (note ? ' · ' + note : '');
    set({
      report: r,
      phase: 'done',
      msgs: [...s.msgs, {
        role: 'agent',
        text: '报告已生成，问诊用时 ' + K.mmss(r.secs) + '。可以下载 PDF 或 Word。',
        btn: ['view', '查看报告']
      }]
    });
    clearInterval(timers.tick);
    get().view(true);
    get().showToast('报告已生成 · 用时 ' + K.mmss(r.secs));
    saveSoon();
  };

  /* ---------- 一键导入 ---------- */
  const impSteps = (on: boolean) => {
    clearInterval(timers.imp);
    if (!on) { set({ impProg: { ...get().impProg, on: false } }); return; }
    const s = get();
    const imgs = s.imp.files.filter(f => /^image\//.test(f.type) || /\.(png|jpe?g|gif|bmp|webp|heic)$/i.test(f.name)).length;
    const pdfs = s.imp.files.filter(f => /\.pdf$/i.test(f.name)).length;
    const n = s.imp.files.length + (s.impText.trim() ? 1 : 0) + (s.impUrl.trim() ? 1 : 0);
    const steps = ['读取 ' + n + ' 份资料' + (pdfs ? '（含 PDF）' : '')];
    if (imgs) steps.push('识别 ' + imgs + ' 张图片里的文字（本机 OCR）');
    if (s.impUrl.trim()) steps.push('打开网页链接');
    steps.push(s.llm ? '大模型按 10 个问诊问题整理（约 10–30 秒）' : '按关键词整理到 10 个问题');
    steps.push('开始诊断：只追问资料里没有的');
    set({ impProg: { on: true, steps, i: 0, sec: 0, error: '', docs: [] } });
    const t0 = Date.now();
    timers.imp = setInterval(() => {
      const p = get().impProg;
      const i = p.i < steps.length - 2 && Date.now() - t0 > (p.i + 1) * 1500 ? p.i + 1 : p.i;
      set({ impProg: { ...p, i, sec: Math.round((Date.now() - t0) / 1000) } });
    }, 500);
  };

  const impError = (r: ImportResult) => {
    clearInterval(timers.imp);
    set({
      impProg: { on: false, steps: [], i: 0, sec: 0, error: r.error || '导入失败', docs: r.docs || [] },
      imp: { ...get().imp, busy: false }
    });
  };

  const finishImport = (r: ImportResult) => {
    clearInterval(timers.imp);
    const s = get();
    const typed = (refs.coName?.value || '').trim();
    set({
      impProg: { ...s.impProg, on: false },
      imp: { ...s.imp, busy: false, files: [] },
      importOpen: false, impText: '', impUrl: ''
    });
    get().start(typed || r.name || '', '', { noAsk: true, t0: s.imp.t0 });
    const sess = get().session!;
    const ok = (r.docs || []).filter(d => d.ok);
    const bad = (r.docs || []).filter(d => !d.ok);
    let intro = '我先读了您的资料：' + ok.map(d =>
      '「' + K.clip(d.name, 28) + '」（' + d.kind + '，' + d.chars + ' 字'
      + (/识别/.test(d.note || '') ? '，' + (d.note || '').replace(/^.*图片文字识别：/, '') : '') + '）'
    ).join('、') + '。';
    if (bad.length) intro += '没读出来：' + bad.map(d => '「' + K.clip(d.name, 22) + '」' + (d.note || '')).join('；') + '。';
    intro += (r.llm && r.llm.used ? '已由大模型（' + r.llm.model + '）按问诊问题整理' : '已按关键词整理')
      + '，每条都注明了出处，有不对的地方可以在后面补充。';

    const msgs: Msg[] = [...get().msgs, { role: 'agent', text: intro }];
    const now = Date.now();
    let n = 0, expect = false;
    (r.answers || []).forEach((a, qi) => {
      if (!a || !a.text || qi > 9 || K.turnOf(sess, qi)) return;
      sess.skipped = sess.skipped.filter(x => x.q !== qi);
      const rr = K.applyAnswer(sess, qi, a.text, { at: now, askedAt: now, src: 'import', srcName: a.src || '' });
      msgs.push({ role: 'me', imp: true, q: qi, src: a.src || '', text: a.text, turn: rr.turn });
      if (K.expectClauses(a.text).length) expect = true;
      n++;
    });
    sess.skipped = sess.skipped.filter(x => !K.turnOf(sess, x.q));
    K.autoSkip(sess);
    if (expect) {
      msgs.push({ role: 'agent', text: '资料里提到的效果数字，我记作企业的期望。报告不承诺任何收益数字，只写试点期间要测量的指标。' });
    }
    pushSkips(msgs, sess.skipped);
    let left = 0;
    for (let i = 0; i < K.QS.length; i++) if (!K.turnOf(sess, i) && !K.isSkipped(sess, i)) left++;
    msgs.push({
      role: 'agent',
      text: n
        ? '资料里已经回答了 ' + n + ' 个问题'
          + (sess.skipped.length ? '，另有 ' + sess.skipped.length + ' 个可以跳过' : '')
          + (left ? '。还差 ' + left + ' 个，我快速问一下。' : '。信息已经够了，直接生成报告。')
        : '资料里没有找到能直接用的信息，我们按问题来，一共不超过 10 个。'
    });
    commitSession(sess, { msgs });
    saveSoon();
    if (left) get().ask(); else get().finish('资料已经覆盖全部问题');
  };

  /* ---------- 动作 ---------- */
  const actions: ClinicActions = {
    bootstrap() {
      fetchJSON('/api/status', null, 8000).then(j => {
        const polish = (j.llm && j.llm.polish) || '';
        set({
          server: true, llm: !!(j.llm && j.llm.enabled), model: polish, polish,
          backup: (j.llm && j.llm.model) || '', fast: (j.llm && j.llm.fast) || '', pdf: !!j.pdf
        });
        // 有存档就在欢迎页提供“继续上次问诊”（评委回放链接除外）
        let sid = '';
        try { sid = localStorage.getItem('kz.sid') || ''; } catch { /* 无痕模式 */ }
        if (j.db && sid && !/#(sample|demo)/.test(location.hash)) {
          fetchJSON('/api/session/' + encodeURIComponent(sid), null, 8000).then(r => {
            if (r && r.state && r.state.session && get().phase === 'idle') set({ resume: r });
          }).catch(() => {});
        }
      }).catch(() => set({ server: false }));
      const hm = /#(sample|demo)(\d)?/.exec(location.hash);
      if (hm) setTimeout(() => get().startSample(+(hm[2] || 0)), 600);
    },

    ask() {
      const s = get();
      const sess = s.session;
      if (!sess) return;
      const qi = K.nextQ(sess);
      if (qi < 0 || K.asked(sess) >= 10) { get().finish(); return; }
      const q = K.QS[qi];
      set({
        cur: qi, askedAt: Date.now(), phase: 'asking',
        msgs: [...s.msgs, {
          role: 'agent', q: qi, n: K.asked(sess) + 1,
          text: s.mode === 'phone' ? '照着问：' + q.phone : q.self,
          hint: s.mode === 'phone' ? q.hint : ''
        }]
      });
      if (s.replay) s.replay.next(qi);
      else setTimeout(() => refs.answer?.focus(), 30);
    },

    start(name, contact, opt = {}) {
      const s = get();
      const sess = K.newSession({ name: (name || '').trim(), contact: contact || '', mode: s.mode });
      sess.startedAt = opt.t0 || Date.now();
      clearInterval(timers.tick);
      commitSession(sess, { msgs: [], report: null, phase: 'asking', just: -1 });
      startTick();
      if (!opt.noAsk) get().ask();
      saveSoon();
    },

    submit(text, unknown) {
      const s = get();
      if (s.phase !== 'asking' || !s.session) return;
      text = String(text || '').trim();
      if (!text && !unknown) { get().showToast('先输入回答，或者点“不清楚，先跳过”'); return; }
      const qi = s.cur;
      const sess = s.session;
      const r = K.applyAnswer(sess, qi, unknown ? '' : text, { at: Date.now(), unknown: !!unknown, askedAt: s.askedAt });
      if (refs.answer) refs.answer.value = '';

      const msgs: Msg[] = [...s.msgs, { role: 'me', text: unknown ? '不清楚' : text, turn: r.turn }];
      if (!unknown && K.expectClauses(text).length) {
        msgs.push({ role: 'agent', text: '先说明一点：您提到的效果目标，我记作您的期望。报告不会承诺任何收益数字，只会写清试点期间要测量哪些指标，效果以实际记录为准。' });
      }
      pushSkips(msgs, r.skippedNow);
      commitSession(sess, { msgs, just: REPORT_SEC[qi] ?? 0, justSeq: s.justSeq + 1, phase: 'thinking' });
      saveSoon();

      let moved = false;
      const go = () => { if (moved) return; moved = true; if (get().phase === 'thinking') get().ask(); };
      if (s.llm && !unknown && text.length >= 2) {
        fetchJSON('/api/understand', { q: qi, question: K.QS[qi].self, answer: text }, 14000).then(j => {
          if (!j || !j.ok || !j.patch) return;
          K.mergePatch(sess, j.patch);
          r.turn.ai = (Array.isArray(j.patch.noted) ? j.patch.noted : []).map(String)
            .filter((x: string) => x.length <= 18 && !K.guardScan(x).hits.length && (r.turn.noted || []).indexOf(x) < 0)
            .slice(0, 3);
          r.turn.aiModel = j.model;
          const cur = get();
          const next = cur.msgs.map(m => (m.turn === r.turn ? { ...m, turn: { ...r.turn } } : m));
          if (cur.phase === 'thinking') pushSkips(next, K.autoSkip(sess));
          commitSession(sess, { msgs: next });
          saveSoon();
        }).catch(() => {}).then(() => setTimeout(go, 150));
        setTimeout(go, 3000);
      } else {
        setTimeout(go, 450);
      }
    },

    chip(text) {
      const a = refs.answer;
      const prev = a && a.value.trim() ? a.value.trim() + '；' : '';
      get().submit(prev + text);
    },

    early() { get().finish('您选择先出报告，没问到的写“待补”'); },

    finish(reason) {
      const s = get();
      const sess = s.session;
      if (s.phase === 'generating' || s.phase === 'done' || !sess) return;
      set({
        phase: 'generating', cur: -1, replay: null,
        msgs: [...s.msgs, {
          role: 'agent',
          text: (reason || '问完了') + '，已用 ' + K.mmss(elapsedOf(sess, Date.now())) + '。现在生成报告。'
        }]
      });
      genOverlay(true, '大模型只润色措辞；如果它慢或出错，会自动改用规则版本，不影响出报告。');
      const local = (why?: string) => {
        sess.endedAt = Date.now();
        const m = K.buildModel(sess);
        showReport({
          html: m.html, guard: m.guard, asked: m.asked, secs: m.secs,
          llm: { used: false }, files: null, local: true, name: m.name
        }, why);
      };
      if (!get().server) { setTimeout(() => local('本机模式'), 600); return; }
      fetchJSON('/api/report', { session: sess }, 120000).then(r => {
        sess.endedAt = (sess.startedAt || Date.now()) + r.secs * 1000;
        commitSession(sess);
        showReport(r);
      }).catch(e => {
        get().showToast('服务端生成失败（' + e.message + '），改用本机生成');
        local();
      });
    },

    reset() {
      clearInterval(timers.tick);
      clearTimeout(timers.save);
      try { localStorage.removeItem('kz.sid'); } catch { /* 无痕模式 */ }
      blobUrls.forEach(u => URL.revokeObjectURL(u));
      blobUrls.length = 0;
      set({
        session: null, rev: get().rev + 1, msgs: [], phase: 'idle', cur: -1, replay: null,
        report: null, draft: null, just: -1, resume: null, mobileTab: 'chat'
      });
    },

    setMode(v) {
      const sess = get().session;
      if (sess) sess.mode = v;
      set({ mode: v, rev: get().rev + 1 });
      get().showToast(v === 'phone' ? '顾问代问：问题换成口语问法，并给出追问提示' : '企业自助：企业自己打字回答');
    },

    view(on) {
      set({ mobileTab: on ? 'report' : 'chat' });
      setTimeout(() => { refs.canvas?.scrollTo({ top: 0 }); window.scrollTo({ top: 0 }); }, 30);
    },

    print() {
      const r = get().report;
      if (r && r.files && r.files.html) {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
        f.src = r.files.html;
        f.onload = () => {
          try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { window.print(); }
          setTimeout(() => f.remove(), 60000);
        };
        document.body.appendChild(f);
      } else {
        window.print();
      }
    },

    showToast(t) {
      set({ toast: t });
      clearTimeout(timers.toast);
      timers.toast = setTimeout(() => set({ toast: '' }), 2800);
    },

    openImport() {
      const s = get();
      if (s.phase !== 'idle' && !s.imp.busy) get().reset();
      set({ importOpen: true, impProg: { on: false, steps: [], i: 0, sec: 0, error: '', docs: [] } });
    },

    closeImport() {
      const s = get();
      if (!s.importOpen) return;
      if (s.imp.busy) {
        clearInterval(timers.imp);
        set({ imp: { ...s.imp, token: s.imp.token + 1, busy: false }, impProg: { ...s.impProg, on: false } });
        get().showToast('已取消导入');
      }
      set({ importOpen: false, imp: { ...get().imp, files: [] }, impText: '', impUrl: '' });
    },

    pickFiles(auto) {
      const s = get();
      if (s.imp.busy) return;
      set({ imp: { ...s.imp, auto } });
      refs.impFile?.click();
    },

    onFilesChosen(list) {
      const auto = get().imp.auto;
      if (!get().addFiles(list)) return;
      if (auto) {
        set({ imp: { ...get().imp, auto: false } });
        get().openImport();
        get().doImport();
      } else if (!get().importOpen) {
        get().openImport();
      }
    },

    addFiles(list) {
      const files = [...get().imp.files];
      let n = 0, tooBig = '';
      Array.prototype.forEach.call(list || [], (f: File) => {
        if (files.length >= 20) return;
        if (f.size > 25 * 1048576) { tooBig = f.name; return; }
        if (!f.name || /^image\.(png|jpe?g|gif)$/i.test(f.name)) {
          f = new File([f], '粘贴的截图' + (files.length + 1) + '.' + ((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')), { type: f.type });
        }
        files.push(f);
        n++;
      });
      if (tooBig) get().showToast('“' + tooBig + '”超过 25 MB，先跳过');
      if (n) set({ imp: { ...get().imp, files } });
      return n;
    },

    removeFile(i) {
      const s = get();
      set({ imp: { ...s.imp, files: s.imp.files.filter((_, k) => k !== i) } });
    },

    doImport() {
      const s = get();
      if (s.imp.busy) return;
      const text = s.impText.trim(), url = s.impUrl.trim();
      if (!s.imp.files.length && !text && !url) { get().showToast('先放入文件、粘贴文字或填链接'); return; }
      if (s.phase !== 'idle') get().reset();
      set({ imp: { ...get().imp, busy: true, t0: Date.now() } });
      if (!get().server) {
        if (!text) { impError({ error: '本机模式读不了文件，请把文字粘贴进来，或用启动器打开' }); return; }
        const rr = K.routeText(text);
        finishImport({
          ok: true, name: rr.name,
          answers: rr.answers.map(t => (t ? { text: t, src: '粘贴的文字' } : null)),
          docs: [{ name: '粘贴的文字', kind: '文字', chars: text.length, ok: true }],
          llm: { used: false }
        });
        return;
      }
      impSteps(true);
      const tok = ++get().imp.token;
      const files = get().imp.files;
      Promise.all(files.map(f => readB64(f).then(d => ({ name: f.name, data: d }))))
        .then(payload => { if (tok !== get().imp.token) throw 0; return fetchJSON('/api/import', { files: payload, text, url }, 150000); })
        .then(r => {
          if (tok !== get().imp.token) return;
          if (!r || !r.ok) { impError(r); return; }
          finishImport(r);
        })
        .catch(e => { if (tok === get().imp.token && e !== 0) impError({ error: '导入失败：' + ((e && e.message) || e) }); });
    },

    sampleImport(i) {
      const s = get();
      const sp = IMPORT_SAMPLES[i];
      if (!sp || s.imp.busy) return;
      if (!s.server) { get().showToast('样例资料需要用启动器打开（本机服务）'); return; }
      get().openImport();
      set({ imp: { ...get().imp, files: [] } });
      Promise.all(sp.files.map(fn =>
        fetch(apiUrl('/import-samples/' + encodeURIComponent(fn)))
          .then(r => { if (!r.ok) throw new Error(fn); return r.blob(); })
          .then(b => new File([b], fn, { type: b.type }))
      )).then(files => {
        set({ imp: { ...get().imp, files } });
        get().doImport();
      }).catch(e => get().showToast('样例资料读取失败：' + e.message));
    },

    startSample(i) {
      const sp = SAMPLES[i];
      if (!sp) return;
      get().reset();
      const replay: Replay = {
        sp,
        next(qi: number) {
          const text = sp.answers[qi];
          let k = 0;
          const step = () => {
            const a = refs.answer;
            const s = get();
            if (!s.replay || s.phase !== 'asking' || s.cur !== qi || !a) return;
            k = Math.min(text.length, k + 4);
            a.value = text.slice(0, k);
            if (k < text.length) setTimeout(step, 28);
            else setTimeout(() => { if (get().replay && get().cur === qi) get().submit(text); }, 380);
          };
          setTimeout(step, 450);
        }
      };
      set({ replay });
      get().start(sp.name, sp.contact);
    },

    setHelp(on) { set({ helpOpen: on }); },
    setMobileTab(t) { set({ mobileTab: t }); },
    setImpText(t) { set({ impText: t }); },
    setImpUrl(t) { set({ impUrl: t }); },
    setDragOver(on) { if (get().dragOver !== on) set({ dragOver: on }); },

    resumeSession() {
      const snap = get().resume && get().resume!.state;
      if (!snap || !snap.session) return;
      set({ resume: null });
      const sess = snap.session;
      const report = snap.report || null;
      commitSession(sess, { msgs: snap.msgs || [], mode: snap.mode || 'self', report, just: -1, replay: null });
      try { localStorage.setItem('kz.sid', sess.id); } catch { /* 无痕模式 */ }
      if (report) {
        ensureBlobs(report);
        set({ phase: 'done' });
        get().view(true);
      } else {
        set({ phase: 'asking' });
        startTick();
        get().ask();
      }
      get().showToast('已恢复上次问诊（本机 SQLite 存档）');
    }
  };

  return {
    session: null, rev: 0, msgs: [], mode: 'self', phase: 'idle', cur: -1, askedAt: 0,
    draft: null, report: null, just: -1, justSeq: 0, replay: null, now: Date.now(),
    server: false, llm: false, model: '', polish: '', backup: '', fast: '', pdf: false,
    toast: '', importOpen: false, helpOpen: false, mobileTab: 'chat', dragOver: false,
    resume: null,
    imp: { files: [], busy: false, t0: 0, token: 0, auto: false },
    impProg: { on: false, steps: [], i: 0, sec: 0, error: '', docs: [] },
    impText: '', impUrl: '',
    gen: { on: false, steps: GEN_STEPS, i: 0, note: '' },
    ...actions
  };
});

/** 订阅会话：引擎原地修改会话对象，靠 rev 触发重渲染 */
export function useSession(): Session | null {
  useClinic(s => s.rev);
  return useClinic.getState().session;
}

/** 订阅计时：每秒 now 变化时重算已用秒数 */
export function useElapsed(): number {
  const now = useClinic(s => s.now);
  return elapsedOf(useClinic.getState().session, now);
}
