import jwt, { type SignOptions } from 'jsonwebtoken';
import env from '../config/env.js';
import AppError from '../errors/AppError.js';
import type { UserRole } from '../modules/users/user.modeles.js';

export interface AccessTokenPayload {
  userId: string;
  email: string;
  role: UserRole;
}

const getJwtSecret = (): string => {
  const secret = env.JWT_SECRET.trim();

  if (!secret) {
    throw new AppError(
      500,
      'JWT_SECRET is not configured on the server. Add JWT_SECRET to backend/.env and restart.',
    );
  }

  return secret;
};

export const signAccessToken = (payload: AccessTokenPayload): string => {
  const options: SignOptions = {
    expiresIn: (env.JWT_EXPIRES_IN || '7d') as SignOptions['expiresIn'],
  };

  return jwt.sign(payload, getJwtSecret(), options);
};

export const verifyAccessToken = (token: string): AccessTokenPayload => {
  try {
    const decoded = jwt.verify(token, getJwtSecret());

    if (
      !decoded ||
      typeof decoded !== 'object' ||
      typeof decoded.userId !== 'string' ||
      typeof decoded.email !== 'string' ||
      typeof decoded.role !== 'string'
    ) {
      throw new AppError(401, 'Invalid authentication token');
    }

    return {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role as UserRole,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (error instanceof jwt.TokenExpiredError) {
      throw new AppError(401, 'Authentication token has expired');
    }

    throw new AppError(401, 'Invalid authentication token');
  }
};
