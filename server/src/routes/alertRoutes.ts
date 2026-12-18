import { Router } from 'express';
import { getAlerts, reopenAlert, resolveAlert } from '../controllers/alertController.js';
import { requireDatabase } from '../middleware/requireDatabase.js';

const router = Router();

router.use(requireDatabase);
router.get('/', getAlerts);
router.patch('/:alertId/resolve', resolveAlert);
router.patch('/:alertId/reopen', reopenAlert);

export default router;
