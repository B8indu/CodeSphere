import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  ModelRoutingConfig,
  ProviderHealthResult,
  ProviderKind,
  ProviderProfile,
} from '@shared/types/index';
import { postToExtension } from '../services/vscodeApi';

interface ProvidersPageProps {
  providers: ProviderProfile[];
  routing: ModelRoutingConfig;
  healthResults: Record<string, ProviderHealthResult>;
}

const PROVIDER_KIND_DEFAULTS: Record<
  ProviderKind,
  { baseUrl: string; model: string; requiresKey: boolean }
> = {
  ollama: {
    baseUrl: 'http://localhost:11434',
    model: 'qwen2.5-coder:7b',
    requiresKey: false,
  },
  'openai-compatible': {
    baseUrl: 'http://localhost:8080/v1',
    model: 'local-model',
    requiresKey: false,
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    requiresKey: true,
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    requiresKey: true,
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-20250514',
    requiresKey: true,
  },
};

export const ProvidersPage: React.FC<ProvidersPageProps> = ({
  providers,
  routing,
  healthResults,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    providers[0]?.id ?? 'ollama-local'
  );
  const [drafts, setDrafts] = useState<Record<string, ProviderProfile>>({});
  const [apiKeyInputs, setApiKeyInputs] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);

  const selected =
    drafts[selectedId] ??
    providers.find((p) => p.id === selectedId) ??
    providers[0];

  const health = selected ? healthResults[selected.id] : undefined;

  const updateDraft = (patch: Partial<ProviderProfile>) => {
    if (!selected) return;
    setDrafts((prev) => ({
      ...prev,
      [selected.id]: { ...selected, ...patch },
    }));
  };

  const handleSave = () => {
    if (!selected) return;
    const keyInput = apiKeyInputs[selected.id];
    postToExtension({
      type: 'providers/save',
      profile: selected,
      apiKey: keyInput !== undefined ? keyInput : undefined,
    });
    setApiKeyInputs((prev) => {
      const next = { ...prev };
      delete next[selected.id];
      return next;
    });
  };

  const handleTest = () => {
    if (!selected) return;
    setTestingId(selected.id);
    // Save latest baseUrl / model / key first so the test checks current form values
    const keyInput = apiKeyInputs[selected.id];
    postToExtension({
      type: 'providers/save',
      profile: selected,
      apiKey: keyInput !== undefined ? keyInput : undefined,
    });
    postToExtension({
      type: 'providers/test',
      providerId: selected.id,
      apiKeyOverride: keyInput,
    });
    setTimeout(() => setTestingId(null), 5000);
  };

  const handleCreateCustom = () => {
    const id = `custom-${Date.now()}`;
    const newProfile: ProviderProfile = {
      id,
      name: 'Custom OpenAI-Compatible',
      kind: 'openai-compatible',
      baseUrl: 'http://localhost:1234/v1',
      defaultModel: 'local-model',
      apiKeyStored: false,
      requiresApiKey: false,
      timeoutMs: 60000,
      enabled: true,
    };
    postToExtension({ type: 'providers/save', profile: newProfile });
    setSelectedId(id);
  };

  return (
    <div className="space-y-4 p-3">
      {/* Model Routing */}
      <section className="rounded-lg border border-cs-border bg-cs-surface p-3">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-cs-muted">
          Active Model Routing
        </h2>
        <div className="grid gap-2.5">
          <div>
            <label className="mb-1 block text-[11.5px] font-medium">
              Chat / Assistant / Review Provider
            </label>
            <div className="flex gap-2">
              <select
                value={routing.chatProviderId}
                onChange={(e) => {
                  const p = providers.find((item) => item.id === e.target.value);
                  if (!p) return;
                  postToExtension({
                    type: 'routing/update',
                    routing: {
                      ...routing,
                      chatProviderId: p.id,
                      chatModel: p.defaultModel,
                    },
                  });
                }}
                className="flex-1 rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={routing.chatModel}
                onChange={(e) =>
                  postToExtension({
                    type: 'routing/update',
                    routing: { ...routing, chatModel: e.target.value },
                  })
                }
                placeholder="Model name"
                className="w-36 rounded border border-cs-border bg-cs-input px-2 py-1.5 font-mono text-[11.5px]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-medium">
              Inline Code Completion Provider
            </label>
            <div className="flex gap-2">
              <select
                value={routing.completionProviderId}
                onChange={(e) => {
                  const p = providers.find((item) => item.id === e.target.value);
                  if (!p) return;
                  postToExtension({
                    type: 'routing/update',
                    routing: {
                      ...routing,
                      completionProviderId: p.id,
                      completionModel: p.defaultModel,
                    },
                  });
                }}
                className="flex-1 rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={routing.completionModel}
                onChange={(e) =>
                  postToExtension({
                    type: 'routing/update',
                    routing: { ...routing, completionModel: e.target.value },
                  })
                }
                placeholder="Model name"
                className="w-36 rounded border border-cs-border bg-cs-input px-2 py-1.5 font-mono text-[11.5px]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Provider Profiles List + Form */}
      <section className="rounded-lg border border-cs-border bg-cs-surface p-3">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-cs-muted">
            Provider Configurations
          </h2>
          <button
            type="button"
            onClick={handleCreateCustom}
            className="inline-flex items-center gap-1 rounded border border-cs-border px-2 py-1 text-[11px] hover:bg-cs-surfaceAlt"
          >
            <Plus className="h-3 w-3" />
            Add Custom
          </button>
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5">
          {providers.map((p) => {
            const h = healthResults[p.id];
            const isSel = selected?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11.5px] ${
                  isSel
                    ? 'border-sky-500 bg-sky-500/15 font-medium text-cs-text'
                    : 'border-cs-border bg-cs-surfaceAlt text-cs-muted hover:text-cs-text'
                }`}
              >
                {h && (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      h.ok ? 'bg-emerald-400' : 'bg-rose-400'
                    }`}
                  />
                )}
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>

        {selected && (
          <div className="space-y-2.5 border-t border-cs-border pt-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-cs-muted">
                  Display Name
                </label>
                <input
                  type="text"
                  value={selected.name}
                  onChange={(e) => updateDraft({ name: e.target.value })}
                  className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-cs-muted">
                  Provider Type
                </label>
                <select
                  value={selected.kind}
                  onChange={(e) => {
                    const kind = e.target.value as ProviderKind;
                    const d = PROVIDER_KIND_DEFAULTS[kind];
                    updateDraft({
                      kind,
                      baseUrl: d.baseUrl,
                      defaultModel: d.model,
                      requiresApiKey: d.requiresKey,
                    });
                  }}
                  className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
                >
                  <option value="ollama">Ollama (Local)</option>
                  <option value="openai-compatible">OpenAI-Compatible</option>
                  <option value="openai">OpenAI</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="anthropic">Anthropic</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-cs-muted">
                API Endpoint URL
              </label>
              <input
                type="url"
                value={selected.baseUrl}
                onChange={(e) => updateDraft({ baseUrl: e.target.value })}
                className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 font-mono text-[12px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-cs-muted">
                  Default Model
                </label>
                <input
                  type="text"
                  value={selected.defaultModel}
                  onChange={(e) =>
                    updateDraft({ defaultModel: e.target.value })
                  }
                  className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 font-mono text-[12px]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-cs-muted">
                  Timeout (ms)
                </label>
                <input
                  type="number"
                  min={5000}
                  max={300000}
                  step={5000}
                  value={selected.timeoutMs}
                  onChange={(e) =>
                    updateDraft({
                      timeoutMs: Number(e.target.value) || 60000,
                    })
                  }
                  className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
                />
              </div>
            </div>

            {health?.models && health.models.length > 0 && (
              <div>
                <label className="mb-1 block text-[11px] text-cs-muted">
                  Discovered Models (click to select)
                </label>
                <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                  {health.models.slice(0, 25).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateDraft({ defaultModel: m })}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10.5px] ${
                        selected.defaultModel === m
                          ? 'border-sky-500 bg-sky-500/20 text-cs-text'
                          : 'border-cs-border bg-cs-surfaceAlt text-cs-muted hover:text-cs-text'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 flex items-center justify-between text-[11px] text-cs-muted">
                <span className="inline-flex items-center gap-1">
                  <KeyRound className="h-3 w-3" />
                  API Key (stored in VS Code SecretStorage)
                </span>
                <span
                  className={
                    selected.apiKeyStored ? 'text-emerald-400' : 'text-cs-muted'
                  }
                >
                  {selected.apiKeyStored ? 'Stored securely' : 'Not set'}
                </span>
              </label>
              <input
                type="password"
                value={apiKeyInputs[selected.id] ?? ''}
                onChange={(e) =>
                  setApiKeyInputs((prev) => ({
                    ...prev,
                    [selected.id]: e.target.value,
                  }))
                }
                placeholder={
                  selected.apiKeyStored
                    ? '•••••••••••••••• (enter new key to replace, or leave blank)'
                    : selected.requiresApiKey
                      ? 'Paste API key...'
                      : 'Optional for local servers'
                }
                className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 font-mono text-[12px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleSave}
                className="rounded bg-cs-accent px-3 py-1.5 text-[12px] font-medium text-cs-accentText"
              >
                Save Provider
              </button>
              <button
                type="button"
                onClick={handleTest}
                className="inline-flex items-center gap-1 rounded border border-cs-border bg-cs-surfaceAlt px-3 py-1.5 text-[12px] hover:bg-cs-surface"
              >
                {testingId === selected.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Test Connection
              </button>
              {providers.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    postToExtension({
                      type: 'providers/delete',
                      providerId: selected.id,
                    })
                  }
                  className="ml-auto inline-flex items-center gap-1 rounded border border-rose-500/40 px-2.5 py-1.5 text-[11.5px] text-cs-danger hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )}
            </div>

            {health && (
              <div
                className={`flex items-start gap-2 rounded border p-2 text-[11.5px] ${
                  health.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-cs-danger'
                }`}
              >
                {health.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div>
                  <div className="font-medium">
                    {health.ok ? 'Connected' : 'Connection Failed'} (
                    {health.latencyMs} ms)
                  </div>
                  <div className="opacity-90">{health.message}</div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
