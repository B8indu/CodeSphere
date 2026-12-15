import * as vscode from 'vscode';

const SECRET_PATTERNS = [
  /sk-[a-zA-Z0-9_-]{12,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /Bearer\s+[a-zA-Z0-9._-]{10,}/gi,
  /x-api-key:\s*\S+/gi,
];

export function redactSecrets(input: string): string {
  let output = input;
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, '[REDACTED]');
  }
  return output;
}

class CodeSphereLogger {
  private channel: vscode.OutputChannel | undefined;

  init(): void {
    if (!this.channel) {
      this.channel = vscode.window.createOutputChannel('CodeSphere AI');
    }
  }

  info(message: string): void {
    this.write('INFO', message);
  }

  warn(message: string): void {
    this.write('WARN', message);
  }

  error(message: string, err?: unknown): void {
    const detail =
      err instanceof Error ? `${err.message}` : err ? String(err) : '';
    this.write('ERROR', detail ? `${message}: ${detail}` : message);
  }

  private write(level: string, message: string): void {
    const line = `[${new Date().toISOString()}] [${level}] ${redactSecrets(message)}`;
    if (this.channel) {
      this.channel.appendLine(line);
    }
  }

  dispose(): void {
    this.channel?.dispose();
    this.channel = undefined;
  }
}

export const logger = new CodeSphereLogger();
