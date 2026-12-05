const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const app = require('./app.js');

const PORT = process.env.PORT || 5000;

app.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);
  try {
    const inwardStockService = require('./modules/inward-stock/inward-stock.service');
    await inwardStockService.syncExistingInwardStocksToInventory();
  } catch (err) {
    console.error('Failed to sync inward stock on startup:', err.message);
  }
});