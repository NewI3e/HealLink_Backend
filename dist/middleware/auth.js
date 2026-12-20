import AppError from '../errors/AppError.js';
import { UserModel, } from '../modules/users/user.modeles.js';
import { verifyAccessToken } from '../utils/jwt.js';
const extractBearerToken = (req) => {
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
export const requireAuth = (...allowedRoles) => {
    return async (req, _res, next) => {
        try {
            const token = extractBearerToken(req);
            const payload = verifyAccessToken(token);
            const user = await UserModel.findById(payload.userId);
            if (!user) {
                throw new AppError(401, 'Account associated with this token no longer exists');
            }
            if (user.status === 'SUSPENDED') {
                throw new AppError(403, 'Your account has been suspended. Please contact HealLink support.');
            }
            const role = user.role;
            if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
                throw new AppError(403, 'You do not have permission to perform this action');
            }
            req.authUser = {
                id: user._id.toString(),
                name: String(user.name),
                email: String(user.email),
                role,
            };
            next();
        }
        catch (error) {
            next(error);
        }
    };
};
