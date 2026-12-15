import * as path from 'node:path';

/**
 * Resolves a candidate relative or absolute path strictly within the workspace root.
 * Throws an error if the path escapes the workspace root (path traversal).
 */
export function resolveSafeWorkspacePath(
  workspaceRoot: string,
  candidatePath: string
): string {
  if (!workspaceRoot) {
    throw new Error('No workspace folder is open.');
  }
  if (!candidatePath || typeof candidatePath !== 'string') {
    throw new Error('Invalid file path.');
  }

  const normalizedRoot = path.resolve(workspaceRoot);
  const resolved = path.isAbsolute(candidatePath)
    ? path.resolve(candidatePath)
    : path.resolve(normalizedRoot, candidatePath);

  const relative = path.relative(normalizedRoot, resolved);
  if (
    relative.startsWith('..') ||
    path.isAbsolute(relative) ||
    relative === '..'
  ) {
    throw new Error(
      `Access denied: "${candidatePath}" is outside the opened workspace.`
    );
  }

  return resolved;
}

/**
 * Checks whether a path is considered sensitive or excluded from AI context.
 */
export function isExcludedRelativePath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').toLowerCase();
  const segments = normalized.split('/');

  const excludedDirs = new Set([
    'node_modules',
    '.git',
    'dist',
    'build',
    'out',
    'coverage',
    '.next',
    '.nuxt',
    '.venv',
    'venv',
    '__pycache__',
    'target',
  ]);

  for (const seg of segments) {
    if (excludedDirs.has(seg)) {
      return true;
    }
  }

  const baseName = segments[segments.length - 1] ?? '';
  if (
    baseName === '.env' ||
    baseName.startsWith('.env.') ||
    baseName.endsWith('.pem') ||
    baseName.endsWith('.key') ||
    baseName.endsWith('.p12') ||
    baseName.endsWith('.pfx') ||
    baseName === 'id_rsa' ||
    baseName === 'id_ed25519' ||
    baseName.endsWith('.sqlite') ||
    baseName.endsWith('.db')
  ) {
    if (baseName === '.env.example') {
      return false;
    }
    return true;
  }

  const binaryExts = [
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.webp',
    '.ico',
    '.bmp',
    '.pdf',
    '.zip',
    '.tar',
    '.gz',
    '.7z',
    '.exe',
    '.dll',
    '.so',
    '.dylib',
    '.wasm',
    '.vsix',
    '.woff',
    '.woff2',
    '.ttf',
    '.eot',
    '.mp3',
    '.mp4',
    '.mov',
    '.lock',
  ];
  return binaryExts.some((ext) => baseName.endsWith(ext));
}
