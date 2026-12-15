import React from 'react';
import { ShieldCheck } from 'lucide-react';
import type { ExtensionSettingsState } from '@shared/types/index';
import { postToExtension } from '../services/vscodeApi';

interface SettingsPageProps {
  settings: ExtensionSettingsState;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ settings }) => {
  const update = (patch: Partial<ExtensionSettingsState>) => {
    postToExtension({ type: 'settings/update', settings: patch });
  };

  return (
    <div className="space-y-4 p-3">
      <section className="space-y-3 rounded-lg border border-cs-border bg-cs-surface p-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-cs-muted">
          Inline Code Completion
        </h2>

        <label className="flex items-center justify-between gap-2 text-[12.5px]">
          <span>Enable inline ghost-text suggestions</span>
          <input
            type="checkbox"
            checked={settings.inlineCompletionEnabled}
            onChange={(e) =>
              update({ inlineCompletionEnabled: e.target.checked })
            }
            className="h-4 w-4"
          />
        </label>

        <div>
          <label className="mb-1 flex justify-between text-[12px]">
            <span>Debounce delay (ms)</span>
            <span className="font-mono text-cs-muted">
              {settings.inlineCompletionDebounceMs} ms
            </span>
          </label>
          <input
            type="range"
            min={100}
            max={1500}
            step={50}
            value={settings.inlineCompletionDebounceMs}
            onChange={(e) =>
              update({ inlineCompletionDebounceMs: Number(e.target.value) })
            }
            className="w-full"
          />
        </div>
      </section>

      <section className="space-y-3 rounded-lg border border-cs-border bg-cs-surface p-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-cs-muted">
          Workspace Context Limits
        </h2>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11.5px] text-cs-muted">
              Max workspace files
            </label>
            <input
              type="number"
              min={1}
              max={40}
              value={settings.contextMaxFiles}
              onChange={(e) =>
                update({ contextMaxFiles: Number(e.target.value) || 12 })
              }
              className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-cs-muted">
              Max chars per file
            </label>
            <input
              type="number"
              min={1000}
              max={50000}
              step={1000}
              value={settings.contextMaxCharsPerFile}
              onChange={(e) =>
                update({
                  contextMaxCharsPerFile: Number(e.target.value) || 12000,
                })
              }
              className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
            />
          </div>
        </div>
      </section>

      <section className="space-y-2.5 rounded-lg border border-cs-border bg-cs-surface p-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-cs-muted">
          Appearance
        </h2>
        <div>
          <label className="mb-1 block text-[11.5px] text-cs-muted">
            Sidebar Theme
          </label>
          <select
            value={settings.themePreference}
            onChange={(e) =>
              update({
                themePreference: e.target.value as 'auto' | 'dark' | 'light',
              })
            }
            className="w-full rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
          >
            <option value="auto">Follow VS Code / System Theme</option>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </div>
      </section>

      <section className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-[12px]">
        <div className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-400">
          <ShieldCheck className="h-4 w-4" />
          Privacy & Security Guarantees
        </div>
        <ul className="list-disc space-y-1 pl-4 text-[11.5px] text-cs-muted">
          <li>Zero telemetry collected (telemetry disabled by default).</li>
          <li>API keys stored exclusively in VS Code SecretStorage.</li>
          <li>
            Secret files (<code>.env</code>, <code>*.pem</code>,{' '}
            <code>*.key</code>), <code>node_modules</code>, and{' '}
            <code>.git</code> are automatically excluded from context.
          </li>
          <li>
            Code edits and terminal commands always require explicit approval.
          </li>
        </ul>
      </section>
    </div>
  );
};
