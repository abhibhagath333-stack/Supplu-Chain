import { Router } from 'express';
import { createReport, getReports } from '../controllers/reportController.js';
import { requireDatabase } from '../middleware/requireDatabase.js';

const router = Router();

router.use(requireDatabase);
router.get('/', getReports);
router.post('/', createReport);

export default router;
