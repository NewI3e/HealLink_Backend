import { Router } from 'express';
import { DepartmentRoutes } from '../modules/departments/department.routes.js';
import { DoctorRoutes } from '../modules/doctors/doctor.routes.js';
import { PaymentRoutes } from '../modules/payments/payment.routes.js';
import { UserRoutes } from '../modules/users/user.routes.js';

const router = Router();

const moduleRoutes = [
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
    path: '/users',
    route: UserRoutes,
  },
];

moduleRoutes.forEach(({ path, route }) => {
  router.use(path, route);
});

export default router;
