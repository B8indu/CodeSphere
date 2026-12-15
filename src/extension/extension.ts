import * as vscode from 'vscode';
import { AgentService } from './agent/AgentService.js';
import { ChatService } from './chat/ChatService.js';
import { CodeReviewService } from './code-review/CodeReviewService.js';
import { AssistantService } from './commands/AssistantService.js';
import { CodeSphereInlineCompletionProvider } from './completion/InlineCompletionProvider.js';
import { ContextService } from './context/ContextService.js';
import { DebuggingService } from './debugging/DebuggingService.js';
import {
  InlineEditService,
  VirtualDiffContentProvider,
} from './inline-edit/InlineEditService.js';
import { ProviderRegistry } from './providers/ProviderRegistry.js';
import { SidebarProvider } from './SidebarProvider.js';
import { StorageService } from './storage/StorageService.js';
import { logger } from './utils/logger.js';

export async function activate(
  context: vscode.ExtensionContext
): Promise<void> {
  logger.init();
  logger.info('Activating CodeSphere AI...');

  const storage = new StorageService(context);
  const registry = new ProviderRegistry(storage);
  const contextService = new ContextService(storage);
  const sidebarProvider = new SidebarProvider(context.extensionUri, storage);
  const chatService = new ChatService(
    storage,
    registry,
    contextService,
    sidebarProvider
  );
  const assistantService = new AssistantService(
    registry,
    contextService,
    sidebarProvider
  );
  const diffProvider = new VirtualDiffContentProvider();
  const inlineEditService = new InlineEditService(
    registry,
    sidebarProvider,
    diffProvider
  );
  const debuggingService = new DebuggingService(registry, sidebarProvider);
  const codeReviewService = new CodeReviewService(
    registry,
    contextService,
    sidebarProvider
  );
  const inlineCompletionProvider = new CodeSphereInlineCompletionProvider(
    storage,
    registry
  );
  const agentService = new AgentService(
    storage,
    registry,
    contextService,
    sidebarProvider
  );

  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(
      'codesphere-diff',
      diffProvider
    ),
    vscode.languages.registerInlineCompletionItemProvider(
      { pattern: '**' },
      inlineCompletionProvider
    )
  );

  sidebarProvider.setHandlers({
    onChatSend: (msg) => chatService.sendMessage(msg),
    onChatStop: (threadId) => chatService.stop(threadId),
    onContextPreview: async (msg) => {
      const result = await contextService.collect({
        attachCurrentFile: msg.attachCurrentFile,
        attachSelection: msg.attachSelection,
        attachWorkspaceContext: msg.attachWorkspaceContext,
        attachGitDiff: msg.attachGitDiff,
      });
      sidebarProvider.postMessage({
        type: 'context/previewResult',
        attachments: result.attachments,
        totalChars: result.totalChars,
      });
    },
    onExplain: (msg) => assistantService.explainSelection(msg.mode),
    onGenerateCode: (msg) =>
      assistantService.generateCode(msg.prompt, msg.targetLanguage),
    onInsertCode: (code) => assistantService.insertCodeAtCursor(code),
    onInlineEdit: async (instruction) => {
      await inlineEditService.proposeEdit(instruction);
    },
    onInlineEditAccept: async (proposalId) => {
      await inlineEditService.acceptEdit(proposalId);
    },
    onInlineEditReject: async (proposalId) => {
      inlineEditService.rejectEdit(proposalId);
    },
    onInlineEditOpenDiff: (proposalId) =>
      inlineEditService.openDiffPreview(proposalId),
    onDebugDiagnostics: () => debuggingService.analyzeActiveDiagnostics(),
    onDebugTerminal: (output) =>
      debuggingService.analyzeTerminalOutput(output),
    onDebugApplyFix: async (proposalId) => {
      await debuggingService.applyFix(proposalId);
    },
    onReviewFile: () => codeReviewService.reviewCurrentFile(),
    onReviewGitDiff: () => codeReviewService.reviewGitChanges(),
    onAgentStart: async (goal) => {
      await agentService.startGoal(goal);
    },
    onAgentApprove: (stepId) => agentService.approveStep(stepId),
    onAgentReject: (stepId) => agentService.rejectStep(stepId),
    onAgentStop: () => agentService.stop(),
    onProviderTest: async (providerId, apiKeyOverride) => {
      const { provider } = await registry.resolveById(
        providerId,
        apiKeyOverride
      );
      const result = await provider.healthCheck();
      sidebarProvider.postMessage({
        type: 'providers/healthResult',
        result,
      });
    },
    onProviderListModels: async (providerId) => {
      const { provider } = await registry.resolveById(providerId);
      const result = await provider.healthCheck();
      sidebarProvider.postMessage({
        type: 'providers/healthResult',
        result,
      });
    },
    onSettingsChanged: () => {
      inlineCompletionProvider.cancelInFlight();
    },
  });

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      SidebarProvider.viewType,
      sidebarProvider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('codesphere.openSidebar', () => {
      sidebarProvider.revealAndSwitchTab('chat');
    }),
    vscode.commands.registerCommand('codesphere.newChat', async () => {
      await sidebarProvider.newChatThread();
    }),
    vscode.commands.registerCommand('codesphere.explainCode', async () => {
      sidebarProvider.revealAndSwitchTab('assistant');
      await assistantService.explainSelection('simple');
    }),
    vscode.commands.registerCommand('codesphere.generateCode', async () => {
      sidebarProvider.revealAndSwitchTab('assistant');
      const prompt = await vscode.window.showInputBox({
        prompt: 'Describe the code you want CodeSphere AI to generate',
        placeHolder: 'e.g., Create an Express route handler with Zod validation',
      });
      if (prompt?.trim()) {
        await assistantService.generateCode(prompt.trim());
      }
    }),
    vscode.commands.registerCommand('codesphere.inlineEdit', async () => {
      sidebarProvider.revealAndSwitchTab('assistant');
      const instruction = await vscode.window.showInputBox({
        prompt: 'How should CodeSphere AI modify the selected code?',
        placeHolder: 'e.g., Refactor into async/await and add error handling',
      });
      if (instruction?.trim()) {
        await inlineEditService.proposeEdit(instruction.trim());
      }
    }),
    vscode.commands.registerCommand('codesphere.debugDiagnostics', async () => {
      sidebarProvider.revealAndSwitchTab('assistant');
      await debuggingService.analyzeActiveDiagnostics();
    }),
    vscode.commands.registerCommand('codesphere.reviewFile', async () => {
      sidebarProvider.revealAndSwitchTab('review');
      await codeReviewService.reviewCurrentFile();
    }),
    vscode.commands.registerCommand('codesphere.reviewGitChanges', async () => {
      sidebarProvider.revealAndSwitchTab('review');
      await codeReviewService.reviewGitChanges();
    }),
    vscode.commands.registerCommand('codesphere.toggleCompletion', async () => {
      const current = storage.getSettings().inlineCompletionEnabled;
      const next = await storage.updateSettings({
        inlineCompletionEnabled: !current,
      });
      sidebarProvider.postMessage({ type: 'settings/updated', settings: next });
      void vscode.window.showInformationMessage(
        `CodeSphere AI inline completion ${next.inlineCompletionEnabled ? 'enabled' : 'disabled'}.`
      );
    })
  );

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(() => {
      sidebarProvider.pushEditorSnapshot();
    }),
    vscode.window.onDidChangeTextEditorSelection(() => {
      sidebarProvider.pushEditorSnapshot();
    }),
    vscode.languages.onDidChangeDiagnostics(() => {
      sidebarProvider.pushEditorSnapshot();
    })
  );

  logger.info('CodeSphere AI activated successfully.');
}

export function deactivate(): void {
  logger.info('Deactivating CodeSphere AI.');
  logger.dispose();
}
