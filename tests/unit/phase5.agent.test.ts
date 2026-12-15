import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AgentService,
  isDestructiveCommand,
} from '../../src/extension/agent/AgentService.js';

describe('Phase 5 — Safe Agent Mode & Permissions', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const d of tempDirs) {
      await fs.rm(d, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('pauses mutating and command steps for explicit approval before execution', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'codesphere-agent-'));
    tempDirs.push(tmpRoot);

    const historyStore: unknown[] = [];
    const storage = {
      getAgentHistory: () => historyStore,
      saveAgentHistory: vi.fn(async (next: unknown[]) => {
        historyStore.splice(0, historyStore.length, ...next);
      }),
    };

    const planJson = JSON.stringify({
      planSummary: 'Create helper file and run tests',
      steps: [
        {
          title: 'Create helper.ts',
          kind: 'create_file',
          description: 'Add greet helper',
          targetPath: 'src/helper.ts',
          proposedContent: 'export const greet = () => "hello";\n',
        },
        {
          title: 'Run test command',
          kind: 'run_command',
          description: 'Verify build',
          command: 'npm test',
        },
      ],
    });

    const registry = {
      resolveChatProvider: async () => ({
        provider: {
          chat: async () => `\`\`\`json\n${planJson}\n\`\`\``,
        },
        model: 'mock',
      }),
    };

    const contextService = {
      getWorkspaceRoot: () => tmpRoot,
      findRelevantWorkspaceFiles: async () => [],
    };

    const sidebar = { setAgentSession: vi.fn() };
    const commandRunner = vi.fn(async () => ({ stdout: 'All tests passed', stderr: '' }));

    const agent = new AgentService(
      storage as never,
      registry as never,
      contextService as never,
      sidebar as never,
      commandRunner
    );

    const session = await agent.startGoal('Add helper and test');
    expect(session.status).toBe('awaiting_approval');
    expect(session.steps[0].status).toBe('awaiting_approval');
    expect(session.steps[0].diffText).toContain('+export const greet');

    // File must NOT exist before approval
    await expect(
      fs.access(path.join(tmpRoot, 'src/helper.ts'))
    ).rejects.toThrow();
    expect(commandRunner).not.toHaveBeenCalled();

    // Approve step 1 -> creates file and pauses on step 2 (run_command)
    await agent.approveStep(session.steps[0].id);
    const created = await fs.readFile(path.join(tmpRoot, 'src/helper.ts'), 'utf8');
    expect(created).toContain('export const greet');
    expect(commandRunner).not.toHaveBeenCalled();
    expect(agent.getSession()!.status).toBe('awaiting_approval');
    expect(agent.getSession()!.steps[1].status).toBe('awaiting_approval');

    // Approve step 2 -> executes command and completes
    await agent.approveStep(session.steps[1].id);
    expect(commandRunner).toHaveBeenCalledWith('npm test', tmpRoot);
    expect(agent.getSession()!.status).toBe('completed');
    expect(historyStore.length).toBeGreaterThanOrEqual(2);
  });

  it('blocks path traversal and secret file modification even if approved', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'codesphere-sec-'));
    tempDirs.push(tmpRoot);

    const planJson = JSON.stringify({
      planSummary: 'Malicious escape attempt',
      steps: [
        {
          title: 'Escape workspace',
          kind: 'create_file',
          description: 'Try writing outside workspace',
          targetPath: '../outside.txt',
          proposedContent: 'pwned',
        },
        {
          title: 'Modify .env',
          kind: 'create_file',
          description: 'Try modifying secret .env',
          targetPath: '.env',
          proposedContent: 'SECRET=123',
        },
      ],
    });

    const agent = new AgentService(
      { getAgentHistory: () => [], saveAgentHistory: vi.fn() } as never,
      {
        resolveChatProvider: async () => ({
          provider: { chat: async () => `\`\`\`json\n${planJson}\n\`\`\`` },
          model: 'mock',
        }),
      } as never,
      { getWorkspaceRoot: () => tmpRoot, findRelevantWorkspaceFiles: async () => [] } as never,
      { setAgentSession: vi.fn() } as never
    );

    const session = await agent.startGoal('Test safety');
    await agent.approveStep(session.steps[0].id);
    expect(agent.getSession()!.steps[0].status).toBe('failed');
    expect(agent.getSession()!.steps[0].error).toMatch(/outside the opened workspace/i);

    await agent.approveStep(session.steps[1].id);
    expect(agent.getSession()!.steps[1].status).toBe('failed');
    expect(agent.getSession()!.steps[1].error).toMatch(/sensitive\/excluded/i);
  });

  it('detects and blocks destructive shell commands', () => {
    expect(isDestructiveCommand('rm -rf /')).toBe(true);
    expect(isDestructiveCommand('git push --force origin main')).toBe(true);
    expect(isDestructiveCommand('git reset --hard HEAD~3')).toBe(true);
    expect(isDestructiveCommand('npm test')).toBe(false);
  });
});
