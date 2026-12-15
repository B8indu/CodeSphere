import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import type { ContextAttachment } from '../../shared/types/index.js';
import type { StorageService } from '../storage/StorageService.js';
import { isExcludedRelativePath } from '../utils/pathSafety.js';

const execFileAsync = promisify(execFile);

export interface ContextCollectionOptions {
  attachCurrentFile: boolean;
  attachSelection: boolean;
  attachWorkspaceContext: boolean;
  attachGitDiff: boolean;
  workspaceQuery?: string;
}

export class ContextService {
  constructor(private readonly storage: StorageService) {}

  getWorkspaceRoot(): string | undefined {
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  }

  async collect(
    opts: ContextCollectionOptions
  ): Promise<{ attachments: ContextAttachment[]; totalChars: number }> {
    const settings = this.storage.getSettings();
    const attachments: ContextAttachment[] = [];
    const editor = vscode.window.activeTextEditor;

    if (opts.attachSelection && editor && !editor.selection.isEmpty) {
      const sel = editor.selection;
      const text = editor.document.getText(sel);
      const relPath = vscode.workspace.asRelativePath(editor.document.uri);
      const { content, truncated } = this.truncate(
        text,
        settings.contextMaxCharsPerFile
      );
      attachments.push({
        id: `sel-${Date.now()}`,
        kind: 'selection',
        label: `Selection: ${relPath} (L${sel.start.line + 1}-L${sel.end.line + 1})`,
        path: relPath,
        language: editor.document.languageId,
        lineRange: `L${sel.start.line + 1}-L${sel.end.line + 1}`,
        content,
        charCount: content.length,
        truncated,
      });
    }

    if (opts.attachCurrentFile && editor) {
      const relPath = vscode.workspace.asRelativePath(editor.document.uri);
      if (!isExcludedRelativePath(relPath)) {
        const text = editor.document.getText();
        const { content, truncated } = this.truncate(
          text,
          settings.contextMaxCharsPerFile
        );
        attachments.push({
          id: `file-${Date.now()}`,
          kind: 'current-file',
          label: `File: ${relPath}`,
          path: relPath,
          language: editor.document.languageId,
          content,
          charCount: content.length,
          truncated,
        });
      }
    }

    if (opts.attachGitDiff) {
      const diffText = await this.getGitWorkingTreeDiff();
      if (diffText.trim().length > 0) {
        const { content, truncated } = this.truncate(
          diffText,
          settings.contextMaxCharsPerFile * 2
        );
        attachments.push({
          id: `git-diff-${Date.now()}`,
          kind: 'git-diff',
          label: 'Git Working-Tree Diff',
          language: 'diff',
          content,
          charCount: content.length,
          truncated,
        });
      }
    }

    if (opts.attachWorkspaceContext) {
      const wsFiles = await this.findRelevantWorkspaceFiles(
        opts.workspaceQuery,
        settings.contextMaxFiles,
        settings.contextMaxCharsPerFile
      );
      for (const f of wsFiles) {
        if (!attachments.some((a) => a.path === f.path && a.kind === 'current-file')) {
          attachments.push(f);
        }
      }
    }

    const totalChars = attachments.reduce((sum, a) => sum + a.charCount, 0);
    return { attachments, totalChars };
  }

  async findRelevantWorkspaceFiles(
    query?: string,
    maxFiles = 8,
    maxCharsPerFile = 8000
  ): Promise<ContextAttachment[]> {
    const uris = await vscode.workspace.findFiles(
      '**/*',
      '{**/node_modules/**,**/.git/**,**/dist/**,**/build/**,**/out/**,**/coverage/**}',
      200
    );

    const terms = (query ?? '')
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);

    const results: Array<{ score: number; att: ContextAttachment }> = [];
    const openPaths = new Set(
      vscode.window.visibleTextEditors.map((e) =>
        vscode.workspace.asRelativePath(e.document.uri)
      )
    );

    for (const uri of uris) {
      const rel = vscode.workspace.asRelativePath(uri);
      if (isExcludedRelativePath(rel)) continue;

      let score = openPaths.has(rel) ? 5 : 1;
      const lowerRel = rel.toLowerCase();
      for (const term of terms) {
        if (lowerRel.includes(term)) score += 10;
      }

      if (terms.length > 0 && score === 1) {
        // Also peek content for query terms if filename didn't match
        try {
          const bytes = await vscode.workspace.fs.readFile(uri);
          const raw = Buffer.from(bytes).toString('utf8');
          const lowerRaw = raw.toLowerCase();
          for (const term of terms) {
            if (lowerRaw.includes(term)) score += 4;
          }
          if (score <= 1) continue;
          const { content, truncated } = this.truncate(raw, maxCharsPerFile);
          results.push({
            score,
            att: {
              id: `ws-${rel}`,
              kind: 'workspace-search',
              label: `Workspace: ${rel}`,
              path: rel,
              content,
              charCount: content.length,
              truncated,
            },
          });
          continue;
        } catch {
          continue;
        }
      }

      try {
        const bytes = await vscode.workspace.fs.readFile(uri);
        const raw = Buffer.from(bytes).toString('utf8');
        const { content, truncated } = this.truncate(raw, maxCharsPerFile);
        results.push({
          score,
          att: {
            id: `ws-${rel}`,
            kind: 'workspace-search',
            label: `Workspace: ${rel}`,
            path: rel,
            content,
            charCount: content.length,
            truncated,
          },
        });
      } catch {
        // Skip unreadable files
      }
    }

    return results
      .sort((a, b) => b.score - a.score)
      .slice(0, maxFiles)
      .map((r) => r.att);
  }

  async getGitWorkingTreeDiff(): Promise<string> {
    const root = this.getWorkspaceRoot();
    if (!root) return '';

    try {
      const { stdout: unstaged } = await execFileAsync(
        'git',
        ['diff', '--no-color'],
        { cwd: root, maxBuffer: 1024 * 1024 }
      );
      const { stdout: staged } = await execFileAsync(
        'git',
        ['diff', '--cached', '--no-color'],
        { cwd: root, maxBuffer: 1024 * 1024 }
      );
      const combined = [
        staged ? `# Staged Changes\n${staged}` : '',
        unstaged ? `# Unstaged Changes\n${unstaged}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      return combined;
    } catch {
      return '';
    }
  }

  formatAttachmentsForPrompt(attachments: ContextAttachment[]): string {
    if (attachments.length === 0) return '';
    return attachments
      .map(
        (att) =>
          `--- ${att.label} ---\n\`\`\`${att.language ?? ''}\n${att.content}\n\`\`\``
      )
      .join('\n\n');
  }

  private truncate(
    text: string,
    maxChars: number
  ): { content: string; truncated: boolean } {
    if (text.length <= maxChars) {
      return { content: text, truncated: false };
    }
    return {
      content: `${text.slice(0, maxChars)}\n... [truncated ${text.length - maxChars} chars]`,
      truncated: true,
    };
  }
}
