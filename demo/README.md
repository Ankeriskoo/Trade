# Demo Data & Sample CSV Files

This folder contains sample CSV files and instructions for testing the CSV import feature.

## Quick Start

1. **Seed demo data** (accounts, strategies, sample trades):
   ```bash
   cd server
   npm run seed
   ```

2. **Start the server**:
   ```bash
   cd server
   npm start
   ```

3. **Import a sample CSV** using the web UI or curl:
   - Open the app at `http://localhost:5173`
   - Go to **Dashboard** → **Import Trades from CSV**
   - Select the target account and CSV file
   - Choose the correct preset and click **Import Trades**

## Sample CSV Files

### `sample-tradingview-orders.csv`

Format compatible with **TradingView Orders / Trade History** export.

| Column | Mapping |
|--------|---------|
| Time | Entry Date |
| Symbol | Symbol |
| Side | Type (buy/sell) |
| Price | Entry Price |
| Volume | Quantity |
| Close Price | Exit Price |
| Close Time | Exit Date |
| Profit | Profit/Loss |
| Strategy | Strategy (map manually) |
| Emotions | Emotions (map manually) |

**Preset**: `TradingView Orders / Trade History`

> **Note**: The `Strategy` and `Emotions` columns are not part of the preset. Use the **Custom** preset or manually map these columns in the UI.

### `sample-metatrader-history.csv`

Format compatible with **MetaTrader 4/5 History Center** export.

| Column | Mapping |
|--------|---------|
| Time | Entry Date |
| Type | Type (buy/sell) |
| Size | Quantity |
| Item | Symbol |
| Price | Entry Price |
| Close Time | Exit Date |
| Close Price | Exit Price |
| Profit | Profit/Loss |

**Preset**: `MetaTrader 4/5 History Center`

## Demo Accounts

After running `npm run seed`, the following accounts are created:

| Account | Type | Starting Balance |
|---------|------|------------------|
| Live Account | live | $10,000 |
| Demo Account | demo | $5,000 |
| Prop-Firm Account | prop-firm | $25,000 |

## Notes

- The seed script is idempotent — running it multiple times will not create duplicate accounts or trades.
- Sample CSV files contain 5 demo trades each.
- You can customize the mapping in the UI if your CSV headers differ from the samples.
- CSV column headers must match the selected preset regardless of the app's UI language. The preset looks for English header names (e.g., `Symbol`, `Price`, `Volume`).
