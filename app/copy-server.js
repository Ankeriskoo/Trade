const fs = require('fs');
const path = require('path');

// Copy the server directory into the app workspace so the Electron app can
// require it from a location inside app/, where native modules are rebuilt for
// Electron's version of Node.js.
const rootDir = path.join(__dirname, '..');
const source = path.join(rootDir, 'server');
const dest = path.join(__dirname, 'server');

function copyDir(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, dstPath);
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

copyDir(source, dest);
console.log(`Copied ${source} -> ${dest}`);
