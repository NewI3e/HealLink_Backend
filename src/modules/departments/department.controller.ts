import type { NextFunction, Request, Response } from 'express';
import { DepartmentService } from './department.service.js';

const getAllDepartments = async (
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(200).json({
      success: true,
      data: await DepartmentService.getAllDepartments(),
    });
  } catch (error) {
    next(error);
  }
};

const createDepartment = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(201).json({
      success: true,
      data: await DepartmentService.createDepartment(req.body),
    });
  } catch (error) {
    next(error);
  }
};

const insertManyDepartments = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(201).json({
      success: true,
      count: Array.isArray(req.body) ? req.body.length : 0,
      data: await DepartmentService.insertManyDepartments(req.body),
    });
  } catch (error) {
    next(error);
  }
};

const getDepartmentById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const id = String(req.params.id);
    res.status(200).json({
      success: true,
      data: await DepartmentService.getDepartmentById(id),
    });
  } catch (error) {
    next(error);
  }
};

export const DepartmentController = {
  getAllDepartments,
  createDepartment,
  insertManyDepartments,
  getDepartmentById,
};
