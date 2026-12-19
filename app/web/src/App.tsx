/* 应用外壳：顶栏 + 左对话 / 右报告（移动端页签切换）+ 弹窗与浮层 */
import { FileText, MessagesSquare } from 'lucide-react';
import { K } from '@/lib/engine';
import { useClinicEvents } from '@/hooks/useClinicEvents';
import { refs, useClinic, useSession } from '@/store/clinic';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import TopBar from '@/components/TopBar';
import ChatPanel from '@/components/ChatPanel';
import ReportCanvas from '@/components/ReportCanvas';
import ImportDialog from '@/components/ImportDialog';
import HelpDialog from '@/components/HelpDialog';
import { DragOverlay, GeneratingOverlay, Toast } from '@/components/Overlays';

function Shell() {
  useClinicEvents();
  const mobileTab = useClinic(s => s.mobileTab);
  const setMobileTab = useClinic(s => s.setMobileTab);
  const onFilesChosen = useClinic(s => s.onFilesChosen);
  const sess = useSession();
  const asked = sess ? K.asked(sess) : 0;

  return (
    <div className="flex h-full flex-col">
      <TopBar />

      {/* 移动端：对话 / 报告 切换 */}
      <div className="px-4 pt-3 lg:hidden">
        <Tabs value={mobileTab} onValueChange={v => setMobileTab(v as 'chat' | 'report')}>
          <TabsList className="w-full">
            <TabsTrigger value="chat"><MessagesSquare />对话</TabsTrigger>
            <TabsTrigger value="report"><FileText />报告{asked ? ' · ' + asked + '/10' : ''}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <main className="mx-auto min-h-0 w-full max-w-[1400px] flex-1 px-4 py-4">
        <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[minmax(380px,5fr)_6fr]">
          <div className={(mobileTab === 'chat' ? 'flex' : 'hidden') + ' min-h-0 flex-col lg:flex'}>
            <ChatPanel />
          </div>
          <div className={(mobileTab === 'report' ? 'flex' : 'hidden') + ' min-h-0 flex-col lg:flex'}>
            <ReportCanvas />
          </div>
        </div>
      </main>

      <ImportDialog />
      <HelpDialog />
      <GeneratingOverlay />
      <Toast />
      <DragOverlay />
      <input
        type="file" id="impFile" multiple hidden
        ref={el => { refs.impFile = el; }}
        onChange={e => { onFilesChosen(e.target.files || []); e.target.value = ''; }}
      />
    </div>
  );
}

export default function App() {
  return (
    <TooltipProvider>
      <Shell />
    </TooltipProvider>
  );
}
