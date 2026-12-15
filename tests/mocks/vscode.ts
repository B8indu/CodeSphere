import { vi } from 'vitest';

export class Uri {
  constructor(public readonly fsPath: string) {}
  static file(p: string) {
    return new Uri(p);
  }
  static parse(value: string) {
    return new Uri(value);
  }
  static joinPath(base: Uri, ...parts: string[]) {
    return new Uri([base.fsPath, ...parts].join('/'));
  }
  toString() {
    return this.fsPath;
  }
}

export class EventEmitter<T> {
  private listeners: Array<(e: T) => unknown> = [];
  event = (listener: (e: T) => unknown) => {
    this.listeners.push(listener);
    return { dispose: () => {} };
  };
  fire(data: T) {
    for (const l of this.listeners) l(data);
  }
}

export class Position {
  constructor(
    public line: number,
    public character: number
  ) {}
}

export class Range {
  public readonly start: Position;
  public readonly end: Position;
  constructor(
    public startLine: number,
    public startChar: number,
    public endLine: number,
    public endChar: number
  ) {
    this.start = new Position(startLine, startChar);
    this.end = new Position(endLine, endChar);
  }
}

export class InlineCompletionItem {
  constructor(
    public insertText: string,
    public range?: Range
  ) {}
}

export enum DiagnosticSeverity {
  Error = 0,
  Warning = 1,
  Information = 2,
  Hint = 3,
}

export enum ConfigurationTarget {
  Global = 1,
  Workspace = 2,
  WorkspaceFolder = 3,
}

const configStore = new Map<string, unknown>();

export const workspace = {
  workspaceFolders: [{ name: 'test-workspace', uri: new Uri('/workspace') }],
  asRelativePath: (uri: Uri | string) =>
    typeof uri === 'string' ? uri : uri.fsPath.replace('/workspace/', ''),
  getConfiguration: (_section?: string) => ({
    get: <T>(key: string, defaultValue: T): T =>
      (configStore.has(key) ? configStore.get(key) : defaultValue) as T,
    update: vi.fn(async (key: string, val: unknown) => {
      configStore.set(key, val);
    }),
  }),
  findFiles: vi.fn(async () => []),
  openTextDocument: vi.fn(),
  fs: {
    readFile: vi.fn(),
    writeFile: vi.fn(),
  },
};

export const window = {
  activeTextEditor: undefined as unknown,
  visibleTextEditors: [] as unknown[],
  createOutputChannel: vi.fn(() => ({
    appendLine: vi.fn(),
    dispose: vi.fn(),
  })),
  registerWebviewViewProvider: vi.fn(() => ({ dispose: vi.fn() })),
  showInformationMessage: vi.fn(),
  showWarningMessage: vi.fn(),
  showErrorMessage: vi.fn(),
  onDidChangeActiveTextEditor: vi.fn(() => ({ dispose: vi.fn() })),
  onDidChangeTextEditorSelection: vi.fn(() => ({ dispose: vi.fn() })),
  createTerminal: vi.fn(),
};

export const commands = {
  registerCommand: vi.fn(() => ({ dispose: vi.fn() })),
  executeCommand: vi.fn(),
};

export const languages = {
  getDiagnostics: vi.fn(() => []),
  onDidChangeDiagnostics: vi.fn(() => ({ dispose: vi.fn() })),
  registerInlineCompletionItemProvider: vi.fn(() => ({ dispose: vi.fn() })),
};

export const env = {
  clipboard: {
    writeText: vi.fn(async () => {}),
  },
};

export const extensions = {
  getExtension: vi.fn(() => undefined),
};

export class WorkspaceEdit {
  replace = vi.fn();
}

export const applyEdit = vi.fn(async () => true);
workspace['applyEdit' as keyof typeof workspace] = applyEdit as never;
