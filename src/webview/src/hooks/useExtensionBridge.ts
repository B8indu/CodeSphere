import { useEffect, useState } from 'react';
import type { ExtensionToWebviewMessage } from '@shared/protocols/messages';
import type {
  AgentSession,
  AgentStep,
  AppBootstrapState,
  ChatMessage,
  ContextAttachment,
  ConversationThread,
  DebugFixProposal,
  EditorSelectionSnapshot,
  ExtensionSettingsState,
  InlineEditProposal,
  ModelRoutingConfig,
  ProviderHealthResult,
  ProviderProfile,
  ReviewReport,
  SidebarTab,
} from '@shared/types/index';
import { postToExtension } from '../services/vscodeApi';

export interface AssistantOutputState {
  loading: boolean;
  loadingLabel?: string;
  error?: string;
  result?: {
    kind: 'explain' | 'generate';
    title: string;
    content: string;
    codeBlock?: string;
  };
}

export function useExtensionBridge() {
  const [bootstrapped, setBootstrapped] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('chat');
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [routing, setRouting] = useState<ModelRoutingConfig>({
    chatProviderId: 'ollama-local',
    chatModel: 'qwen2.5-coder:7b',
    completionProviderId: 'ollama-local',
    completionModel: 'qwen2.5-coder:7b',
  });
  const [activeThread, setActiveThread] = useState<ConversationThread>({
    id: 'default',
    title: 'New Conversation',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  });
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [settings, setSettings] = useState<ExtensionSettingsState>({
    inlineCompletionEnabled: true,
    inlineCompletionDebounceMs: 350,
    contextMaxFiles: 12,
    contextMaxCharsPerFile: 12000,
    telemetryEnabled: false,
    themePreference: 'auto',
  });
  const [editorSnapshot, setEditorSnapshot] = useState<EditorSelectionSnapshot>(
    {
      hasEditor: false,
      hasSelection: false,
      diagnosticsCount: 0,
    }
  );
  const [workspaceName, setWorkspaceName] = useState('No Workspace');
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(
    null
  );
  const [chatError, setChatError] = useState<string | null>(null);
  const [contextPreview, setContextPreview] = useState<{
    attachments: ContextAttachment[];
    totalChars: number;
  } | null>(null);
  const [assistantOutput, setAssistantOutput] = useState<AssistantOutputState>({
    loading: false,
  });
  const [pendingEdit, setPendingEdit] = useState<InlineEditProposal | null>(
    null
  );
  const [latestDebug, setLatestDebug] = useState<DebugFixProposal | null>(null);
  const [debugLoading, setDebugLoading] = useState(false);
  const [debugError, setDebugError] = useState<string | null>(null);
  const [latestReview, setLatestReview] = useState<ReviewReport | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [agentSession, setAgentSession] = useState<AgentSession | null>(null);
  const [agentHistory, setAgentHistory] = useState<AgentStep[]>([]);
  const [healthResults, setHealthResults] = useState<
    Record<string, ProviderHealthResult>
  >({});
  const [toast, setToast] = useState<{
    level: 'info' | 'warning' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.themePreference === 'auto') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', settings.themePreference);
    }
  }, [settings.themePreference]);

  useEffect(() => {
    const handler = (event: MessageEvent<ExtensionToWebviewMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'state/bootstrap': {
          const s: AppBootstrapState = msg.state;
          setActiveTab(s.activeTab);
          setProviders(s.providers);
          setRouting(s.routing);
          setActiveThread(s.activeThread);
          setThreads(s.threads);
          setSettings(s.settings);
          setEditorSnapshot(s.editorSnapshot);
          setWorkspaceName(s.workspaceName);
          setPendingEdit(s.pendingEdit);
          setLatestReview(s.latestReview);
          setLatestDebug(s.latestDebug);
          setAgentSession(s.agentSession);
          setAgentHistory(s.agentHistory);
          setBootstrapped(true);
          break;
        }
        case 'nav/tabChanged':
          setActiveTab(msg.tab);
          break;
        case 'editor/snapshot':
          setEditorSnapshot(msg.snapshot);
          break;
        case 'chat/threadUpdated':
          setActiveThread(msg.thread);
          setThreads(msg.threads);
          break;
        case 'chat/streamStart':
          setChatError(null);
          setStreamingMessageId(msg.message.id);
          setActiveThread((prev) =>
            prev.id !== msg.threadId
              ? prev
              : {
                  ...prev,
                  messages: [...prev.messages, msg.message],
                }
          );
          break;
        case 'chat/streamDelta':
          setActiveThread((prev) => {
            if (prev.id !== msg.threadId) return prev;
            return {
              ...prev,
              messages: prev.messages.map((m: ChatMessage) =>
                m.id === msg.messageId
                  ? { ...m, content: m.content + msg.delta }
                  : m
              ),
            };
          });
          break;
        case 'chat/streamEnd':
          setStreamingMessageId(null);
          setActiveThread((prev) => {
            if (prev.id !== msg.threadId) return prev;
            return {
              ...prev,
              messages: prev.messages.map((m: ChatMessage) =>
                m.id === msg.message.id ? msg.message : m
              ),
            };
          });
          break;
        case 'chat/streamError':
          setStreamingMessageId(null);
          setChatError(msg.error);
          if (msg.messageId) {
            setActiveThread((prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === msg.messageId ? { ...m, error: msg.error } : m
              ),
            }));
          }
          break;
        case 'context/previewResult':
          setContextPreview({
            attachments: msg.attachments,
            totalChars: msg.totalChars,
          });
          break;
        case 'assistant/loading':
          setAssistantOutput((prev) => ({
            ...prev,
            loading: msg.loading,
            loadingLabel: msg.label,
            error: msg.loading ? undefined : prev.error,
          }));
          break;
        case 'assistant/result':
          setAssistantOutput({
            loading: false,
            result: {
              kind: msg.kind,
              title: msg.title,
              content: msg.content,
              codeBlock: msg.codeBlock,
            },
          });
          break;
        case 'assistant/error':
          setAssistantOutput((prev) => ({
            ...prev,
            loading: false,
            error: msg.error,
          }));
          break;
        case 'inlineEdit/proposal':
          setPendingEdit(msg.proposal);
          break;
        case 'debug/loading':
          setDebugLoading(msg.loading);
          if (msg.loading) setDebugError(null);
          break;
        case 'debug/result':
          setDebugLoading(false);
          setLatestDebug(msg.proposal);
          break;
        case 'debug/error':
          setDebugLoading(false);
          setDebugError(msg.error);
          break;
        case 'review/loading':
          setReviewLoading(msg.loading);
          if (msg.loading) setReviewError(null);
          break;
        case 'review/result':
          setReviewLoading(false);
          setLatestReview(msg.report);
          break;
        case 'review/error':
          setReviewLoading(false);
          setReviewError(msg.error);
          break;
        case 'agent/sessionUpdated':
          setAgentSession(msg.session);
          setAgentHistory(msg.history);
          break;
        case 'providers/updated':
          setProviders(msg.providers);
          setRouting(msg.routing);
          break;
        case 'providers/healthResult':
          setHealthResults((prev) => ({
            ...prev,
            [msg.result.providerId]: msg.result,
          }));
          break;
        case 'settings/updated':
          setSettings(msg.settings);
          break;
        case 'toast/notify':
          setToast({ level: msg.level, message: msg.message });
          setTimeout(() => setToast(null), 4000);
          break;
      }
    };

    window.addEventListener('message', handler);
    postToExtension({ type: 'webview/ready' });
    return () => window.removeEventListener('message', handler);
  }, []);

  const switchTab = (tab: SidebarTab) => {
    setActiveTab(tab);
    postToExtension({ type: 'nav/setTab', tab });
  };

  return {
    bootstrapped,
    activeTab,
    switchTab,
    providers,
    routing,
    activeThread,
    threads,
    settings,
    editorSnapshot,
    workspaceName,
    streamingMessageId,
    chatError,
    contextPreview,
    assistantOutput,
    pendingEdit,
    latestDebug,
    debugLoading,
    debugError,
    latestReview,
    reviewLoading,
    reviewError,
    agentSession,
    agentHistory,
    healthResults,
    toast,
  };
}
