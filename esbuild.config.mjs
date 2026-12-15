import * as esbuild from 'esbuild';

const isWatch = process.argv.includes('--watch');

const context = await esbuild.context({
  entryPoints: ['src/extension/extension.ts'],
  bundle: true,
  format: 'cjs',
  minify: !isWatch,
  sourcemap: true,
  sourcesContent: false,
  platform: 'node',
  target: 'node20',
  outfile: 'dist/extension.js',
  external: ['vscode'],
  logLevel: 'info',
});

if (isWatch) {
  await context.watch();
  console.log('[CodeSphere AI] Watching extension bundle...');
} else {
  await context.rebuild();
  await context.dispose();
}
