# Contributing to CodeSphere AI

Thank you for contributing to **CodeSphere AI**! This project is an independent, open-source AI coding assistant for Visual Studio Code.

## Development Workflow

1. Fork the repository and clone your fork locally.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run typechecks, builds, and tests before making changes:
   ```bash
   npm run typecheck
   npm run build
   npm test
   ```
4. Launch the Extension Development Host in VS Code:
   - Open this folder in VS Code.
   - Press `F5` (or run `Extension` launch configuration) to open a new VS Code window with CodeSphere AI active.

## Coding Standards

- Keep **Extension Host** (`src/extension/`), **Webview UI** (`src/webview/`), and **Shared Protocols** (`src/shared/`) cleanly decoupled.
- Never hardcode API keys or bypass `vscode.SecretStorage`.
- Never execute AI-proposed file edits or terminal commands without explicit user confirmation.
- Write Vitest unit or integration tests for new features or bug fixes in `tests/`.
- Keep all code original — do not copy source files or UI assets from other extensions.

## Submitting Pull Requests

1. Create a descriptive feature branch (e.g., `feat/ollama-fim-options`).
2. Ensure `npm run typecheck`, `npm run build`, and `npm test` all pass.
3. Describe the motivation, changes, and test coverage in your PR description.
