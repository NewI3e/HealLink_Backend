import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';

const IMGBB_UPLOAD_URL = 'https://api.imgbb.com/1/upload';

export interface UploadedImage {
  url: string;
  displayUrl: string;
  thumb?: string;
  provider: 'imgbb';
}

export interface UploadedDocument {
  url: string;
  name: string;
  size: number;
  provider: 'local';
}

type ImgbbResponse = {
  success?: boolean;
  data?: {
    url?: string;
    display_url?: string;
    thumb?: { url?: string };
  };
  error?: { message?: string };
};

const uploadToImgbb = async (
  file: Express.Multer.File,
  apiKey: string,
): Promise<UploadedImage> => {
  const form = new FormData();
  form.append('image', file.buffer.toString('base64'));
  form.append('name', `heallink-${Date.now()}`);

  let response: Response;

  try {
    response = await fetch(
      `${IMGBB_UPLOAD_URL}?key=${encodeURIComponent(apiKey)}`,
      { method: 'POST', body: form },
    );
  } catch {
    throw new AppError(
      502,
      'Could not reach ImgBB. Please check the connection and try again.',
    );
  }

  let payload: ImgbbResponse | null = null;

  try {
    payload = (await response.json()) as ImgbbResponse;
  } catch {
    payload = null;
  }

  const data = payload?.data;

  if (!response.ok || !payload?.success || !data?.url) {
    throw new AppError(
      502,
      payload?.error?.message || 'Image upload failed. Please try again.',
    );
  }

  return {
    url: data.url,
    displayUrl: data.display_url ?? data.url,
    ...(data.thumb?.url ? { thumb: data.thumb.url } : {}),
    provider: 'imgbb',
  };
};

const uploadImage = async (
  file?: Express.Multer.File,
): Promise<UploadedImage> => {
  if (!file || !file.buffer?.length) {
    throw new AppError(400, 'Please choose an image file to upload');
  }

  if (!file.mimetype.startsWith('image/')) {
    throw new AppError(
      400,
      'Only image files (JPG, PNG, GIF or WebP) are allowed',
    );
  }

  const apiKey = env.IMGBB_API_KEY?.trim();

  if (!apiKey) {
    throw new AppError(
      500,
      'Image upload is not configured. Add IMGBB_API_KEY to the backend .env file and restart the server.',
    );
  }

  return uploadToImgbb(file, apiKey);
};

const uploadDocument = async (
  file?: Express.Multer.File,
): Promise<UploadedDocument> => {
  if (!file || !file.filename) {
    throw new AppError(400, 'Please choose a PDF certificate to upload');
  }

  if (file.mimetype !== 'application/pdf') {
    throw new AppError(400, 'Only PDF files are allowed');
  }

  const serverUrl = env.SERVER_URL.replace(/\/+$/, '');

  return {
    url: `${serverUrl}/uploads/documents/${encodeURIComponent(file.filename)}`,
    name: file.originalname,
    size: file.size,
    provider: 'local',
  };
};

export const UploadService = {
  uploadImage,
  uploadDocument,
};
