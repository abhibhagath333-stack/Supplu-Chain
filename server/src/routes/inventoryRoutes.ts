import { Router } from 'express';
import {
  adjustInventoryStock,
  confirmInventoryReceipt,
  createInventory,
  createReplenishmentOrder,
  getInventoryById,
  getInventoryOverview,
  listInventory,
  listReplenishments,
  updateInventory,
} from '../controllers/inventoryController.js';
import { requireDatabase } from '../middleware/requireDatabase.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import {
  adjustStockSchema,
  confirmReceiptSchema,
  createInventorySchema,
  createReplenishmentOrderSchema,
  listInventoryQuerySchema,
  updateInventorySchema,
} from '../validators/inventoryValidators.js';

const router = Router();

router.use(requireDatabase);

router.get('/overview', getInventoryOverview);
router.get('/replenishments', listReplenishments);
router.post('/replenishments', validateBody(createReplenishmentOrderSchema), createReplenishmentOrder);
router.post('/replenishments/confirm-receipt', validateBody(confirmReceiptSchema), confirmInventoryReceipt);

router.get('/', validateQuery(listInventoryQuerySchema), listInventory);
router.get('/:id', getInventoryById);
router.post('/', validateBody(createInventorySchema), createInventory);
router.patch('/:id', validateBody(updateInventorySchema), updateInventory);
router.post('/:id/adjust', validateBody(adjustStockSchema), adjustInventoryStock);

export default router;
