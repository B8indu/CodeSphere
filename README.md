# CodeSphere AI

An original, open-source AI coding assistant extension for Visual Studio Code supporting both **local AI models (Ollama)** and **cloud AI APIs** (OpenAI, OpenAI-compatible servers, Google Gemini, and Anthropic).

## Features

- **AI Chat Assistant** — Streaming Markdown chat with syntax-highlighted code blocks, copy & insert-at-cursor actions, stop-generation cancellation, and workspace context inspection.
- **Inline Code Completion** — Debounced, cancellable ghost-text completions via VS Code `InlineCompletionItemProvider` (`Tab` to accept, `Escape` to dismiss), with separate model routing.
- **Explain Selected Code** — Six focused explanation modes: simple explanation, line-by-line walkthrough, algorithm identification, time & space complexity, symbols breakdown, and potential issues.
- **AI Code Generation** — Generate functions, components, SQL queries, REST endpoints, or unit tests and insert directly at the editor cursor.
- **Inline Code Editing with Diff Review** — Propose edits on selected code, inspect a native VS Code side-by-side Diff preview, and explicitly Accept or Reject before any file is modified.
- **AI Debugging** — Read active VS Code compiler diagnostics or analyze pasted terminal error output and review proposed fixes.
- **Evidence-Based Code Review** — Review the current file or Git working-tree changes with **Critical / High / Medium / Low** findings backed by quoted code evidence.
- **Safe Agent Mode** — Workspace-sandboxed file inspection, search, and multi-step planning with mandatory user approval before every file edit, file creation, or terminal command, plus an auditable action history.
- **Model Provider Management** — Configure Ollama, OpenAI-compatible APIs, OpenAI, Google Gemini, and Anthropic with connection health checks, model discovery, and `VS Code SecretStorage` for API keys.

## Screenshots

> Add screenshots of the CodeSphere AI sidebar (Chat, Inline Diff Review, Code Review, Safe Agent Mode, and Model Providers) under `docs/screenshots/` after launching in the VS Code Extension Development Host (`F5`).

## Technology Stack

- **Extension Host:** TypeScript, Node.js, VS Code Extension API, esbuild
- **Sidebar Webview:** React 18, Vite, Tailwind CSS, Lucide Icons, Marked + Highlight.js
- **Diff Engine:** `diff` (`createTwoFilesPatch`) + VS Code Virtual Diff Document Provider
- **Testing:** Vitest

## Architecture

```mermaid
flowchart LR
    subgraph VSCode["VS Code Host"]
        Editor["Editor / Diagnostics / Git"]
        Secrets["VS Code SecretStorage"]
        Inline["InlineCompletionItemProvider"]
        Ext["Extension Host Controller"]
    end

    subgraph Services["Core Services"]
        Ctx["Context Engine"]
        Chat["Chat Service"]
        Edit["Inline Edit & Diff"]
        Debug["Diagnostics Debugger"]
        Review["Code Review Engine"]
        Agent["Safe Agent Orchestrator"]
    end

    subgraph Providers["AI Provider Layer"]
        Ollama["Ollama (Local)"]
        OpenAI["OpenAI & Compatible"]
        Gemini["Google Gemini"]
        Anthropic["Anthropic"]
    end

    subgraph UI["Sidebar Webview (React + Vite + Tailwind)"]
        Nav["7-Section Navigation"]
        Views["Chat | Assistant | Review | Agent | Providers | History | Settings"]
    end

    Editor --> Ctx
    Inline --> Providers
    Secrets --> Providers
    Ext <--> UI
    Ext --> Chat & Edit & Debug & Review & Agent
    Chat & Edit & Debug & Review & Agent --> Ctx
    Chat & Edit & Debug & Review & Agent --> Providers
```

## Installation & Running Locally

### Prerequisites

- **Node.js** 20+ and **npm**
- **Visual Studio Code** 1.90+
- Optional: **Ollama** installed locally for offline local models

### Development Setup

```bash
git clone <your-repo-url>
cd codesphere-ai
npm install
npm run typecheck
npm run build
npm test
```

To run the extension inside VS Code:
1. Open the project folder in VS Code.
2. Press `F5` to launch the **Extension Development Host**.
3. Click the **CodeSphere AI** icon in the Activity Bar (or press `Ctrl+Shift+L` / `Cmd+Shift+L`).

### Package as VSIX

```bash
npm run package
# Installs @vscode/vsce on demand and produces codesphere-ai-0.1.0.vsix
code --install-extension codesphere-ai-0.1.0.vsix
```

## Configuring AI Providers

### 1. Local Models with Ollama

1. Install Ollama from https://ollama.com and pull a coding model:
   ```bash
   ollama pull qwen2.5-coder:7b
   ```
2. Ensure Ollama is running (`http://localhost:11434`).
3. Open **CodeSphere AI → Model Providers**, select **Ollama (Local)**, and click **Test Connection**.

### 2. Cloud & OpenAI-Compatible Providers

1. Open **CodeSphere AI → Model Providers**.
2. Choose **OpenAI**, **Google Gemini**, **Anthropic**, or **OpenAI-Compatible API** (e.g., LM Studio, vLLM, llama.cpp server).
3. Enter your API endpoint, model name, and API key (stored exclusively in **VS Code SecretStorage**).
4. Click **Save Provider** and **Test Connection**.
5. Use **Active Model Routing** to choose different providers/models for Chat vs. Inline Code Completion.

## Using Each Feature

- **Chat (`Ctrl+Shift+L`)**: Toggle context chips (`Current File`, `Selection`, `Workspace`, `Git Diff`), click **Inspect** to verify what will be sent, and stream answers with Stop support.
- **Code Assistant**: Highlight code in the editor to run **Explain Code**, **Inline Edit** (`Ctrl+Shift+I`), or paste/analyze diagnostics in **AI Debugging**.
- **Code Review**: Click **Review Current File** or **Review Git Changes** for severity-ranked findings with quoted code evidence.
- **Agent Mode**: Enter a multi-step coding goal; review diffs and terminal commands and explicitly approve or reject each step.

## Project Structure

```text
src/
  extension/
    agent/          # Safe multi-step workspace agent & approval gate
    chat/           # Streaming chat session manager
    code-review/    # File & Git diff evidence-based reviewer
    commands/       # Explain & code generation services
    completion/     # Debounced inline ghost-text provider
    context/        # Workspace, file, Git diff & secret-filtering collector
    debugging/      # Diagnostics & terminal error analyzer
    inline-edit/    # Selection diff generator & VS Code diff preview
    providers/      # Ollama, OpenAI-compatible, Gemini, Anthropic adapters
    storage/        # SecretStorage keys, threads, settings, agent history
    utils/          # Path traversal guard & secret-redacting logger
    SidebarProvider.ts
    extension.ts
  webview/
    src/
      components/   # MarkdownRenderer (XSS-safe), SidebarNav
      hooks/        # Typed extension-webview bridge
      pages/        # Chat, Assistant, CodeReview, AgentMode, Providers, History, Settings
      services/     # VS Code API wrapper
      styles/       # Theme-aware Tailwind CSS tokens
  shared/
    protocols/      # Typed Extension <-> Webview messages
    types/          # Shared domain interfaces
tests/
  unit/             # Phase 1-5 unit test suites
  integration/      # Chat & Context integration tests
  mocks/            # VS Code API test harness
assets/             # Original CodeSphere AI SVG & PNG icons
docs/               # Architecture documentation
```

## Testing

```bash
npm test
```

All automated tests run via **Vitest** with mocked HTTP streams and VS Code APIs.

## Security & Privacy

- **Zero Telemetry:** Telemetry is disabled by default (`codesphere.telemetry.enabled: false`).
- **SecretStorage:** API keys are stored in VS Code's OS-backed `SecretStorage`, never in plain-text settings or logs.
- **Context Filtering:** `.env`, `*.pem`, `*.key`, `node_modules`, `.git`, `dist`, `build`, and binary files are automatically excluded.
- **Path Sandboxing:** Agent file operations enforce strict workspace containment (`resolveSafeWorkspacePath`).
- **Human-in-the-Loop:** Inline edits, agent file writes, and terminal commands never run without explicit user approval.

## Known Limitations & Future Improvements

- Real-time extension host smoke testing requires launching inside VS Code (`F5` or `@vscode/test-electron`), as automated Vitest suites mock the `vscode` host API.
- Multi-root workspace support currently targets the primary workspace folder (`workspaceFolders[0]`).
- Planned enhancements: `@file` slash-mentions in chat, local embedding index for semantic workspace search, and multi-file agent patch batching.

## License

MIT — see [LICENSE](./LICENSE).
