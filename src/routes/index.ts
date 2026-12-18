import { Router } from 'express';
import { DepartmentRoutes } from '../modules/departments/department.routes.js';

const router = Router();

const moduleRoutes = [
  {
    path: '/departments',
    route: DepartmentRoutes,
  },
];

moduleRoutes.forEach(({ path, route }) => {
  router.use(path, route);
});

export default router;
