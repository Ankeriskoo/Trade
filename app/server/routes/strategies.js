const express = require('express');
const router = express.Router();
const db = require('../db/database');

// Get all strategies
router.get('/', (req, res) => {
  const strategies = db.prepare('SELECT * FROM strategies ORDER BY name ASC').all();
  res.json(strategies);
});

// Create strategy
router.post('/', (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  try {
    const result = db.prepare(
      'INSERT INTO strategies (name, description) VALUES (?, ?)'
    ).run(name, description || '');

    const strategy = db.prepare('SELECT * FROM strategies WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(strategy);
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'Strategy name already exists' });
    }
    throw err;
  }
});

// Delete strategy
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM strategies WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Strategy not found' });

  db.prepare('DELETE FROM strategies WHERE id = ?').run(req.params.id);
  res.json({ message: 'Strategy deleted' });
});

module.exports = router;
