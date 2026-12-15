import { describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { extractPrimaryCodeBlock } from '../../src/extension/commands/AssistantService.js';
import {
  InlineEditService,
  VirtualDiffContentProvider,
} from '../../src/extension/inline-edit/InlineEditService.js';

describe('Phase 3 — Code Extraction & Inline Edit Diff Approval', () => {
  it('extracts primary fenced code block from generated markdown', () => {
    const md = [
      'Here is a TypeScript helper:',
      '```typescript',
      'export function add(a: number, b: number): number {',
      '  return a + b;',
      '}',
      '```',
      'Call `add(1, 2)` to test.',
    ].join('\n');

    expect(extractPrimaryCodeBlock(md)).toBe(
      'export function add(a: number, b: number): number {\n  return a + b;\n}'
    );
  });

  it('proposes an inline edit diff without overwriting until explicit user approval', async () => {
    const original = 'function sum(a, b) { return a + b; }';
    const modified =
      'function sum(a: number, b: number): number { return a + b; }';

    const mockDoc = {
      uri: vscode.Uri.file('/workspace/src/math.ts'),
      languageId: 'typescript',
      lineCount: 1,
      getText: vi.fn(() => original),
      lineAt: vi.fn(() => ({ text: original })),
    };

    (vscode.window as { activeTextEditor: unknown }).activeTextEditor = {
      document: mockDoc,
      selection: {
        isEmpty: false,
        start: { line: 0, character: 0 },
        end: { line: 0, character: original.length },
      },
    };

    const mockRegistry = {
      resolveChatProvider: vi.fn(async () => ({
        provider: {
          chat: vi.fn(async () => `\`\`\`ts\n${modified}\n\`\`\``),
        },
        profile: { id: 'mock', name: 'Mock' },
        model: 'mock-model',
      })),
    };

    const mockSidebar = {
      postMessage: vi.fn(),
      setPendingEdit: vi.fn(),
    };

    const diffProvider = new VirtualDiffContentProvider();
    const service = new InlineEditService(
      mockRegistry as never,
      mockSidebar as never,
      diffProvider
    );

    const proposal = await service.proposeEdit('Convert to TypeScript');
    expect(proposal).not.toBeNull();
    expect(proposal!.status).toBe('pending');
    expect(proposal!.modifiedCode).toBe(modified);
    expect(proposal!.diffText).toContain('-function sum(a, b)');
    expect(proposal!.diffText).toContain('+function sum(a: number, b: number)');

    // File must NOT have been edited before explicit acceptEdit()
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();

    const applied = await service.acceptEdit(proposal!.id);
    expect(applied).toBe(true);
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
  });

  it('rejects a proposed inline edit without modifying the file', async () => {
    vi.clearAllMocks();
    const original = 'let x = 1;';
    (vscode.window as { activeTextEditor: unknown }).activeTextEditor = {
      document: {
        uri: vscode.Uri.file('/workspace/src/a.ts'),
        languageId: 'typescript',
        lineCount: 1,
        getText: vi.fn(() => original),
        lineAt: vi.fn(() => ({ text: original })),
      },
      selection: {
        isEmpty: false,
        start: { line: 0, character: 0 },
        end: { line: 0, character: original.length },
      },
    };

    const service = new InlineEditService(
      {
        resolveChatProvider: async () => ({
          provider: { chat: async () => 'const x = 1;' },
          model: 'm',
        }),
      } as never,
      { postMessage: vi.fn(), setPendingEdit: vi.fn() } as never,
      new VirtualDiffContentProvider()
    );

    const proposal = await service.proposeEdit('Use const');
    service.rejectEdit(proposal!.id);
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });
});
