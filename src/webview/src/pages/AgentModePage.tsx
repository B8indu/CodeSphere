import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Loader2,
  Play,
  Shield,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { AgentSession, AgentStep } from '@shared/types/index';
import { postToExtension } from '../services/vscodeApi';

interface AgentModePageProps {
  session: AgentSession | null;
  history: AgentStep[];
}

export const AgentModePage: React.FC<AgentModePageProps> = ({
  session,
  history,
}) => {
  const [goal, setGoal] = useState('');

  const isRunning =
    session?.status === 'planning' || session?.status === 'running';

  const handleStart = () => {
    const trimmed = goal.trim();
    if (!trimmed || isRunning) return;
    postToExtension({ type: 'agent/start', goal: trimmed });
  };

  return (
    <div className="space-y-4 p-3">
      {/* Safety Banner */}
      <section className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-[11.5px]">
        <div className="flex items-center gap-1.5 font-semibold text-sky-300">
          <Shield className="h-4 w-4" />
          Safe Agent Mode (Human-in-the-Loop)
        </div>
        <p className="mt-1 text-cs-muted">
          File edits and terminal commands are restricted to the opened
          workspace and always pause for your explicit approval before
          execution.
        </p>
      </section>

      {/* Goal Input */}
      <section className="space-y-2 rounded-lg border border-cs-border bg-cs-surface p-3">
        <label
          htmlFor="agent-goal-input"
          className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-cs-muted"
        >
          <Bot className="h-3.5 w-3.5 text-sky-400" />
          Multi-Step Task Goal
        </label>
        <textarea
          id="agent-goal-input"
          rows={3}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="Example: Inspect src/utils, add input validation tests, and propose any needed fixes..."
          className="w-full resize-none rounded border border-cs-border bg-cs-input px-2 py-1.5 text-[12px]"
        />
        <div className="flex items-center gap-2">
          {isRunning ? (
            <button
              type="button"
              onClick={() => postToExtension({ type: 'agent/stop' })}
              className="inline-flex items-center gap-1.5 rounded bg-rose-600 px-3 py-1.5 text-[12px] font-medium text-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop Agent
            </button>
          ) : (
            <button
              type="button"
              disabled={!goal.trim()}
              onClick={handleStart}
              className="inline-flex items-center gap-1.5 rounded bg-cs-accent px-3 py-1.5 text-[12px] font-medium text-cs-accentText disabled:opacity-45"
            >
              <Play className="h-3.5 w-3.5" />
              Plan & Start Task
            </button>
          )}
        </div>
      </section>

      {/* Active Session */}
      {session && (
        <section className="space-y-2.5 rounded-lg border border-cs-border bg-cs-surface p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Status: {session.status}</span>
            </div>
            <span className="text-[11px] text-cs-muted">
              {session.steps.length} steps
            </span>
          </div>
          {session.planSummary && (
            <p className="text-[12px] text-cs-muted">{session.planSummary}</p>
          )}
          {session.error && (
            <div className="flex items-start gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 p-2 text-[12px] text-cs-danger">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{session.error}</span>
            </div>
          )}

          <div className="space-y-2">
            {session.steps.map((step) => (
              <div
                key={step.id}
                className="space-y-1.5 rounded border border-cs-border bg-cs-surfaceAlt/50 p-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="font-semibold">
                    {step.index + 1}. {step.title}
                  </span>
                  <span className="rounded border border-cs-border px-1.5 py-0.5 font-mono text-[10px] uppercase">
                    {step.status}
                  </span>
                </div>
                <p className="text-[11.5px] text-cs-muted">
                  {step.description}
                </p>
                {step.targetPath && (
                  <div className="font-mono text-[11px] text-sky-400">
                    Target: {step.targetPath}
                  </div>
                )}
                {step.command && (
                  <div className="flex items-center gap-1.5 rounded bg-[#0b1018] px-2 py-1 font-mono text-[11px] text-amber-300">
                    <Terminal className="h-3 w-3 shrink-0" />
                    <span>{step.command}</span>
                  </div>
                )}
                {step.diffText && (
                  <pre className="max-h-40 overflow-auto rounded bg-[#0b1018] p-2 font-mono text-[11px] text-slate-200">
                    {step.diffText}
                  </pre>
                )}
                {step.output && (
                  <pre className="max-h-32 overflow-auto rounded bg-cs-input p-2 font-mono text-[10.5px] text-cs-muted">
                    {step.output}
                  </pre>
                )}
                {step.error && (
                  <div className="text-[11px] text-cs-danger">{step.error}</div>
                )}
                {step.status === 'awaiting_approval' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        postToExtension({
                          type: 'agent/approveStep',
                          stepId: step.id,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-emerald-500"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve & Execute
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        postToExtension({
                          type: 'agent/rejectStep',
                          stepId: step.id,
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
            ))}
          </div>
        </section>
      )}

      {/* Action History */}
      <section className="space-y-2 rounded-lg border border-cs-border bg-cs-surface p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-cs-muted">
            Agent Action History ({history.length})
          </h3>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => postToExtension({ type: 'agent/clearHistory' })}
              className="inline-flex items-center gap-1 text-[11px] text-cs-muted hover:text-cs-danger"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="text-[11.5px] text-cs-muted">
            No agent actions recorded yet.
          </p>
        ) : (
          <ul className="max-h-48 space-y-1.5 overflow-y-auto text-[11px]">
            {history.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between rounded bg-cs-surfaceAlt px-2 py-1"
              >
                <span className="truncate">
                  [{item.kind}] {item.title}
                  {item.targetPath ? ` (${item.targetPath})` : ''}
                </span>
                <span className="ml-2 shrink-0 font-mono text-[10px] text-cs-muted">
                  {item.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
