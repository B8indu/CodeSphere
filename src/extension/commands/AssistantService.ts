import * as vscode from 'vscode';
import type { ExplainMode } from '../../shared/types/index.js';
import type { ContextService } from '../context/ContextService.js';
import { stripMarkdownCodeFences } from '../providers/httpUtils.js';
import type { ProviderRegistry } from '../providers/ProviderRegistry.js';
import type { SidebarProvider } from '../SidebarProvider.js';

const EXPLAIN_PROMPTS: Record<ExplainMode, { title: string; prompt: string }> = {
  simple: {
    title: 'Code Explanation',
    prompt:
      'Explain what this code does in clear, simple language suitable for a developer reading it for the first time.',
  },
  'line-by-line': {
    title: 'Line-by-Line Explanation',
    prompt:
      'Walk through this code line by line (or logical block by logical block), explaining each step clearly.',
  },
  algorithm: {
    title: 'Algorithm Identification',
    prompt:
      'Identify the algorithm, data structures, or design pattern used in this code and explain how it works.',
  },
  complexity: {
    title: 'Time & Space Complexity',
    prompt:
      'Analyze the time complexity and space complexity (Big-O) of this code, citing the loops, recursion, or allocations responsible.',
  },
  symbols: {
    title: 'Functions & Variables Breakdown',
    prompt:
      'List and explain the purpose, inputs, outputs, and side effects of every function, class, and key variable in this code.',
  },
  issues: {
    title: 'Potential Issues & Edge Cases',
    prompt:
      'Identify potential bugs, edge cases, error-handling gaps, or maintainability issues in this code, citing the exact lines as evidence.',
  },
};

export function extractPrimaryCodeBlock(markdown: string): string | undefined {
  const match = /```[a-zA-Z0-9_-]*\n([\s\S]*?)```/.exec(markdown);
  if (match && match[1].trim().length > 0) {
    return match[1].trimEnd();
  }
  return undefined;
}

export class AssistantService {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly contextService: ContextService,
    private readonly sidebar: SidebarProvider
  ) {}

  async explainSelection(mode: ExplainMode): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.selection.isEmpty) {
      this.sidebar.postMessage({
        type: 'assistant/error',
        error: 'Select a block of code in the editor first.',
      });
      return;
    }

    const spec = EXPLAIN_PROMPTS[mode];
    const selectedCode = editor.document.getText(editor.selection);
    const relPath = vscode.workspace.asRelativePath(editor.document.uri);
    const language = editor.document.languageId;

    this.sidebar.postMessage({
      type: 'assistant/loading',
      loading: true,
      label: `Running: ${spec.title}...`,
    });

    try {
      const { provider, model } = await this.registry.resolveChatProvider();
      const response = await provider.chat({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are CodeSphere AI. Provide accurate, structured technical explanations grounded strictly in the provided code.',
          },
          {
            role: 'user',
            content: `${spec.prompt}\n\nFile: ${relPath} (${language})\n\`\`\`${language}\n${selectedCode}\n\`\`\``,
          },
        ],
      });

      this.sidebar.postMessage({
        type: 'assistant/result',
        kind: 'explain',
        title: spec.title,
        content: response,
      });
    } catch (err) {
      this.sidebar.postMessage({
        type: 'assistant/error',
        error:
          err instanceof Error ? err.message : 'Failed to explain selection.',
      });
    }
  }

  async generateCode(prompt: string, targetLanguage?: string): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    const language = targetLanguage || editor?.document.languageId || 'typescript';

    this.sidebar.postMessage({
      type: 'assistant/loading',
      loading: true,
      label: `Generating ${language} code...`,
    });

    try {
      const { attachments } = await this.contextService.collect({
        attachCurrentFile: Boolean(editor),
        attachSelection: Boolean(editor && !editor.selection.isEmpty),
        attachWorkspaceContext: false,
        attachGitDiff: false,
      });
      const contextBlock =
        this.contextService.formatAttachmentsForPrompt(attachments);

      const { provider, model } = await this.registry.resolveChatProvider();
      const response = await provider.chat({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are CodeSphere AI. Generate clean, production-ready, well-typed code matching the user request. Include one primary fenced code block followed by a brief usage note.',
          },
          {
            role: 'user',
            content: [
              `Target language: ${language}`,
              `Request: ${prompt}`,
              contextBlock ? `\nCurrent Editor Context:\n${contextBlock}` : '',
            ]
              .filter(Boolean)
              .join('\n\n'),
          },
        ],
      });

      const codeBlock =
        extractPrimaryCodeBlock(response) ?? stripMarkdownCodeFences(response);

      this.sidebar.postMessage({
        type: 'assistant/result',
        kind: 'generate',
        title: `Generated ${language} Code`,
        content: response,
        codeBlock,
      });
    } catch (err) {
      this.sidebar.postMessage({
        type: 'assistant/error',
        error: err instanceof Error ? err.message : 'Code generation failed.',
      });
    }
  }

  async insertCodeAtCursor(code: string): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showWarningMessage(
        'Open a text editor to insert generated code.'
      );
      return;
    }

    await editor.edit((editBuilder) => {
      if (editor.selection.isEmpty) {
        editBuilder.insert(editor.selection.active, code);
      } else {
        editBuilder.replace(editor.selection, code);
      }
    });
  }
}
