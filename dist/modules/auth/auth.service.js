import AppError from '../../errors/AppError.js';
import { UserService } from '../users/user.service.js';
import { UserModel } from '../users/user.modeles.js';
const REGISTER_ROLES = ['USER', 'OPERATOR'];
const resolveRegisterRole = (role) => {
    if (role === undefined || role === null || role === '') {
        return 'USER';
    }
    const normalized = String(role).trim().toUpperCase();
    if (!REGISTER_ROLES.includes(normalized)) {
        throw new AppError(400, 'Role must be either USER or OPERATOR');
    }
    return normalized;
};
// Public sign-up can only create patients (USER) or specialists (OPERATOR).
const register = async (payload) => {
    if (!payload || typeof payload !== 'object') {
        throw new AppError(400, 'Registration payload is required');
    }
    const role = resolveRegisterRole(payload.role);
    return UserService.createUser({
        ...payload,
        role,
        status: 'ACTIVE',
    });
};
const login = async (payload) => {
    if (!payload || typeof payload !== 'object') {
        throw new AppError(400, 'Email and password are required');
    }
    const { email, password } = payload;
    if (typeof email !== 'string' || !email.trim()) {
        throw new AppError(400, 'Email is required');
    }
    if (typeof password !== 'string' || !password) {
        throw new AppError(400, 'Password is required');
    }
    const user = await UserService.verifyPassword(email, password);
    if (!user) {
        throw new AppError(401, 'Invalid email or password');
    }
    if (user.status === 'SUSPENDED') {
        throw new AppError(403, 'Your account has been suspended. Please contact HealLink support.');
    }
    return user;
};
const OAUTH_ROLE_UPGRADE_WINDOW_MS = 10 * 60 * 1000;
const exchangeBetterAuthSession = async (sessionToken, requestedRole) => {
    if (typeof sessionToken !== 'string' || !sessionToken.trim()) {
        throw new AppError(400, 'Session token is required');
    }
    const db = UserModel.db.db;
    if (!db) {
        throw new AppError(500, 'Database connection is not ready');
    }
    const session = await db.collection('sessions').findOne({ token: sessionToken.trim() });
    if (!session || !session.userId) {
        throw new AppError(401, 'Invalid or expired session');
    }
    if (session.expiresAt && new Date(session.expiresAt) <= new Date()) {
        throw new AppError(401, 'Session has expired');
    }
    const user = await UserModel.findById(session.userId);
    if (!user) {
        throw new AppError(401, 'Account associated with this session not found');
    }
    if (user.status === 'SUSPENDED') {
        throw new AppError(403, 'Your account has been suspended. Please contact HealLink support.');
    }
    const normalizedRequestedRole = typeof requestedRole === 'string'
        ? requestedRole.trim().toUpperCase()
        : '';
    // Allow newly created Google OAuth users who chose "Doctor / Specialist"
    // on the register page to receive the OPERATOR role (never ADMIN).
    if (normalizedRequestedRole === 'OPERATOR' && user.role === 'USER') {
        const createdAtMs = user.createdAt instanceof Date
            ? user.createdAt.getTime()
            : typeof user.createdAt === 'string'
                ? new Date(user.createdAt).getTime()
                : Number.NaN;
        const isFreshAccount = Number.isFinite(createdAtMs) &&
            Date.now() - createdAtMs <= OAUTH_ROLE_UPGRADE_WINDOW_MS;
        if (isFreshAccount) {
            user.role = 'OPERATOR';
            await user.save();
        }
    }
    return user;
};
export const AuthService = {
    register,
    login,
    exchangeBetterAuthSession,
};
