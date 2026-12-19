/* 引擎与样例由 main.tsx 在挂载前以 <script> 载入（/engine.js、/samples.js），
 * 与旧版同一份文件，规则、价格、红线逻辑零改动。 */
export const K: any = (window as any).KZ;
export const SAMPLES: any[] = (window as any).KZ_SAMPLES || [];

export const IMPORT_SAMPLES = [
  { label: '青澜物业 · Word 情况介绍', files: ['青澜物业（虚构）_公司情况介绍.docx'] },
  { label: '巷口早点 · Excel + 聊天截图', files: ['巷口早点（虚构）_门店经营数据.xlsx', '巷口早点（虚构）_老板聊天截图.png'] },
  { label: '恒固五金 · PDF 宣传册', files: ['恒固五金建材（虚构）_企业宣传册.pdf'] }
];

export function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('加载失败：' + src));
    document.head.appendChild(s);
  });
}