import { Router } from 'express';
import {
  getOverviewAnalytics,
  getSupplierScorecard,
} from '../controllers/analyticsController.js';
import { requireDatabase } from '../middleware/requireDatabase.js';

const router = Router();

router.use(requireDatabase);
router.get('/overview', getOverviewAnalytics);
router.get('/suppliers', getSupplierScorecard);

export default router;
