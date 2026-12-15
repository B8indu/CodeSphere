import { createTwoFilesPatch } from 'diff';
import * as vscode from 'vscode';
import type { InlineEditProposal } from '../../shared/types/index.js';
import { stripMarkdownCodeFences } from '../providers/httpUtils.js';
import type { ProviderRegistry } from '../providers/ProviderRegistry.js';
import type { SidebarProvider } from '../SidebarProvider.js';

export class VirtualDiffContentProvider
  implements vscode.TextDocumentContentProvider
{
  private readonly contents = new Map<string, string>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.emitter.event;

  setContent(uri: vscode.Uri, text: string): void {
    this.contents.set(uri.toString(), text);
    this.emitter.fire(uri);
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.contents.get(uri.toString()) ?? '';
  }
}

export class InlineEditService {
  private readonly proposals = new Map<
    string,
    { proposal: InlineEditProposal; targetUri: vscode.Uri; range: vscode.Range }
  >();

  constructor(
    private readonly registry: ProviderRegistry,
    private readonly sidebar: SidebarProvider,
    private readonly diffProvider: VirtualDiffContentProvider
  ) {}

  async proposeEdit(instruction: string): Promise<InlineEditProposal | null> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.selection.isEmpty) {
      this.sidebar.postMessage({
        type: 'assistant/error',
        error: 'Select the code you want to edit before proposing an inline edit.',
      });
      return null;
    }

    const doc = editor.document;
    const selection = editor.selection;
    const originalCode = doc.getText(selection);
    const relPath = vscode.workspace.asRelativePath(doc.uri);
    const language = doc.languageId;

    const beforeStart = Math.max(0, selection.start.line - 30);
    const afterEnd = Math.min(doc.lineCount - 1, selection.end.line + 30);
    const contextBefore = doc.getText(
      new vscode.Range(beforeStart, 0, selection.start.line, selection.start.character)
    );
    const contextAfter = doc.getText(
      new vscode.Range(
        selection.end.line,
        selection.end.character,
        afterEnd,
        doc.lineAt(afterEnd).text.length
      )
    );

    this.sidebar.postMessage({
      type: 'assistant/loading',
      loading: true,
      label: 'Generating inline edit diff...',
    });

    try {
      const { provider, model } = await this.registry.resolveChatProvider();
      const raw = await provider.chat({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are CodeSphere AI inline code editor. Modify ONLY the selected code according to the instruction. Return ONLY the complete replacement code without any markdown fences or prose.',
          },
          {
            role: 'user',
            content: [
              `File: ${relPath} (${language})`,
              `Instruction: ${instruction}`,
              '',
              'Surrounding code before selection:',
              contextBefore,
              '',
              '<SELECTED_CODE>',
              originalCode,
              '</SELECTED_CODE>',
              '',
              'Surrounding code after selection:',
              contextAfter,
            ].join('\n'),
          },
        ],
        temperature: 0.1,
      });

      const modifiedCode = stripMarkdownCodeFences(raw);
      const diffText = createTwoFilesPatch(
        `${relPath} (before)`,
        `${relPath} (after)`,
        originalCode,
        modifiedCode
      );

      const proposal: InlineEditProposal = {
        id: `edit-${Date.now()}`,
        filePath: relPath,
        language,
        instruction,
        originalCode,
        modifiedCode,
        diffText,
        startLine: selection.start.line + 1,
        endLine: selection.end.line + 1,
        status: 'pending',
        createdAt: Date.now(),
      };

      this.proposals.set(proposal.id, {
        proposal,
        targetUri: doc.uri,
        range: selection,
      });
      this.sidebar.postMessage({ type: 'assistant/loading', loading: false });
      this.sidebar.setPendingEdit(proposal);
      await this.openDiffPreview(proposal.id);
      return proposal;
    } catch (err) {
      this.sidebar.postMessage({
        type: 'assistant/error',
        error:
          err instanceof Error ? err.message : 'Failed to generate inline edit.',
      });
      return null;
    }
  }

  async openDiffPreview(proposalId: string): Promise<void> {
    const entry = this.proposals.get(proposalId);
    if (!entry) return;

    const { proposal } = entry;
    const leftUri = vscode.Uri.parse(
      `codesphere-diff:/${proposal.id}-before/${encodeURIComponent(proposal.filePath)}`
    );
    const rightUri = vscode.Uri.parse(
      `codesphere-diff:/${proposal.id}-after/${encodeURIComponent(proposal.filePath)}`
    );

    this.diffProvider.setContent(leftUri, proposal.originalCode);
    this.diffProvider.setContent(rightUri, proposal.modifiedCode);

    await vscode.commands.executeCommand(
      'vscode.diff',
      leftUri,
      rightUri,
      `CodeSphere Edit: ${proposal.filePath} (${proposal.instruction})`
    );
  }

  async acceptEdit(proposalId: string): Promise<boolean> {
    const entry = this.proposals.get(proposalId);
    if (!entry || entry.proposal.status !== 'pending') {
      return false;
    }

    const edit = new vscode.WorkspaceEdit();
    edit.replace(entry.targetUri, entry.range, entry.proposal.modifiedCode);
    const ok = await vscode.workspace.applyEdit(edit);

    if (ok) {
      entry.proposal = { ...entry.proposal, status: 'applied' };
      this.sidebar.setPendingEdit(entry.proposal);
      this.sidebar.postMessage({
        type: 'toast/notify',
        level: 'info',
        message: `Applied inline edit to ${entry.proposal.filePath}.`,
      });
    }
    return ok;
  }

  rejectEdit(proposalId: string): void {
    const entry = this.proposals.get(proposalId);
    if (!entry) return;
    entry.proposal = { ...entry.proposal, status: 'rejected' };
    this.sidebar.setPendingEdit(entry.proposal);
    this.sidebar.postMessage({
      type: 'toast/notify',
      level: 'info',
      message: 'Inline edit rejected; file unchanged.',
    });
  }
}
