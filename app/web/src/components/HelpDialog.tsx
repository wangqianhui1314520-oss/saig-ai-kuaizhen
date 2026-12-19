/* 说明弹窗：怎么用 · 价格怎么算 · 红线 · 模型与数据 */
import { Coins, Cpu, MessageSquareText, ShieldCheck } from 'lucide-react';
import { K } from '@/lib/engine';
import { useClinic } from '@/store/clinic';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';

/* 价格口径直接取引擎里的常数，避免帮助文字和报告第三节对不上 */
const n = (v: number) => Math.round(v).toLocaleString('en-US');

export default function HelpDialog() {
  const open = useClinic(s => s.helpOpen);
  const setHelp = useClinic(s => s.setHelp);
  const server = useClinic(s => s.server);
  const llm = useClinic(s => s.llm);
  const polish = useClinic(s => s.polish);
  const backup = useClinic(s => s.backup);

  return (
    <Dialog open={open} onOpenChange={setHelp}>
      <DialogContent id="helpBox" className="w-[min(620px,94vw)]">
        <DialogHeader>
          <DialogTitle>怎么用 · 怎么算 · 红线</DialogTitle>
          <DialogDescription>AI 快诊：20 分钟内给企业一份能落地的 AI 转型诊断报告。</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-base leading-relaxed">
          <section>
            <h3 className="mb-1 flex items-center gap-1.5 font-bold text-navy"><MessageSquareText className="size-4" />怎么用</h3>
            <p>两种入口：<b>对话问诊</b>（10 个以内的问题，一次一个，答完即出报告）；<b>一键导入</b>（Word、PDF、Excel、PPT、图片截图、网页、文本、压缩包，资料里有的不再问）。也可以把文件直接拖进页面，或粘贴文字、链接、截图。</p>
            <p className="mt-1">「企业自助」由企业自己打字；「顾问代问」把问题换成口语问法并给追问提示，适合电话或上门。第 3 问之后可以点“先出报告”，没问到的写“待补”。18 分钟自动出报告，20 分钟是硬上限。</p>
          </section>

          <Separator />

          <section>
            <h3 className="mb-1 flex items-center gap-1.5 font-bold text-navy"><Coins className="size-4" />价格怎么算</h3>
            <p>实施费 = 人天 × <b>{n(K.R.devDay)} 元/人天</b>（武汉软件开发基准人月费率 {n(K.R.devMonth)} 元 ÷ {K.R.days} 天，《2025 年中国软件行业基准数据》CSBMK-202510）；人天由业务量和复杂度决定。运行费 = 云服务器 + 模型调用 + 运维，按量级估算。三个智能体分别计价再合计，首年总投入 = 实施 + 首年运行。<b>价格是估算区间，不是报价单</b>，完整依据和来源链接写在报告第三节。</p>
          </section>

          <Separator />

          <section>
            <h3 className="mb-1 flex items-center gap-1.5 font-bold text-navy"><ShieldCheck className="size-4" />红线</h3>
            <p>报告不写任何收益数字：不承诺“提升 xx%”“节省 xx 万”“x 个月回本”。企业提到的效果目标只记作期望；报告写清试点期间要测量哪些指标，效果以实际记录为准。生成前后各做一次红线自检，顶栏徽标实时显示命中数。</p>
          </section>

          <Separator />

          <section>
            <h3 className="mb-1 flex items-center gap-1.5 font-bold text-navy"><Cpu className="size-4" />模型与数据</h3>
            <p>分数、价格、报告结构由本机规则引擎决定；大模型只做逐题理解和措辞润色，失败自动降级，不影响出报告。当前：{server ? (llm ? '大模型 ' + polish + '（备用 ' + backup + '）' : '规则引擎（未配置大模型）') : '本机模式'}。资料只在本机处理；配置大模型时，整理所需的文字会发送给所配置的服务商。</p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
