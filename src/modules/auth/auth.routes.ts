import { Router } from 'express';
import { AuthController } from './auth.controller.js';

const router = Router();

router.post('/register', AuthController.register);
router.post('/login', AuthController.login);
router.post('/session-exchange', AuthController.sessionExchange);

export const AuthRoutes = router;
