import { AuthService } from './auth.service.js';
const register = async (req, res, next) => {
    try {
        res.status(201).json({
            success: true,
            message: 'Account created successfully',
            data: await AuthService.register(req.body),
        });
    }
    catch (error) {
        next(error);
    }
};
const login = async (req, res, next) => {
    try {
        res.status(200).json({
            success: true,
            message: 'Logged in successfully',
            data: await AuthService.login(req.body),
        });
    }
    catch (error) {
        next(error);
    }
};
export const AuthController = {
    register,
    login,
};
