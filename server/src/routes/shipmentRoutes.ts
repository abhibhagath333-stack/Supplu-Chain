import { Router } from 'express';
import {
  createShipment,
  deleteShipment,
  getShipmentById,
  listShipments,
  updateShipment,
  updateShipmentLocation,
  updateShipmentStatus,
} from '../controllers/shipmentController.js';
import { requireDatabase } from '../middleware/requireDatabase.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import {
  createShipmentSchema,
  listShipmentsQuerySchema,
  updateLocationSchema,
  updateShipmentSchema,
  updateStatusSchema,
} from '../validators/shipmentValidators.js';

const router = Router();

router.use(requireDatabase);

router.get('/', validateQuery(listShipmentsQuerySchema), listShipments);
router.get('/:id', getShipmentById);
router.post('/', validateBody(createShipmentSchema), createShipment);
router.patch('/:id', validateBody(updateShipmentSchema), updateShipment);
router.patch('/:id/status', validateBody(updateStatusSchema), updateShipmentStatus);
router.patch('/:id/location', validateBody(updateLocationSchema), updateShipmentLocation);
router.delete('/:id', deleteShipment);

export default router;
