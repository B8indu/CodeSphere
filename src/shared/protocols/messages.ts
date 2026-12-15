import type {
  AgentSession,
  AgentStep,
  AppBootstrapState,
  ChatMessage,
  ContextAttachment,
  ConversationThread,
  DebugFixProposal,
  EditorSelectionSnapshot,
  ExplainMode,
  ExtensionSettingsState,
  InlineEditProposal,
  ModelRoutingConfig,
  ProviderHealthResult,
  ProviderProfile,
  ReviewReport,
  SidebarTab,
} from '../types/index.js';

export type WebviewToExtensionMessage =
  | { type: 'webview/ready' }
  | { type: 'nav/setTab'; tab: SidebarTab }
  | {
      type: 'chat/send';
      threadId: string;
      prompt: string;
      attachCurrentFile: boolean;
      attachSelection: boolean;
      attachWorkspaceContext: boolean;
      attachGitDiff: boolean;
      workspaceQuery?: string;
    }
  | { type: 'chat/stop'; threadId: string }
  | { type: 'chat/newThread' }
  | { type: 'chat/selectThread'; threadId: string }
  | { type: 'chat/deleteThread'; threadId: string }
  | { type: 'chat/clearHistory' }
  | { type: 'context/preview'; attachCurrentFile: boolean; attachSelection: boolean; attachWorkspaceContext: boolean; attachGitDiff: boolean }
  | { type: 'assistant/explain'; mode: ExplainMode }
  | { type: 'assistant/generateCode'; prompt: string; targetLanguage?: string }
  | { type: 'assistant/insertCode'; code: string }
  | { type: 'assistant/inlineEdit'; instruction: string }
  | { type: 'inlineEdit/accept'; proposalId: string }
  | { type: 'inlineEdit/reject'; proposalId: string }
  | { type: 'inlineEdit/openDiff'; proposalId: string }
  | { type: 'debug/analyzeDiagnostics' }
  | { type: 'debug/analyzeTerminal'; terminalOutput: string }
  | { type: 'debug/applyFix'; proposalId: string }
  | { type: 'review/runFile' }
  | { type: 'review/runGitDiff' }
  | { type: 'agent/start'; goal: string }
  | { type: 'agent/approveStep'; stepId: string }
  | { type: 'agent/rejectStep'; stepId: string }
  | { type: 'agent/stop' }
  | { type: 'agent/clearHistory' }
  | { type: 'providers/save'; profile: ProviderProfile; apiKey?: string }
  | { type: 'providers/delete'; providerId: string }
  | { type: 'providers/test'; providerId: string; apiKeyOverride?: string }
  | { type: 'providers/listModels'; providerId: string }
  | { type: 'routing/update'; routing: ModelRoutingConfig }
  | { type: 'settings/update'; settings: Partial<ExtensionSettingsState> }
  | { type: 'editor/copyToClipboard'; text: string };

export type ExtensionToWebviewMessage =
  | { type: 'state/bootstrap'; state: AppBootstrapState }
  | { type: 'nav/tabChanged'; tab: SidebarTab }
  | { type: 'editor/snapshot'; snapshot: EditorSelectionSnapshot }
  | { type: 'chat/threadUpdated'; thread: ConversationThread; threads: ConversationThread[] }
  | { type: 'chat/streamStart'; threadId: string; message: ChatMessage }
  | { type: 'chat/streamDelta'; threadId: string; messageId: string; delta: string }
  | { type: 'chat/streamEnd'; threadId: string; message: ChatMessage }
  | { type: 'chat/streamError'; threadId: string; messageId?: string; error: string }
  | { type: 'context/previewResult'; attachments: ContextAttachment[]; totalChars: number }
  | { type: 'assistant/result'; kind: 'explain' | 'generate'; title: string; content: string; codeBlock?: string }
  | { type: 'assistant/loading'; loading: boolean; label?: string }
  | { type: 'assistant/error'; error: string }
  | { type: 'inlineEdit/proposal'; proposal: InlineEditProposal | null }
  | { type: 'debug/result'; proposal: DebugFixProposal }
  | { type: 'debug/loading'; loading: boolean }
  | { type: 'debug/error'; error: string }
  | { type: 'review/result'; report: ReviewReport }
  | { type: 'review/loading'; loading: boolean }
  | { type: 'review/error'; error: string }
  | { type: 'agent/sessionUpdated'; session: AgentSession | null; history: AgentStep[] }
  | { type: 'providers/updated'; providers: ProviderProfile[]; routing: ModelRoutingConfig }
  | { type: 'providers/healthResult'; result: ProviderHealthResult }
  | { type: 'settings/updated'; settings: ExtensionSettingsState }
  | { type: 'toast/notify'; level: 'info' | 'warning' | 'error'; message: string };
