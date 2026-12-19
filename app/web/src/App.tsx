import React from 'react';
import { ClinicProvider, useClinic } from '@/store/clinic';
import { K } from '@/lib/engine';
import { TooltipProvider, Tabs, TabsList, TabsTrigger } from '@/components/ui/primitives';
import TopBar from '@/components/TopBar';
import ChatPanel from '@/components/ChatPanel';
import ReportCanvas from '@/components/ReportCanvas';
import ImportDialog from '@/components/ImportDialog';
import HelpDialog from '@/components/HelpDialog';
import { GeneratingOverlay, Toast, DragOverlay } from '@/components/Overlays';
import { MessagesSquare, FileText } from 'lucide-react';

function Shell() {
  const { s, a } = useClinic();
  const asked = s.session ? K.asked(s.session) : 0;

  const onImpFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const n = a.addFiles(e.target.files || []);
    e.target.value = '';
    if (!n) return;
    if (s.imp.auto) { s.imp.auto = false; a.openImport(); a.doImport(); }
    else if (!s.importOpen) a.openImport();
  };

  return (
    <div className="flex h-full flex-col">
      <TopBar />

      {/* 移动端：对话 / 报告 切换 */}
      <div className="px-4 pt-3 lg:hidden">
        <Tabs value={s.mobileTab} onValueChange={v => a.setMobileTab(v as 'chat' | 'report')}>
          <TabsList className="w-full">
            <TabsTrigger value="chat" className="flex-1"><MessagesSquare className="size-4" />对话</TabsTrigger>
            <TabsTrigger value="report" className="flex-1"><FileText className="size-4" />报告{asked ? ' · ' + asked + '/10' : ''}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <main className="mx-auto min-h-0 w-full max-w-[1400px] flex-1 px-4 py-4">
        <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[minmax(380px,5fr)_6fr]">
          <div className={(s.mobileTab === 'chat' ? 'flex' : 'hidden') + ' min-h-0 flex-col lg:flex'}>
            <ChatPanel />
          </div>
          <div className={(s.mobileTab === 'report' ? 'flex' : 'hidden') + ' min-h-0 flex-col lg:flex'}>
            <ReportCanvas />
          </div>
        </div>
      </main>

      <ImportDialog />
      <HelpDialog />
      <GeneratingOverlay />
      <Toast />
      <DragOverlay />
      <input type="file" id="impFile" multiple hidden onChange={onImpFile} />
    </div>
  );
}

export default function App() {
  return (
    <ClinicProvider>
      <TooltipProvider delayDuration={200}>
        <Shell />
      </TooltipProvider>
    </ClinicProvider>
  );
}