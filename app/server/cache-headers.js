// Cache-Control header logic for static files served from client/dist.
// Hashed assets are cached for a year, index.html is never cached,
// and everything else is cached for one day.
function setCacheHeaders(res, filePath) {
  const normalized = filePath.toLowerCase().replace(/\\/g, '/');
  if (normalized.endsWith('index.html')) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  } else if (normalized.includes('/assets/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  }
}

module.exports = { setCacheHeaders };
