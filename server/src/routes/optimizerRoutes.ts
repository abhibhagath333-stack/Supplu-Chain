import { Router } from 'express';
import {
  applyShipmentRouteOptimization,
  getOptimizerOverview,
  runAutoReplenish,
} from '../controllers/optimizerController.js';
import { requireDatabase } from '../middleware/requireDatabase.js';

const router = Router();

router.use(requireDatabase);
router.get('/overview', getOptimizerOverview);
router.post('/auto-replenish', runAutoReplenish);
router.post('/routes/:shipmentId/apply', applyShipmentRouteOptimization);

export default router;
