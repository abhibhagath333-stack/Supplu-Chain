import { Router } from 'express';
import {
  getAssistantSuggestions,
  queryAssistant,
  assistantQuerySchema,
} from '../controllers/assistantController.js';
import { requireDatabase } from '../middleware/requireDatabase.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

router.get('/suggestions', getAssistantSuggestions);
router.post('/query', requireDatabase, validateBody(assistantQuerySchema), queryAssistant);

export default router;
