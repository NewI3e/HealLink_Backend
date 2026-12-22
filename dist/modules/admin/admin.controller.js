import AppError from '../../errors/AppError.js';
import { AdminService } from './admin.service.js';
const getAuthenticatedAdmin = (req) => {
    if (!req.authUser) {
        throw new AppError(401, 'Authentication token is required');
    }
    return req.authUser;
};
const getOverview = async (_req, res, next) => {
    try {
        res.status(200).json({
            success: true,
            data: await AdminService.getOverviewAnalytics(),
        });
    }
    catch (error) {
        next(error);
    }
};
const getDoctors = async (req, res, next) => {
    try {
        const { doctors, meta } = await AdminService.getDoctorsForVerification(req.query);
        res.status(200).json({
            success: true,
            meta,
            data: doctors,
        });
    }
    catch (error) {
        next(error);
    }
};
const updateDoctorVerification = async (req, res, next) => {
    try {
        res.status(200).json({
            success: true,
            message: 'Doctor status updated successfully',
            data: await AdminService.updateDoctorStatus(req.params.id, req.body),
        });
    }
    catch (error) {
        next(error);
    }
};
const getUsers = async (req, res, next) => {
    try {
        const { users, meta } = await AdminService.getUsers(req.query);
        res.status(200).json({
            success: true,
            meta,
            data: users,
        });
    }
    catch (error) {
        next(error);
    }
};
const updateUserRoleOrStatus = async (req, res, next) => {
    try {
        const authAdmin = getAuthenticatedAdmin(req);
        res.status(200).json({
            success: true,
            message: 'User account updated successfully',
            data: await AdminService.updateUserRoleOrStatus(authAdmin, req.params.id, req.body),
        });
    }
    catch (error) {
        next(error);
    }
};
const getTransactions = async (req, res, next) => {
    try {
        const { transactions, summary, meta } = await AdminService.getTransactions(req.query);
        res.status(200).json({
            success: true,
            meta,
            summary,
            data: transactions,
        });
    }
    catch (error) {
        next(error);
    }
};
export const AdminController = {
    getOverview,
    getDoctors,
    updateDoctorVerification,
    getUsers,
    updateUserRoleOrStatus,
    getTransactions,
};
