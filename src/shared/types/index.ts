export type SidebarTab =
  | 'chat'
  | 'assistant'
  | 'review'
  | 'agent'
  | 'providers'
  | 'history'
  | 'settings';

export type ProviderKind =
  | 'ollama'
  | 'openai-compatible'
  | 'openai'
  | 'gemini'
  | 'anthropic';

export interface ProviderProfile {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  defaultModel: string;
  apiKeyStored: boolean;
  requiresApiKey: boolean;
  timeoutMs: number;
  enabled: boolean;
}

export interface ProviderHealthResult {
  providerId: string;
  ok: boolean;
  latencyMs: number;
  message: string;
  models?: string[];
}

export interface ModelRoutingConfig {
  chatProviderId: string;
  chatModel: string;
  completionProviderId: string;
  completionModel: string;
}

export interface ContextAttachment {
  id: string;
  kind:
    | 'current-file'
    | 'selection'
    | 'open-editors'
    | 'workspace-search'
    | 'git-diff';
  label: string;
  path?: string;
  language?: string;
  lineRange?: string;
  content: string;
  charCount: number;
  truncated?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  attachments?: ContextAttachment[];
  providerName?: string;
  model?: string;
  error?: string;
}

export interface ConversationThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export type ExplainMode =
  | 'simple'
  | 'line-by-line'
  | 'algorithm'
  | 'complexity'
  | 'symbols'
  | 'issues';

export interface InlineEditProposal {
  id: string;
  filePath: string;
  language: string;
  instruction: string;
  originalCode: string;
  modifiedCode: string;
  diffText: string;
  startLine: number;
  endLine: number;
  status: 'pending' | 'applied' | 'rejected';
  createdAt: number;
}

export type ReviewSeverity = 'Critical' | 'High' | 'Medium' | 'Low';

export interface ReviewFinding {
  id: string;
  severity: ReviewSeverity;
  category: 'bug' | 'security' | 'performance' | 'quality';
  title: string;
  filePath: string;
  lineRange?: string;
  evidence: string;
  explanation: string;
  suggestion: string;
}

export interface ReviewReport {
  id: string;
  scope: 'file' | 'git-diff';
  targetLabel: string;
  summary: string;
  findings: ReviewFinding[];
  createdAt: number;
  rawMarkdown?: string;
}

export type AgentActionKind =
  | 'list_files'
  | 'search_files'
  | 'read_file'
  | 'propose_edit'
  | 'create_file'
  | 'run_command';

export interface AgentStep {
  id: string;
  index: number;
  title: string;
  kind: AgentActionKind;
  description: string;
  targetPath?: string;
  command?: string;
  proposedContent?: string;
  originalContent?: string;
  diffText?: string;
  requiresApproval: boolean;
  status:
    | 'pending'
    | 'awaiting_approval'
    | 'approved'
    | 'rejected'
    | 'executed'
    | 'failed';
  output?: string;
  error?: string;
  timestamp: number;
}

export interface AgentSession {
  id: string;
  goal: string;
  planSummary: string;
  steps: AgentStep[];
  status:
    | 'idle'
    | 'planning'
    | 'running'
    | 'awaiting_approval'
    | 'completed'
    | 'cancelled'
    | 'error';
  error?: string;
  createdAt: number;
}

export interface DiagnosticSummary {
  filePath: string;
  line: number;
  column: number;
  severity: 'Error' | 'Warning' | 'Info' | 'Hint';
  message: string;
  source?: string;
  code?: string;
}

export interface DebugFixProposal {
  id: string;
  source: 'diagnostics' | 'terminal';
  explanation: string;
  filePath?: string;
  originalCode?: string;
  proposedCode?: string;
  diffText?: string;
  rawResponse: string;
  createdAt: number;
}

export interface ExtensionSettingsState {
  inlineCompletionEnabled: boolean;
  inlineCompletionDebounceMs: number;
  contextMaxFiles: number;
  contextMaxCharsPerFile: number;
  telemetryEnabled: boolean;
  themePreference: 'auto' | 'dark' | 'light';
}

export interface EditorSelectionSnapshot {
  hasEditor: boolean;
  filePath?: string;
  fileName?: string;
  language?: string;
  hasSelection: boolean;
  selectedText?: string;
  selectionRange?: string;
  diagnosticsCount: number;
}

export interface AppBootstrapState {
  activeTab: SidebarTab;
  providers: ProviderProfile[];
  routing: ModelRoutingConfig;
  activeThread: ConversationThread;
  threads: ConversationThread[];
  settings: ExtensionSettingsState;
  editorSnapshot: EditorSelectionSnapshot;
  workspaceName: string;
  pendingEdit: InlineEditProposal | null;
  latestReview: ReviewReport | null;
  latestDebug: DebugFixProposal | null;
  agentSession: AgentSession | null;
  agentHistory: AgentStep[];
}
