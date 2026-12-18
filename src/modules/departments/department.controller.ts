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
      data: DepartmentService.getAllDepartments(),
    });
  } catch (error) {
    next(error);
  }
};

export const DepartmentController = {
  getAllDepartments,
};
