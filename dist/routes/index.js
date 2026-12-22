import { Router } from 'express';
import { AdminRoutes } from '../modules/admin/admin.routes.js';
import { AiRoutes } from '../modules/ai/ai.routes.js';
import { AppointmentRoutes } from '../modules/appointments/appointment.routes.js';
import { AuthRoutes } from '../modules/auth/auth.routes.js';
import { DepartmentRoutes } from '../modules/departments/department.routes.js';
import { DoctorRoutes } from '../modules/doctors/doctor.routes.js';
import { PaymentRoutes } from '../modules/payments/payment.routes.js';
import { SlotRoutes } from '../modules/slots/slot.routes.js';
import { UploadRoutes } from '../modules/uploads/upload.routes.js';
import { UserRoutes } from '../modules/users/user.routes.js';
const router = Router();
const moduleRoutes = [
    {
        path: '/admin',
        route: AdminRoutes,
    },
    {
        path: '/ai',
        route: AiRoutes,
    },
    {
        path: '/appointments',
        route: AppointmentRoutes,
    },
    {
        path: '/auth',
        route: AuthRoutes,
    },
    {
        path: '/departments',
        route: DepartmentRoutes,
    },
    {
        path: '/doctors',
        route: DoctorRoutes,
    },
    {
        path: '/payments',
        route: PaymentRoutes,
    },
    {
        path: '/slots',
        route: SlotRoutes,
    },
    {
        path: '/uploads',
        route: UploadRoutes,
    },
    {
        path: '/users',
        route: UserRoutes,
    },
];
moduleRoutes.forEach(({ path, route }) => {
    router.use(path, route);
});
export default router;
