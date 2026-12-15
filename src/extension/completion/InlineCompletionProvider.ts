import * as vscode from 'vscode';
import type { ProviderRegistry } from '../providers/ProviderRegistry.js';
import type { StorageService } from '../storage/StorageService.js';
import { logger } from '../utils/logger.js';
import { isExcludedRelativePath } from '../utils/pathSafety.js';

export class CodeSphereInlineCompletionProvider
  implements vscode.InlineCompletionItemProvider
{
  private pendingTimer: ReturnType<typeof setTimeout> | undefined;
  private activeAbort: AbortController | undefined;
  private lastCacheKey = '';
  private lastCachedResult = '';

  constructor(
    private readonly storage: StorageService,
    private readonly registry: ProviderRegistry
  ) {}

  async provideInlineCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    _context: vscode.InlineCompletionContext,
    token: vscode.CancellationToken
  ): Promise<vscode.InlineCompletionItem[] | undefined> {
    const settings = this.storage.getSettings();
    if (!settings.inlineCompletionEnabled) {
      return undefined;
    }

    const relPath = vscode.workspace.asRelativePath(document.uri);
    if (isExcludedRelativePath(relPath)) {
      return undefined;
    }

    const lineText = document.lineAt(position.line).text;
    const linePrefix = lineText.slice(0, position.character);
    if (linePrefix.trim().length < 2 && position.line === 0) {
      return undefined;
    }

    const startLine = Math.max(0, position.line - 60);
    const endLine = Math.min(document.lineCount - 1, position.line + 25);
    const prefix = document.getText(
      new vscode.Range(startLine, 0, position.line, position.character)
    );
    const suffix = document.getText(
      new vscode.Range(
        position.line,
        position.character,
        endLine,
        document.lineAt(endLine).text.length
      )
    );

    const cacheKey = `${relPath}:${position.line}:${position.character}:${prefix.slice(-180)}`;
    if (cacheKey === this.lastCacheKey && this.lastCachedResult) {
      return [
        new vscode.InlineCompletionItem(
          this.lastCachedResult,
          new vscode.Range(position, position)
        ),
      ];
    }

    // Cancel any previously queued/running completion request
    this.cancelInFlight();

    const completed = await new Promise<string | undefined>((resolve) => {
      const abortController = new AbortController();
      this.activeAbort = abortController;

      const cancelSub = token.onCancellationRequested(() => {
        this.cancelInFlight();
        resolve(undefined);
      });

      this.pendingTimer = setTimeout(async () => {
        this.pendingTimer = undefined;
        if (token.isCancellationRequested || abortController.signal.aborted) {
          cancelSub.dispose();
          resolve(undefined);
          return;
        }

        try {
          const { provider, model } =
            await this.registry.resolveCompletionProvider();
          const suggestion = await provider.completeCode({
            model,
            prefix,
            suffix,
            language: document.languageId,
            filePath: relPath,
            maxTokens: 96,
            signal: abortController.signal,
          });
          cancelSub.dispose();
          resolve(suggestion);
        } catch (err) {
          cancelSub.dispose();
          if (!abortController.signal.aborted) {
            logger.warn(
              `Inline completion skipped: ${err instanceof Error ? err.message : String(err)}`
            );
          }
          resolve(undefined);
        }
      }, settings.inlineCompletionDebounceMs);
    });

    if (!completed || completed.trim().length === 0 || token.isCancellationRequested) {
      return undefined;
    }

    const cleaned = completed.replace(/\r\n/g, '\n');
    this.lastCacheKey = cacheKey;
    this.lastCachedResult = cleaned;

    return [
      new vscode.InlineCompletionItem(
        cleaned,
        new vscode.Range(position, position)
      ),
    ];
  }

  cancelInFlight(): void {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = undefined;
    }
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = undefined;
    }
  }
}
