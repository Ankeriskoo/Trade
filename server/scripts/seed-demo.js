const db = require('../db/database');

function seed() {
  console.log('Seeding demo data...');

  // Use a transaction for atomic seeding
  const seedTransaction = db.transaction(() => {
    // Insert demo accounts if they don't exist
    const accounts = [
      { name: 'Live Account', account_type: 'live', description: 'Primary live trading account', starting_balance: 10000 },
      { name: 'Demo Account', account_type: 'demo', description: 'Practice and strategy testing', starting_balance: 5000 },
      { name: 'Prop-Firm Account', account_type: 'prop-firm', description: 'Prop firm challenge account', starting_balance: 25000 },
    ];

    const accountIds = accounts.map(acc => {
      const existing = db.prepare('SELECT id FROM accounts WHERE name = ?').get(acc.name);
      if (existing) return existing.id;

      const result = db.prepare(
        'INSERT INTO accounts (name, account_type, description, starting_balance) VALUES (?, ?, ?, ?)'
      ).run(acc.name, acc.account_type, acc.description, acc.starting_balance);
      return result.lastInsertRowid;
    });

    // Insert demo strategies if they don't exist
    let strategiesInserted = 0;
    const strategies = ['Breakout', 'Trend Following', 'Mean Reversion', 'Scalping'];
    strategies.forEach(name => {
      try {
        const existing = db.prepare('SELECT id FROM strategies WHERE name = ?').get(name);
        if (!existing) {
          db.prepare('INSERT INTO strategies (name) VALUES (?)').run(name);
          strategiesInserted += 1;
        }
      } catch (e) {
        console.warn(`Failed to insert strategy ${name}:`, e.message);
      }
    });

    // Insert demo trades for the live account if none exist
    const liveAccount = db.prepare("SELECT id FROM accounts WHERE name = 'Live Account'").get();
    const liveAccountId = liveAccount ? liveAccount.id : accountIds[0];
    const existingTrades = db.prepare('SELECT COUNT(*) as count FROM trades WHERE account_id = ?').get(liveAccountId);
    let tradesInserted = 0;
    let tradesSkipped = 0;

    if (existingTrades.count === 0) {
      const demoTrades = [
        { symbol: 'AAPL', type: 'buy', entry_price: 150.25, exit_price: 155.75, quantity: 10, entry_date: '2024-01-15 10:30:00', exit_date: '2024-01-15 15:45:00', profit_loss: 55.00, strategy: 'Breakout', emotions: 'disciplined' },
        { symbol: 'TSLA', type: 'sell', entry_price: 220.50, exit_price: 215.80, quantity: 5, entry_date: '2024-01-16 09:15:00', exit_date: '2024-01-16 11:20:00', profit_loss: 23.50, strategy: 'Trend Following', emotions: 'disciplined' },
        { symbol: 'MSFT', type: 'buy', entry_price: 380.00, exit_price: 378.20, quantity: 8, entry_date: '2024-01-17 14:00:00', exit_date: '2024-01-17 16:30:00', profit_loss: -14.40, strategy: 'Mean Reversion', emotions: 'fomo' },
        { symbol: 'NVDA', type: 'buy', entry_price: 490.10, exit_price: 495.60, quantity: 3, entry_date: '2024-01-18 10:45:00', exit_date: '2024-01-18 13:10:00', profit_loss: 16.50, strategy: 'Breakout', emotions: 'disciplined' },
        { symbol: 'AMZN', type: 'sell', entry_price: 160.00, exit_price: 158.40, quantity: 12, entry_date: '2024-01-19 11:30:00', exit_date: '2024-01-19 14:00:00', profit_loss: 19.20, strategy: 'Trend Following', emotions: 'greed' },
      ];

      const insertTrade = db.prepare(
        `INSERT INTO trades (account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, profit_loss, strategy, notes, emotions, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      demoTrades.forEach(trade => {
        insertTrade.run(
          liveAccountId,
          trade.symbol,
          trade.type,
          trade.entry_price,
          trade.exit_price,
          trade.quantity,
          trade.entry_date,
          trade.exit_date,
          trade.profit_loss,
          trade.strategy,
          'Demo trade',
          trade.emotions,
          'closed'
        );
        tradesInserted += 1;
      });
    }

    // Insert or replace demo user profile
    db.prepare('INSERT OR REPLACE INTO user_profile (id, display_name, email) VALUES (?, ?, ?)').run(1, 'Demo Trader', 'demo@trading.app');

    return { accountIds, tradesInserted, strategiesInserted, tradesSkipped };
  });

  const { accountIds, tradesInserted, strategiesInserted, tradesSkipped } = seedTransaction();
  console.log('Demo data seeded successfully.');
  console.log(`Accounts: ${accountIds.length}`);
  console.log(`Strategies inserted: ${strategiesInserted}`);
  console.log(`Trades inserted: ${tradesInserted}`);
  if (tradesSkipped) {
    console.log(`Trades skipped (already exist): ${tradesSkipped}`);
  }
}

if (require.main === module) {
  seed();
  process.exit(0);
}

module.exports = seed;
