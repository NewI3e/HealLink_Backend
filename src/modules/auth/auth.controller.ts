import type { NextFunction, Request, Response } from 'express';
import { signAccessToken } from '../../utils/jwt.js';
import type { UserRole } from '../users/user.modeles.js';
import { AuthService } from './auth.service.js';

const register = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = await AuthService.register(req.body);
    const token = signAccessToken({
      userId: user._id.toString(),
      email: String(user.email),
      role: user.role as UserRole,
    });

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await AuthService.login(req.body);
    const token = signAccessToken({
      userId: user._id.toString(),
      email: String(user.email),
      role: user.role as UserRole,
    });

    res.status(200).json({
      success: true,
      message: 'Logged in successfully',
      token,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const sessionExchange = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = await AuthService.exchangeBetterAuthSession(
      req.body?.sessionToken,
      req.body?.role,
    );
    const token = signAccessToken({
      userId: user._id.toString(),
      email: String(user.email),
      role: user.role as UserRole,
    });

    res.status(200).json({
      success: true,
      message: 'Session exchanged successfully',
      token,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

export const AuthController = {
  register,
  login,
  sessionExchange,
};
