/* 引擎与样例由 main.tsx 在挂载前以 <script> 载入（/engine.js、/samples.js），
 * 与旧版同一份文件，规则、价格、红线逻辑零改动。这里只做类型化门面。 */
import type {
  Agent, Cost, CostSet, Guard, Mode, Question, ReadyRow, ReportModel, Session, Skip, Turn
} from '@/types';

export interface Engine {
  VERSION: string;
  R: {
    devDay: number; devMonth: number; days: number; team: number;
    tokIn: [number, number]; tokOut: [number, number]; server: [number, number]; opsDay: number;
  };
  QS: Question[];
  newSession(o?: { name?: string; contact?: string; mode?: Mode; id?: string; now?: number; sim?: boolean }): Session;
  turnOf(s: Session, i: number): Turn | null;
  isSkipped(s: Session, i: number): boolean;
  nextQ(s: Session): number;
  asked(s: Session): number;
  applyAnswer(s: Session, qi: number, text: string, opt?: {
    at?: number; unknown?: boolean; askedAt?: number; src?: string; srcName?: string;
  }): { turn: Turn; skippedNow: Skip[] };
  autoSkip(s: Session): Skip[];
  mergePatch(s: Session, p: unknown): void;
  expectClauses(text: string): string[];
  guardScan(text: string): Guard;
  buildModel(s: Session): ReportModel;
  reportHTML(m: ReportModel): string;
  reportGuard(html: string): Guard;
  calcA(a: Agent): Cost;
  calcSet(agents: Agent[], idx: number[], ops: [number, number]): CostSet;
  wan(r: [number, number]): string;
  wk(w: [number, number]): string;
  mmss(sec: number): string;
  clip(s: string, n: number): string;
  esc(s: string): string;
  routeText(text: string): { name: string; answers: (string | null)[] };
  guessName(text: string): string;
  /* 报告模型里就绪度一行的辅助读取（内部已按题号判断是否已答） */
  readiness?: (sl: Session['slots'], s: Session) => ReadyRow[];
}

const w = window as unknown as { KZ: Engine; KZ_SAMPLES?: unknown[] };

export const K: Engine = w.KZ;
export const SAMPLES = (w.KZ_SAMPLES || []) as import('@/types').Sample[];

export const IMPORT_SAMPLES: { label: string; files: string[] }[] = [
  { label: '青澜物业 · Word 情况介绍', files: ['青澜物业（虚构）_公司情况介绍.docx'] },
  { label: '巷口早点 · Excel + 聊天截图', files: ['巷口早点（虚构）_门店经营数据.xlsx', '巷口早点（虚构）_老板聊天截图.png'] },
  { label: '恒固五金 · PDF 宣传册', files: ['恒固五金建材（虚构）_企业宣传册.pdf'] }
];
