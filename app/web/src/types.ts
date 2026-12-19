/* 引擎（engine.js）的数据结构。引擎本身不改，这里只把它的形状写成类型，
 * 让界面层不再到处 any。字段含义与 engine.js 一一对应。 */

export type Mode = 'self' | 'phone';
export type Phase = 'idle' | 'asking' | 'thinking' | 'generating' | 'done';

export interface Question {
  k: string;        // 题目标签，如「公司概况」
  self: string;     // 企业自助时的问题
  phone: string;    // 顾问代问时的口语问法
  hint: string;     // 顾问追问提示
  feeds: string;    // 这一问喂给报告的哪一部分
  ph: string;       // 输入框占位示例
  chips: string[];  // 快捷选项（数字键 1–6 直选）
}

export interface Turn {
  q: number;
  question: string;
  answer: string;
  at: number;
  unknown?: boolean;
  noted: string[];
  src?: string;        // 'import' 表示来自导入资料
  srcName?: string;
  ai?: string[];       // 大模型理解出的要点
  aiModel?: string;
}

export interface Skip { q: number; why: string }

export interface Slots {
  name: string; ind: string; industry: string; detail: string;
  staff: number | null; units: number | null; unitWord: string; households: number | null; sku: number | null;
  flow: string; channels: string[]; pains: { text: string; short: string }[]; volumes: { ctx: string; per?: string }[];
  systems: string[]; exportable: boolean; paper: boolean; data: string[];
  ai: { level: string; tools: string[]; policy: string };
  lead: string; leadName: string; tech: string; bossLead: boolean;
  budget: [number, number] | null; budgetText: string; timeline: string; weeks: number | null; redlines: string[];
}

export interface Session {
  v: string; id: string; name: string; contact: string; mode: Mode;
  createdAt: number; startedAt: number | null; endedAt: number | null;
  turns: Turn[]; skipped: Skip[]; slots: Slots; sim: boolean; llm: unknown[];
}

export interface Agent {
  id: string; n: string; tag: string; lvl: string;
  pd: [number, number]; trial: number; tin: number; tout: number; calls: number;
  matched: unknown; q: string; why: string; flow: string[]; connect: string; data: string;
  guard: string; doo: string; dont: string; plan: string[]; verify: string; risk: string; prep: string;
}

export interface Cost { impl: [number, number]; model: [number, number]; weeks: [number, number] }
export interface CostSet {
  pd: [number, number]; impl: [number, number]; model: [number, number];
  ops: [number, number]; run: [number, number]; total: [number, number];
}

/* [名称, 分数 0–5, 说明, 对应题号, 是否已答] */
export type ReadyRow = [string, number, string, number, boolean];

export interface Guard { n: number; hits: string[] }

export interface ReportModel {
  v: string; id: string; name: string; contact: string; mode: Mode; date: Date;
  asked: number; skipped: Skip[]; unknown: number[]; secs: number; sim: boolean;
  imported: number; srcNames: string[];
  profile: [string, string, number, boolean?][];
  stage: [string, string];
  ready: ReadyRow[];
  avg: string;
  findings: string[];
  agents: Agent[];
  ops: [number, number];
  all: CostSet;
  phase: string; phaseNote: string;
  security: string[]; next: string[]; qa: Turn[];
  llm: unknown; ctx: unknown;
  html: string; guard: Guard;
}

export interface ReportFiles { pdf?: string; doc?: string; html?: string }

export interface ReportResult {
  html: string; guard: Guard; asked: number; secs: number;
  llm: { used: boolean; model?: string; error?: string };
  files: ReportFiles | null;
  local?: boolean;
  name: string;
  meta?: string;
  localDoc?: string;
  localHtml?: string;
}

export interface Msg {
  role: 'agent' | 'me' | 'sys';
  text: string;
  q?: number;          // 关联的问题序号
  n?: number;          // 第几问
  hint?: string;       // 顾问追问提示
  btn?: [string, string];
  turn?: Turn;
  imp?: boolean;       // 来自导入资料
  src?: string;
}

export interface Sample { key?: string; name: string; contact: string; answers: string[] }

export interface DocInfo { name: string; kind: string; chars: number; ok: boolean; note?: string }

export interface ResumeSnapshot {
  id: string; name: string; phase: Phase;
  state: { session: Session; msgs: Msg[]; mode: Mode; report: ReportResult | null };
}
