import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import AppError from '../../errors/AppError.js';
import { UploadController } from './upload.controller.js';
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;
// Vercel's /var/task bundle is read-only; use os.tmpdir() (/tmp) in serverless.
const isServerlessRuntime = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
export const UPLOADS_BASE_DIR = isServerlessRuntime
    ? path.join(os.tmpdir(), 'uploads')
    : path.resolve(process.cwd(), 'uploads');
const DOCUMENT_UPLOAD_DIR = path.join(UPLOADS_BASE_DIR, 'documents');
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1 },
    fileFilter: (_req, file, callback) => {
        if (file.mimetype.startsWith('image/')) {
            callback(null, true);
            return;
        }
        callback(new AppError(400, 'Only image files (JPG, PNG, GIF or WebP) are allowed'));
    },
});
const singleImage = (req, res, next) => {
    upload.single('image')(req, res, (error) => {
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
                next(new AppError(400, 'Image is too large. Maximum size is 5MB.'));
                return;
            }
            next(new AppError(400, 'Invalid image upload. Please choose one image.'));
            return;
        }
        next(error);
    });
};
// License certificates are PDFs; ImgBB only accepts images, so store them on
// disk and serve them from /uploads/documents.
const documentUpload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, callback) => {
            try {
                fs.mkdirSync(DOCUMENT_UPLOAD_DIR, { recursive: true });
                callback(null, DOCUMENT_UPLOAD_DIR);
            }
            catch (error) {
                callback(error instanceof Error ? error : new Error('Failed to prepare upload directory'), DOCUMENT_UPLOAD_DIR);
            }
        },
        filename: (_req, _file, callback) => {
            callback(null, `license-${Date.now()}-${crypto.randomUUID()}.pdf`);
        },
    }),
    limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES, files: 1 },
    fileFilter: (_req, file, callback) => {
        const isPdf = file.mimetype === 'application/pdf' ||
            file.originalname.toLowerCase().endsWith('.pdf');
        if (isPdf) {
            file.mimetype = 'application/pdf';
            callback(null, true);
            return;
        }
        callback(new AppError(400, 'Only PDF files are allowed'));
    },
});
const singleDocument = (req, res, next) => {
    documentUpload.single('document')(req, res, (error) => {
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
                next(new AppError(400, 'PDF is too large. Maximum size is 10MB.'));
                return;
            }
            next(new AppError(400, 'Invalid document upload. Please choose one PDF file.'));
            return;
        }
        next(error);
    });
};
const router = Router();
router.post('/image', singleImage, UploadController.uploadImage);
router.post('/document', singleDocument, UploadController.uploadDocument);
export const UploadRoutes = router;
