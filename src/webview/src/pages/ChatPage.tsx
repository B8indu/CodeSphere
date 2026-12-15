import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Eye,
  FileCode2,
  FolderSearch,
  GitBranch,
  Loader2,
  Plus,
  Send,
  Square,
  TextSelect,
} from 'lucide-react';
import type {
  ContextAttachment,
  ConversationThread,
  EditorSelectionSnapshot,
  ModelRoutingConfig,
  ProviderProfile,
} from '@shared/types/index';
import { postToExtension } from '../services/vscodeApi';
import { MarkdownRenderer } from '../components/MarkdownRenderer';

interface ChatPageProps {
  thread: ConversationThread;
  providers: ProviderProfile[];
  routing: ModelRoutingConfig;
  editorSnapshot: EditorSelectionSnapshot;
  streamingMessageId: string | null;
  chatError: string | null;
  contextPreview: { attachments: ContextAttachment[]; totalChars: number } | null;
  onOpenProviders: () => void;
}

export const ChatPage: React.FC<ChatPageProps> = ({
  thread,
  providers,
  routing,
  editorSnapshot,
  streamingMessageId,
  chatError,
  contextPreview,
  onOpenProviders,
}) => {
  const [prompt, setPrompt] = useState('');
  const [attachCurrentFile, setAttachCurrentFile] = useState(true);
  const [attachSelection, setAttachSelection] = useState(true);
  const [attachWorkspaceContext, setAttachWorkspaceContext] = useState(false);
  const [attachGitDiff, setAttachGitDiff] = useState(false);
  const [workspaceQuery, setWorkspaceQuery] = useState('');
  const [showContextPreview, setShowContextPreview] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const isStreaming = streamingMessageId !== null;
  const activeProvider = providers.find((p) => p.id === routing.chatProviderId);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread.messages.length, streamingMessageId]);

  const handleSend = () => {
    const trimmed = prompt.trim();
    if (!trimmed || isStreaming) return;
    postToExtension({
      type: 'chat/send',
      threadId: thread.id,
      prompt: trimmed,
      attachCurrentFile,
      attachSelection,
      attachWorkspaceContext,
      attachGitDiff,
      workspaceQuery: workspaceQuery.trim() || undefined,
    });
    setPrompt('');
  };

  const handlePreviewContext = () => {
    const next = !showContextPreview;
    setShowContextPreview(next);
    if (next) {
      postToExtension({
        type: 'context/preview',
        attachCurrentFile,
        attachSelection,
        attachWorkspaceContext,
        attachGitDiff,
      });
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Top toolbar: Model selector & New Chat */}
      <div className="flex items-center justify-between gap-2 border-b border-cs-border bg-cs-surfaceAlt/50 px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <label htmlFor="chat-provider-select" className="sr-only">
            Chat provider
          </label>
          <select
            id="chat-provider-select"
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
            className="max-w-[170px] truncate rounded border border-cs-border bg-cs-input px-2 py-1 text-[11.5px] text-cs-text"
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.defaultModel})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onOpenProviders}
            className="rounded border border-cs-border px-1.5 py-1 text-[11px] text-cs-muted hover:bg-cs-surfaceAlt hover:text-cs-text"
            title="Configure providers and API keys"
          >
            Configure
          </button>
        </div>

        <button
          type="button"
          onClick={() => postToExtension({ type: 'chat/newThread' })}
          className="inline-flex items-center gap-1 rounded border border-cs-border bg-cs-surface px-2 py-1 text-[11.5px] font-medium hover:bg-cs-surfaceAlt"
          title="Start new conversation"
        >
          <Plus className="h-3.5 w-3.5" />
          New Chat
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {thread.messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="max-w-xs space-y-2 rounded-lg border border-cs-border bg-cs-surface p-4">
              <p className="text-sm font-semibold">CodeSphere AI Chat</p>
              <p className="text-[12px] text-cs-muted">
                Ask about your codebase, debug compiler errors, generate
                functions, or explain algorithms using{' '}
                <span className="font-medium text-cs-text">
                  {activeProvider?.name ?? 'your configured provider'}
                </span>
                .
              </p>
              <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                {[
                  'Explain the active file architecture',
                  'Find potential bugs in my selection',
                  'Write unit tests for this module',
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setPrompt(suggestion)}
                    className="rounded-full border border-cs-border bg-cs-surfaceAlt px-2.5 py-1 text-[11px] text-cs-text hover:border-sky-500/60"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          thread.messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg border p-3 ${
                msg.role === 'user'
                  ? 'border-sky-500/30 bg-sky-500/10'
                  : 'border-cs-border bg-cs-surface'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-cs-muted">
                <span className="font-semibold uppercase tracking-wide text-cs-text">
                  {msg.role === 'user'
                    ? 'You'
                    : `CodeSphere AI${msg.model ? ` · ${msg.model}` : ''}`}
                </span>
                <span>
                  {new Date(msg.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              {msg.attachments && msg.attachments.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1">
                  {msg.attachments.map((att) => (
                    <span
                      key={att.id}
                      className="rounded border border-cs-border bg-cs-surfaceAlt px-1.5 py-0.5 font-mono text-[10.5px] text-cs-muted"
                    >
                      {att.label}
                    </span>
                  ))}
                </div>
              )}

              {msg.role === 'user' ? (
                <div className="whitespace-pre-wrap break-words text-[13px]">
                  {msg.content}
                </div>
              ) : (
                <>
                  {msg.content ? (
                    <MarkdownRenderer content={msg.content} />
                  ) : (
                    isStreaming &&
                    msg.id === streamingMessageId && (
                      <div className="flex items-center gap-1.5 text-[12px] text-cs-muted">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generating response...
                      </div>
                    )
                  )}
                  {msg.error && (
                    <div className="mt-2 flex items-start gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 p-2 text-[12px] text-cs-danger">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{msg.error}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {chatError && (
        <div className="mx-3 mb-2 flex items-start gap-2 rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[12px] text-cs-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{chatError}</span>
        </div>
      )}

      {/* Context Preview Drawer */}
      {showContextPreview && contextPreview && (
        <div className="mx-3 mb-2 max-h-40 overflow-y-auto rounded border border-cs-border bg-cs-surface p-2 text-[11.5px]">
          <div className="mb-1 flex items-center justify-between font-medium">
            <span>
              Shared Context ({contextPreview.attachments.length} items,{' '}
              {contextPreview.totalChars.toLocaleString()} chars)
            </span>
            <button
              type="button"
              onClick={() => setShowContextPreview(false)}
              className="text-cs-muted hover:text-cs-text"
            >
              Close
            </button>
          </div>
          {contextPreview.attachments.length === 0 ? (
            <p className="text-cs-muted">
              No active file, selection, or workspace context matched.
            </p>
          ) : (
            <ul className="space-y-1">
              {contextPreview.attachments.map((att) => (
                <li
                  key={att.id}
                  className="flex items-center justify-between rounded bg-cs-surfaceAlt px-2 py-1 font-mono text-[11px]"
                >
                  <span className="truncate">{att.label}</span>
                  <span className="ml-2 shrink-0 text-cs-muted">
                    {att.charCount} chars{att.truncated ? ' (truncated)' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-cs-border bg-cs-surface p-3">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAttachCurrentFile((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
              attachCurrentFile
                ? 'border-sky-500/60 bg-sky-500/15 text-cs-text'
                : 'border-cs-border text-cs-muted'
            }`}
            title={editorSnapshot.fileName ?? 'Attach current file'}
          >
            <FileCode2 className="h-3 w-3" />
            {editorSnapshot.fileName
              ? `File: ${editorSnapshot.fileName}`
              : 'Current File'}
          </button>

          <button
            type="button"
            onClick={() => setAttachSelection((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
              attachSelection
                ? 'border-sky-500/60 bg-sky-500/15 text-cs-text'
                : 'border-cs-border text-cs-muted'
            }`}
            title="Attach selected lines"
          >
            <TextSelect className="h-3 w-3" />
            Selection
            {editorSnapshot.hasSelection && editorSnapshot.selectionRange
              ? ` (${editorSnapshot.selectionRange})`
              : ''}
          </button>

          <button
            type="button"
            onClick={() => setAttachWorkspaceContext((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
              attachWorkspaceContext
                ? 'border-sky-500/60 bg-sky-500/15 text-cs-text'
                : 'border-cs-border text-cs-muted'
            }`}
          >
            <FolderSearch className="h-3 w-3" />
            Workspace
          </button>

          <button
            type="button"
            onClick={() => setAttachGitDiff((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
              attachGitDiff
                ? 'border-sky-500/60 bg-sky-500/15 text-cs-text'
                : 'border-cs-border text-cs-muted'
            }`}
          >
            <GitBranch className="h-3 w-3" />
            Git Diff
          </button>

          <button
            type="button"
            onClick={handlePreviewContext}
            className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-cs-muted hover:bg-cs-surfaceAlt hover:text-cs-text"
            title="Inspect exact context before sending"
          >
            <Eye className="h-3 w-3" />
            Inspect
          </button>
        </div>

        {attachWorkspaceContext && (
          <input
            type="text"
            value={workspaceQuery}
            onChange={(e) => setWorkspaceQuery(e.target.value)}
            placeholder="Optional file/symbol filter (e.g. auth, router, storage)..."
            className="mb-2 w-full rounded border border-cs-border bg-cs-input px-2.5 py-1 text-[12px] text-cs-text placeholder:text-cs-muted"
          />
        )}

        <div className="flex flex-col gap-2">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Ask CodeSphere AI anything about your code... (Enter to send, Shift+Enter for newline)"
            className="w-full resize-none rounded-md border border-cs-border bg-cs-input px-2.5 py-2 text-[12.5px] text-cs-text placeholder:text-cs-muted focus:border-sky-500 focus:outline-none"
          />
          <div className="flex items-center justify-between text-[11px] text-cs-muted">
            <span className="truncate">
              Provider: {activeProvider?.name ?? 'None'} · {routing.chatModel}
            </span>
            <div className="flex items-center gap-2">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={() =>
                    postToExtension({ type: 'chat/stop', threadId: thread.id })
                  }
                  className="inline-flex items-center gap-1 rounded bg-rose-600 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-rose-500"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!prompt.trim()}
                  className="inline-flex items-center gap-1 rounded bg-cs-accent px-3 py-1.5 text-[12px] font-medium text-cs-accentText disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
