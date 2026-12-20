import type { NextFunction, Request, Response } from 'express';
import { UserService } from './user.service.js';

const getAllUsers = async (
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(200).json({
      success: true,
      data: await UserService.getAllUsers(),
    });
  } catch (error) {
    next(error);
  }
};

const getUserById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const id = String(req.params.id);
    res.status(200).json({
      success: true,
      data: await UserService.getUserById(id),
    });
  } catch (error) {
    next(error);
  }
};

const createUser = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(201).json({
      success: true,
      data: await UserService.createUser(req.body),
    });
  } catch (error) {
    next(error);
  }
};

const updateUser = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const id = String(req.params.id);
    res.status(200).json({
      success: true,
      data: await UserService.updateUser(id, req.body),
    });
  } catch (error) {
    next(error);
  }
};

const deleteUser = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const id = String(req.params.id);
    res.status(200).json({
      success: true,
      message: 'User deleted successfully',
      data: await UserService.deleteUser(id),
    });
  } catch (error) {
    next(error);
  }
};

const addSavedDoctor = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const userId = String(req.params.id);
    const doctorId = String(req.body?.doctorId ?? '');
    res.status(200).json({
      success: true,
      data: await UserService.addSavedDoctor(userId, doctorId),
    });
  } catch (error) {
    next(error);
  }
};

const removeSavedDoctor = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const userId = String(req.params.id);
    const doctorId = String(req.params.doctorId);
    res.status(200).json({
      success: true,
      data: await UserService.removeSavedDoctor(userId, doctorId),
    });
  } catch (error) {
    next(error);
  }
};

export const UserController = {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  addSavedDoctor,
  removeSavedDoctor,
};
