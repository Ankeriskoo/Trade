// Converts the SVG favicon to a 256x256 PNG app icon using sharp.
const sharp = require('sharp');
const path = require('path');

const svgPath = path.join(__dirname, '..', 'client', 'public', 'favicon.svg');
const outPath = path.join(__dirname, '..', 'app', 'icon.png');

sharp(svgPath)
  .resize(256, 256)
  .png()
  .toFile(outPath)
  .then(() => console.log('Icon created:', outPath))
  .catch(err => { console.error(err); process.exit(1); });
