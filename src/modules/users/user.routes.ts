import { Router } from 'express';
import { UserController } from './user.controller.js';

const router = Router();

// User CRUD
router.get('/', UserController.getAllUsers);
router.post('/', UserController.createUser);
router.get('/:id', UserController.getUserById);
router.patch('/:id', UserController.updateUser);
router.delete('/:id', UserController.deleteUser);

// Saved specialists / wishlist
router.post('/:id/saved-doctors', UserController.addSavedDoctor);
router.delete(
  '/:id/saved-doctors/:doctorId',
  UserController.removeSavedDoctor,
);

export const UserRoutes = router;
