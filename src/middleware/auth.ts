import type { NextFunction, Request, Response } from 'express';
import AppError from '../errors/AppError.js';
import {
  UserModel,
  type UserRole,
} from '../modules/users/user.modeles.js';
import { verifyAccessToken } from '../utils/jwt.js';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

const extractBearerToken = (req: Request): string => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError(401, 'Authentication token is required');
  }

  const token = header.slice(7).trim();

  if (!token) {
    throw new AppError(401, 'Authentication token is required');
  }

  return token;
};

/**
 * Validates the Bearer JWT, loads the live user record from MongoDB, and
 * optionally restricts access to specific roles (e.g. 'OPERATOR', 'ADMIN').
 */
export const requireAuth = (...allowedRoles: UserRole[]) => {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = extractBearerToken(req);
      const payload = verifyAccessToken(token);

      const user = await UserModel.findById(payload.userId);

      if (!user) {
        throw new AppError(401, 'Account associated with this token no longer exists');
      }

      if (user.status === 'SUSPENDED') {
        throw new AppError(
          403,
          'Your account has been suspended. Please contact HealLink support.',
        );
      }

      const role = user.role as UserRole;

      if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
        throw new AppError(
          403,
          'You do not have permission to perform this action',
        );
      }

      req.authUser = {
        id: user._id.toString(),
        name: String(user.name),
        email: String(user.email),
        role,
      };

      next();
    } catch (error) {
      next(error);
    }
  };
};
