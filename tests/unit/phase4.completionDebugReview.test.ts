import { describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { parseReviewResponse } from '../../src/extension/code-review/CodeReviewService.js';
import { CodeSphereInlineCompletionProvider } from '../../src/extension/completion/InlineCompletionProvider.js';
import { DebuggingService } from '../../src/extension/debugging/DebuggingService.js';

describe('Phase 4 — Inline Completion, Debugging & Code Review', () => {
  it('provides debounced inline completions and skips excluded secret files', async () => {
    const completeMock = vi.fn(async () => 'return a + b;');
    const storage = {
      getSettings: () => ({
        inlineCompletionEnabled: true,
        inlineCompletionDebounceMs: 20,
        contextMaxFiles: 12,
        contextMaxCharsPerFile: 12000,
        telemetryEnabled: false,
        themePreference: 'auto' as const,
      }),
    };
    const registry = {
      resolveCompletionProvider: async () => ({
        provider: { completeCode: completeMock },
        model: 'qwen2.5-coder:7b',
      }),
    };

    const provider = new CodeSphereInlineCompletionProvider(
      storage as never,
      registry as never
    );

    const token = {
      isCancellationRequested: false,
      onCancellationRequested: () => ({ dispose: () => {} }),
    };

    // 1. Secret .env file must be skipped
    const envDoc = {
      uri: vscode.Uri.file('/workspace/.env'),
      languageId: 'dotenv',
      lineCount: 1,
      lineAt: () => ({ text: 'API_KEY=' }),
      getText: () => 'API_KEY=',
    };
    const envResult = await provider.provideInlineCompletionItems(
      envDoc as never,
      new vscode.Position(0, 8),
      {} as never,
      token as never
    );
    expect(envResult).toBeUndefined();
    expect(completeMock).not.toHaveBeenCalled();

    // 2. Normal TypeScript file returns ghost text
    const tsDoc = {
      uri: vscode.Uri.file('/workspace/src/calc.ts'),
      languageId: 'typescript',
      lineCount: 2,
      lineAt: () => ({ text: 'function add(a: number, b: number) { ' }),
      getText: () => 'function add(a: number, b: number) { ',
    };
    const tsResult = await provider.provideInlineCompletionItems(
      tsDoc as never,
      new vscode.Position(0, 37),
      {} as never,
      token as never
    );
    expect(tsResult).toHaveLength(1);
    expect(tsResult![0].insertText).toBe('return a + b;');
  });

  it('collects diagnostics and generates a reviewable debug fix proposal', async () => {
    const buggy = 'const n: number = "bad";';
    const fixed = 'const n: number = 42;';

    (vscode.languages.getDiagnostics as ReturnType<typeof vi.fn>).mockReturnValueOnce([
      {
        range: new vscode.Range(0, 6, 0, 7),
        severity: vscode.DiagnosticSeverity.Error,
        message: "Type 'string' is not assignable to type 'number'.",
        source: 'ts',
        code: 2322,
      },
    ]);

    (vscode.window as { activeTextEditor: unknown }).activeTextEditor = {
      document: {
        uri: vscode.Uri.file('/workspace/src/bug.ts'),
        languageId: 'typescript',
        lineCount: 1,
        getText: () => buggy,
        lineAt: () => ({ text: buggy }),
      },
    };

    const setLatestDebug = vi.fn();
    const dbg = new DebuggingService(
      {
        resolveChatProvider: async () => ({
          provider: {
            chat: async () =>
              `Root cause: string assigned to number.\n\`\`\`ts\n${fixed}\n\`\`\``,
          },
          model: 'test-model',
        }),
      } as never,
      { postMessage: vi.fn(), setLatestDebug } as never
    );

    await dbg.analyzeActiveDiagnostics();
    expect(setLatestDebug).toHaveBeenCalledTimes(1);
    const proposal = setLatestDebug.mock.calls[0][0];
    expect(proposal.proposedCode).toBe(fixed);
    expect(proposal.diffText).toContain('-const n: number = "bad";');
    expect(proposal.diffText).toContain('+const n: number = 42;');
  });

  it('parses evidence-backed code review findings with severity levels and filters ungrounded claims', () => {
    const raw = [
      '```json',
      JSON.stringify({
        summary: 'Found 1 high-severity SQL injection risk and 1 invalid entry.',
        findings: [
          {
            severity: 'High',
            category: 'security',
            title: 'Unsanitized SQL interpolation',
            filePath: 'src/db.ts',
            lineRange: 'L14',
            evidence: 'db.query(`SELECT * FROM users WHERE id = ${userId}`)',
            explanation: 'Direct string interpolation allows SQL injection.',
            suggestion: 'Use parameterized queries.',
          },
          {
            severity: 'Critical',
            category: 'security',
            title: 'Speculative claim without evidence',
            filePath: 'src/db.ts',
            evidence: '',
            explanation: 'Missing evidence should be dropped.',
          },
        ],
      }),
      '```',
    ].join('\n');

    const report = parseReviewResponse(raw, 'file', 'src/db.ts');
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0].severity).toBe('High');
    expect(report.findings[0].evidence).toContain('SELECT * FROM users');
  });
});
