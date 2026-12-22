import { isValidObjectId, type Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { AuthenticatedUser } from '../../middleware/auth.js';
import { AppointmentService } from '../appointments/appointment.service.js';
import { DoctorModel } from '../doctors/doctor.modeles.js';
import {
  SLOT_DATE_REGEX,
  SLOT_MODES,
  SLOT_TIME_REGEX,
  SlotModel,
  type SlotMode,
} from './slot.modeles.js';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export interface SlotListQuery {
  doctorId?: unknown;
  date?: unknown;
  fromDate?: unknown;
  toDate?: unknown;
  mode?: unknown;
  isBooked?: unknown;
  page?: unknown;
  limit?: unknown;
}

export interface SlotListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface SlotPayload {
  date?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  fee?: unknown;
  mode?: unknown;
}

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: number }).code === 11000;

const ensureObjectId = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !isValidObjectId(value.trim())) {
    throw new AppError(400, `${field} must be a valid id`);
  }

  return value.trim();
};

const isRealCalendarDate = (dateStr: string): boolean => {
  if (!SLOT_DATE_REGEX.test(dateStr)) return false;

  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return false;

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

const resolveDate = (value: unknown, field = 'date'): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(400, `${field} is required (YYYY-MM-DD)`);
  }

  const trimmed = value.trim();

  if (!isRealCalendarDate(trimmed)) {
    throw new AppError(
      400,
      `${field} must be a valid calendar date in YYYY-MM-DD format (e.g. 2026-12-20)`,
    );
  }

  return trimmed;
};

const resolveTime = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(400, `${field} is required (HH:mm)`);
  }

  const trimmed = value.trim();

  if (!SLOT_TIME_REGEX.test(trimmed)) {
    throw new AppError(
      400,
      `${field} must use 24-hour HH:mm format (e.g. 10:00)`,
    );
  }

  return trimmed;
};

const ensureTimeOrder = (startTime: string, endTime: string): void => {
  if (startTime >= endTime) {
    throw new AppError(400, 'endTime must be later than startTime');
  }
};

const resolveMode = (value: unknown): SlotMode => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(400, `mode must be one of: ${SLOT_MODES.join(', ')}`);
  }

  const normalized = value
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

  if (!SLOT_MODES.includes(normalized as SlotMode)) {
    throw new AppError(400, `mode must be one of: ${SLOT_MODES.join(', ')}`);
  }

  return normalized as SlotMode;
};

const resolveFee = (value: unknown, fallback?: number): number => {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined && Number.isFinite(fallback)) {
      return Math.round(fallback * 100) / 100;
    }
    throw new AppError(400, 'fee is required');
  }

  const parsed = typeof value === 'string' ? Number(value) : value;

  if (typeof parsed !== 'number' || !Number.isFinite(parsed)) {
    throw new AppError(400, 'fee must be a number');
  }

  if (parsed < 0 || parsed > 100000) {
    throw new AppError(400, 'fee must be between 0 and 100000');
  }

  return Math.round(parsed * 100) / 100;
};

const parseBooleanParam = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return undefined;

  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return undefined;
};

const parsePositiveInt = (
  value: unknown,
  fallback: number,
  max: number,
): number => {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : Number.NaN;

  if (!Number.isFinite(num) || num < 1) return fallback;
  return Math.min(max, Math.floor(num));
};

const resolveAuthenticatedDoctor = async (authUser: AuthenticatedUser) => {
  const doctor = await DoctorModel.findOne({ userId: authUser.id });

  if (!doctor) {
    throw new AppError(
      404,
      'Please complete your Clinic & Specialty Profile before managing slots',
    );
  }

  if (doctor.isSuspended) {
    throw new AppError(
      403,
      'Your specialist profile is suspended and cannot manage slots',
    );
  }

  return doctor;
};

const ensureNoOverlap = async (
  doctorId: Types.ObjectId | string,
  date: string,
  startTime: string,
  endTime: string,
  excludeSlotId?: string,
): Promise<void> => {
  const query: Record<string, unknown> = {
    doctorId,
    date,
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  };

  if (excludeSlotId) {
    query._id = { $ne: excludeSlotId };
  }

  const conflict = await SlotModel.findOne(query).lean();

  if (conflict) {
    throw new AppError(
      409,
      `Time slot overlaps with an existing slot (${conflict.startTime} - ${conflict.endTime}) on ${date}`,
    );
  }
};

const getAllSlots = async (query: SlotListQuery = {}) => {
  await AppointmentService.releaseExpiredAppointments();

  const filter: Record<string, unknown> = {};

  if (typeof query.doctorId === 'string' && query.doctorId.trim()) {
    filter.doctorId = ensureObjectId(query.doctorId, 'doctorId');
  }

  if (typeof query.date === 'string' && query.date.trim()) {
    filter.date = resolveDate(query.date, 'date');
  } else {
    const dateRange: Record<string, string> = {};

    if (typeof query.fromDate === 'string' && query.fromDate.trim()) {
      dateRange.$gte = resolveDate(query.fromDate, 'fromDate');
    }

    if (typeof query.toDate === 'string' && query.toDate.trim()) {
      dateRange.$lte = resolveDate(query.toDate, 'toDate');
    }

    if (Object.keys(dateRange).length > 0) {
      filter.date = dateRange;
    }
  }

  if (typeof query.mode === 'string' && query.mode.trim()) {
    filter.mode = resolveMode(query.mode);
  }

  const isBooked = parseBooleanParam(query.isBooked);
  if (isBooked !== undefined) {
    filter.isBooked = isBooked;
  }

  const page = parsePositiveInt(query.page, 1, 10000);
  const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  const skip = (page - 1) * limit;

  const [slots, total] = await Promise.all([
    SlotModel.find(filter)
      .sort({ date: 1, startTime: 1 })
      .skip(skip)
      .limit(limit),
    SlotModel.countDocuments(filter),
  ]);

  return {
    slots,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const getMySlots = async (
  authUser: AuthenticatedUser,
  query: SlotListQuery = {},
) => {
  const doctor = await resolveAuthenticatedDoctor(authUser);

  return getAllSlots({
    ...query,
    doctorId: doctor._id.toString(),
  });
};

const getSlotById = async (id: unknown) => {
  const slotId = ensureObjectId(id, 'slotId');
  const slot = await SlotModel.findById(slotId);

  if (!slot) {
    throw new AppError(404, 'Slot not found');
  }

  return slot;
};

/**
 * Creates a consultation slot. `doctorId`, `doctorName`, `clinicName`, and
 * `isBooked` are injected strictly from the verified JWT + DB profile and are
 * never read from the request body.
 */
const createSlot = async (
  authUser: AuthenticatedUser,
  payload: unknown,
) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'Slot payload is required');
  }

  const doctor = await resolveAuthenticatedDoctor(authUser);
  const input = payload as SlotPayload;

  const date = resolveDate(input.date);
  const startTime = resolveTime(input.startTime, 'startTime');
  const endTime = resolveTime(input.endTime, 'endTime');
  ensureTimeOrder(startTime, endTime);

  const fee = resolveFee(input.fee, doctor.baseFee);
  const mode = resolveMode(input.mode);

  await ensureNoOverlap(doctor._id, date, startTime, endTime);

  try {
    return await SlotModel.create({
      doctorId: doctor._id,
      doctorName: authUser.name,
      clinicName: doctor.clinic?.name ?? '',
      date,
      startTime,
      endTime,
      fee,
      mode,
      isBooked: false,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new AppError(
        409,
        `A slot already exists from ${startTime} to ${endTime} on ${date}`,
      );
    }

    throw error;
  }
};

const updateSlot = async (
  authUser: AuthenticatedUser,
  id: unknown,
  payload: unknown,
) => {
  const slotId = ensureObjectId(id, 'slotId');

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'Slot update payload is required');
  }

  const doctor = await resolveAuthenticatedDoctor(authUser);
  const existing = await SlotModel.findById(slotId);

  if (!existing) {
    throw new AppError(404, 'Slot not found');
  }

  if (existing.doctorId.toString() !== doctor._id.toString()) {
    throw new AppError(403, 'You can only update your own consultation slots');
  }

  if (existing.isBooked) {
    throw new AppError(409, 'Booked slots cannot be modified');
  }

  const input = payload as SlotPayload;

  const date = input.date !== undefined ? resolveDate(input.date) : existing.date;
  const startTime =
    input.startTime !== undefined
      ? resolveTime(input.startTime, 'startTime')
      : existing.startTime;
  const endTime =
    input.endTime !== undefined
      ? resolveTime(input.endTime, 'endTime')
      : existing.endTime;

  ensureTimeOrder(startTime, endTime);

  const fee =
    input.fee !== undefined ? resolveFee(input.fee) : existing.fee;
  const mode =
    input.mode !== undefined ? resolveMode(input.mode) : existing.mode;

  await ensureNoOverlap(doctor._id, date, startTime, endTime, slotId);

  existing.doctorName = authUser.name;
  existing.clinicName = doctor.clinic?.name ?? '';
  existing.date = date;
  existing.startTime = startTime;
  existing.endTime = endTime;
  existing.fee = fee;
  existing.mode = mode;

  try {
    await existing.save();
    return existing;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new AppError(
        409,
        `A slot already exists from ${startTime} to ${endTime} on ${date}`,
      );
    }

    throw error;
  }
};

const deleteSlot = async (
  authUser: AuthenticatedUser,
  id: unknown,
) => {
  const slotId = ensureObjectId(id, 'slotId');
  const doctor = await resolveAuthenticatedDoctor(authUser);
  const existing = await SlotModel.findById(slotId);

  if (!existing) {
    throw new AppError(404, 'Slot not found');
  }

  if (existing.doctorId.toString() !== doctor._id.toString()) {
    throw new AppError(403, 'You can only delete your own consultation slots');
  }

  if (existing.isBooked) {
    throw new AppError(409, 'Booked slots cannot be deleted');
  }

  await existing.deleteOne();
  return existing;
};

export const SlotService = {
  getAllSlots,
  getMySlots,
  getSlotById,
  createSlot,
  updateSlot,
  deleteSlot,
};
