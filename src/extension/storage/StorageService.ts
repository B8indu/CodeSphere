import * as vscode from 'vscode';
import type {
  AgentStep,
  ConversationThread,
  ExtensionSettingsState,
  ModelRoutingConfig,
  ProviderProfile,
} from '../../shared/types/index.js';

const PROVIDERS_KEY = 'codesphere.providers';
const ROUTING_KEY = 'codesphere.routing';
const THREADS_KEY = 'codesphere.threads';
const ACTIVE_THREAD_KEY = 'codesphere.activeThreadId';
const AGENT_HISTORY_KEY = 'codesphere.agentHistory';
const THEME_PREF_KEY = 'codesphere.themePreference';
const SECRET_PREFIX = 'codesphere.apiKey.';

export function createDefaultProviders(): ProviderProfile[] {
  return [
    {
      id: 'ollama-local',
      name: 'Ollama (Local)',
      kind: 'ollama',
      baseUrl: 'http://localhost:11434',
      defaultModel: 'qwen2.5-coder:7b',
      apiKeyStored: false,
      requiresApiKey: false,
      timeoutMs: 60000,
      enabled: true,
    },
    {
      id: 'openai-compatible',
      name: 'OpenAI-Compatible API',
      kind: 'openai-compatible',
      baseUrl: 'http://localhost:8080/v1',
      defaultModel: 'local-model',
      apiKeyStored: false,
      requiresApiKey: false,
      timeoutMs: 60000,
      enabled: true,
    },
    {
      id: 'openai-cloud',
      name: 'OpenAI',
      kind: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
      apiKeyStored: false,
      requiresApiKey: true,
      timeoutMs: 60000,
      enabled: true,
    },
    {
      id: 'gemini-cloud',
      name: 'Google Gemini',
      kind: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      defaultModel: 'gemini-2.5-flash',
      apiKeyStored: false,
      requiresApiKey: true,
      timeoutMs: 60000,
      enabled: true,
    },
    {
      id: 'anthropic-cloud',
      name: 'Anthropic',
      kind: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      defaultModel: 'claude-sonnet-4-20250514',
      apiKeyStored: false,
      requiresApiKey: true,
      timeoutMs: 60000,
      enabled: true,
    },
  ];
}

export function createEmptyThread(title = 'New Conversation'): ConversationThread {
  const now = Date.now();
  return {
    id: `thread-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export class StorageService {
  constructor(private readonly context: vscode.ExtensionContext) {}

  async getProviders(): Promise<ProviderProfile[]> {
    const stored = this.context.globalState.get<ProviderProfile[]>(PROVIDERS_KEY);
    const base =
      stored && stored.length > 0 ? stored : createDefaultProviders();

    const hydrated = await Promise.all(
      base.map(async (p) => {
        const key = await this.getApiKey(p.id);
        return {
          ...p,
          apiKeyStored: Boolean(key && key.trim().length > 0),
        };
      })
    );

    if (!stored || stored.length === 0) {
      await this.context.globalState.update(PROVIDERS_KEY, hydrated);
    }

    return hydrated;
  }

  async saveProvider(
    profile: ProviderProfile,
    newApiKey?: string
  ): Promise<ProviderProfile[]> {
    if (typeof newApiKey === 'string') {
      const trimmed = newApiKey.trim();
      if (trimmed.length > 0) {
        await this.setApiKey(profile.id, trimmed);
      } else {
        await this.deleteApiKey(profile.id);
      }
    }

    const existing = await this.getProviders();
    const key = await this.getApiKey(profile.id);
    const updatedProfile: ProviderProfile = {
      ...profile,
      apiKeyStored: Boolean(key && key.trim().length > 0),
    };

    const idx = existing.findIndex((p) => p.id === profile.id);
    const next =
      idx >= 0
        ? existing.map((p, i) => (i === idx ? updatedProfile : p))
        : [...existing, updatedProfile];

    await this.context.globalState.update(PROVIDERS_KEY, next);
    return next;
  }

  async deleteProvider(providerId: string): Promise<ProviderProfile[]> {
    await this.deleteApiKey(providerId);
    const existing = await this.getProviders();
    const next = existing.filter((p) => p.id !== providerId);
    const finalList = next.length > 0 ? next : createDefaultProviders();
    await this.context.globalState.update(PROVIDERS_KEY, finalList);
    return finalList;
  }

  async getApiKey(providerId: string): Promise<string | undefined> {
    return this.context.secrets.get(`${SECRET_PREFIX}${providerId}`);
  }

  async setApiKey(providerId: string, apiKey: string): Promise<void> {
    await this.context.secrets.store(`${SECRET_PREFIX}${providerId}`, apiKey);
  }

  async deleteApiKey(providerId: string): Promise<void> {
    await this.context.secrets.delete(`${SECRET_PREFIX}${providerId}`);
  }

  getRouting(providers: ProviderProfile[]): ModelRoutingConfig {
    const stored = this.context.globalState.get<ModelRoutingConfig>(ROUTING_KEY);
    const fallback = providers[0] ?? createDefaultProviders()[0];
    if (!stored) {
      return {
        chatProviderId: fallback.id,
        chatModel: fallback.defaultModel,
        completionProviderId: fallback.id,
        completionModel: fallback.defaultModel,
      };
    }
    const chatValid = providers.some((p) => p.id === stored.chatProviderId);
    const compValid = providers.some(
      (p) => p.id === stored.completionProviderId
    );
    return {
      chatProviderId: chatValid ? stored.chatProviderId : fallback.id,
      chatModel: chatValid ? stored.chatModel : fallback.defaultModel,
      completionProviderId: compValid
        ? stored.completionProviderId
        : fallback.id,
      completionModel: compValid
        ? stored.completionModel
        : fallback.defaultModel,
    };
  }

  async saveRouting(routing: ModelRoutingConfig): Promise<void> {
    await this.context.globalState.update(ROUTING_KEY, routing);
  }

  getThreads(): ConversationThread[] {
    const stored =
      this.context.workspaceState.get<ConversationThread[]>(THREADS_KEY);
    if (stored && stored.length > 0) {
      return stored;
    }
    const initial = [createEmptyThread()];
    void this.context.workspaceState.update(THREADS_KEY, initial);
    void this.context.workspaceState.update(ACTIVE_THREAD_KEY, initial[0].id);
    return initial;
  }

  getActiveThread(): ConversationThread {
    const threads = this.getThreads();
    const activeId =
      this.context.workspaceState.get<string>(ACTIVE_THREAD_KEY);
    return threads.find((t) => t.id === activeId) ?? threads[0];
  }

  async setActiveThreadId(threadId: string): Promise<void> {
    await this.context.workspaceState.update(ACTIVE_THREAD_KEY, threadId);
  }

  async saveThread(thread: ConversationThread): Promise<ConversationThread[]> {
    const threads = this.getThreads();
    const idx = threads.findIndex((t) => t.id === thread.id);
    const next =
      idx >= 0
        ? threads.map((t, i) => (i === idx ? thread : t))
        : [thread, ...threads];
    const trimmed = next.slice(0, 50);
    await this.context.workspaceState.update(THREADS_KEY, trimmed);
    return trimmed;
  }

  async deleteThread(threadId: string): Promise<{
    threads: ConversationThread[];
    active: ConversationThread;
  }> {
    const remaining = this.getThreads().filter((t) => t.id !== threadId);
    const threads = remaining.length > 0 ? remaining : [createEmptyThread()];
    await this.context.workspaceState.update(THREADS_KEY, threads);
    const activeId =
      this.context.workspaceState.get<string>(ACTIVE_THREAD_KEY);
    const active = threads.find((t) => t.id === activeId) ?? threads[0];
    await this.context.workspaceState.update(ACTIVE_THREAD_KEY, active.id);
    return { threads, active };
  }

  async clearThreads(): Promise<{
    threads: ConversationThread[];
    active: ConversationThread;
  }> {
    const fresh = createEmptyThread();
    await this.context.workspaceState.update(THREADS_KEY, [fresh]);
    await this.context.workspaceState.update(ACTIVE_THREAD_KEY, fresh.id);
    return { threads: [fresh], active: fresh };
  }

  getAgentHistory(): AgentStep[] {
    return (
      this.context.workspaceState.get<AgentStep[]>(AGENT_HISTORY_KEY) ?? []
    );
  }

  async saveAgentHistory(history: AgentStep[]): Promise<void> {
    await this.context.workspaceState.update(
      AGENT_HISTORY_KEY,
      history.slice(0, 100)
    );
  }

  getSettings(): ExtensionSettingsState {
    const cfg = vscode.workspace.getConfiguration('codesphere');
    const themePref =
      this.context.globalState.get<'auto' | 'dark' | 'light'>(THEME_PREF_KEY) ??
      'auto';
    return {
      inlineCompletionEnabled: cfg.get<boolean>(
        'inlineCompletion.enabled',
        true
      ),
      inlineCompletionDebounceMs: cfg.get<number>(
        'inlineCompletion.debounceMs',
        350
      ),
      contextMaxFiles: cfg.get<number>('context.maxFiles', 12),
      contextMaxCharsPerFile: cfg.get<number>('context.maxCharsPerFile', 12000),
      telemetryEnabled: cfg.get<boolean>('telemetry.enabled', false),
      themePreference: themePref,
    };
  }

  async updateSettings(
    partial: Partial<ExtensionSettingsState>
  ): Promise<ExtensionSettingsState> {
    const cfg = vscode.workspace.getConfiguration('codesphere');
    if (typeof partial.inlineCompletionEnabled === 'boolean') {
      await cfg.update(
        'inlineCompletion.enabled',
        partial.inlineCompletionEnabled,
        vscode.ConfigurationTarget.Global
      );
    }
    if (typeof partial.inlineCompletionDebounceMs === 'number') {
      await cfg.update(
        'inlineCompletion.debounceMs',
        partial.inlineCompletionDebounceMs,
        vscode.ConfigurationTarget.Global
      );
    }
    if (typeof partial.contextMaxFiles === 'number') {
      await cfg.update(
        'context.maxFiles',
        partial.contextMaxFiles,
        vscode.ConfigurationTarget.Global
      );
    }
    if (typeof partial.contextMaxCharsPerFile === 'number') {
      await cfg.update(
        'context.maxCharsPerFile',
        partial.contextMaxCharsPerFile,
        vscode.ConfigurationTarget.Global
      );
    }
    if (partial.themePreference) {
      await this.context.globalState.update(
        THEME_PREF_KEY,
        partial.themePreference
      );
    }
    return this.getSettings();
  }
}
