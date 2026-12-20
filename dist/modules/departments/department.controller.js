import { DepartmentService } from './department.service.js';
const getAllDepartments = async (_req, res, next) => {
    try {
        res.status(200).json({
            success: true,
            data: await DepartmentService.getAllDepartments(),
        });
    }
    catch (error) {
        next(error);
    }
};
const createDepartment = async (req, res, next) => {
    try {
        res.status(201).json({
            success: true,
            data: await DepartmentService.createDepartment(req.body),
        });
    }
    catch (error) {
        next(error);
    }
};
const insertManyDepartments = async (req, res, next) => {
    try {
        res.status(201).json({
            success: true,
            count: Array.isArray(req.body) ? req.body.length : 0,
            data: await DepartmentService.insertManyDepartments(req.body),
        });
    }
    catch (error) {
        next(error);
    }
};
const getDepartmentById = async (req, res, next) => {
    try {
        const id = String(req.params.id);
        res.status(200).json({
            success: true,
            data: await DepartmentService.getDepartmentById(id),
        });
    }
    catch (error) {
        next(error);
    }
};
export const DepartmentController = {
    getAllDepartments,
    createDepartment,
    insertManyDepartments,
    getDepartmentById,
};
