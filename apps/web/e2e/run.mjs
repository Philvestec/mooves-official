// Serves the built preview and runs the browser journey against it.
import { spawn } from 'node:child_process';
import { execSync } from 'node:child_process';

const server = spawn('npx', ['vite', 'preview', '--outDir', 'dist-preview', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));
const globalRoot = execSync('npm root -g').toString().trim();
const child = spawn('node', ['e2e/journey.mjs', 'http://127.0.0.1:4173/', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, NODE_PATH: process.env.NODE_PATH ?? globalRoot } });
child.on('exit', (code) => {
  server.kill();
  process.exit(code ?? 1);
});
