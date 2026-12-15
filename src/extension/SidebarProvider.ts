import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type {
  ExtensionToWebviewMessage,
  WebviewToExtensionMessage,
} from '../shared/protocols/messages.js';
import type {
  AgentSession,
  AppBootstrapState,
  DebugFixProposal,
  EditorSelectionSnapshot,
  InlineEditProposal,
  ReviewReport,
  SidebarTab,
} from '../shared/types/index.js';
import { createEmptyThread, type StorageService } from './storage/StorageService.js';
import { logger } from './utils/logger.js';

export interface SidebarHandlers {
  onChatSend?: (
    msg: Extract<WebviewToExtensionMessage, { type: 'chat/send' }>
  ) => Promise<void>;
  onChatStop?: (threadId: string) => void;
  onContextPreview?: (
    msg: Extract<WebviewToExtensionMessage, { type: 'context/preview' }>
  ) => Promise<void>;
  onExplain?: (
    msg: Extract<WebviewToExtensionMessage, { type: 'assistant/explain' }>
  ) => Promise<void>;
  onGenerateCode?: (
    msg: Extract<WebviewToExtensionMessage, { type: 'assistant/generateCode' }>
  ) => Promise<void>;
  onInsertCode?: (code: string) => Promise<void>;
  onInlineEdit?: (instruction: string) => Promise<void>;
  onInlineEditAccept?: (proposalId: string) => Promise<void>;
  onInlineEditReject?: (proposalId: string) => Promise<void>;
  onInlineEditOpenDiff?: (proposalId: string) => Promise<void>;
  onDebugDiagnostics?: () => Promise<void>;
  onDebugTerminal?: (terminalOutput: string) => Promise<void>;
  onDebugApplyFix?: (proposalId: string) => Promise<void>;
  onReviewFile?: () => Promise<void>;
  onReviewGitDiff?: () => Promise<void>;
  onAgentStart?: (goal: string) => Promise<void>;
  onAgentApprove?: (stepId: string) => Promise<void>;
  onAgentReject?: (stepId: string) => Promise<void>;
  onAgentStop?: () => void;
  onProviderTest?: (
    providerId: string,
    apiKeyOverride?: string
  ) => Promise<void>;
  onProviderListModels?: (providerId: string) => Promise<void>;
  onSettingsChanged?: () => void;
}

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'codesphere.sidebarView';

  private view?: vscode.WebviewView;
  private activeTab: SidebarTab = 'chat';
  private pendingEdit: InlineEditProposal | null = null;
  private latestReview: ReviewReport | null = null;
  private latestDebug: DebugFixProposal | null = null;
  private agentSession: AgentSession | null = null;
  private handlers: SidebarHandlers = {};

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly storage: StorageService
  ) {}

  setHandlers(handlers: SidebarHandlers): void {
    this.handlers = handlers;
  }

  setPendingEdit(proposal: InlineEditProposal | null): void {
    this.pendingEdit = proposal;
    this.postMessage({ type: 'inlineEdit/proposal', proposal });
  }

  setLatestReview(report: ReviewReport): void {
    this.latestReview = report;
    this.postMessage({ type: 'review/result', report });
  }

  setLatestDebug(proposal: DebugFixProposal): void {
    this.latestDebug = proposal;
    this.postMessage({ type: 'debug/result', proposal });
  }

  setAgentSession(session: AgentSession | null): void {
    this.agentSession = session;
    this.postMessage({
      type: 'agent/sessionUpdated',
      session,
      history: this.storage.getAgentHistory(),
    });
  }

  public revealAndSwitchTab(tab: SidebarTab): void {
    this.activeTab = tab;
    if (this.view) {
      this.view.show?.(true);
      this.postMessage({ type: 'nav/tabChanged', tab });
    } else {
      void vscode.commands.executeCommand('codesphere.sidebarView.focus');
    }
  }

  public postMessage(message: ExtensionToWebviewMessage): void {
    void this.view?.webview.postMessage(message);
  }

  public pushEditorSnapshot(): void {
    if (!this.view) return;
    this.postMessage({
      type: 'editor/snapshot',
      snapshot: this.collectEditorSnapshot(),
    });
  }

  public async newChatThread(): Promise<void> {
    const fresh = createEmptyThread();
    const threads = await this.storage.saveThread(fresh);
    await this.storage.setActiveThreadId(fresh.id);
    this.postMessage({ type: 'chat/threadUpdated', thread: fresh, threads });
    this.revealAndSwitchTab('chat');
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview'),
        vscode.Uri.joinPath(this.extensionUri, 'assets'),
      ],
    };

    webviewView.webview.html = this.buildHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(
      async (message: WebviewToExtensionMessage) => {
        try {
          await this.handleMessage(message);
        } catch (err) {
          logger.error('Failed handling webview message', err);
          this.postMessage({
            type: 'toast/notify',
            level: 'error',
            message:
              err instanceof Error ? err.message : 'Unexpected extension error',
          });
        }
      }
    );
  }

  private async handleMessage(msg: WebviewToExtensionMessage): Promise<void> {
    switch (msg.type) {
      case 'webview/ready': {
        const state = await this.buildBootstrapState();
        this.postMessage({ type: 'state/bootstrap', state });
        break;
      }
      case 'nav/setTab': {
        this.activeTab = msg.tab;
        break;
      }
      case 'chat/newThread': {
        const fresh = createEmptyThread();
        const threads = await this.storage.saveThread(fresh);
        await this.storage.setActiveThreadId(fresh.id);
        this.postMessage({
          type: 'chat/threadUpdated',
          thread: fresh,
          threads,
        });
        break;
      }
      case 'chat/selectThread': {
        const threads = this.storage.getThreads();
        const found = threads.find((t) => t.id === msg.threadId);
        if (found) {
          await this.storage.setActiveThreadId(found.id);
          this.postMessage({
            type: 'chat/threadUpdated',
            thread: found,
            threads,
          });
        }
        break;
      }
      case 'chat/deleteThread': {
        const { threads, active } = await this.storage.deleteThread(
          msg.threadId
        );
        this.postMessage({
          type: 'chat/threadUpdated',
          thread: active,
          threads,
        });
        break;
      }
      case 'chat/clearHistory': {
        const { threads, active } = await this.storage.clearThreads();
        this.postMessage({
          type: 'chat/threadUpdated',
          thread: active,
          threads,
        });
        break;
      }
      case 'chat/send':
        await this.handlers.onChatSend?.(msg);
        break;
      case 'chat/stop':
        this.handlers.onChatStop?.(msg.threadId);
        break;
      case 'context/preview':
        await this.handlers.onContextPreview?.(msg);
        break;
      case 'assistant/explain':
        await this.handlers.onExplain?.(msg);
        break;
      case 'assistant/generateCode':
        await this.handlers.onGenerateCode?.(msg);
        break;
      case 'assistant/insertCode':
        await this.handlers.onInsertCode?.(msg.code);
        break;
      case 'assistant/inlineEdit':
        await this.handlers.onInlineEdit?.(msg.instruction);
        break;
      case 'inlineEdit/accept':
        await this.handlers.onInlineEditAccept?.(msg.proposalId);
        break;
      case 'inlineEdit/reject':
        await this.handlers.onInlineEditReject?.(msg.proposalId);
        break;
      case 'inlineEdit/openDiff':
        await this.handlers.onInlineEditOpenDiff?.(msg.proposalId);
        break;
      case 'debug/analyzeDiagnostics':
        await this.handlers.onDebugDiagnostics?.();
        break;
      case 'debug/analyzeTerminal':
        await this.handlers.onDebugTerminal?.(msg.terminalOutput);
        break;
      case 'debug/applyFix':
        await this.handlers.onDebugApplyFix?.(msg.proposalId);
        break;
      case 'review/runFile':
        await this.handlers.onReviewFile?.();
        break;
      case 'review/runGitDiff':
        await this.handlers.onReviewGitDiff?.();
        break;
      case 'agent/start':
        await this.handlers.onAgentStart?.(msg.goal);
        break;
      case 'agent/approveStep':
        await this.handlers.onAgentApprove?.(msg.stepId);
        break;
      case 'agent/rejectStep':
        await this.handlers.onAgentReject?.(msg.stepId);
        break;
      case 'agent/stop':
        this.handlers.onAgentStop?.();
        break;
      case 'agent/clearHistory':
        await this.storage.saveAgentHistory([]);
        this.postMessage({
          type: 'agent/sessionUpdated',
          session: this.agentSession,
          history: [],
        });
        break;
      case 'providers/save': {
        const providers = await this.storage.saveProvider(
          msg.profile,
          msg.apiKey
        );
        const routing = this.storage.getRouting(providers);
        this.postMessage({
          type: 'providers/updated',
          providers,
          routing,
        });
        this.postMessage({
          type: 'toast/notify',
          level: 'info',
          message: `Saved provider "${msg.profile.name}".`,
        });
        break;
      }
      case 'providers/delete': {
        const providers = await this.storage.deleteProvider(msg.providerId);
        const routing = this.storage.getRouting(providers);
        await this.storage.saveRouting(routing);
        this.postMessage({
          type: 'providers/updated',
          providers,
          routing,
        });
        break;
      }
      case 'providers/test':
        await this.handlers.onProviderTest?.(msg.providerId, msg.apiKeyOverride);
        break;
      case 'providers/listModels':
        await this.handlers.onProviderListModels?.(msg.providerId);
        break;
      case 'routing/update': {
        await this.storage.saveRouting(msg.routing);
        const providers = await this.storage.getProviders();
        this.postMessage({
          type: 'providers/updated',
          providers,
          routing: msg.routing,
        });
        break;
      }
      case 'settings/update': {
        const settings = await this.storage.updateSettings(msg.settings);
        this.postMessage({ type: 'settings/updated', settings });
        this.handlers.onSettingsChanged?.();
        break;
      }
      case 'editor/copyToClipboard':
        await vscode.env.clipboard.writeText(msg.text);
        this.postMessage({
          type: 'toast/notify',
          level: 'info',
          message: 'Copied to clipboard.',
        });
        break;
    }
  }

  private async buildBootstrapState(): Promise<AppBootstrapState> {
    const providers = await this.storage.getProviders();
    const routing = this.storage.getRouting(providers);
    const threads = this.storage.getThreads();
    const activeThread = this.storage.getActiveThread();
    const settings = this.storage.getSettings();
    const workspaceName =
      vscode.workspace.workspaceFolders?.[0]?.name ?? 'No Workspace';

    return {
      activeTab: this.activeTab,
      providers,
      routing,
      activeThread,
      threads,
      settings,
      editorSnapshot: this.collectEditorSnapshot(),
      workspaceName,
      pendingEdit: this.pendingEdit,
      latestReview: this.latestReview,
      latestDebug: this.latestDebug,
      agentSession: this.agentSession,
      agentHistory: this.storage.getAgentHistory(),
    };
  }

  private collectEditorSnapshot(): EditorSelectionSnapshot {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return {
        hasEditor: false,
        hasSelection: false,
        diagnosticsCount: 0,
      };
    }

    const doc = editor.document;
    const sel = editor.selection;
    const hasSelection = !sel.isEmpty;
    const selectedText = hasSelection ? doc.getText(sel) : undefined;
    const selectionRange = hasSelection
      ? `L${sel.start.line + 1}-L${sel.end.line + 1}`
      : undefined;
    const diagnosticsCount = vscode.languages.getDiagnostics(doc.uri).length;

    return {
      hasEditor: true,
      filePath: vscode.workspace.asRelativePath(doc.uri),
      fileName: path.basename(doc.fileName),
      language: doc.languageId,
      hasSelection,
      selectedText,
      selectionRange,
      diagnosticsCount,
    };
  }

  private buildHtml(webview: vscode.Webview): string {
    const webviewDist = path.join(
      this.extensionUri.fsPath,
      'dist',
      'webview'
    );
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(
        this.extensionUri,
        'dist',
        'webview',
        'assets',
        'webview.js'
      )
    );

    const assetsDir = path.join(webviewDist, 'assets');
    let cssLinkTag = '';
    if (fs.existsSync(assetsDir)) {
      const cssFile = fs
        .readdirSync(assetsDir)
        .find((file) => file.endsWith('.css'));
      if (cssFile) {
        const cssUri = webview.asWebviewUri(
          vscode.Uri.joinPath(
            this.extensionUri,
            'dist',
            'webview',
            'assets',
            cssFile
          )
        );
        cssLinkTag = `<link rel="stylesheet" href="${cssUri}" />`;
      }
    }

    const nonce = crypto.randomBytes(16).toString('hex');

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${webview.cspSource} data:; font-src ${webview.cspSource};" />
    <title>CodeSphere AI</title>
    ${cssLinkTag}
  </head>
  <body>
    <div id="root"></div>
    <script type="module" nonce="${nonce}" src="${scriptUri}"></script>
  </body>
</html>`;
  }
}
