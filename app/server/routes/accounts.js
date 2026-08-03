const express = require('express');
const router = express.Router();
const db = require('../db/database');

// Compute current balance per account: starting_balance + sum of closed P&L
const stmtCurrentBalance = db.prepare(
  'SELECT COALESCE(SUM(profit_loss), 0) AS total_pl FROM trades WHERE account_id = ? AND status = ?'
);

function attachCurrentBalance(account) {
  if (!account) return account;
  const { total_pl } = stmtCurrentBalance.get(account.id, 'closed');
  account.current_balance = (account.starting_balance || 0) + total_pl;
  return account;
}

// Get all accounts
router.get('/', (req, res) => {
  const accounts = db.prepare('SELECT * FROM accounts ORDER BY created_at DESC').all();
  res.json(accounts.map(attachCurrentBalance));
});

// Get account types
router.get('/types', (req, res) => {
  res.json([
    { value: 'live', label: 'Live' },
    { value: 'demo', label: 'Demo' },
    { value: 'prop-firm', label: 'Prop-Firm' },
  ]);
});

// Get single account
router.get('/:id', (req, res) => {
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(req.params.id);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  res.json(attachCurrentBalance(account));
});

// Create account
router.post('/', (req, res) => {
  const { name, account_type, description, starting_balance, daily_loss_limit } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  const result = db.prepare(
    'INSERT INTO accounts (name, account_type, description, starting_balance, daily_loss_limit) VALUES (?, ?, ?, ?, ?)'
  ).run(name, account_type || 'live', description || '', starting_balance || 0, daily_loss_limit || 0);

  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(attachCurrentBalance(account));
});

// Update account
router.put('/:id', (req, res) => {
  const { name, account_type, description, starting_balance, daily_loss_limit } = req.body;
  const existing = db.prepare('SELECT * FROM accounts WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Account not found' });

  db.prepare(
    'UPDATE accounts SET name = ?, account_type = ?, description = ?, starting_balance = ?, daily_loss_limit = ? WHERE id = ?'
  ).run(
    name || existing.name,
    account_type !== undefined ? account_type : existing.account_type,
    description !== undefined ? description : existing.description,
    starting_balance !== undefined ? starting_balance : existing.starting_balance,
    daily_loss_limit !== undefined ? daily_loss_limit : existing.daily_loss_limit,
    req.params.id
  );

  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(req.params.id);
  res.json(attachCurrentBalance(account));
});

// Delete account
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM accounts WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Account not found' });

  db.prepare('DELETE FROM accounts WHERE id = ?').run(req.params.id);
  res.json({ message: 'Account deleted' });
});

module.exports = router;
