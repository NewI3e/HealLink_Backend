import { randomInt } from 'node:crypto';
import { isValidObjectId, type Types } from 'mongoose';
import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import type { AuthenticatedUser } from '../../middleware/auth.js';
import { DepartmentModel } from '../departments/department.modeles.js';
import { DoctorModel } from '../doctors/doctor.modeles.js';
import { SlotModel } from '../slots/slot.modeles.js';
import { UserModel } from '../users/user.modeles.js';
import { AppointmentHistoryModel } from './appointment-history.modeles.js';
import {
  APPOINTMENT_CODE_REGEX,
  APPOINTMENT_DATE_REGEX,
  APPOINTMENT_MODES,
  APPOINTMENT_PAYMENT_STATUSES,
  APPOINTMENT_STATUSES,
  APPOINTMENT_TIME_REGEX,
  AppointmentModel,
  MAX_MEDICINES,
  type AppointmentChangedByRole,
  type AppointmentDocument,
  type AppointmentMode,
  type AppointmentPaymentStatus,
  type AppointmentStatus,
} from './appointment.modeles.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Statuses that still hold a slot and block another booking.
 * Completed visits release their slot once the prescription / consultation
 * is finished, so the specialist can reuse it and patients can book it again.
 */
const ACTIVE_STATUSES: AppointmentStatus[] = [
  'PENDING',
  'CONFIRMED',
  'IN_PROGRESS',
];

const ALLOWED_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export interface AppointmentListQuery {
  patientId?: unknown;
  doctorId?: unknown;
  departmentId?: unknown;
  slotId?: unknown;
  status?: unknown;
  paymentStatus?: unknown;
  mode?: unknown;
  date?: unknown;
  fromDate?: unknown;
  toDate?: unknown;
  attended?: unknown;
  search?: unknown;
  q?: unknown;
  page?: unknown;
  limit?: unknown;
}

export interface AppointmentListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface AppointmentPayload {
  slotId?: unknown;
  mode?: unknown;
  symptoms?: unknown;
  notes?: unknown;
  patient?: unknown;
  status?: unknown;
  paymentStatus?: unknown;
  attended?: unknown;
  note?: unknown;
  rating?: unknown;
  comment?: unknown;
  diagnosis?: unknown;
  medicines?: unknown;
  fileUrl?: unknown;
  issuedAt?: unknown;
  prescription?: unknown;
}

interface PatientSnapshot {
  name: string;
  email: string;
  phone: string;
  age: number | null;
  gender: string;
  address: string;
}

interface MedicineInput {
  name: string;
  dosage: string;
  duration: string;
  instructions: string;
}

const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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

const ensurePayload = (payload: unknown): AppointmentPayload => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'Appointment payload is required');
  }

  return payload as AppointmentPayload;
};

const resolveText = (
  value: unknown,
  field: string,
  maxLength: number,
  required = false,
): string => {
  if (value === undefined || value === null) {
    if (required) {
      throw new AppError(400, `${field} is required`);
    }
    return '';
  }

  if (typeof value !== 'string') {
    throw new AppError(400, `${field} must be a string`);
  }

  const trimmed = value.trim();

  if (required && !trimmed) {
    throw new AppError(400, `${field} is required`);
  }

  if (trimmed.length > maxLength) {
    throw new AppError(
      400,
      `${field} cannot exceed ${maxLength} characters`,
    );
  }

  return trimmed;
};

const resolveOptionalNote = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined;
  const trimmed = resolveText(value, 'note', 500);
  return trimmed || undefined;
};

const resolveUrl = (value: unknown, field: string): string => {
  const url = resolveText(value, field, 500);
  if (url && !/^https?:\/\//i.test(url) && !url.startsWith('/')) {
    throw new AppError(400, `${field} must be a valid URL`);
  }
  return url;
};

const resolveDateValue = (value: unknown, field: string): Date | null => {
  if (value === undefined || value === null || value === '') return null;

  const parsed =
    value instanceof Date
      ? value
      : new Date(typeof value === 'string' ? value : String(value));

  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, `${field} must be a valid date`);
  }

  return parsed;
};

const normalizeEnum = (value: string): string =>
  value
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

const resolveStatus = (value: unknown, field = 'status'): AppointmentStatus => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(
      400,
      `${field} must be one of: ${APPOINTMENT_STATUSES.join(', ')}`,
    );
  }

  const normalized = normalizeEnum(value);

  if (!APPOINTMENT_STATUSES.includes(normalized as AppointmentStatus)) {
    throw new AppError(
      400,
      `${field} must be one of: ${APPOINTMENT_STATUSES.join(', ')}`,
    );
  }

  return normalized as AppointmentStatus;
};

const resolvePaymentStatus = (
  value: unknown,
  field = 'paymentStatus',
): AppointmentPaymentStatus => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(
      400,
      `${field} must be one of: ${APPOINTMENT_PAYMENT_STATUSES.join(', ')}`,
    );
  }

  const normalized = normalizeEnum(value);

  if (
    !APPOINTMENT_PAYMENT_STATUSES.includes(
      normalized as AppointmentPaymentStatus,
    )
  ) {
    throw new AppError(
      400,
      `${field} must be one of: ${APPOINTMENT_PAYMENT_STATUSES.join(', ')}`,
    );
  }

  return normalized as AppointmentPaymentStatus;
};

const resolveMode = (value: unknown, field = 'mode'): AppointmentMode => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(
      400,
      `${field} must be one of: ${APPOINTMENT_MODES.join(', ')}`,
    );
  }

  const normalized = normalizeEnum(value);

  if (!APPOINTMENT_MODES.includes(normalized as AppointmentMode)) {
    throw new AppError(
      400,
      `${field} must be one of: ${APPOINTMENT_MODES.join(', ')}`,
    );
  }

  return normalized as AppointmentMode;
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

const isCalendarDate = (value: string): boolean => {
  if (!APPOINTMENT_DATE_REGEX.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

const resolveFilterDate = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(400, `${field} must use YYYY-MM-DD format`);
  }

  const trimmed = value.trim();

  if (!isCalendarDate(trimmed)) {
    throw new AppError(
      400,
      `${field} must be a valid calendar date in YYYY-MM-DD format`,
    );
  }

  return trimmed;
};

const resolveAge = (value: unknown): number | null => {
  if (value === undefined || value === null || value === '') return null;

  const parsed = typeof value === 'number' ? value : Number(value);

  if (
    typeof value === 'boolean' ||
    !Number.isFinite(parsed) ||
    !Number.isInteger(parsed) ||
    parsed < 0 ||
    parsed > 120
  ) {
    throw new AppError(
      400,
      'patient.age must be a whole number between 0 and 120',
    );
  }

  return parsed;
};

const resolvePatientSnapshot = async (
  authUser: AuthenticatedUser,
  rawPatient: unknown,
): Promise<PatientSnapshot> => {
  if (
    rawPatient !== undefined &&
    (rawPatient === null ||
      typeof rawPatient !== 'object' ||
      Array.isArray(rawPatient))
  ) {
    throw new AppError(400, 'patient must be an object');
  }

  const provided = (rawPatient ?? {}) as Record<string, unknown>;
  const user = await UserModel.findById(authUser.id);

  const name =
    provided.name !== undefined
      ? resolveText(provided.name, 'patient.name', 80, true)
      : String(user?.name ?? authUser.name ?? '');

  const email = (
    provided.email !== undefined
      ? resolveText(provided.email, 'patient.email', 120)
      : String(user?.email ?? authUser.email ?? '')
  ).toLowerCase();

  if (email && !EMAIL_REGEX.test(email)) {
    throw new AppError(400, 'patient.email must be a valid email address');
  }

  return {
    name,
    email,
    phone:
      provided.phone !== undefined
        ? resolveText(provided.phone, 'patient.phone', 20)
        : String(user?.phone ?? ''),
    age: provided.age !== undefined ? resolveAge(provided.age) : null,
    gender:
      provided.gender !== undefined
        ? resolveText(provided.gender, 'patient.gender', 20)
        : '',
    address:
      provided.address !== undefined
        ? resolveText(provided.address, 'patient.address', 200)
        : '',
  };
};

const resolveMedicines = (value: unknown): MedicineInput[] => {
  if (value === undefined || value === null) return [];

  if (!Array.isArray(value)) {
    throw new AppError(400, 'medicines must be an array');
  }

  if (value.length > MAX_MEDICINES) {
    throw new AppError(
      400,
      `medicines cannot contain more than ${MAX_MEDICINES} items`,
    );
  }

  return value.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new AppError(400, `medicines[${index}] must be an object`);
    }

    const medicine = item as Record<string, unknown>;
    const prefix = `medicines[${index}]`;

    return {
      name: resolveText(medicine.name, `${prefix}.name`, 120, true),
      dosage: resolveText(medicine.dosage, `${prefix}.dosage`, 120),
      duration: resolveText(medicine.duration, `${prefix}.duration`, 80),
      instructions: resolveText(
        medicine.instructions,
        `${prefix}.instructions`,
        200,
      ),
    };
  });
};

const resolveRating = (value: unknown): number => {
  if (
    value === undefined ||
    value === null ||
    value === '' ||
    typeof value === 'boolean'
  ) {
    throw new AppError(400, 'rating is required and must be between 1 and 5');
  }

  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 5) {
    throw new AppError(400, 'rating must be a number between 1 and 5');
  }

  return roundMoney(parsed);
};

const getAuthenticatedDoctorId = async (
  authUser: AuthenticatedUser,
): Promise<string | null> => {
  if (authUser.role !== 'OPERATOR') return null;
  const doctor = await DoctorModel.findOne({ userId: authUser.id }).select(
    '_id',
  );
  return doctor ? doctor._id.toString() : null;
};

const assertCanAccessAppointment = async (
  authUser: AuthenticatedUser,
  appointment: AppointmentDocument,
): Promise<void> => {
  if (authUser.role === 'ADMIN') return;

  if (appointment.patientId.toString() === authUser.id) return;

  if (authUser.role === 'OPERATOR') {
    const doctorId = await getAuthenticatedDoctorId(authUser);
    if (doctorId && doctorId === appointment.doctorId.toString()) return;
  }

  throw new AppError(
    403,
    'You do not have permission to access this appointment',
  );
};

const recordHistory = async (
  appointmentId: string,
  status: AppointmentStatus,
  note: string,
  changedBy: string | null,
  changedByRole: AppointmentChangedByRole,
): Promise<void> => {
  await AppointmentHistoryModel.create({
    appointmentId,
    status,
    note: note.slice(0, 500),
    changedBy,
    changedByRole,
  });
};

const releaseSlotIfUnused = async (
  slotId: string | Types.ObjectId,
): Promise<void> => {
  const stillOccupied = await AppointmentModel.exists({
    slotId,
    status: { $in: ACTIVE_STATUSES },
  });

  if (stillOccupied) return;

  await SlotModel.updateOne(
    { _id: slotId, isBooked: true },
    { $set: { isBooked: false } },
  );
};

/**
 * Auto-releases unpaid/ failed pending bookings whose payment hold has expired,
 * freeing their slots for other patients. Called lazily before appointment
 * reads/writes and by the periodic sweep in `server.ts`.
 */
const releaseExpiredAppointments = async (): Promise<number> => {
  const now = new Date();
  const candidates = await AppointmentModel.find({
    status: 'PENDING',
    paymentStatus: { $in: ['UNPAID', 'FAILED'] },
    expiresAt: { $ne: null, $lte: now },
  }).select('_id');

  let released = 0;

  for (const candidate of candidates) {
    const expired = await AppointmentModel.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'PENDING',
        paymentStatus: { $in: ['UNPAID', 'FAILED'] },
      },
      { $set: { status: 'CANCELLED' } },
      { new: true },
    );

    if (!expired) continue;

    released += 1;
    await recordHistory(
      expired._id.toString(),
      'CANCELLED',
      'Booking expired — unpaid appointment released',
      null,
      'SYSTEM',
    );
    await releaseSlotIfUnused(expired.slotId);
  }

  return released;
};

const findAppointmentOrThrow = async (
  id: unknown,
): Promise<AppointmentDocument> => {
  const appointmentId = ensureObjectId(id, 'appointmentId');
  // Release any unpaid holds that have lapsed before acting on the booking.
  await releaseExpiredAppointments();
  const appointment = await AppointmentModel.findById(appointmentId);

  if (!appointment) {
    throw new AppError(404, 'Appointment not found');
  }

  return appointment;
};

const getAppointments = async (
  authUser: AuthenticatedUser,
  query: AppointmentListQuery = {},
): Promise<{
  appointments: AppointmentDocument[];
  meta: AppointmentListMeta;
}> => {
  await releaseExpiredAppointments();

  const page = parsePositiveInt(query.page, 1, 10000);
  const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  const skip = (page - 1) * limit;
  const filter: Record<string, unknown> = {};

  if (authUser.role === 'USER') {
    filter.patientId = authUser.id;
  } else if (authUser.role === 'OPERATOR') {
    const doctorId = await getAuthenticatedDoctorId(authUser);

    if (!doctorId) {
      return {
        appointments: [],
        meta: { page, limit, total: 0, totalPages: 1 },
      };
    }

    filter.doctorId = doctorId;
  } else {
    if (query.patientId !== undefined && query.patientId !== '') {
      filter.patientId = ensureObjectId(query.patientId, 'patientId');
    }
    if (query.doctorId !== undefined && query.doctorId !== '') {
      filter.doctorId = ensureObjectId(query.doctorId, 'doctorId');
    }
  }

  if (query.departmentId !== undefined && query.departmentId !== '') {
    filter.departmentId = ensureObjectId(query.departmentId, 'departmentId');
  }

  if (query.slotId !== undefined && query.slotId !== '') {
    filter.slotId = ensureObjectId(query.slotId, 'slotId');
  }

  if (query.status !== undefined && query.status !== '') {
    filter.status = resolveStatus(query.status, 'status');
  }

  if (query.paymentStatus !== undefined && query.paymentStatus !== '') {
    filter.paymentStatus = resolvePaymentStatus(
      query.paymentStatus,
      'paymentStatus',
    );
  }

  if (query.mode !== undefined && query.mode !== '') {
    filter.mode = resolveMode(query.mode, 'mode');
  }

  if (query.date !== undefined && query.date !== '') {
    filter.date = resolveFilterDate(query.date, 'date');
  } else if (
    (query.fromDate !== undefined && query.fromDate !== '') ||
    (query.toDate !== undefined && query.toDate !== '')
  ) {
    const dateRange: Record<string, string> = {};
    if (query.fromDate !== undefined && query.fromDate !== '') {
      dateRange.$gte = resolveFilterDate(query.fromDate, 'fromDate');
    }
    if (query.toDate !== undefined && query.toDate !== '') {
      dateRange.$lte = resolveFilterDate(query.toDate, 'toDate');
    }
    filter.date = dateRange;
  }

  const attended = parseBooleanParam(query.attended);
  if (attended !== undefined) {
    filter.attended = attended;
  }

  const rawSearch =
    typeof query.search === 'string' && query.search.trim()
      ? query.search
      : typeof query.q === 'string' && query.q.trim()
        ? query.q
        : '';

  if (rawSearch) {
    const term = rawSearch.trim().slice(0, 100);
    const regex = { $regex: escapeRegex(term), $options: 'i' };
    filter.$or = [
      { appointmentCode: regex },
      { doctorName: regex },
      { departmentName: regex },
      { 'patient.name': regex },
      { 'patient.phone': regex },
      { 'patient.email': regex },
    ];
  }

  const [appointments, total] = await Promise.all([
    AppointmentModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
    AppointmentModel.countDocuments(filter),
  ]);

  return {
    appointments,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const getAppointmentById = async (
  authUser: AuthenticatedUser,
  id: unknown,
): Promise<AppointmentDocument> => {
  const appointment = await findAppointmentOrThrow(id);
  await assertCanAccessAppointment(authUser, appointment);
  return appointment;
};

const getAppointmentByCode = async (
  authUser: AuthenticatedUser,
  code: unknown,
): Promise<AppointmentDocument> => {
  await releaseExpiredAppointments();

  if (typeof code !== 'string' || !code.trim()) {
    throw new AppError(400, 'appointmentCode is required');
  }

  const normalized = code.trim().toUpperCase();

  if (!APPOINTMENT_CODE_REGEX.test(normalized)) {
    throw new AppError(400, 'appointmentCode must look like APT-123456');
  }

  const appointment = await AppointmentModel.findOne({
    appointmentCode: normalized,
  });

  if (!appointment) {
    throw new AppError(404, 'Appointment not found');
  }

  await assertCanAccessAppointment(authUser, appointment);
  return appointment;
};

const getAppointmentHistory = async (
  authUser: AuthenticatedUser,
  id: unknown,
) => {
  const appointment = await getAppointmentById(authUser, id);
  return AppointmentHistoryModel.find({ appointmentId: appointment._id }).sort({
    createdAt: 1,
    _id: 1,
  });
};

const generateAppointmentCode = (): string =>
  `APT-${randomInt(100000, 1000000)}`;

/**
 * Books a consultation slot for the signed-in patient.
 *
 * Doctor, department, schedule, mode, and fee snapshots are derived from the
 * slot + doctor profile in MongoDB — never trusted from the request body.
 */
const createAppointment = async (
  authUser: AuthenticatedUser,
  payload: unknown,
): Promise<AppointmentDocument> => {
  if (authUser.role !== 'USER') {
    throw new AppError(403, 'Only patients can book appointments');
  }

  const input = ensurePayload(payload);
  const slotId = ensureObjectId(input.slotId, 'slotId');
  const requestedMode =
    input.mode !== undefined && input.mode !== ''
      ? resolveMode(input.mode, 'mode')
      : null;
  const symptoms = resolveText(input.symptoms, 'symptoms', 1000);
  const notes = resolveText(input.notes, 'notes', 1000);
  const patient = await resolvePatientSnapshot(authUser, input.patient);

  await releaseExpiredAppointments();

  const slot = await SlotModel.findById(slotId);
  if (!slot) {
    throw new AppError(404, 'Slot not found');
  }

  if (
    !APPOINTMENT_DATE_REGEX.test(slot.date) ||
    !APPOINTMENT_TIME_REGEX.test(slot.startTime) ||
    !APPOINTMENT_TIME_REGEX.test(slot.endTime)
  ) {
    throw new AppError(400, 'This slot has an invalid schedule');
  }

  const slotStart = new Date(`${slot.date}T${slot.startTime}:00`);
  if (Number.isNaN(slotStart.getTime()) || slotStart.getTime() <= Date.now()) {
    throw new AppError(400, 'Cannot book a slot whose start time has passed');
  }

  const doctor = await DoctorModel.findById(slot.doctorId);
  if (!doctor) {
    throw new AppError(409, 'Specialist profile for this slot no longer exists');
  }

  if (doctor.isSuspended) {
    throw new AppError(
      403,
      'This specialist is currently suspended and cannot accept bookings',
    );
  }

  const activeBooking = await AppointmentModel.findOne({
    slotId: slot._id,
    status: { $in: ACTIVE_STATUSES },
  }).select('_id');

  if (activeBooking) {
    throw new AppError(409, 'This slot has already been booked');
  }

  // Self-heal a stale `isBooked` flag left by an older cancelled booking.
  if (slot.isBooked) {
    await SlotModel.updateOne(
      { _id: slot._id, isBooked: true },
      { $set: { isBooked: false } },
    );
  }

  // Atomically claim the slot so two patients cannot double-book it.
  const claimedSlot = await SlotModel.findOneAndUpdate(
    { _id: slot._id, isBooked: false },
    { $set: { isBooked: true } },
    { new: true },
  );

  if (!claimedSlot) {
    throw new AppError(409, 'This slot has already been booked');
  }

  try {
    const [doctorUser, department] = await Promise.all([
      UserModel.findById(doctor.userId),
      DepartmentModel.findById(doctor.departmentId),
    ]);

    const doctorName =
      String(doctorUser?.name ?? '').trim() ||
      slot.doctorName ||
      'Medical Specialist';
    const departmentName =
      String(department?.name ?? '').trim() ||
      String(doctor.departmentName ?? '').trim() ||
      'General Medicine';

    const consultationFee = roundMoney(Number(slot.fee) || 0);
    const feePercent = Math.min(
      Math.max(env.PLATFORM_FEE_PERCENT, 0),
      100,
    );
    const platformFee = roundMoney((consultationFee * feePercent) / 100);
    const totalPayable = roundMoney(consultationFee + platformFee);
    const holdMinutes = Math.max(1, env.APPOINTMENT_HOLD_MINUTES || 30);
    const expiresAt = new Date(Date.now() + holdMinutes * 60 * 1000);

    const basePayload = {
      patientId: authUser.id,
      doctorId: doctor._id,
      departmentId: doctor.departmentId,
      slotId: slot._id,
      patient,
      doctorName,
      departmentName,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      mode: requestedMode ?? (slot.mode as AppointmentMode),
      symptoms,
      notes,
      status: 'PENDING' as AppointmentStatus,
      consultationFee,
      platformFee,
      totalPayable,
      paymentStatus: 'UNPAID' as AppointmentPaymentStatus,
      attended: false,
      expiresAt,
    };

    let appointment: AppointmentDocument | null = null;

    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        appointment = await AppointmentModel.create({
          ...basePayload,
          appointmentCode: generateAppointmentCode(),
        });
        break;
      } catch (error) {
        if (isDuplicateKeyError(error) && attempt < 9) continue;
        throw error;
      }
    }

    if (!appointment) {
      throw new AppError(
        500,
        'Could not generate a unique appointment code. Please try again.',
      );
    }

    try {
      await recordHistory(
        appointment._id.toString(),
        'PENDING',
        'Appointment booked — awaiting payment',
        authUser.id,
        'USER',
      );
    } catch (error) {
      await AppointmentModel.deleteOne({ _id: appointment._id });
      throw error;
    }

    return appointment;
  } catch (error) {
    await releaseSlotIfUnused(slot._id);
    throw error;
  }
};

const applyStatusTransition = async (
  authUser: AuthenticatedUser,
  appointment: AppointmentDocument,
  target: AppointmentStatus,
  rawNote?: string,
): Promise<AppointmentDocument> => {
  const current = appointment.status as AppointmentStatus;

  if (target === current) {
    return appointment;
  }

  const role = authUser.role;

  if (target !== 'CANCELLED' && role === 'USER') {
    throw new AppError(
      403,
      'Only specialists or admins can update the appointment status',
    );
  }

  if (!ALLOWED_TRANSITIONS[current].includes(target)) {
    throw new AppError(
      400,
      `Cannot change appointment status from ${current} to ${target}`,
    );
  }

  if (target === 'CANCELLED') {
    if (role === 'USER' && current !== 'PENDING' && current !== 'CONFIRMED') {
      throw new AppError(
        400,
        'This appointment can no longer be cancelled by the patient',
      );
    }

    if (
      role === 'OPERATOR' &&
      current !== 'PENDING' &&
      current !== 'CONFIRMED'
    ) {
      throw new AppError(
        400,
        'Ongoing or completed consultations can only be cancelled by an admin',
      );
    }
  } else {
    if (role === 'USER') {
      throw new AppError(
        403,
        'Only specialists or admins can update the appointment status',
      );
    }

    if (
      role === 'OPERATOR' &&
      target === 'CONFIRMED' &&
      appointment.paymentStatus !== 'PAID'
    ) {
      throw new AppError(
        400,
        'Appointment can be confirmed only after payment is marked PAID',
      );
    }

    if (
      role === 'OPERATOR' &&
      (target === 'IN_PROGRESS' || target === 'COMPLETED') &&
      appointment.paymentStatus !== 'PAID'
    ) {
      throw new AppError(
        400,
        'Consultation can proceed only after payment is marked PAID',
      );
    }
  }

  let note: string;

  if (rawNote) {
    note = rawNote;
  } else if (target === 'CANCELLED') {
    note =
      role === 'USER'
        ? 'Cancelled by patient'
        : role === 'OPERATOR'
          ? 'Cancelled by specialist'
          : role === 'ADMIN'
            ? 'Cancelled by admin'
            : 'Cancelled';
  } else if (target === 'CONFIRMED') {
    note =
      role === 'ADMIN'
        ? 'Appointment confirmed by admin'
        : 'Appointment confirmed';
  } else if (target === 'IN_PROGRESS') {
    note = 'Consultation started';
  } else {
    note = 'Consultation completed';
  }

  appointment.status = target;

  if (target === 'IN_PROGRESS' || target === 'COMPLETED') {
    appointment.attended = true;
  }

  if (target === 'CONFIRMED' || target === 'CANCELLED') {
    appointment.expiresAt = null;
  }

  if (target === 'CANCELLED' && appointment.paymentStatus === 'PAID') {
    appointment.paymentStatus = 'REFUNDED';
    if (!rawNote) note = `${note} — refund initiated`;
  }

  await appointment.save();

  // Cancelled and completed visits no longer occupy the consultation window.
  if (target === 'CANCELLED' || target === 'COMPLETED') {
    await releaseSlotIfUnused(appointment.slotId);
  }

  await recordHistory(
    appointment._id.toString(),
    target,
    note,
    authUser.id,
    role as AppointmentChangedByRole,
  );

  return appointment;
};

const applyPaymentStatusChange = async (
  authUser: AuthenticatedUser,
  appointment: AppointmentDocument,
  rawPaymentStatus: unknown,
  rawNote?: string,
): Promise<AppointmentDocument> => {
  const next = resolvePaymentStatus(rawPaymentStatus);
  const note = rawNote;

  if (next === appointment.paymentStatus) {
    return appointment;
  }

  appointment.paymentStatus = next;

  if (next === 'PAID' && appointment.status === 'PENDING') {
    appointment.status = 'CONFIRMED';
    appointment.expiresAt = null;
    await appointment.save();
    await recordHistory(
      appointment._id.toString(),
      'CONFIRMED',
      note ?? 'Payment confirmed',
      authUser.id,
      authUser.role as AppointmentChangedByRole,
    );
    return appointment;
  }

  if (next === 'PAID' || next === 'REFUNDED') {
    appointment.expiresAt = null;
  }

  await appointment.save();
  await recordHistory(
    appointment._id.toString(),
    appointment.status as AppointmentStatus,
    note ?? `Payment status updated to ${next}`,
    authUser.id,
    authUser.role as AppointmentChangedByRole,
  );
  return appointment;
};

/**
 * General role-gated update:
 * - PATIENT (owner): symptoms, notes, patient snapshot while PENDING.
 * - SPECIALIST (assigned) / ADMIN: attended flag, status transitions.
 * - ADMIN: paymentStatus.
 */
const updateAppointment = async (
  authUser: AuthenticatedUser,
  id: unknown,
  payload: unknown,
): Promise<AppointmentDocument> => {
  const appointment = await findAppointmentOrThrow(id);
  await assertCanAccessAppointment(authUser, appointment);

  const input = ensurePayload(payload);
  const note = resolveOptionalNote(input.note);

  const touchesPatientFields =
    input.symptoms !== undefined ||
    input.notes !== undefined ||
    input.patient !== undefined ||
    input.mode !== undefined;

  if (touchesPatientFields) {
    if (authUser.role === 'OPERATOR') {
      throw new AppError(
        403,
        'Only the patient can edit symptoms, notes, consultation mode, or patient details',
      );
    }

    if (authUser.role === 'USER' && appointment.status !== 'PENDING') {
      throw new AppError(
        400,
        'Symptoms, notes, consultation mode, and patient details can only be edited while the appointment is PENDING',
      );
    }

    if (input.mode !== undefined) {
      if (appointment.paymentStatus !== 'UNPAID') {
        throw new AppError(
          400,
          'Consultation mode can only be changed before payment is completed',
        );
      }
      appointment.mode = resolveMode(input.mode, 'mode');
    }

    if (authUser.role === 'USER' && input.patient !== undefined) {
      appointment.set(
        'patient',
        await resolvePatientSnapshot(authUser, input.patient),
      );
    }

    if (input.symptoms !== undefined) {
      appointment.symptoms = resolveText(input.symptoms, 'symptoms', 1000);
    }

    if (input.notes !== undefined) {
      appointment.notes = resolveText(input.notes, 'notes', 1000);
    }

    await appointment.save();
  }

  if (input.attended !== undefined) {
    if (authUser.role === 'USER') {
      throw new AppError(
        403,
        'Only specialists or admins can update the attendance flag',
      );
    }

    if (typeof input.attended !== 'boolean') {
      throw new AppError(400, 'attended must be a boolean');
    }

    appointment.attended = input.attended;
    await appointment.save();
  }

  if (input.paymentStatus !== undefined) {
    if (authUser.role !== 'ADMIN') {
      throw new AppError(403, 'Only admins can update payment status');
    }

    await applyPaymentStatusChange(
      authUser,
      appointment,
      input.paymentStatus,
      note,
    );
  }

  if (input.status !== undefined) {
    const target = resolveStatus(input.status, 'status');
    await applyStatusTransition(authUser, appointment, target, note);
  }

  return appointment;
};

const updateAppointmentStatus = async (
  authUser: AuthenticatedUser,
  id: unknown,
  payload: unknown,
): Promise<AppointmentDocument> => {
  const input = ensurePayload(payload);
  const target = resolveStatus(input.status, 'status');
  const note = resolveOptionalNote(input.note);
  const appointment = await findAppointmentOrThrow(id);
  await assertCanAccessAppointment(authUser, appointment);

  return applyStatusTransition(authUser, appointment, target, note);
};

const updateAppointmentPayment = async (
  authUser: AuthenticatedUser,
  id: unknown,
  payload: unknown,
): Promise<AppointmentDocument> => {
  if (authUser.role !== 'ADMIN') {
    throw new AppError(403, 'Only admins can update payment status');
  }

  const input = ensurePayload(payload);
  const note = resolveOptionalNote(input.note);
  const appointment = await findAppointmentOrThrow(id);

  return applyPaymentStatusChange(
    authUser,
    appointment,
    input.paymentStatus,
    note,
  );
};

const upsertPrescription = async (
  authUser: AuthenticatedUser,
  id: unknown,
  payload: unknown,
): Promise<AppointmentDocument> => {
  if (authUser.role !== 'OPERATOR' && authUser.role !== 'ADMIN') {
    throw new AppError(
      403,
      'Only the assigned specialist or an admin can issue a prescription',
    );
  }

  const appointment = await findAppointmentOrThrow(id);
  await assertCanAccessAppointment(authUser, appointment);

  if (
    appointment.status === 'PENDING' ||
    appointment.status === 'CANCELLED'
  ) {
    throw new AppError(
      400,
      'Prescription can only be issued for confirmed, in-progress, or completed appointments',
    );
  }

  const input = ensurePayload(payload);
  const nested =
    input.prescription &&
    typeof input.prescription === 'object' &&
    !Array.isArray(input.prescription)
      ? (input.prescription as Record<string, unknown>)
      : {};

  const pick = (key: keyof AppointmentPayload): unknown =>
    input[key] !== undefined ? input[key] : nested[key as string];

  const existingPrescription = appointment.prescription ?? null;
  const isUpdate = Boolean(existingPrescription);

  const diagnosisValue = pick('diagnosis');
  const diagnosis =
    diagnosisValue !== undefined
      ? resolveText(diagnosisValue, 'diagnosis', 1000)
      : (existingPrescription?.diagnosis ?? '');

  const medicinesValue = pick('medicines');
  const medicines: MedicineInput[] =
    medicinesValue !== undefined
      ? resolveMedicines(medicinesValue)
      : (existingPrescription?.medicines ?? []).map((medicine) => ({
          name: medicine.name ?? '',
          dosage: medicine.dosage ?? '',
          duration: medicine.duration ?? '',
          instructions: medicine.instructions ?? '',
        }));

  const notesValue = pick('notes');
  const prescriptionNotes =
    notesValue !== undefined
      ? resolveText(notesValue, 'notes', 2000)
      : (existingPrescription?.notes ?? '');

  const fileUrlValue = pick('fileUrl');
  const fileUrl =
    fileUrlValue !== undefined
      ? resolveUrl(fileUrlValue, 'fileUrl')
      : (appointment.fileUrl ?? '');

  const issuedAtValue = pick('issuedAt');
  const issuedAt =
    issuedAtValue !== undefined
      ? resolveDateValue(issuedAtValue, 'issuedAt')
      : (existingPrescription?.issuedAt ?? new Date());

  appointment.set('prescription', {
    diagnosis,
    medicines,
    notes: prescriptionNotes,
    fileUrl,
    issuedAt,
  });
  appointment.diagnosis = diagnosis;
  appointment.set('medicines', medicines);
  appointment.fileUrl = fileUrl;
  appointment.issuedAt = issuedAt;

  // Issuing a prescription concludes the clinical visit. Complete the
  // appointment and release its consultation slot so it can be rebooked or
  // managed again by the specialist.
  const completesVisit =
    appointment.status === 'CONFIRMED' || appointment.status === 'IN_PROGRESS';

  if (completesVisit) {
    appointment.status = 'COMPLETED';
    appointment.attended = true;
    appointment.expiresAt = null;
  }

  await appointment.save();

  if (appointment.status === 'COMPLETED') {
    await releaseSlotIfUnused(appointment.slotId);
  }

  await recordHistory(
    appointment._id.toString(),
    appointment.status as AppointmentStatus,
    isUpdate ? 'Prescription updated' : 'Prescription issued',
    authUser.id,
    authUser.role as AppointmentChangedByRole,
  );

  return appointment;
};

const syncDoctorRating = async (
  doctorId: AppointmentDocument['doctorId'],
): Promise<void> => {
  const stats = await AppointmentModel.aggregate<{
    avg: number;
    count: number;
  }>([
    {
      $match: {
        doctorId,
        rating: { $gte: 1, $lte: 5 },
      },
    },
    {
      $group: {
        _id: null,
        avg: { $avg: '$rating' },
        count: { $sum: 1 },
      },
    },
  ]);

  await DoctorModel.updateOne(
    { _id: doctorId },
    {
      $set: {
        ratingAvg: roundMoney(stats[0]?.avg ?? 0),
        ratingCount: stats[0]?.count ?? 0,
      },
    },
  );
};

const submitReview = async (
  authUser: AuthenticatedUser,
  id: unknown,
  payload: unknown,
): Promise<AppointmentDocument> => {
  if (authUser.role !== 'USER') {
    throw new AppError(403, 'Only patients can review consultations');
  }

  const appointment = await findAppointmentOrThrow(id);

  if (appointment.patientId.toString() !== authUser.id) {
    throw new AppError(
      403,
      'Only the patient who booked this appointment can review it',
    );
  }

  if (appointment.status !== 'COMPLETED') {
    throw new AppError(
      400,
      'You can review only completed consultations',
    );
  }

  if (appointment.review !== null || appointment.rating !== null) {
    throw new AppError(409, 'You have already reviewed this appointment');
  }

  const input = ensurePayload(payload);
  const rating = resolveRating(input.rating);
  const comment = resolveText(input.comment, 'comment', 1000);

  appointment.set('review', { rating, comment, createdAt: new Date() });
  appointment.rating = rating;
  appointment.comment = comment;
  await appointment.save();

  // Keep the specialist's aggregate rating in sync for directory sorting and
  // the homepage "Featured Medical Specialists" section.
  await syncDoctorRating(appointment.doctorId);

  await recordHistory(
    appointment._id.toString(),
    'COMPLETED',
    `Review submitted (${rating}/5)`,
    authUser.id,
    'USER',
  );

  return appointment;
};

const deleteAppointment = async (
  authUser: AuthenticatedUser,
  id: unknown,
): Promise<AppointmentDocument> => {
  if (authUser.role !== 'ADMIN') {
    throw new AppError(403, 'Only admins can delete appointments');
  }

  const appointment = await findAppointmentOrThrow(id);
  const slotId = appointment.slotId;
  const doctorId = appointment.doctorId;
  const hadReview = appointment.rating !== null || appointment.review !== null;

  await AppointmentHistoryModel.deleteMany({ appointmentId: appointment._id });
  await AppointmentModel.deleteOne({ _id: appointment._id });
  await releaseSlotIfUnused(slotId);
  if (hadReview) await syncDoctorRating(doctorId);

  return appointment;
};

/**
 * Internal hook used by the payment module after gateway confirmation.
 * Safe to call for legacy payments that reference a non-existent appointment.
 */
const applyPaymentResult = async (
  appointmentId: unknown,
  result: 'PAID' | 'FAILED',
): Promise<AppointmentDocument | null> => {
  const rawId =
    typeof appointmentId === 'string'
      ? appointmentId.trim()
      : String(appointmentId ?? '');

  if (!isValidObjectId(rawId)) return null;

  const appointment = await AppointmentModel.findById(rawId);
  if (!appointment) return null;

  if (result === 'PAID') {
    const alreadyPaid = appointment.paymentStatus === 'PAID';
    appointment.paymentStatus = 'PAID';

    if (appointment.status === 'PENDING') {
      appointment.status = 'CONFIRMED';
      appointment.expiresAt = null;
      await appointment.save();
      if (!alreadyPaid) {
        await recordHistory(
          appointment._id.toString(),
          'CONFIRMED',
          'Payment confirmed',
          null,
          'SYSTEM',
        );
      }
      return appointment;
    }

    if (appointment.status === 'CANCELLED') {
      await appointment.save();
      if (!alreadyPaid) {
        await recordHistory(
          appointment._id.toString(),
          'CANCELLED',
          'Payment received after cancellation — refund required',
          null,
          'SYSTEM',
        );
      }
      return appointment;
    }

    await appointment.save();
    if (!alreadyPaid) {
      await recordHistory(
        appointment._id.toString(),
        appointment.status as AppointmentStatus,
        'Payment confirmed',
        null,
        'SYSTEM',
      );
    }
    return appointment;
  }

  // Payment FAILED — never downgrade a paid booking.
  if (
    appointment.paymentStatus === 'PAID' ||
    appointment.paymentStatus === 'FAILED' ||
    appointment.status !== 'PENDING'
  ) {
    return appointment;
  }

  appointment.paymentStatus = 'FAILED';
  await appointment.save();
  await recordHistory(
    appointment._id.toString(),
    appointment.status as AppointmentStatus,
    'Payment failed',
    null,
    'SYSTEM',
  );
  return appointment;
};

export const AppointmentService = {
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
  releaseExpiredAppointments,
  applyPaymentResult,
};
