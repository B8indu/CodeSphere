import React from 'react';
import {
  AlertCircle,
  FileSearch,
  GitCompare,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import type {
  EditorSelectionSnapshot,
  ReviewReport,
  ReviewSeverity,
} from '@shared/types/index';
import { postToExtension } from '../services/vscodeApi';
import { MarkdownRenderer } from '../components/MarkdownRenderer';

interface CodeReviewPageProps {
  editorSnapshot: EditorSelectionSnapshot;
  latestReview: ReviewReport | null;
  loading: boolean;
  error: string | null;
}

const SEVERITY_BADGE: Record<ReviewSeverity, string> = {
  Critical: 'border-rose-500/50 bg-rose-500/20 text-rose-300',
  High: 'border-orange-500/50 bg-orange-500/20 text-orange-300',
  Medium: 'border-amber-500/50 bg-amber-500/20 text-amber-300',
  Low: 'border-sky-500/50 bg-sky-500/20 text-sky-300',
};

export const CodeReviewPage: React.FC<CodeReviewPageProps> = ({
  editorSnapshot,
  latestReview,
  loading,
  error,
}) => {
  return (
    <div className="space-y-4 p-3">
      <section className="space-y-2 rounded-lg border border-cs-border bg-cs-surface p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-cs-muted">
          <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
          Evidence-Based Code Review
        </div>
        <p className="text-[12px] text-cs-muted">
          Analyze code for bugs, security risks, performance issues, and code
          quality problems. Every finding includes explicit file/line evidence.
        </p>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={!editorSnapshot.hasEditor || loading}
            onClick={() => postToExtension({ type: 'review/runFile' })}
            className="inline-flex items-center justify-center gap-1.5 rounded bg-cs-accent px-2.5 py-1.5 text-[12px] font-medium text-cs-accentText disabled:opacity-45"
          >
            <FileSearch className="h-3.5 w-3.5" />
            Review Current File
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => postToExtension({ type: 'review/runGitDiff' })}
            className="inline-flex items-center justify-center gap-1.5 rounded border border-cs-border bg-cs-surfaceAlt px-2.5 py-1.5 text-[12px] font-medium hover:border-sky-500/60 disabled:opacity-45"
          >
            <GitCompare className="h-3.5 w-3.5" />
            Review Git Changes
          </button>
        </div>
      </section>

      {loading && (
        <div className="flex items-center gap-2 rounded-lg border border-cs-border bg-cs-surface p-3 text-[12px] text-cs-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Reviewing code and validating evidence...
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-[12px] text-cs-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {latestReview && (
        <div className="space-y-3">
          <div className="rounded-lg border border-cs-border bg-cs-surface p-3">
            <div className="flex items-center justify-between text-[11.5px] text-cs-muted">
              <span className="font-semibold text-cs-text">
                {latestReview.targetLabel}
              </span>
              <span>
                {new Date(latestReview.createdAt).toLocaleTimeString()}
              </span>
            </div>
            <p className="mt-1.5 text-[12.5px]">{latestReview.summary}</p>
          </div>

          {latestReview.findings.length > 0 ? (
            <div className="space-y-2.5">
              {latestReview.findings.map((f) => (
                <div
                  key={f.id}
                  className="space-y-1.5 rounded-lg border border-cs-border bg-cs-surface p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10.5px] font-semibold uppercase ${SEVERITY_BADGE[f.severity]}`}
                    >
                      {f.severity}
                    </span>
                    <span className="font-mono text-[11px] text-cs-muted">
                      {f.filePath}
                      {f.lineRange ? `:${f.lineRange}` : ''}
                    </span>
                  </div>
                  <h3 className="text-[13px] font-semibold">{f.title}</h3>
                  <div className="rounded border border-cs-border bg-cs-surfaceAlt px-2 py-1 font-mono text-[11px]">
                    Evidence: {f.evidence}
                  </div>
                  <p className="text-[12px]">{f.explanation}</p>
                  <div className="text-[12px] text-emerald-400">
                    Suggestion: {f.suggestion}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            latestReview.rawMarkdown && (
              <div className="rounded-lg border border-cs-border bg-cs-surface p-3">
                <MarkdownRenderer content={latestReview.rawMarkdown} />
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};
