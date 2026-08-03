const { spawn, execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function getPidsOnPort(port) {
  try {
    if (process.platform === 'win32') {
      const output = execSync('netstat -ano', { encoding: 'utf8' });
      const portPattern = new RegExp(`:${port}(?!\\d)`);
      const pidSet = new Set();
      for (const line of output.split('\n')) {
        if (!portPattern.test(line)) continue;
        const parts = line.trim().split(/\s+/);
        const pid = parts[parts.length - 1];
        if (/^\d+$/.test(pid)) {
          pidSet.add(pid);
        }
      }
      return [...pidSet];
    }
    const output = execSync(`lsof -ti:${port}`, { encoding: 'utf8' });
    return [...new Set(output.split('\n').filter((pid) => /^\d+$/.test(pid)))];
  } catch (err) {
    return [];
  }
}

function killPid(pid) {
  try {
    const cmd = process.platform === 'win32' ? `taskkill /PID ${pid} /F` : `kill -9 ${pid}`;
    execSync(cmd, { stdio: 'ignore' });
  } catch (err) {
    // Ignore failures; best-effort cleanup only.
  }
}

// Ensure no stale dev processes keep ports 3001 or 5173 occupied.
// We only kill processes that actually own those ports instead of every node
// process, so this dev script is not killed by its own cleanup step.
async function cleanupStaleProcesses() {
  for (const port of [3001, 5173]) {
    for (const pid of getPidsOnPort(port)) {
      killPid(pid);
    }
  }
}

// Colors for prefixed output
const COLORS = {
  client: '\x1b[35m', // magenta
  app: '\x1b[33m',    // yellow
  reset: '\x1b[0m',
};

const children = [];

function log(name, message) {
  const prefix = `${COLORS[name] || ''}[${name.toUpperCase()}]${COLORS.reset}`;
  const lines = message.toString().split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    console.log(`${prefix} ${line}`);
  }
}

function waitForUrl(url, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();

    const tryConnect = () => {
      http.get(url, { timeout: 500 }, (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else {
          retryOrFail();
        }
      }).on('error', retryOrFail);
    };

    const retryOrFail = () => {
      if (Date.now() - start > timeout) {
        reject(new Error(`Service at ${url} did not become ready within ${timeout}ms`));
      } else {
        setTimeout(tryConnect, 300);
      }
    };

    tryConnect();
  });
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });

    child.on('error', reject);

    child.on('close', (code) => {
      if (code !== 0 && code !== null) {
        reject(new Error(`Command ${command} ${args.join(' ')} exited with code ${code}`));
      } else {
        resolve();
      }
    });
  });
}

function run(name, command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      stdio: 'pipe',
      shell: process.platform === 'win32',
      ...options,
    });

    child.name = name;
    children.push(child);

    child.stdout.on('data', (data) => log(name, data));
    child.stderr.on('data', (data) => log(name, data));

    child.on('error', reject);

    child.on('close', (code) => {
      const index = children.indexOf(child);
      if (index !== -1) children.splice(index, 1);

      if (code !== 0 && code !== null) {
        reject(new Error(`${name} exited with code ${code}`));
      } else {
        resolve();
      }
    });
  });
}

function killAll(signal = 'SIGTERM') {
  for (const child of children) {
    try {
      child.kill(signal);
    } catch (err) {
      // Ignore errors during cleanup
    }
  }
}

function handleExit(signal) {
  console.log(`\n[DEV] Received ${signal}, shutting down...`);
  killAll(signal);
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', () => handleExit('SIGINT'));
process.on('SIGTERM', () => handleExit('SIGTERM'));
process.on('exit', () => killAll());

const REMOTE_BACKEND = 'http://16.171.63.109:3001';

function hasNativeBinary(moduleName) {
  return fs.existsSync(
    path.join(rootDir, 'app', 'node_modules', moduleName, 'build', 'Release', `${moduleName.replace(/-/g, '_')}.node`)
  );
}

function missingNativeModules() {
  return ['better-sqlite3', 'sharp'].filter((mod) => !hasNativeBinary(mod));
}

async function ensureAppDependencies() {
  // When using a remote backend (e.g. AWS), native modules are not needed
  // because Electron won't start a local Express server. Skip the expensive
  // npm install + electron-rebuild step. Default matches app/main.js.
  const backendUrl = process.env.BACKEND_URL || REMOTE_BACKEND;
  if (!backendUrl.includes('localhost') && !backendUrl.includes('127.0.0.1')) {
    console.log('[DEV] Remote backend detected, skipping native module setup');
    return;
  }

  const missing = missingNativeModules();
  if (missing.length === 0) {
    return;
  }
  console.log('[DEV] Installing app dependencies (includes native modules for Electron)...');
  await runCommand(npmCmd, ['install', '--no-package-lock', '--workspaces=false'], {
    cwd: path.join(rootDir, 'app'),
    shell: process.platform === 'win32',
  });

  // npm install may have left prebuilt binaries for system Node.js. Rebuild
  // native modules against Electron so the dev app loads the right bindings.
  const electronRebuildCmd = process.platform === 'win32' ? 'electron-rebuild.cmd' : 'electron-rebuild';
  const electronRebuildPath = path.join(rootDir, 'app', 'node_modules', '.bin', electronRebuildCmd);
  for (const mod of missing) {
    if (!hasNativeBinary(mod)) {
      console.log(`[DEV] Rebuilding ${mod} for Electron...`);
      await runCommand(electronRebuildPath, ['-f', '-w', mod], {
        cwd: path.join(rootDir, 'app'),
        shell: true,
      });
    }
  }
}

async function main() {
  // Clean up any leftover processes from a previous dev session so ports
  // 3001 and 5173 are free.
  await cleanupStaleProcesses();

  // Make sure the Electron app workspace has its own node_modules, including
  // native modules rebuilt for Electron. Workspaces hoist packages to the root,
  // which leaves app/node_modules empty and can break native module loading.
  await ensureAppDependencies();

  try {
    // The Electron app starts its own backend, so we don't need a separate
    // server process here. Just start Vite and then Electron.

    // 1. Start Vite client first so localhost:5173 is ready before Electron
    // tries to load the development frontend.
    // When a remote backend is detected, tell Vite to proxy API calls there.
    console.log('[DEV] Starting Vite dev server...');
    const clientEnv = { ...process.env };
    if (!clientEnv.VITE_API_TARGET) {
      const backendUrl = process.env.BACKEND_URL || REMOTE_BACKEND;
      if (!backendUrl.includes('localhost') && !backendUrl.includes('127.0.0.1')) {
        clientEnv.VITE_API_TARGET = backendUrl;
        console.log(`[DEV] Vite proxy target: ${backendUrl}`);
      }
    }
    const clientPromise = run('client', npmCmd, ['run', 'dev', '-w', 'client'], { env: clientEnv });

    // 2. Wait for Vite to be ready (use 127.0.0.1 to avoid IPv6/IPv4 issues and
    // give it a generous timeout for the first run where Vite pre-bundles deps)
    await waitForUrl('http://127.0.0.1:5173', 120000);
    console.log('[DEV] Vite dev server is ready');

    // 3. Start Electron (the app will start its own backend on port 3001)
    console.log('[DEV] Starting Electron...');
    const appPromise = run('app', npmCmd, ['run', 'dev', '-w', 'app']);

    // Wait for all processes to finish (usually they run until interrupted)
    await Promise.all([clientPromise, appPromise]);
  } catch (err) {
    console.error('[DEV] Dev workflow failed:', err.message);
    killAll();
    process.exit(1);
  }
}

main();
