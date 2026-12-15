import { createTwoFilesPatch } from 'diff';
import * as vscode from 'vscode';
import type {
  DebugFixProposal,
  DiagnosticSummary,
} from '../../shared/types/index.js';
import { extractPrimaryCodeBlock } from '../commands/AssistantService.js';
import type { ProviderRegistry } from '../providers/ProviderRegistry.js';
import type { SidebarProvider } from '../SidebarProvider.js';

export class DebuggingService {
  private readonly proposals = new Map<
    string,
    { proposal: DebugFixProposal; targetUri?: vscode.Uri }
  >();

  constructor(
    private readonly registry: ProviderRegistry,
    private readonly sidebar: SidebarProvider
  ) {}

  collectActiveDiagnostics(
    doc: vscode.TextDocument
  ): DiagnosticSummary[] {
    const raw = vscode.languages.getDiagnostics(doc.uri);
    const relPath = vscode.workspace.asRelativePath(doc.uri);

    return raw.map((d) => ({
      filePath: relPath,
      line: d.range.start.line + 1,
      column: d.range.start.character + 1,
      severity:
        d.severity === vscode.DiagnosticSeverity.Error
          ? 'Error'
          : d.severity === vscode.DiagnosticSeverity.Warning
            ? 'Warning'
            : d.severity === vscode.DiagnosticSeverity.Information
              ? 'Info'
              : 'Hint',
      message: d.message,
      source: d.source,
      code:
        typeof d.code === 'object' && d.code !== null
          ? String(d.code.value)
          : d.code !== undefined
            ? String(d.code)
            : undefined,
    }));
  }

  async analyzeActiveDiagnostics(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      this.sidebar.postMessage({
        type: 'debug/error',
        error: 'Open a source file to analyze its compiler errors and warnings.',
      });
      return;
    }

    const doc = editor.document;
    const diagnostics = this.collectActiveDiagnostics(doc);
    if (diagnostics.length === 0) {
      this.sidebar.postMessage({
        type: 'debug/error',
        error: 'No diagnostics (errors or warnings) found in the active file.',
      });
      return;
    }

    this.sidebar.postMessage({ type: 'debug/loading', loading: true });

    try {
      const relPath = vscode.workspace.asRelativePath(doc.uri);
      const originalCode = doc.getText();
      const diagText = diagnostics
        .map(
          (d) =>
            `- [${d.severity}] ${d.filePath}:${d.line}:${d.column} ${d.source ? `(${d.source}) ` : ''}${d.message}`
        )
        .join('\n');

      const { provider, model } = await this.registry.resolveChatProvider();
      const response = await provider.chat({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are CodeSphere AI debugging specialist. Explain the root cause of each diagnostic clearly, then provide the complete corrected file inside a single fenced code block if a code change fixes the errors.',
          },
          {
            role: 'user',
            content: [
              `File: ${relPath} (${doc.languageId})`,
              'Diagnostics:',
              diagText,
              '',
              'Current File Content:',
              `\`\`\`${doc.languageId}\n${originalCode.slice(0, 12000)}\n\`\`\``,
            ].join('\n'),
          },
        ],
      });

      const proposedCode = extractPrimaryCodeBlock(response);
      const diffText =
        proposedCode && originalCode.length <= 12000
          ? createTwoFilesPatch(
              `${relPath} (current)`,
              `${relPath} (proposed fix)`,
              originalCode,
              proposedCode
            )
          : undefined;

      const proposal: DebugFixProposal = {
        id: `dbg-${Date.now()}`,
        source: 'diagnostics',
        explanation: response,
        filePath: relPath,
        originalCode: originalCode.length <= 12000 ? originalCode : undefined,
        proposedCode: originalCode.length <= 12000 ? proposedCode : undefined,
        diffText,
        rawResponse: response,
        createdAt: Date.now(),
      };

      this.proposals.set(proposal.id, { proposal, targetUri: doc.uri });
      this.sidebar.setLatestDebug(proposal);
    } catch (err) {
      this.sidebar.postMessage({
        type: 'debug/error',
        error:
          err instanceof Error
            ? err.message
            : 'Failed to analyze diagnostics.',
      });
    }
  }

  async analyzeTerminalOutput(terminalOutput: string): Promise<void> {
    if (!terminalOutput.trim()) return;

    this.sidebar.postMessage({ type: 'debug/loading', loading: true });

    try {
      const editor = vscode.window.activeTextEditor;
      const relPath = editor
        ? vscode.workspace.asRelativePath(editor.document.uri)
        : undefined;
      const activeCode = editor
        ? editor.document.getText().slice(0, 8000)
        : undefined;

      const { provider, model } = await this.registry.resolveChatProvider();
      const response = await provider.chat({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are CodeSphere AI debugging assistant. Analyze the terminal error/traceback, explain why it occurred, and provide concrete fix steps.',
          },
          {
            role: 'user',
            content: [
              'Terminal Error Output:',
              '```',
              terminalOutput.slice(0, 8000),
              '```',
              relPath && activeCode
                ? `\nActive File (${relPath}):\n\`\`\`${editor!.document.languageId}\n${activeCode}\n\`\`\``
                : '',
            ]
              .filter(Boolean)
              .join('\n'),
          },
        ],
      });

      const proposedCode =
        editor && activeCode ? extractPrimaryCodeBlock(response) : undefined;

      const proposal: DebugFixProposal = {
        id: `dbg-${Date.now()}`,
        source: 'terminal',
        explanation: response,
        filePath: relPath,
        originalCode: activeCode,
        proposedCode,
        rawResponse: response,
        createdAt: Date.now(),
      };

      this.proposals.set(proposal.id, {
        proposal,
        targetUri: editor?.document.uri,
      });
      this.sidebar.setLatestDebug(proposal);
    } catch (err) {
      this.sidebar.postMessage({
        type: 'debug/error',
        error:
          err instanceof Error
            ? err.message
            : 'Failed to analyze terminal output.',
      });
    }
  }

  async applyFix(proposalId: string): Promise<boolean> {
    const entry = this.proposals.get(proposalId);
    if (
      !entry ||
      !entry.targetUri ||
      !entry.proposal.proposedCode
    ) {
      return false;
    }

    const doc = await vscode.workspace.openTextDocument(entry.targetUri);
    const fullRange = new vscode.Range(
      0,
      0,
      Math.max(0, doc.lineCount - 1),
      doc.lineAt(Math.max(0, doc.lineCount - 1)).text.length
    );

    const edit = new vscode.WorkspaceEdit();
    edit.replace(entry.targetUri, fullRange, entry.proposal.proposedCode);
    const ok = await vscode.workspace.applyEdit(edit);

    if (ok) {
      this.sidebar.postMessage({
        type: 'toast/notify',
        level: 'info',
        message: `Applied debug fix to ${entry.proposal.filePath}.`,
      });
    }
    return ok;
  }
}
