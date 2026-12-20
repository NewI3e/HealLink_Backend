import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { SlotController } from './slot.controller.js';

const router = Router();

// Public slot discovery
router.get('/', SlotController.getAllSlots);

// Keep `/me` before `/:id` so Express never treats `me` as an id.
router.get('/me', requireAuth('OPERATOR'), SlotController.getMySlots);

// Specialist-only slot management (doctorId, doctorName, clinicName come from JWT)
router.post('/', requireAuth('OPERATOR'), SlotController.createSlot);
router.patch('/:id', requireAuth('OPERATOR'), SlotController.updateSlot);
router.delete('/:id', requireAuth('OPERATOR'), SlotController.deleteSlot);

// Public single slot lookup
router.get('/:id', SlotController.getSlotById);

export const SlotRoutes = router;
