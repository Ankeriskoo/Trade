const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const appDir = path.join(rootDir, 'app');

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      ...options,
    });
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Command failed with exit code ${code}: ${command} ${args.join(' ')}`));
      } else {
        resolve();
      }
    });
    child.on('error', reject);
  });
}

function cleanOutput() {
  const dirs = [path.join(rootDir, 'dist'), path.join(rootDir, 'dist-electron')];
  for (const dir of dirs) {
    if (fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        console.log(`Cleaned ${dir}`);
      } catch (err) {
        console.warn(`Warning: could not clean ${dir}: ${err.message}`);
        console.warn('If the build fails with EBUSY, close any running app instances or reboot.');
      }
    }
  }
}

// When a signing certificate is configured (certificateFile in package.json), electron-builder
// reads the CSC_KEY_PASSWORD env var to unlock the .pfx. Provide a default for dev builds.
if (!process.env.CSC_KEY_PASSWORD) {
  process.env.CSC_KEY_PASSWORD = 'tradingtracker2026';
  console.log('[BUILD] Using default CSC_KEY_PASSWORD for self-signed cert');
}

async function main() {
  cleanOutput();

  await runCommand('npm', ['run', 'build:frontend'], { cwd: rootDir });

  // Copy project directories into the app directory so electron-builder can package them.
  // electron-builder requires all packaged files to reside under the app directory.
  const copyIntoApp = (sourceName) => {
    const source = path.join(rootDir, sourceName);
    const dest = path.join(appDir, sourceName);
    if (fs.existsSync(source)) {
      console.log(`Copying ${sourceName} into app workspace...`);
      fs.rmSync(dest, { recursive: true, force: true });
      fs.cpSync(source, dest, { recursive: true });
    }
  };

  copyIntoApp('client/dist');
  copyIntoApp('server');
  copyIntoApp('demo');

  // electron-builder run from the app directory may fail to find hoisted 7zip-bin
  // in a workspace setup. Copy it into app/node_modules so the executable path resolves.
  const sevenZipSource = path.join(rootDir, 'node_modules', '7zip-bin');
  const sevenZipDest = path.join(appDir, 'node_modules', '7zip-bin');
  if (fs.existsSync(sevenZipSource) && !fs.existsSync(sevenZipDest)) {
    console.log('Copying hoisted 7zip-bin to app workspace...');
    fs.mkdirSync(path.join(appDir, 'node_modules'), { recursive: true });
    fs.cpSync(sevenZipSource, sevenZipDest, { recursive: true });
  }

  // Ensure app workspace has its own node_modules so electron-builder can resolve
  // native dependencies reliably and electron-rebuild finds the modules to rebuild.
  console.log('Installing app dependencies...');
  await runCommand('npm', ['install', '--no-package-lock', '--workspaces=false'], { cwd: appDir });

  // Rebuild native modules (better-sqlite3, sharp) against the Electron version.
  // This is required for packaged apps because native binaries must match Electron's ABI.
  console.log('Rebuilding native modules for Electron...');
  // electron-rebuild has a CLI bug when multiple -w flags are passed, so we
  // invoke it once per module.
  await runCommand('npx', ['electron-rebuild', '-f', '-w', 'better-sqlite3'], { cwd: appDir });
  await runCommand('npx', ['electron-rebuild', '-f', '-w', 'sharp'], { cwd: appDir });

  console.log('Running electron-builder...');
  // Run electron-builder from the app workspace directory. Using `npm exec --workspace=app`
  // can interfere with workspace dependency resolution (e.g., 7zip-bin), so we invoke
  // the locally installed electron-builder binary directly with npx.
  await runCommand('npx', ['electron-builder', '--win'], { cwd: appDir });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
