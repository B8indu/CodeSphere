import React, { useState } from 'react';
import {
  AlertCircle,
  Bug,
  Check,
  Code2,
  Diff,
  FileWarning,
  Loader2,
  Sparkles,
  Terminal,
  Wand2,
  X,
} from 'lucide-react';
import type {
  DebugFixProposal,
  EditorSelectionSnapshot,
  ExplainMode,
  InlineEditProposal,
} from '@shared/types/index';
import type { AssistantOutputState } from '../hooks/useExtensionBridge';
import { postToExtension } from '../services/vscodeApi';
import { MarkdownRenderer } from '../components/MarkdownRenderer';

interface AssistantPageProps {
  editorSnapshot: EditorSelectionSnapshot;
  assistantOutput: AssistantOutputState;
  pendingEdit: InlineEditProposal | null;
  latestDebug: DebugFixProposal | null;
  debugLoading: boolean;
  debugError: string | null;
}

const EXPLAIN_MODES: Array<{ mode: ExplainMode; label: string }> = [
  { mode: 'simple', label: 'Explain Code' },
  { mode: 'line-by-line', label: 'Line by Line' },
  { mode: 'algorithm', label: 'Identify Algorithm' },
  { mode: 'complexity', label: 'Time & Space' },
  { mode: 'symbols', label: 'Functions & Vars' },
  { mode: 'issues', label: 'Potential Issues' },
];

const EDIT_PRESETS = [
  'Refactor this function cleanly',
  'Improve performance',
  'Fix bugs in this selection',
  'Add clear comments and docstrings',
  'Convert JavaScript to TypeScript',
  'Improve readability',
];

export const AssistantPage: React.FC<AssistantPageProps> = ({
  editorSnapshot,
  assistantOutput,
  pendingEdit,
  latestDebug,
  debugLoading,
  debugError,
}) => {
  const [genPrompt, setGenPrompt] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [terminalOutput, setTerminalOutput] = useState('');

  return (
    <div className="space-y-4 p-3">
      {/* Active Editor Banner */}
      <div className="rounded-lg border border-cs-border bg-cs-surface p-2.5 text-[11.5px]">
        <div className="flex items-center justify-between">
          <span className="font-medium">
            {editorSnapshot.hasEditor
              ? editorSnapshot.fileName
              : 'No active editor'}
          </span>
          <span className="text-cs-muted">
            {editorSnapshot.hasSelection
              ? `Selection ${editorSnapshot.selectionRange}`
              : 'No text selected'}
          </span>
        </div>
      </div>

      {/* Explain Selected Code */}
      <section className="space-y-2 rounded-lg border border-cs-border bg-cs-surface p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-cs-muted">
          <Sparkles className="h-3.5 w-3.5 text-sky-400" />
          Explain Selected Code
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {EXPLAIN_MODES.map((item) => (
            <button
              key={item.mode}
              type="button"
              disabled={!editorSnapshot.hasSelection || assistantOutput.loading}
              onClick={() =>
                postToExtension({
                  type: 'assistant/explain',
                  mode: item.mode,
                })
              }
              className="rounded border border-cs-border bg-cs-surfaceAlt px-2 py-1.5 text-left text-[11.5px] hover:border-sky-500/60 disabled:opacity-45"
            >
              {item.label}
            </button>
          ))}
        </div>
        {!editorSnapshot.hasSelection && (
          <p className="text-[11px] text-cs-muted">
            Select code in the editor to enable explanations.
          </p>
        )}
      </section>

      {/* AI Code Generation */}
      <section className="space-y-2 rounded-lg border border-cs-border bg-cs-surface p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-cs-muted">
          <Code2 className="h-3.5 w-3.5 text-indigo-400" />
          Generate Code
        </div>
        <textarea
          rows={2}
          value={genPrompt}
          onChange={(e) => setGenPrompt(e.target.value)}
          placeholder="Describe what to generate (e.g., REST endpoint, React form component, SQL query, unit tests)..."
          className="w-full resize-none rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px] placeholder:text-cs-muted"
        />
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
            placeholder={editorSnapshot.language || 'Language (optional)'}
            className="w-32 rounded border border-cs-border bg-cs-input px-2 py-1 text-[11.5px]"
          />
          <button
            type="button"
            disabled={!genPrompt.trim() || assistantOutput.loading}
            onClick={() =>
              postToExtension({
                type: 'assistant/generateCode',
                prompt: genPrompt.trim(),
                targetLanguage: targetLanguage.trim() || undefined,
              })
            }
            className="ml-auto rounded bg-cs-accent px-3 py-1 text-[12px] font-medium text-cs-accentText disabled:opacity-45"
          >
            Generate
          </button>
        </div>
      </section>

      {/* Assistant Output */}
      {(assistantOutput.loading ||
        assistantOutput.error ||
        assistantOutput.result) && (
        <section className="space-y-2 rounded-lg border border-cs-border bg-cs-surface p-3">
          {assistantOutput.loading && (
            <div className="flex items-center gap-2 text-[12px] text-cs-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{assistantOutput.loadingLabel ?? 'Processing...'}</span>
            </div>
          )}
          {assistantOutput.error && (
            <div className="flex items-start gap-2 rounded border border-rose-500/40 bg-rose-500/10 p-2 text-[12px] text-cs-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{assistantOutput.error}</span>
            </div>
          )}
          {assistantOutput.result && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="text-xs font-semibold">
                  {assistantOutput.result.title}
                </h3>
                {assistantOutput.result.codeBlock && (
                  <button
                    type="button"
                    onClick={() =>
                      postToExtension({
                        type: 'assistant/insertCode',
                        code: assistantOutput.result!.codeBlock!,
                      })
                    }
                    className="rounded bg-cs-accent px-2 py-0.5 text-[11px] font-medium text-cs-accentText"
                  >
                    Insert into Editor
                  </button>
                )}
              </div>
              <MarkdownRenderer content={assistantOutput.result.content} />
            </div>
          )}
        </section>
      )}

      {/* Inline Code Editing */}
      <section className="space-y-2 rounded-lg border border-cs-border bg-cs-surface p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-cs-muted">
          <Wand2 className="h-3.5 w-3.5 text-emerald-400" />
          Inline Code Editing (Diff Review)
        </div>
        <div className="flex flex-wrap gap-1">
          {EDIT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setEditInstruction(preset)}
              className="rounded border border-cs-border bg-cs-surfaceAlt px-2 py-0.5 text-[10.5px] text-cs-muted hover:text-cs-text"
            >
              {preset}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={editInstruction}
            onChange={(e) => setEditInstruction(e.target.value)}
            placeholder="Instruction for selected code..."
            className="flex-1 rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
          />
          <button
            type="button"
            disabled={
              !editorSnapshot.hasSelection ||
              !editInstruction.trim() ||
              assistantOutput.loading
            }
            onClick={() =>
              postToExtension({
                type: 'assistant/inlineEdit',
                instruction: editInstruction.trim(),
              })
            }
            className="rounded bg-cs-accent px-3 py-1.5 text-[12px] font-medium text-cs-accentText disabled:opacity-45"
          >
            Propose Edit
          </button>
        </div>

        {pendingEdit && (
          <div className="mt-2 space-y-2 rounded border border-amber-500/40 bg-amber-500/5 p-2.5">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="font-medium">
                Proposed Diff ({pendingEdit.status})
              </span>
              <button
                type="button"
                onClick={() =>
                  postToExtension({
                    type: 'inlineEdit/openDiff',
                    proposalId: pendingEdit.id,
                  })
                }
                className="inline-flex items-center gap-1 text-sky-400 hover:underline"
              >
                <Diff className="h-3.5 w-3.5" />
                Open VS Code Diff
              </button>
            </div>
            <pre className="max-h-48 overflow-auto rounded bg-[#0b1018] p-2 font-mono text-[11px] text-slate-200">
              {pendingEdit.diffText}
            </pre>
            {pendingEdit.status === 'pending' && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    postToExtension({
                      type: 'inlineEdit/accept',
                      proposalId: pendingEdit.id,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-emerald-500"
                >
                  <Check className="h-3.5 w-3.5" />
                  Accept & Apply
                </button>
                <button
                  type="button"
                  onClick={() =>
                    postToExtension({
                      type: 'inlineEdit/reject',
                      proposalId: pendingEdit.id,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded border border-cs-border px-2.5 py-1 text-[11.5px] hover:bg-cs-surfaceAlt"
                >
                  <X className="h-3.5 w-3.5" />
                  Reject
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* AI Debugging */}
      <section className="space-y-2 rounded-lg border border-cs-border bg-cs-surface p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-cs-muted">
            <Bug className="h-3.5 w-3.5 text-rose-400" />
            AI Debugging
          </div>
          <span className="text-[11px] text-cs-muted">
            {editorSnapshot.diagnosticsCount} diagnostics in file
          </span>
        </div>

        <button
          type="button"
          disabled={!editorSnapshot.hasEditor || debugLoading}
          onClick={() => postToExtension({ type: 'debug/analyzeDiagnostics' })}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-cs-border bg-cs-surfaceAlt px-3 py-1.5 text-[12px] font-medium hover:border-sky-500/60 disabled:opacity-45"
        >
          <FileWarning className="h-3.5 w-3.5" />
          Analyze Active File Diagnostics
        </button>

        <div className="space-y-1.5 pt-1">
          <label className="flex items-center gap-1 text-[11px] text-cs-muted">
            <Terminal className="h-3 w-3" />
            Or paste terminal error / stack trace:
          </label>
          <textarea
            rows={3}
            value={terminalOutput}
            onChange={(e) => setTerminalOutput(e.target.value)}
            placeholder="Paste compiler error, traceback, or test failure..."
            className="w-full resize-none rounded border border-cs-border bg-cs-input px-2 py-1.5 font-mono text-[11.5px]"
          />
          <button
            type="button"
            disabled={!terminalOutput.trim() || debugLoading}
            onClick={() =>
              postToExtension({
                type: 'debug/analyzeTerminal',
                terminalOutput: terminalOutput.trim(),
              })
            }
            className="rounded bg-cs-accent px-3 py-1 text-[11.5px] font-medium text-cs-accentText disabled:opacity-45"
          >
            Analyze Error Output
          </button>
        </div>

        {debugLoading && (
          <div className="flex items-center gap-2 text-[12px] text-cs-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Analyzing errors and preparing fix...
          </div>
        )}
        {debugError && (
          <div className="rounded border border-rose-500/40 bg-rose-500/10 p-2 text-[12px] text-cs-danger">
            {debugError}
          </div>
        )}
        {latestDebug && (
          <div className="space-y-2 rounded border border-cs-border bg-cs-surfaceAlt/60 p-2.5">
            <MarkdownRenderer content={latestDebug.rawResponse} />
            {latestDebug.proposedCode && latestDebug.filePath && (
              <div className="flex items-center justify-between border-t border-cs-border pt-2">
                <span className="truncate font-mono text-[11px] text-cs-muted">
                  Proposed fix for {latestDebug.filePath}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    postToExtension({
                      type: 'debug/applyFix',
                      proposalId: latestDebug.id,
                    })
                  }
                  className="rounded bg-emerald-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-emerald-500"
                >
                  Apply Proposed Fix
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
