import type { NextFunction, Request, Response } from 'express';
import AppError from '../../errors/AppError.js';
import { SlotService } from './slot.service.js';

const getAuthenticatedUser = (req: Request) => {
  if (!req.authUser) {
    throw new AppError(401, 'Authentication token is required');
  }

  return req.authUser;
};

const getAllSlots = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { slots, meta } = await SlotService.getAllSlots(req.query);

    res.status(200).json({
      success: true,
      meta,
      data: slots,
    });
  } catch (error) {
    next(error);
  }
};

const getMySlots = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);
    const { slots, meta } = await SlotService.getMySlots(authUser, req.query);

    res.status(200).json({
      success: true,
      meta,
      data: slots,
    });
  } catch (error) {
    next(error);
  }
};

const getSlotById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(200).json({
      success: true,
      data: await SlotService.getSlotById(req.params.id),
    });
  } catch (error) {
    next(error);
  }
};

const createSlot = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(201).json({
      success: true,
      message: 'Consultation slot created successfully',
      data: await SlotService.createSlot(authUser, req.body),
    });
  } catch (error) {
    next(error);
  }
};

const updateSlot = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      message: 'Consultation slot updated successfully',
      data: await SlotService.updateSlot(authUser, req.params.id, req.body),
    });
  } catch (error) {
    next(error);
  }
};

const deleteSlot = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authUser = getAuthenticatedUser(req);

    res.status(200).json({
      success: true,
      message: 'Consultation slot deleted successfully',
      data: await SlotService.deleteSlot(authUser, req.params.id),
    });
  } catch (error) {
    next(error);
  }
};

export const SlotController = {
  getAllSlots,
  getMySlots,
  getSlotById,
  createSlot,
  updateSlot,
  deleteSlot,
};
