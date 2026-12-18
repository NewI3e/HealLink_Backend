import { Router } from 'express';
import { DepartmentController } from './department.controller.js';

const router = Router();

router.get('/', DepartmentController.getAllDepartments);

export const DepartmentRoutes = router;
