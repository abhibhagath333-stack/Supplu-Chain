import { Router } from 'express';
import {
  getSimulationStatus,
  startSimulation,
  stopSimulation,
} from '../controllers/simulationController.js';
import { requireDatabase } from '../middleware/requireDatabase.js';

const router = Router();

router.get('/status', getSimulationStatus);
router.post('/start', requireDatabase, startSimulation);
router.post('/stop', stopSimulation);

export default router;
