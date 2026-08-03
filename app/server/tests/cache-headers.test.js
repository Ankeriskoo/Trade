const { describe, it } = require('node:test');
const assert = require('node:assert');
const { setCacheHeaders } = require('../cache-headers');

function createRes() {
  const headers = {};
  return {
    headers,
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
  };
}

describe('Cache headers', () => {
  it('sets no-cache for index.html', () => {
    const res = createRes();
    setCacheHeaders(res, '/client/dist/index.html');
    assert.strictEqual(
      res.headers['cache-control'],
      'no-cache, no-store, must-revalidate'
    );
  });

  it('sets long-term cache for hashed assets in /assets/', () => {
    const res = createRes();
    setCacheHeaders(res, '/client/dist/assets/index-abc123.js');
    assert.strictEqual(
      res.headers['cache-control'],
      'public, max-age=31536000, immutable'
    );
  });

  it('sets one-day cache for other static files', () => {
    const res = createRes();
    setCacheHeaders(res, '/client/dist/favicon.ico');
    assert.strictEqual(res.headers['cache-control'], 'public, max-age=86400');
  });

  it('handles Windows-style paths', () => {
    const res = createRes();
    setCacheHeaders(res, 'C:\\project\\client\\dist\\assets\\test.js');
    assert.strictEqual(
      res.headers['cache-control'],
      'public, max-age=31536000, immutable'
    );
  });

  it('handles uppercase INDEX.HTML', () => {
    const res = createRes();
    setCacheHeaders(res, '/client/dist/INDEX.HTML');
    assert.strictEqual(
      res.headers['cache-control'],
      'no-cache, no-store, must-revalidate'
    );
  });
});
