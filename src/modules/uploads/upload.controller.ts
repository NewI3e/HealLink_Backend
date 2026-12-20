import type { NextFunction, Request, Response } from 'express';
import { UploadService } from './upload.service.js';

const uploadImage = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(201).json({
      success: true,
      message: 'Image uploaded successfully',
      data: await UploadService.uploadImage(req.file),
    });
  } catch (error) {
    next(error);
  }
};

const uploadDocument = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    res.status(201).json({
      success: true,
      message: 'Document uploaded successfully',
      data: await UploadService.uploadDocument(req.file),
    });
  } catch (error) {
    next(error);
  }
};

export const UploadController = {
  uploadImage,
  uploadDocument,
};
