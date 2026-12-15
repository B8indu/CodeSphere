import { describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { ChatService } from '../../src/extension/chat/ChatService.js';
import { ContextService } from '../../src/extension/context/ContextService.js';
import { createEmptyThread } from '../../src/extension/storage/StorageService.js';

describe('Phase 6 Integration — ChatService & ContextService', () => {
  it('collects non-secret editor context and streams chat messages end-to-end', async () => {
    const thread = createEmptyThread('Test Chat');
    const savedThreads = [thread];

    const storage = {
      getSettings: () => ({
        inlineCompletionEnabled: true,
        inlineCompletionDebounceMs: 350,
        contextMaxFiles: 5,
        contextMaxCharsPerFile: 5000,
        telemetryEnabled: false,
        themePreference: 'auto' as const,
      }),
      getThreads: () => savedThreads,
      getActiveThread: () => thread,
      saveThread: vi.fn(async (t) => {
        savedThreads[0] = t;
        return [...savedThreads];
      }),
      setActiveThreadId: vi.fn(async () => {}),
    };

    (vscode.window as { activeTextEditor: unknown }).activeTextEditor = {
      document: {
        uri: vscode.Uri.file('/workspace/src/app.ts'),
        languageId: 'typescript',
        getText: (range?: unknown) =>
          range ? 'const a = 1;' : 'const a = 1;\nexport default a;\n',
      },
      selection: {
        isEmpty: false,
        start: { line: 0, character: 0 },
        end: { line: 0, character: 12 },
      },
    };

    const posted: Array<{ type: string; [k: string]: unknown }> = [];
    const sidebar = {
      postMessage: vi.fn((msg) => posted.push(msg)),
    };

    const registry = {
      resolveChatProvider: async () => ({
        profile: { id: 'ollama-local', name: 'Ollama (Local)' },
        model: 'qwen2.5-coder:7b',
        provider: {
          streamChat: async (
            _opts: unknown,
            onDelta: (d: string) => void
          ) => {
            onDelta('This exports ');
            onDelta('`a = 1`.');
            return 'This exports `a = 1`.';
          },
        },
      }),
    };

    const contextService = new ContextService(storage as never);
    const chatService = new ChatService(
      storage as never,
      registry as never,
      contextService,
      sidebar as never
    );

    await chatService.sendMessage({
      type: 'chat/send',
      threadId: thread.id,
      prompt: 'What does this file export?',
      attachCurrentFile: true,
      attachSelection: true,
      attachWorkspaceContext: false,
      attachGitDiff: false,
    });

    const types = posted.map((m) => m.type);
    expect(types).toContain('chat/streamStart');
    expect(types).toContain('chat/streamDelta');
    expect(types).toContain('chat/streamEnd');

    const latestThread = savedThreads[0];
    expect(latestThread.messages).toHaveLength(2);
    expect(latestThread.messages[1].content).toBe('This exports `a = 1`.');
  });

  it('excludes .env files even when active in editor', async () => {
    const storage = {
      getSettings: () => ({
        inlineCompletionEnabled: true,
        inlineCompletionDebounceMs: 350,
        contextMaxFiles: 5,
        contextMaxCharsPerFile: 5000,
        telemetryEnabled: false,
        themePreference: 'auto' as const,
      }),
    };

    (vscode.window as { activeTextEditor: unknown }).activeTextEditor = {
      document: {
        uri: vscode.Uri.file('/workspace/.env'),
        languageId: 'dotenv',
        getText: () => 'SECRET_TOKEN=supersecret',
      },
      selection: { isEmpty: true },
    };

    const contextService = new ContextService(storage as never);
    const { attachments } = await contextService.collect({
      attachCurrentFile: true,
      attachSelection: false,
      attachWorkspaceContext: false,
      attachGitDiff: false,
    });

    expect(attachments).toHaveLength(0);
  });
});
