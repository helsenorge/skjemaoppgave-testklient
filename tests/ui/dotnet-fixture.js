import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function useDotnetApp(use) {
  const root = await mkdtemp(join(tmpdir(), 'skjema-dotnet-'));
  const assets = fileURLToPath(new URL('../../dotnet/frontend/dist/', import.meta.url));
  const dll = fileURLToPath(new URL('../../dotnet/tests/Testklient.BrowserHost/bin/Debug/net10.0/Testklient.BrowserHost.dll', import.meta.url));
  const child = spawn(process.env.DOTNET_EXE || 'dotnet', [dll, root, assets], {
    cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout });
  const stopped = new Promise(resolve => child.once('close', resolve));
  try {
    const [origin] = await Promise.race([
      once(lines, 'line', { signal: AbortSignal.timeout(30_000) }),
      once(child, 'exit').then(() => { throw new Error('Testklient.BrowserHost exited before startup. Build dotnet/Testklient.slnx first.'); }),
    ]);
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Unexpected test server address');
    const state = async (method = 'GET', body) => {
      const result = await fetch(origin + '/__test/state', {
        method, redirect: 'error', headers: { Origin: origin, 'Content-Type': 'application/json' }, body,
      });
      if (!result.ok) throw new Error(`Test state returned HTTP ${result.status}`);
      if (method === 'GET') return result.json();
      await result.arrayBuffer();
    };
    await use({ origin, getCalls: () => state(), setReject: reject => state('POST', JSON.stringify({ reject })) });
  } finally {
    lines.close();
    child.stdin.end();
    const timeout = setTimeout(() => child.kill(), 4000);
    await stopped;
    clearTimeout(timeout);
    await rm(root, { recursive: true, force: true });
  }
}
