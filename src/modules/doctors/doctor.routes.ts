import { Router } from 'express';
import { DoctorController } from './doctor.controller.js';

const router = Router();

// Keep `/me` routes before `/:id` so Express never treats `me` as an id.
router.get('/', DoctorController.getAllDoctors);
router.post('/', DoctorController.createDoctor);
router.get('/me', DoctorController.getMyProfile);
router.put('/me', DoctorController.upsertMyProfile);
router.patch('/me', DoctorController.upsertMyProfile);
router.get('/:id', DoctorController.getDoctorById);
router.patch('/:id', DoctorController.updateDoctorById);
router.patch('/:id/verification', DoctorController.updateDoctorVerification);
router.delete('/:id', DoctorController.deleteDoctor);

export const DoctorRoutes = router;
