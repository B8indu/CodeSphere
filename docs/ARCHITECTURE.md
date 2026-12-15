# CodeSphere AI — Architecture & Development Plan

## 1. Overview

**CodeSphere AI** is an independent, open-source AI coding assistant extension for Visual Studio Code. It provides a modular architecture separating the **VS Code Extension Host** (Node.js/TypeScript), the **Webview UI** (React + Vite + Tailwind CSS), **AI Provider Adapters** (Ollama, OpenAI, OpenAI-compatible, Google Gemini, Anthropic), and **Shared Typed Protocols**.

## 2. High-Level Architecture

```mermaid
flowchart LR
    subgraph VSCode["VS Code Host"]
        Editor["Editor / Diagnostics / Git API"]
        Secrets["VS Code SecretStorage"]
        InlineComp["InlineCompletionItemProvider"]
        Commands["Extension Commands & Menus"]
        ExtHost["Extension Controller & Router"]
    end

    subgraph Core["Core Services"]
        Ctx["Context Engine\n(File, Selection, Workspace, Git Diff)"]
        ChatSvc["Chat Service"]
        EditSvc["Inline Edit & Diff Engine"]
        DebugSvc["Debugging & Diagnostics Service"]
        ReviewSvc["Code Review Engine"]
        AgentSvc["Safe Agent Orchestrator\n(Approval Gate)"]
    end

    subgraph Providers["AI Provider Layer (Unified Interface)"]
        Registry["Provider Registry"]
        Ollama["Ollama Adapter\n(Local HTTP /api/chat & /api/generate)"]
        OpenAI["OpenAI & Compatible Adapter\n(/v1/chat/completions)"]
        Gemini["Google Gemini Adapter\n(generateContent / streamGenerateContent)"]
        Anthropic["Anthropic Adapter\n(/v1/messages)"]
    end

    subgraph Webview["Sidebar Webview (React + Vite + Tailwind)"]
        App["App Shell & Navigation"]
        Views["Chat | Assistant | Review | Agent\nProviders | History | Settings"]
        Bridge["Typed PostMessage Bridge"]
    end

    Editor --> Ctx
    Commands --> ExtHost
    InlineComp --> Registry
    Secrets --> Registry
    ExtHost <--> Bridge
    Bridge --> App --> Views
    ExtHost --> ChatSvc & EditSvc & DebugSvc & ReviewSvc & AgentSvc
    ChatSvc & EditSvc & DebugSvc & ReviewSvc & AgentSvc --> Ctx
    ChatSvc & EditSvc & DebugSvc & ReviewSvc & AgentSvc --> Registry
    Registry --> Ollama & OpenAI & Gemini & Anthropic
```

## 3. Directory Structure

- `src/extension/` — VS Code Extension Host code (Node.js/TypeScript, bundled via esbuild to `dist/extension.js`)
  - `extension.ts` — Activation lifecycle, command registration, webview provider, inline completion registration
  - `commands/` — Command palette & editor context-menu actions
  - `providers/` — Unified `AIProvider` interface + Ollama, OpenAI, OpenAI-compatible, Gemini, and Anthropic implementations
  - `completion/` — Debounced, cancellable `InlineCompletionItemProvider` with prefix/suffix context
  - `chat/` — Streaming chat session manager & prompt builder
  - `inline-edit/` — Selection edit + diff generation + VS Code diff preview / accept-reject flow
  - `code-review/` — File and Git working-tree review parser with severity findings (Critical/High/Medium/Low)
  - `agent/` — Multi-step workspace agent with strict path sandboxing, file-edit approval, and terminal confirmation
  - `debugging/` — Diagnostics reader, compiler error analyzer, and terminal output debugger
  - `context/` — Workspace context collector with secret/binary/build exclusions and token budget limits
  - `storage/` — `SecretStorage` API key manager, provider profiles, and conversation history persistence
  - `utils/` — Path safety validation, SSE/NDJSON stream parsing, logger (redacts secrets)
- `src/webview/` — React + Vite + Tailwind CSS sidebar application (built to `dist/webview/`)
- `src/shared/` — Strict TypeScript types and message protocols shared between Extension Host and Webview
- `tests/` — Vitest unit and integration test suites (with mocked HTTP/VS Code APIs)
- `docs/` — Architecture and developer documentation

## 4. Phased Implementation Plan

1. **Phase 1 — Foundation & UI Shell**: Extension manifest, TypeScript/esbuild/Vite/Tailwind setup, sidebar WebviewViewProvider, dark/light theme support, 7-section sidebar navigation, and verified build + activation.
2. **Phase 2 — AI Providers & Streaming Chat**: `AIProvider` abstraction, Ollama, OpenAI-compatible, OpenAI, Google Gemini, Anthropic adapters, `SecretStorage` key management, provider test-connection, and real streaming chat with stop/cancel and Markdown code blocks.
3. **Phase 3 — Workspace Context, Explain, Codegen & Inline Edit**: Context engine (respecting `.gitignore` / secret exclusions), Explain Code modes, Code Generation with editor insertion, and Inline Edit with before/after diff preview and explicit Accept/Reject.
4. **Phase 4 — Code Completion, AI Debugging & Code Review**: Ghost-text `InlineCompletionItemProvider` with debounce & `AbortController`, Diagnostics + terminal error debugger, and Git diff + file Code Review with Critical/High/Medium/Low evidence-backed findings.
5. **Phase 5 — Safe AI Agent Mode**: Workspace-sandboxed file inspection/search, multi-step plan generation, multi-file proposed edits requiring explicit user approval, terminal command confirmation, and action history log.
6. **Phase 6 — Testing, Hardening & Release Readiness**: Comprehensive Vitest unit & integration tests, performance/bundle checks, complete README & CONTRIBUTING docs, and VSIX packaging verification.
