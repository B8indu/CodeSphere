import type { WebviewToExtensionMessage } from '../../shared/protocols/messages.js';
import type { ChatMessage, ConversationThread } from '../../shared/types/index.js';
import type { ContextService } from '../context/ContextService.js';
import type { ProviderRegistry } from '../providers/ProviderRegistry.js';
import type { AIMessage } from '../providers/types.js';
import type { SidebarProvider } from '../SidebarProvider.js';
import type { StorageService } from '../storage/StorageService.js';
import { logger } from '../utils/logger.js';

export class ChatService {
  private readonly activeStreams = new Map<string, AbortController>();

  constructor(
    private readonly storage: StorageService,
    private readonly registry: ProviderRegistry,
    private readonly contextService: ContextService,
    private readonly sidebar: SidebarProvider
  ) {}

  stop(threadId: string): void {
    const controller = this.activeStreams.get(threadId);
    if (controller) {
      controller.abort();
      this.activeStreams.delete(threadId);
    }
  }

  async sendMessage(
    msg: Extract<WebviewToExtensionMessage, { type: 'chat/send' }>
  ): Promise<void> {
    this.stop(msg.threadId);
    const abortController = new AbortController();
    this.activeStreams.set(msg.threadId, abortController);

    const threads = this.storage.getThreads();
    const existingThread =
      threads.find((t) => t.id === msg.threadId) ?? this.storage.getActiveThread();

    const { attachments } = await this.contextService.collect({
      attachCurrentFile: msg.attachCurrentFile,
      attachSelection: msg.attachSelection,
      attachWorkspaceContext: msg.attachWorkspaceContext,
      attachGitDiff: msg.attachGitDiff,
      workspaceQuery: msg.workspaceQuery ?? msg.prompt,
    });

    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      content: msg.prompt,
      timestamp: Date.now(),
      attachments: attachments.map((a) => ({
        ...a,
        content: '', // Keep persisted thread lightweight
      })),
    };

    const nextTitle =
      existingThread.messages.length === 0
        ? msg.prompt.slice(0, 48) + (msg.prompt.length > 48 ? '...' : '')
        : existingThread.title;

    let thread: ConversationThread = {
      ...existingThread,
      title: nextTitle,
      updatedAt: Date.now(),
      messages: [...existingThread.messages, userMessage],
    };

    const savedThreads = await this.storage.saveThread(thread);
    await this.storage.setActiveThreadId(thread.id);
    this.sidebar.postMessage({
      type: 'chat/threadUpdated',
      thread,
      threads: savedThreads,
    });

    let assistantMsg: ChatMessage = {
      id: `msg-${Date.now()}-a`,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };

    try {
      const { provider, profile, model } =
        await this.registry.resolveChatProvider();
      assistantMsg = {
        ...assistantMsg,
        providerName: profile.name,
        model,
      };

      this.sidebar.postMessage({
        type: 'chat/streamStart',
        threadId: thread.id,
        message: assistantMsg,
      });

      const contextText =
        this.contextService.formatAttachmentsForPrompt(attachments);
      const historyMessages: AIMessage[] = thread.messages
        .slice(-12, -1)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const userPromptWithContext = contextText
        ? `${msg.prompt}\n\n[Workspace Context]\n${contextText}`
        : msg.prompt;

      const aiMessages: AIMessage[] = [
        {
          role: 'system',
          content:
            'You are CodeSphere AI, a concise and accurate senior software engineering assistant inside VS Code. Always cite exact file paths/symbols you observe and never fabricate APIs or file contents.',
        },
        ...historyMessages,
        { role: 'user', content: userPromptWithContext },
      ];

      const fullText = await provider.streamChat(
        {
          model,
          messages: aiMessages,
          signal: abortController.signal,
        },
        (delta) => {
          assistantMsg.content += delta;
          this.sidebar.postMessage({
            type: 'chat/streamDelta',
            threadId: thread.id,
            messageId: assistantMsg.id,
            delta,
          });
        }
      );

      assistantMsg = {
        ...assistantMsg,
        content: fullText || assistantMsg.content,
        timestamp: Date.now(),
      };

      thread = {
        ...thread,
        updatedAt: Date.now(),
        messages: [...thread.messages, assistantMsg],
      };
      const updatedThreads = await this.storage.saveThread(thread);
      this.sidebar.postMessage({
        type: 'chat/streamEnd',
        threadId: thread.id,
        message: assistantMsg,
      });
      this.sidebar.postMessage({
        type: 'chat/threadUpdated',
        thread,
        threads: updatedThreads,
      });
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Failed to stream AI response.';
      logger.error('Chat stream failed', err);
      const isAborted =
        abortController.signal.aborted ||
        /cancelled|aborted/i.test(errorMsg);

      if (isAborted && assistantMsg.content.length > 0) {
        assistantMsg = {
          ...assistantMsg,
          content: `${assistantMsg.content}\n\n_[Generation stopped]_`,
        };
        thread = {
          ...thread,
          updatedAt: Date.now(),
          messages: [...thread.messages, assistantMsg],
        };
        const updatedThreads = await this.storage.saveThread(thread);
        this.sidebar.postMessage({
          type: 'chat/streamEnd',
          threadId: thread.id,
          message: assistantMsg,
        });
        this.sidebar.postMessage({
          type: 'chat/threadUpdated',
          thread,
          threads: updatedThreads,
        });
      } else {
        assistantMsg = {
          ...assistantMsg,
          error: errorMsg,
        };
        thread = {
          ...thread,
          updatedAt: Date.now(),
          messages: [...thread.messages, assistantMsg],
        };
        const updatedThreads = await this.storage.saveThread(thread);
        this.sidebar.postMessage({
          type: 'chat/streamError',
          threadId: thread.id,
          messageId: assistantMsg.id,
          error: errorMsg,
        });
        this.sidebar.postMessage({
          type: 'chat/threadUpdated',
          thread,
          threads: updatedThreads,
        });
      }
    } finally {
      this.activeStreams.delete(msg.threadId);
    }
  }
}
