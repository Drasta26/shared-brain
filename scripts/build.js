// Makes shared-brain-<version>.mcpb, the file people double-click to install.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

for (const f of fs.readdirSync('.')) if (f.endsWith('.mcpb')) fs.rmSync(f);
fs.rmSync('build', { recursive: true, force: true });
fs.mkdirSync('build');
await build({
  entryPoints: ['src/server.js'], outfile: 'build/server.mjs', bundle: true,
  platform: 'node', target: 'node20', format: 'esm', legalComments: 'inline',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
for (const f of ['manifest.json', 'LICENSE', 'README.md', 'PROMPT.md', 'SECURITY.md']) fs.copyFileSync(f, `build/${f}`);
execFileSync('npx', ['--yes', '@anthropic-ai/mcpb@2.1.2', 'pack', 'build', `shared-brain-${JSON.parse(fs.readFileSync('package.json', 'utf8')).version}.mcpb`], { stdio: 'inherit', shell: process.platform === 'win32' });
