import type { NextFunction, Request, Response } from 'express';
import { DoctorService } from './doctor.service.js';

const getAllDoctors = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { doctors, meta } = await DoctorService.getAllDoctors(req.query);

    res.status(200).json({
      success: true,
      meta,
      data: doctors,
    });
  } catch (error) {
    next(error);
  }
};

const getDoctorById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(200).json({
      success: true,
      data: await DoctorService.getDoctorById(req.params.id),
    });
  } catch (error) {
    next(error);
  }
};

const getMyProfile = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const userId =
      typeof req.query.userId === 'string' ? req.query.userId : undefined;

    res.status(200).json({
      success: true,
      data: await DoctorService.getMyProfile(userId),
    });
  } catch (error) {
    next(error);
  }
};

const upsertMyProfile = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const userId =
      body.userId ??
      (typeof req.query.userId === 'string' ? req.query.userId : undefined);

    res.status(200).json({
      success: true,
      message: 'Clinic profile saved successfully',
      data: await DoctorService.upsertMyProfile(userId, body),
    });
  } catch (error) {
    next(error);
  }
};

const createDoctor = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    res.status(201).json({
      success: true,
      message: 'Doctor profile saved successfully',
      data: await DoctorService.upsertMyProfile(body.userId, body),
    });
  } catch (error) {
    next(error);
  }
};

const updateDoctorById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(200).json({
      success: true,
      message: 'Doctor profile updated successfully',
      data: await DoctorService.updateDoctorById(req.params.id, req.body),
    });
  } catch (error) {
    next(error);
  }
};

const updateDoctorVerification = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(200).json({
      success: true,
      message: 'Doctor verification updated successfully',
      data: await DoctorService.updateDoctorVerification(
        req.params.id,
        req.body,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteDoctor = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(200).json({
      success: true,
      message: 'Doctor profile deleted successfully',
      data: await DoctorService.deleteDoctor(req.params.id),
    });
  } catch (error) {
    next(error);
  }
};

export const DoctorController = {
  getAllDoctors,
  getDoctorById,
  getMyProfile,
  upsertMyProfile,
  createDoctor,
  updateDoctorById,
  updateDoctorVerification,
  deleteDoctor,
};
