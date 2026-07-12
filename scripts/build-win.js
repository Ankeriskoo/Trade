const { spawn } = require('child_process');
const fs = require('fs');
const https = require('https');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const toolsDir = path.join(rootDir, 'scripts', 'tools');
const sevenZipPath = path.join(toolsDir, '7za.exe');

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

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https
      .get(url, { timeout: 30000 }, (response) => {
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
          return downloadFile(response.headers.location, dest).then(resolve).catch(reject);
        }
        if (response.statusCode !== 200) {
          return reject(new Error(`Failed to download 7za.exe: ${response.statusCode}`));
        }
        response.pipe(file);
        file.on('finish', () => {
          file.close(resolve);
        });
      })
      .on('error', (err) => {
        fs.unlink(dest, () => {});
        reject(err);
      });
  });
}

async function ensure7zip() {
  if (fs.existsSync(sevenZipPath)) {
    const stats = fs.statSync(sevenZipPath);
    if (stats.size > 0) {
      console.log('7za.exe already exists:', sevenZipPath);
      return;
    }
    console.log('Cached 7za.exe is empty, re-downloading...');
  }

  console.log('Downloading 7za.exe...');
  fs.mkdirSync(toolsDir, { recursive: true });
  await downloadFile(
    'https://github.com/develar/7zip-bin/raw/master/win/x64/7za.exe',
    sevenZipPath
  );

  const stats = fs.statSync(sevenZipPath);
  if (stats.size === 0) {
    throw new Error('Downloaded 7za.exe is empty');
  }
  console.log('7za.exe downloaded to:', sevenZipPath);
}

async function main() {
  await runCommand('npm', ['run', 'build:frontend'], { cwd: rootDir });
  await ensure7zip();

  // Copy 7za.exe into the hoisted 7zip-bin package directory where electron-builder expects it.
  // This avoids antivirus deleting it from node_modules during normal npm install, because we
  // restore it just-in-time before the build.
  const sevenZipBinPath = path.join(rootDir, 'node_modules', '7zip-bin', 'win', 'x64');
  if (!fs.existsSync(path.join(rootDir, 'node_modules', '7zip-bin'))) {
    throw new Error(
      '7zip-bin package is not installed. Please run npm install and ensure electron-builder is available.'
    );
  }
  fs.mkdirSync(sevenZipBinPath, { recursive: true });
  fs.copyFileSync(sevenZipPath, path.join(sevenZipBinPath, '7za.exe'));
  console.log('7za.exe copied to:', sevenZipBinPath);

  console.log('Running electron-builder...');
  await runCommand('npm', ['exec', '--workspace=app', '--', 'electron-builder', '--win'], {
    cwd: rootDir,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
