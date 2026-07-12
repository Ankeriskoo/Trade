const express = require('express');
const cors = require('cors');
const accountsRouter = require('./routes/accounts');
const tradesRouter = require('./routes/trades');
const statsRouter = require('./routes/stats');
const strategiesRouter = require('./routes/strategies');
const profileRouter = require('./routes/profile');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Lightweight health check for Electron readiness probe
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Routes
app.use('/api/accounts', accountsRouter);
app.use('/api/trades', tradesRouter);
app.use('/api/stats', statsRouter);
app.use('/api/strategies', strategiesRouter);
app.use('/api/profile', profileRouter);

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
