import type { NextFunction, Request, Response } from 'express';
import AppError from '../../errors/AppError.js';
import { AppointmentService } from './appointment.service.js';

const getAuthenticatedUser = (req: Request) => {
  if (!req.authUser) {
    throw new AppError(401, 'Authentication token is required');
  }

  return req.authUser;
};

const getAppointments = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);
    const { appointments, meta } = await AppointmentService.getAppointments(
      authUser,
      req.query,
    );

    res.status(200).json({
      success: true,
      meta,
      data: appointments,
    });
  } catch (error) {
    next(error);
  }
};

const getAppointmentById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      data: await AppointmentService.getAppointmentById(authUser, req.params.id),
    });
  } catch (error) {
    next(error);
  }
};

const getAppointmentByCode = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      data: await AppointmentService.getAppointmentByCode(
        authUser,
        req.params.code,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const getAppointmentHistory = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);
    const history = await AppointmentService.getAppointmentHistory(
      authUser,
      req.params.id,
    );

    res.status(200).json({
      success: true,
      data: history,
    });
  } catch (error) {
    next(error);
  }
};

const createAppointment = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(201).json({
      success: true,
      message: 'Appointment booked successfully',
      data: await AppointmentService.createAppointment(authUser, req.body),
    });
  } catch (error) {
    next(error);
  }
};

const updateAppointment = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      message: 'Appointment updated successfully',
      data: await AppointmentService.updateAppointment(
        authUser,
        req.params.id,
        req.body,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateAppointmentStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      message: 'Appointment status updated successfully',
      data: await AppointmentService.updateAppointmentStatus(
        authUser,
        req.params.id,
        req.body,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateAppointmentPayment = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      message: 'Appointment payment status updated successfully',
      data: await AppointmentService.updateAppointmentPayment(
        authUser,
        req.params.id,
        req.body,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const upsertPrescription = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      message: 'Prescription saved successfully',
      data: await AppointmentService.upsertPrescription(
        authUser,
        req.params.id,
        req.body,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const submitReview = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(201).json({
      success: true,
      message: 'Review submitted successfully',
      data: await AppointmentService.submitReview(
        authUser,
        req.params.id,
        req.body,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteAppointment = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      message: 'Appointment deleted successfully',
      data: await AppointmentService.deleteAppointment(authUser, req.params.id),
    });
  } catch (error) {
    next(error);
  }
};

export const AppointmentController = {
  getAppointments,
  getAppointmentById,
  getAppointmentByCode,
  getAppointmentHistory,
  createAppointment,
  updateAppointment,
  updateAppointmentStatus,
  updateAppointmentPayment,
  upsertPrescription,
  submitReview,
  deleteAppointment,
};
