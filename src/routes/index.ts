import { Router } from 'express';
import { DepartmentRoutes } from '../modules/departments/department.routes.js';
import { DoctorRoutes } from '../modules/doctors/doctor.routes.js';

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
];

moduleRoutes.forEach(({ path, route }) => {
  router.use(path, route);
});

export default router;
