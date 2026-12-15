import { exec } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { createTwoFilesPatch } from 'diff';
import * as vscode from 'vscode';
import type {
  AgentActionKind,
  AgentSession,
  AgentStep,
} from '../../shared/types/index.js';
import type { ContextService } from '../context/ContextService.js';
import type { ProviderRegistry } from '../providers/ProviderRegistry.js';
import type { SidebarProvider } from '../SidebarProvider.js';
import type { StorageService } from '../storage/StorageService.js';
import {
  isExcludedRelativePath,
  resolveSafeWorkspacePath,
} from '../utils/pathSafety.js';

const execAsync = promisify(exec);

const DESTRUCTIVE_COMMAND_PATTERNS = [
  /\brm\s+-rf\s+[\/\\~]/i,
  /\bdel\s+\/f\s+\/s\s+\/q\s+[a-z]:\\/i,
  /\bformat\s+[a-z]:/i,
  /\bmkfs\b/i,
  /\bdd\s+if=/i,
  /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}/,
  /\bgit\s+push\s+--force\b/i,
  /\bgit\s+reset\s+--hard\b/i,
];

export function isDestructiveCommand(cmd: string): boolean {
  return DESTRUCTIVE_COMMAND_PATTERNS.some((p) => p.test(cmd));
}

export type CommandRunner = (
  command: string,
  cwd: string
) => Promise<{ stdout: string; stderr: string }>;

const defaultCommandRunner: CommandRunner = async (command, cwd) => {
  return execAsync(command, { cwd, timeout: 30000, maxBuffer: 1024 * 1024 });
};

interface PlannedStepRaw {
  title?: string;
  kind?: string;
  description?: string;
  targetPath?: string;
  command?: string;
  proposedContent?: string;
}

interface PlanPayloadRaw {
  planSummary?: string;
  steps?: PlannedStepRaw[];
}

export class AgentService {
  private session: AgentSession | null = null;
  private abortController: AbortController | null = null;
  private readonly readBuffers = new Map<string, string>();

  constructor(
    private readonly storage: StorageService,
    private readonly registry: ProviderRegistry,
    private readonly contextService: ContextService,
    private readonly sidebar: SidebarProvider,
    private readonly commandRunner: CommandRunner = defaultCommandRunner
  ) {}

  getSession(): AgentSession | null {
    return this.session;
  }

  stop(): void {
    this.abortController?.abort();
    if (this.session) {
      this.session = { ...this.session, status: 'cancelled' };
      this.sidebar.setAgentSession(this.session);
    }
  }

  async startGoal(goal: string): Promise<AgentSession> {
    const workspaceRoot = this.contextService.getWorkspaceRoot();
    if (!workspaceRoot) {
      const errSession: AgentSession = {
        id: `agent-${Date.now()}`,
        goal,
        planSummary: '',
        steps: [],
        status: 'error',
        error: 'Open a workspace folder before running Agent Mode.',
        createdAt: Date.now(),
      };
      this.session = errSession;
      this.sidebar.setAgentSession(errSession);
      return errSession;
    }

    this.abortController?.abort();
    this.abortController = new AbortController();
    this.readBuffers.clear();

    this.session = {
      id: `agent-${Date.now()}`,
      goal,
      planSummary: 'Inspecting workspace and creating execution plan...',
      steps: [],
      status: 'planning',
      createdAt: Date.now(),
    };
    this.sidebar.setAgentSession(this.session);

    try {
      const files = await this.listWorkspaceRelativeFiles(80);
      const { provider, model } = await this.registry.resolveChatProvider();

      const planText = await provider.chat({
        model,
        signal: this.abortController.signal,
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content: [
              'You are CodeSphere AI Safe Agent Planner.',
              'Create a concise multi-step plan to accomplish the user goal within the opened workspace.',
              'Available step kinds: "list_files", "search_files", "read_file", "propose_edit", "create_file", "run_command".',
              'For "propose_edit" and "create_file", include "targetPath" (relative to workspace) and full "proposedContent".',
              'For "run_command", include "command".',
              'Respond strictly in ```json ... ``` with shape: {"planSummary":"...","steps":[{"title":"...","kind":"...","description":"...","targetPath":"...","command":"...","proposedContent":"..."}]}',
            ].join('\n'),
          },
          {
            role: 'user',
            content: [
              `Goal: ${goal}`,
              '',
              'Workspace files (sample):',
              files.map((f) => `- ${f}`).join('\n') || '(empty workspace)',
            ].join('\n'),
          },
        ],
      });

      const parsed = this.parsePlan(planText);
      const steps: AgentStep[] = await Promise.all(
        (parsed.steps ?? []).map((raw, idx) =>
          this.buildAgentStep(raw, idx, workspaceRoot)
        )
      );

      this.session = {
        ...this.session,
        planSummary:
          parsed.planSummary || `Planned ${steps.length} steps for goal.`,
        steps,
        status: 'running',
      };
      this.sidebar.setAgentSession(this.session);

      await this.advanceExecution();
      return this.session;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Agent planning failed.';
      this.session = {
        ...this.session!,
        status: this.abortController?.signal.aborted ? 'cancelled' : 'error',
        error: msg,
      };
      this.sidebar.setAgentSession(this.session);
      return this.session;
    }
  }

  async approveStep(stepId: string): Promise<void> {
    if (!this.session) return;
    const step = this.session.steps.find((s) => s.id === stepId);
    if (!step || step.status !== 'awaiting_approval') return;

    await this.executeStep(step, true);
    await this.advanceExecution();
  }

  async rejectStep(stepId: string): Promise<void> {
    if (!this.session) return;
    const step = this.session.steps.find((s) => s.id === stepId);
    if (!step || step.status !== 'awaiting_approval') return;

    const updated: AgentStep = {
      ...step,
      status: 'rejected',
      output: 'Rejected by user.',
      timestamp: Date.now(),
    };
    this.updateStep(updated);
    await this.recordHistory(updated);
    await this.advanceExecution();
  }

  private async advanceExecution(): Promise<void> {
    if (!this.session) return;

    for (const step of this.session.steps) {
      if (this.abortController?.signal.aborted) {
        this.session = { ...this.session, status: 'cancelled' };
        this.sidebar.setAgentSession(this.session);
        return;
      }

      if (step.status !== 'pending') {
        if (step.status === 'awaiting_approval') {
          this.session = { ...this.session, status: 'awaiting_approval' };
          this.sidebar.setAgentSession(this.session);
          return;
        }
        continue;
      }

      if (step.requiresApproval) {
        const pausedStep: AgentStep = {
          ...step,
          status: 'awaiting_approval',
        };
        this.updateStep(pausedStep);
        this.session = { ...this.session, status: 'awaiting_approval' };
        this.sidebar.setAgentSession(this.session);
        return;
      }

      await this.executeStep(step, false);
    }

    // Check if any step is still awaiting approval
    const waiting = this.session.steps.some(
      (s) => s.status === 'awaiting_approval'
    );
    this.session = {
      ...this.session,
      status: waiting ? 'awaiting_approval' : 'completed',
    };
    this.sidebar.setAgentSession(this.session);
  }

  private async executeStep(step: AgentStep, approvedByUser: boolean): Promise<void> {
    const workspaceRoot = this.contextService.getWorkspaceRoot();
    if (!workspaceRoot) return;

    // Enforce mandatory approval for mutating / command actions
    if (step.requiresApproval && !approvedByUser) {
      this.updateStep({ ...step, status: 'awaiting_approval' });
      return;
    }

    try {
      let output = '';

      switch (step.kind) {
        case 'list_files': {
          const files = await this.listWorkspaceRelativeFiles(100);
          output = files.join('\n') || 'No files found.';
          break;
        }
        case 'search_files': {
          const atts = await this.contextService.findRelevantWorkspaceFiles(
            step.description || step.targetPath,
            8,
            4000
          );
          output =
            atts.map((a) => `${a.path} (${a.charCount} chars)`).join('\n') ||
            'No matching files.';
          break;
        }
        case 'read_file': {
          const rel = step.targetPath || '';
          if (isExcludedRelativePath(rel)) {
            throw new Error(`Access blocked for sensitive/excluded file: ${rel}`);
          }
          const safePath = resolveSafeWorkspacePath(workspaceRoot, rel);
          const text = await fs.readFile(safePath, 'utf8');
          const snippet = text.slice(0, 8000);
          this.readBuffers.set(rel, snippet);
          output = `Read ${rel} (${text.length} chars).`;
          break;
        }
        case 'propose_edit':
        case 'create_file': {
          const rel = step.targetPath || '';
          if (isExcludedRelativePath(rel)) {
            throw new Error(`Cannot modify sensitive/excluded file: ${rel}`);
          }
          const safePath = resolveSafeWorkspacePath(workspaceRoot, rel);
          await fs.mkdir(path.dirname(safePath), { recursive: true });
          const nextContent = step.proposedContent ?? '';
          await fs.writeFile(safePath, nextContent, 'utf8');
          output = `${step.kind === 'create_file' ? 'Created' : 'Updated'} ${rel} (${nextContent.length} chars).`;
          break;
        }
        case 'run_command': {
          const cmd = step.command?.trim() ?? '';
          if (!cmd) {
            throw new Error('Empty command.');
          }
          if (isDestructiveCommand(cmd)) {
            throw new Error(
              `Blocked potentially destructive command: "${cmd}"`
            );
          }
          const { stdout, stderr } = await this.commandRunner(
            cmd,
            workspaceRoot
          );
          output = [stdout, stderr].filter(Boolean).join('\n').trim() ||
            '(Command exited with no output)';
          break;
        }
      }

      const done: AgentStep = {
        ...step,
        status: 'executed',
        output: output.slice(0, 4000),
        timestamp: Date.now(),
      };
      this.updateStep(done);
      await this.recordHistory(done);
    } catch (err) {
      const failed: AgentStep = {
        ...step,
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
        timestamp: Date.now(),
      };
      this.updateStep(failed);
      await this.recordHistory(failed);
    }
  }

  private async buildAgentStep(
    raw: PlannedStepRaw,
    index: number,
    workspaceRoot: string
  ): Promise<AgentStep> {
    const validKinds = new Set<AgentActionKind>([
      'list_files',
      'search_files',
      'read_file',
      'propose_edit',
      'create_file',
      'run_command',
    ]);
    const kind: AgentActionKind = validKinds.has(raw.kind as AgentActionKind)
      ? (raw.kind as AgentActionKind)
      : 'read_file';

    const requiresApproval =
      kind === 'propose_edit' ||
      kind === 'create_file' ||
      kind === 'run_command';

    let originalContent: string | undefined;
    let diffText: string | undefined;
    const targetPath = raw.targetPath;

    if (
      (kind === 'propose_edit' || kind === 'create_file') &&
      targetPath &&
      raw.proposedContent !== undefined
    ) {
      try {
        const safePath = resolveSafeWorkspacePath(workspaceRoot, targetPath);
        try {
          originalContent = await fs.readFile(safePath, 'utf8');
        } catch {
          originalContent = '';
        }
        diffText = createTwoFilesPatch(
          `${targetPath} (before)`,
          `${targetPath} (proposed)`,
          originalContent,
          raw.proposedContent
        );
      } catch (err) {
        diffText =
          err instanceof Error ? err.message : 'Invalid target path.';
      }
    }

    return {
      id: `step-${Date.now()}-${index}`,
      index,
      title: raw.title || `Step ${index + 1}`,
      kind,
      description: raw.description || '',
      targetPath,
      command: raw.command,
      proposedContent: raw.proposedContent,
      originalContent,
      diffText,
      requiresApproval,
      status: 'pending',
      timestamp: Date.now(),
    };
  }

  private parsePlan(raw: string): PlanPayloadRaw {
    const fenced = /```json\s*([\s\S]*?)```/i.exec(raw);
    const jsonStr = fenced
      ? fenced[1].trim()
      : raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
    try {
      return JSON.parse(jsonStr) as PlanPayloadRaw;
    } catch {
      return {
        planSummary: 'Fallback read-only workspace inspection plan.',
        steps: [
          {
            title: 'Inspect workspace files',
            kind: 'list_files',
            description: 'List project files to inspect structure.',
          },
        ],
      };
    }
  }

  private updateStep(updated: AgentStep): void {
    if (!this.session) return;
    this.session = {
      ...this.session,
      steps: this.session.steps.map((s) =>
        s.id === updated.id ? updated : s
      ),
    };
    this.sidebar.setAgentSession(this.session);
  }

  private async recordHistory(step: AgentStep): Promise<void> {
    const existing = this.storage.getAgentHistory();
    await this.storage.saveAgentHistory([step, ...existing]);
    this.sidebar.setAgentSession(this.session);
  }

  private async listWorkspaceRelativeFiles(limit: number): Promise<string[]> {
    const uris = await vscode.workspace.findFiles(
      '**/*',
      '{**/node_modules/**,**/.git/**,**/dist/**,**/build/**,**/out/**}',
      limit
    );
    return uris
      .map((u) => vscode.workspace.asRelativePath(u))
      .filter((rel) => !isExcludedRelativePath(rel));
  }
}
