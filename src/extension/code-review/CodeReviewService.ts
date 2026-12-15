import * as vscode from 'vscode';
import type {
  ReviewFinding,
  ReviewReport,
  ReviewSeverity,
} from '../../shared/types/index.js';
import type { ContextService } from '../context/ContextService.js';
import type { ProviderRegistry } from '../providers/ProviderRegistry.js';
import type { SidebarProvider } from '../SidebarProvider.js';
import { isExcludedRelativePath } from '../utils/pathSafety.js';

const VALID_SEVERITIES = new Set<ReviewSeverity>([
  'Critical',
  'High',
  'Medium',
  'Low',
]);

export function parseReviewResponse(
  raw: string,
  scope: 'file' | 'git-diff',
  targetLabel: string
): ReviewReport {
  const jsonCandidate = extractJsonObject(raw);
  if (jsonCandidate) {
    try {
      const parsed = JSON.parse(jsonCandidate) as {
        summary?: string;
        findings?: Array<{
          severity?: string;
          category?: string;
          title?: string;
          filePath?: string;
          lineRange?: string;
          evidence?: string;
          explanation?: string;
          suggestion?: string;
        }>;
      };

      const findings: ReviewFinding[] = (parsed.findings ?? [])
        .filter((f) => Boolean(f.title && f.evidence && f.explanation))
        .map((f, idx) => {
          const sev = VALID_SEVERITIES.has(f.severity as ReviewSeverity)
            ? (f.severity as ReviewSeverity)
            : 'Medium';
          const cat =
            f.category === 'bug' ||
            f.category === 'security' ||
            f.category === 'performance' ||
            f.category === 'quality'
              ? f.category
              : 'quality';
          return {
            id: `finding-${Date.now()}-${idx}`,
            severity: sev,
            category: cat,
            title: f.title!,
            filePath: f.filePath || targetLabel,
            lineRange: f.lineRange,
            evidence: f.evidence!,
            explanation: f.explanation!,
            suggestion: f.suggestion || 'Review and address this finding.',
          };
        });

      return {
        id: `review-${Date.now()}`,
        scope,
        targetLabel,
        summary:
          parsed.summary ||
          `Completed review with ${findings.length} evidence-backed findings.`,
        findings,
        createdAt: Date.now(),
      };
    } catch {
      // Fall through to markdown summary
    }
  }

  return {
    id: `review-${Date.now()}`,
    scope,
    targetLabel,
    summary: 'Code review completed (structured findings rendered below).',
    findings: [],
    rawMarkdown: raw,
    createdAt: Date.now(),
  };
}

function extractJsonObject(raw: string): string | undefined {
  const fenced = /```json\s*([\s\S]*?)```/i.exec(raw);
  if (fenced) return fenced[1].trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return raw.slice(start, end + 1);
  }
  return undefined;
}

export class CodeReviewService {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly contextService: ContextService,
    private readonly sidebar: SidebarProvider
  ) {}

  async reviewCurrentFile(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      this.sidebar.postMessage({
        type: 'review/error',
        error: 'Open a file in the editor to review it.',
      });
      return;
    }

    const relPath = vscode.workspace.asRelativePath(editor.document.uri);
    if (isExcludedRelativePath(relPath)) {
      this.sidebar.postMessage({
        type: 'review/error',
        error: `Skipped reviewing excluded/sensitive file: ${relPath}`,
      });
      return;
    }

    const numberedCode = editor.document
      .getText()
      .split(/\r?\n/)
      .slice(0, 400)
      .map((line, idx) => `${idx + 1}: ${line}`)
      .join('\n');

    await this.executeReview('file', relPath, numberedCode);
  }

  async reviewGitChanges(): Promise<void> {
    const diff = await this.contextService.getGitWorkingTreeDiff();
    if (!diff.trim()) {
      this.sidebar.postMessage({
        type: 'review/error',
        error:
          'No staged or unstaged Git working-tree changes found in this workspace.',
      });
      return;
    }

    await this.executeReview(
      'git-diff',
      'Git Working-Tree Changes',
      diff.slice(0, 18000)
    );
  }

  private async executeReview(
    scope: 'file' | 'git-diff',
    targetLabel: string,
    payload: string
  ): Promise<void> {
    this.sidebar.postMessage({ type: 'review/loading', loading: true });

    try {
      const { provider, model } = await this.registry.resolveChatProvider();
      const raw = await provider.chat({
        model,
        messages: [
          {
            role: 'system',
            content: [
              'You are CodeSphere AI Senior Code Reviewer.',
              'Analyze the code/diff for bugs, security concerns, performance issues, and code quality problems.',
              'CRITICAL RULE: Never claim a vulnerability or bug exists without quoting exact evidence (line number + code snippet) from the input.',
              'Respond strictly with a JSON object in ```json ... ``` matching:',
              '{"summary": "...", "findings": [{"severity": "Critical|High|Medium|Low", "category": "bug|security|performance|quality", "title": "...", "filePath": "...", "lineRange": "L10-L14", "evidence": "exact code snippet", "explanation": "...", "suggestion": "..."}]}',
            ].join('\n'),
          },
          {
            role: 'user',
            content: `Target: ${targetLabel}\n\n${payload}`,
          },
        ],
        temperature: 0.1,
      });

      const report = parseReviewResponse(raw, scope, targetLabel);
      this.sidebar.setLatestReview(report);
    } catch (err) {
      this.sidebar.postMessage({
        type: 'review/error',
        error: err instanceof Error ? err.message : 'Code review failed.',
      });
    }
  }
}
