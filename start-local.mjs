import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const root = fileURLToPath(new URL('.', import.meta.url));
const url = 'http://127.0.0.1:4387/?view=3d';
async function ready() {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(1000) }); return r.ok && (await r.text()).includes('PINE RANGE'); } catch { return false; }
}
function open() {
  if (process.env.PINE_RANGE_NO_BROWSER) return;
  const child = process.platform === 'win32'
    ? spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' })
    : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' });
  child.on('error', () => console.log('Open this address in Chrome: ' + url));
  child.unref();
}
if (!existsSync(new URL('./dist/index.html', import.meta.url))) {
  console.error('Missing dist/index.html. Extract the entire package first.'); process.exitCode = 1;
} else if (await ready()) {
  console.log('Game is already running: ' + url); open();
} else {
  const server = spawn(process.execPath, ['serve.mjs', '4387'], { cwd: root, stdio: 'inherit' });
  let exited = false;
  server.on('exit', code => { exited = true; process.exitCode = code ?? 1; });
  server.on('error', error => { exited = true; console.error(error.message); process.exitCode = 1; });
  for (let i = 0; i < 40 && !exited; i++) {
    if (await ready()) { console.log('Keep this window open while playing. ' + url); open(); break; }
    await new Promise(resolve => setTimeout(resolve, 250));
    if (i === 39) { console.error('Server did not become ready. Check port 4387.'); server.kill(); process.exitCode = 1; }
  }
}
