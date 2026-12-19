/* 自定义消息渲染：保留 .msg/.me/.sys/.bub/.qtag/.noted 结构（自动化脚本兼容），
 * 视觉由 index.css 的令牌统一控制，深浅色自动适配。 */
import { CornerDownRight } from 'lucide-react';
import { K } from '@/lib/engine';
import { useClinic } from '@/store/clinic';
import { Button } from '@/components/ui/button';
import type { Msg, Turn } from '@/types';

function Noted({ t }: { t?: Turn }) {
  if (!t) return null;
  const useAI = !!t.ai && t.ai.length > 0;
  const chips = useAI ? t.ai! : (t.noted || []);
  if (!chips.length) return null;
  return (
    <div className="noted">
      <em>{useAI ? 'AI 已理解' : '已记下'}</em>
      {chips.map((x, i) => (
        <span key={i} className={useAI ? 'ai' : undefined} title={useAI ? '大模型理解：' + (t.aiModel || '') : undefined}>
          {x}
        </span>
      ))}
    </div>
  );
}

export default function ChatMessage({ m }: { m: Msg }) {
  const view = useClinic(s => s.view);

  if (m.role === 'sys') {
    return (
      <div className="msg sys">
        <div className="bub"><CornerDownRight className="mr-1 inline size-3.5 align-[-2px]" />{m.text}</div>
      </div>
    );
  }

  if (m.role === 'me') {
    return (
      <>
        <div className={'msg me' + (m.imp ? ' imp' : '')}>
          <div className="av">{m.imp ? '资' : '企'}</div>
          <div className="bub">
            {m.imp && m.q != null && (
              <span className="qtag">
                摘自资料 · 第 {m.q + 1} 问「{K.QS[m.q].k}」{m.src ? ' · ' + K.clip(m.src, 26) : ''}
              </span>
            )}
            {m.text}
          </div>
        </div>
        <Noted t={m.turn} />
      </>
    );
  }

  return (
    <div className="msg">
      <div className="av">快诊</div>
      <div className="bub">
        {m.q != null && <span className="qtag">第 {m.n || ''} 问 · {K.QS[m.q].k}</span>}
        {m.text}
        {m.hint && <span className="hint">追问提示：{m.hint}</span>}
        {m.btn && (
          <div className="mt-2">
            <Button size="sm" data-act={m.btn[0]} onClick={() => view(true)}>{m.btn[1]}</Button>
          </div>
        )}
      </div>
    </div>
  );
}
