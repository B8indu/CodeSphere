import React from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { SidebarNav } from './components/SidebarNav';
import { useExtensionBridge } from './hooks/useExtensionBridge';
import { AgentModePage } from './pages/AgentModePage';
import { AssistantPage } from './pages/AssistantPage';
import { ChatPage } from './pages/ChatPage';
import { CodeReviewPage } from './pages/CodeReviewPage';
import { HistoryPage } from './pages/HistoryPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { SettingsPage } from './pages/SettingsPage';
import { postToExtension } from './services/vscodeApi';

export const App: React.FC = () => {
  const state = useExtensionBridge();

  if (!state.bootstrapped) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-cs-muted">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Initializing CodeSphere AI...</span>
      </div>
    );
  }

  const activeProvider = state.providers.find(
    (p) => p.id === state.routing.chatProviderId
  );

  return (
    <div className="flex h-full flex-col bg-cs-bg text-cs-text">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-cs-border bg-cs-surface px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-500/20 text-sky-400">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="text-[12.5px] font-semibold leading-tight">
              CodeSphere AI
            </div>
            <div className="text-[10.5px] leading-tight text-cs-muted">
              {state.workspaceName} · {activeProvider?.name ?? 'No Provider'}
            </div>
          </div>
        </div>
        <span className="rounded border border-cs-border bg-cs-surfaceAlt px-1.5 py-0.5 font-mono text-[10px] text-cs-muted">
          {state.routing.chatModel}
        </span>
      </header>

      {/* Navigation */}
      <SidebarNav activeTab={state.activeTab} onSelect={state.switchTab} />

      {/* Toast Notification */}
      {state.toast && (
        <div
          role="status"
          className={`mx-3 mt-2 rounded border px-2.5 py-1.5 text-[11.5px] ${
            state.toast.level === 'error'
              ? 'border-rose-500/40 bg-rose-500/15 text-cs-danger'
              : state.toast.level === 'warning'
                ? 'border-amber-500/40 bg-amber-500/15 text-cs-warn'
                : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
          }`}
        >
          {state.toast.message}
        </div>
      )}

      {/* Main Content */}
      <main className="min-h-0 flex-1 overflow-y-auto">
        {state.activeTab === 'chat' && (
          <ChatPage
            thread={state.activeThread}
            providers={state.providers}
            routing={state.routing}
            editorSnapshot={state.editorSnapshot}
            streamingMessageId={state.streamingMessageId}
            chatError={state.chatError}
            contextPreview={state.contextPreview}
            onOpenProviders={() => state.switchTab('providers')}
          />
        )}
        {state.activeTab === 'assistant' && (
          <AssistantPage
            editorSnapshot={state.editorSnapshot}
            assistantOutput={state.assistantOutput}
            pendingEdit={state.pendingEdit}
            latestDebug={state.latestDebug}
            debugLoading={state.debugLoading}
            debugError={state.debugError}
          />
        )}
        {state.activeTab === 'review' && (
          <CodeReviewPage
            editorSnapshot={state.editorSnapshot}
            latestReview={state.latestReview}
            loading={state.reviewLoading}
            error={state.reviewError}
          />
        )}
        {state.activeTab === 'agent' && (
          <AgentModePage
            session={state.agentSession}
            history={state.agentHistory}
          />
        )}
        {state.activeTab === 'providers' && (
          <ProvidersPage
            providers={state.providers}
            routing={state.routing}
            healthResults={state.healthResults}
          />
        )}
        {state.activeTab === 'history' && (
          <HistoryPage
            threads={state.threads}
            activeThreadId={state.activeThread.id}
            onSelectThread={(threadId) => {
              postToExtension({ type: 'chat/selectThread', threadId });
              state.switchTab('chat');
            }}
          />
        )}
        {state.activeTab === 'settings' && (
          <SettingsPage settings={state.settings} />
        )}
      </main>
    </div>
  );
};
