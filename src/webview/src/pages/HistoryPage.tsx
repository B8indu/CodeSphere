import React from 'react';
import { MessageSquare, Plus, Trash2 } from 'lucide-react';
import type { ConversationThread } from '@shared/types/index';
import { postToExtension } from '../services/vscodeApi';

interface HistoryPageProps {
  threads: ConversationThread[];
  activeThreadId: string;
  onSelectThread: (threadId: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  threads,
  activeThreadId,
  onSelectThread,
}) => {
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-cs-muted">
          Conversation History ({threads.length})
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => postToExtension({ type: 'chat/newThread' })}
            className="inline-flex items-center gap-1 rounded border border-cs-border bg-cs-surface px-2 py-1 text-[11.5px] hover:bg-cs-surfaceAlt"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
          <button
            type="button"
            onClick={() => postToExtension({ type: 'chat/clearHistory' })}
            className="inline-flex items-center gap-1 rounded border border-rose-500/40 px-2 py-1 text-[11.5px] text-cs-danger hover:bg-rose-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {threads.map((t) => {
          const isActive = t.id === activeThreadId;
          const preview =
            t.messages.find((m) => m.role === 'user')?.content ??
            'Empty conversation';
          return (
            <div
              key={t.id}
              className={`flex items-start justify-between gap-2 rounded-lg border p-2.5 ${
                isActive
                  ? 'border-sky-500/60 bg-sky-500/10'
                  : 'border-cs-border bg-cs-surface hover:bg-cs-surfaceAlt'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectThread(t.id)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center gap-1.5 font-medium">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span className="truncate">{t.title}</span>
                </div>
                <p className="mt-0.5 truncate text-[11.5px] text-cs-muted">
                  {preview}
                </p>
                <p className="mt-1 text-[10.5px] text-cs-muted">
                  {t.messages.length} messages ·{' '}
                  {new Date(t.updatedAt).toLocaleString()}
                </p>
              </button>
              <button
                type="button"
                onClick={() =>
                  postToExtension({ type: 'chat/deleteThread', threadId: t.id })
                }
                title="Delete conversation"
                className="rounded p-1 text-cs-muted hover:bg-rose-500/15 hover:text-cs-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
