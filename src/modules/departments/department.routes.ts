import { Router } from 'express';
import { DepartmentController } from './department.controller.js';

const router = Router();

router.get('/', DepartmentController.getAllDepartments);
router.post('/', DepartmentController.createDepartment);
router.post('/bulk', DepartmentController.insertManyDepartments);
router.get('/:id', DepartmentController.getDepartmentById);

export const DepartmentRoutes = router;
