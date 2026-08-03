const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Use an in-memory SQLite database and a random free port for tests.
process.env.DB_PATH = ':memory:';
process.env.PORT = '0';

// Require the server module after setting environment variables.
// server/index.js starts the HTTP server and exports { app, server }.
const { server } = require('../index');
const db = require('../db/database');

function resetDatabase() {
  db.prepare('DELETE FROM trades').run();
  db.prepare('DELETE FROM accounts').run();
  db.prepare('DELETE FROM strategies').run();
  db.prepare('DELETE FROM user_profile').run();
}

function getServerPort() {
  return new Promise((resolve, reject) => {
    if (server.listening) {
      resolve(server.address().port);
      return;
    }
    server.once('listening', () => resolve(server.address().port));
    server.once('error', reject);
  });
}

function request(path, options = {}) {
  return getServerPort().then((port) => {
    return new Promise((resolve, reject) => {
      const url = `http://localhost:${port}${path}`;
      const opts = {
        method: options.method || 'GET',
        timeout: 5000,
        headers: options.headers || {},
      };

      if (options.body && typeof options.body === 'object' && !Buffer.isBuffer(options.body)) {
        opts.headers['Content-Type'] = opts.headers['Content-Type'] || 'application/json';
      }

      const req = http.request(url, opts, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });          res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null });
          } catch (err) {
            resolve({ status: res.statusCode, headers: res.headers, body: data });
          }
        });
      });

      req.on('error', reject);

      if (options.body) {
        const body = typeof options.body === 'object' && !Buffer.isBuffer(options.body)
          ? JSON.stringify(options.body)
          : options.body;
        req.write(body);
      }

      req.end();
    });
  });
}

describe('Backend API', () => {
  after(() => {
    return new Promise((resolve) => server.close(resolve));
  });

  it('GET /health returns ok', async () => {
    const res = await request('/health');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(res.body, { status: 'ok' });
  });

  it('GET /api/stats returns statistics object', async () => {
    const res = await request('/api/stats');
    assert.strictEqual(res.status, 200);
    assert.ok(typeof res.body === 'object', 'response should be an object');
    assert.ok(!('error' in res.body), `response should not contain error, got: ${res.body.error}`);
    assert.strictEqual(typeof res.body.totalTrades, 'number');
    assert.strictEqual(typeof res.body.winRate, 'number');
    assert.strictEqual(typeof res.body.totalPL, 'number');
    assert.strictEqual(typeof res.body.wins, 'number');
    assert.strictEqual(typeof res.body.losses, 'number');
  });

  describe('Accounts', () => {
    before(() => resetDatabase());
    it('GET /api/accounts returns empty array initially', async () => {
      const res = await request('/api/accounts');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body));
      assert.strictEqual(res.body.length, 0);
    });

    it('POST /api/accounts creates an account', async () => {
      const res = await request('/api/accounts', {
        method: 'POST',
        body: { name: 'Test Account', account_type: 'demo', starting_balance: 1000 },
      });
      assert.strictEqual(res.status, 201);
      assert.ok(res.body.id);
      assert.strictEqual(res.body.name, 'Test Account');
      assert.strictEqual(res.body.account_type, 'demo');
      assert.strictEqual(res.body.starting_balance, 1000);
    });

    it('GET /api/accounts returns created account', async () => {
      const res = await request('/api/accounts');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.length, 1);
      assert.strictEqual(res.body[0].name, 'Test Account');
    });

    it('GET /api/accounts/:id returns single account', async () => {
      const list = await request('/api/accounts');
      const id = list.body[0].id;
      const res = await request(`/api/accounts/${id}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.name, 'Test Account');
    });

    it('PUT /api/accounts/:id updates account', async () => {
      const list = await request('/api/accounts');
      const id = list.body[0].id;
      const res = await request(`/api/accounts/${id}`, {
        method: 'PUT',
        body: { name: 'Updated Account' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.name, 'Updated Account');
    });

    it('DELETE /api/accounts/:id removes account', async () => {
      const list = await request('/api/accounts');
      const id = list.body[0].id;
      const res = await request(`/api/accounts/${id}`, { method: 'DELETE' });
      assert.strictEqual(res.status, 200);
      const after = await request('/api/accounts');
      assert.strictEqual(after.body.length, 0);
    });
  });

  describe('Trades', () => {
    before(() => resetDatabase());
    let accountId;

    before(async () => {
      const res = await request('/api/accounts', {
        method: 'POST',
        body: { name: 'Trade Account', account_type: 'live', starting_balance: 5000 },
      });
      accountId = res.body.id;
    });

    it('GET /api/trades returns empty array initially', async () => {
      const res = await request('/api/trades');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body));
      assert.strictEqual(res.body.length, 0);
    });

    it('POST /api/trades creates a trade', async () => {
      const res = await request('/api/trades', {
        method: 'POST',
        body: {
          account_id: accountId,
          symbol: 'AAPL',
          type: 'buy',
          entry_price: 150,
          quantity: 10,
          entry_date: '2024-01-01 10:00:00',
        },
      });
      assert.strictEqual(res.status, 201);
      assert.ok(res.body.id);
      assert.strictEqual(res.body.symbol, 'AAPL');
      assert.strictEqual(res.body.type, 'buy');
      assert.strictEqual(res.body.status, 'open');
    });

    it('GET /api/trades returns created trade', async () => {
      const res = await request('/api/trades');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.length, 1);
      assert.strictEqual(res.body[0].symbol, 'AAPL');
    });

    it('GET /api/trades/:id returns single trade', async () => {
      const list = await request('/api/trades');
      const id = list.body[0].id;
      const res = await request(`/api/trades/${id}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.symbol, 'AAPL');
    });

    it('PUT /api/trades/:id updates trade', async () => {
      const list = await request('/api/trades');
      const id = list.body[0].id;
      const res = await request(`/api/trades/${id}`, {
        method: 'PUT',
        body: { exit_price: 160, exit_date: '2024-01-02 10:00:00' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.status, 'closed');
      assert.strictEqual(res.body.profit_loss, 100);
    });

    it('DELETE /api/trades/:id removes trade', async () => {
      const list = await request('/api/trades');
      const id = list.body[0].id;
      const res = await request(`/api/trades/${id}`, { method: 'DELETE' });
      assert.strictEqual(res.status, 200);
      const after = await request('/api/trades');
      assert.strictEqual(after.body.length, 0);
    });
  });

  describe('Strategies', () => {
    before(() => resetDatabase());
    it('GET /api/strategies returns empty array initially', async () => {
      const res = await request('/api/strategies');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body));
      assert.strictEqual(res.body.length, 0);
    });

    it('POST /api/strategies creates a strategy', async () => {
      const res = await request('/api/strategies', {
        method: 'POST',
        body: { name: 'Breakout', description: 'Price breakout strategy' },
      });
      assert.strictEqual(res.status, 201);
      assert.ok(res.body.id);
      assert.strictEqual(res.body.name, 'Breakout');
    });

    it('GET /api/strategies returns created strategy', async () => {
      const res = await request('/api/strategies');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.length, 1);
      assert.strictEqual(res.body[0].name, 'Breakout');
    });

    it('DELETE /api/strategies/:id removes strategy', async () => {
      const list = await request('/api/strategies');
      const id = list.body[0].id;
      const res = await request(`/api/strategies/${id}`, { method: 'DELETE' });
      assert.strictEqual(res.status, 200);
      const after = await request('/api/strategies');
      assert.strictEqual(after.body.length, 0);
    });
  });

  describe('Profile', () => {
    before(() => resetDatabase());
    it('GET /api/profile returns default profile', async () => {
      const res = await request('/api/profile');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.id, 1);
      assert.strictEqual(res.body.display_name, '');
    });

    it('PUT /api/profile updates profile', async () => {
      const res = await request('/api/profile', {
        method: 'PUT',
        body: { display_name: 'John Doe', email: 'john@example.com' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.display_name, 'John Doe');
      assert.strictEqual(res.body.email, 'john@example.com');
    });
  });

  describe('Security headers', () => {
    it('GET /health includes X-Frame-Options header', async () => {
      const res = await request('/health');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['x-frame-options'], 'SAMEORIGIN');
    });

    it('GET /health includes X-Content-Type-Options header', async () => {
      const res = await request('/health');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
    });

    it('GET /health includes Content-Security-Policy header', async () => {
      const res = await request('/health');
      assert.strictEqual(res.status, 200);
      assert.ok(res.headers['content-security-policy']);
      assert.ok(res.headers['content-security-policy'].includes("default-src 'self'"));
    });

    it('GET /health includes Referrer-Policy header', async () => {
      const res = await request('/health');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['referrer-policy'], 'no-referrer');
    });

    it('GET /api/accounts also includes security headers', async () => {
      const res = await request('/api/accounts');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['x-frame-options'], 'SAMEORIGIN');
      assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
      assert.ok(res.headers['content-security-policy']);
      assert.ok(res.headers['content-security-policy'].includes("default-src 'self'"));
      assert.strictEqual(res.headers['referrer-policy'], 'no-referrer');
    });

    it('GET /dashboard (SPA fallback) includes security headers', async () => {
      const indexPath = path.join(__dirname, '..', '..', 'client', 'dist', 'index.html');
      if (!fs.existsSync(indexPath)) {
        return;
      }
      const res = await request('/dashboard');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['x-frame-options'], 'SAMEORIGIN');
      assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
      assert.ok(res.headers['content-security-policy']);
      assert.ok(res.headers['content-security-policy'].includes("default-src 'self'"));
      assert.strictEqual(res.headers['referrer-policy'], 'no-referrer');
    });
  });
});
