import type { NextFunction, Request, Response } from 'express';
import { DoctorService } from './doctor.service.js';

const getAllDoctors = async (
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(200).json({
      success: true,
      data: DoctorService.getAllDoctors(),
    });
  } catch (error) {
    next(error);
  }
};

export const DoctorController = {
  getAllDoctors,
};
