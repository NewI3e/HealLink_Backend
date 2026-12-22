import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { AppointmentController } from './appointment.controller.js';

const router = Router();

// List is scoped by role: patients see their own bookings, specialists see
// bookings for their doctor profile, admins see everything.
router.get('/', requireAuth(), AppointmentController.getAppointments);

// Patients book a slot; doctor/department/schedule/fee snapshots come from DB.
router.post('/', requireAuth('USER'), AppointmentController.createAppointment);

// Lookup by public tracking code (e.g. APT-123456).
router.get(
  '/code/:code',
  requireAuth(),
  AppointmentController.getAppointmentByCode,
);

router.get(
  '/:id/history',
  requireAuth(),
  AppointmentController.getAppointmentHistory,
);
router.get('/:id', requireAuth(), AppointmentController.getAppointmentById);

// Role-gated updates (field permissions enforced in the service).
router.patch('/:id', requireAuth(), AppointmentController.updateAppointment);
router.patch(
  '/:id/status',
  requireAuth(),
  AppointmentController.updateAppointmentStatus,
);

// Admin-only payment status override & permanent delete.
router.patch(
  '/:id/payment',
  requireAuth('ADMIN'),
  AppointmentController.updateAppointmentPayment,
);
router.delete(
  '/:id',
  requireAuth('ADMIN'),
  AppointmentController.deleteAppointment,
);

// Specialist-issued prescription / EHR summary.
router.post(
  '/:id/prescription',
  requireAuth('OPERATOR', 'ADMIN'),
  AppointmentController.upsertPrescription,
);

// Patient review after a completed consultation.
router.post(
  '/:id/review',
  requireAuth('USER'),
  AppointmentController.submitReview,
);

export const AppointmentRoutes = router;
