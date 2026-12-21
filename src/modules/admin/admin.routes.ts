import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { AdminController } from './admin.controller.js';

const router = Router();

// All admin endpoints require an authenticated ADMIN JWT.
router.use(requireAuth('ADMIN'));

// Global Overview Analytics
router.get('/overview', AdminController.getOverview);

// Doctor Verification & Management
router.get('/doctors', AdminController.getDoctors);
router.patch('/doctors/:id/verification', AdminController.updateDoctorVerification);

// User Role & Status Management
router.get('/users', AdminController.getUsers);
router.patch('/users/:id/role', AdminController.updateUserRoleOrStatus);

// Transaction Audit (SSLCommerz / Stripe)
router.get('/transactions', AdminController.getTransactions);

export const AdminRoutes = router;
