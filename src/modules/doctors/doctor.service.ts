import { isValidObjectId } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { DepartmentModel } from '../departments/department.modeles.js';
import { UserModel } from '../users/user.modeles.js';
import {
  DOCTOR_VERIFICATION_STATUSES,
  DoctorModel,
  type DoctorVerificationStatus,
} from './doctor.modeles.js';

const REGISTRATION_NO_PATTERN = /^BMDC-(?:[A-Z]-)?\d{4,7}$/;
const MAX_SUB_SPECIALTIES = 30;
const MAX_SUB_SPECIALTY_LENGTH = 60;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

interface DoctorClinicPayload {
  name?: unknown;
  city?: unknown;
  address?: unknown;
  phone?: unknown;
}

export interface DoctorProfilePayload {
  userId?: unknown;
  departmentId?: unknown;
  registrationNo?: unknown;
  specialty?: unknown;
  subSpecialties?: unknown;
  qualifications?: unknown;
  clinic?: unknown;
  baseFee?: unknown;
  experienceYears?: unknown;
  about?: unknown;
  licenseDocUrl?: unknown;
}

export interface DoctorVerificationPayload {
  verificationStatus?: unknown;
  isVerified?: unknown;
  isSuspended?: unknown;
}

export interface DoctorListQuery {
  search?: unknown;
  departmentId?: unknown;
  city?: unknown;
  minFee?: unknown;
  maxFee?: unknown;
  verificationStatus?: unknown;
  isVerified?: unknown;
  isSuspended?: unknown;
  sort?: unknown;
  page?: unknown;
  limit?: unknown;
}

export interface DoctorListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isDuplicateKeyError = (error: unknown): boolean => {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
};

const ensureObjectId = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !isValidObjectId(value.trim())) {
    throw new AppError(400, `${field} must be a valid id`);
  }

  return value.trim();
};

const ensureOperator = async (userId: string): Promise<void> => {
  const user = await UserModel.findById(userId);

  if (!user) {
    throw new AppError(404, 'User not found');
  }

  if (user.role !== 'OPERATOR') {
    throw new AppError(
      403,
      'Only specialist (operator) accounts can manage a clinic profile',
    );
  }
};

const resolveText = (
  value: unknown,
  field: string,
  maxLength: number,
): string => {
  if (typeof value !== 'string') {
    throw new AppError(400, `${field} must be a string`);
  }

  const trimmed = value.trim();

  if (trimmed.length > maxLength) {
    throw new AppError(400, `${field} cannot exceed ${maxLength} characters`);
  }

  return trimmed;
};

const resolveRegistrationNo = (value: unknown): string => {
  if (typeof value !== 'string') {
    throw new AppError(400, 'registrationNo must be a string');
  }

  const normalized = value.trim().toUpperCase();

  if (normalized && !REGISTRATION_NO_PATTERN.test(normalized)) {
    throw new AppError(
      400,
      'registrationNo must use the BMDC format, e.g. BMDC-12345 or BMDC-A-34102',
    );
  }

  return normalized;
};

const resolveSubSpecialties = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    throw new AppError(400, 'subSpecialties must be an array of strings');
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of value) {
    if (typeof item !== 'string') {
      throw new AppError(400, 'Each sub-specialty must be a string');
    }

    const trimmed = item.trim();

    if (!trimmed) continue;

    if (trimmed.length > MAX_SUB_SPECIALTY_LENGTH) {
      throw new AppError(
        400,
        `Each sub-specialty cannot exceed ${MAX_SUB_SPECIALTY_LENGTH} characters`,
      );
    }

    const key = trimmed.toLowerCase();

    if (seen.has(key)) continue;

    seen.add(key);
    result.push(trimmed);

    if (result.length > MAX_SUB_SPECIALTIES) {
      throw new AppError(
        400,
        `You can add at most ${MAX_SUB_SPECIALTIES} sub-specialties`,
      );
    }
  }

  return result;
};

const resolveBaseFee = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new AppError(400, 'baseFee must be a number');
  }

  if (value < 0 || value > 100000) {
    throw new AppError(400, 'baseFee must be between 0 and 100000');
  }

  return Math.round(value * 100) / 100;
};

const resolveExperienceYears = (value: unknown): number => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value)
  ) {
    throw new AppError(400, 'experienceYears must be a whole number');
  }

  if (value < 0 || value > 80) {
    throw new AppError(400, 'experienceYears must be between 0 and 80');
  }

  return value;
};

const resolveLicenseDocUrl = (value: unknown): string => {
  if (typeof value !== 'string') {
    throw new AppError(400, 'licenseDocUrl must be a string');
  }

  const trimmed = value.trim();

  if (!trimmed) return '';

  if (trimmed.length > 500) {
    throw new AppError(400, 'licenseDocUrl cannot exceed 500 characters');
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    throw new AppError(400, 'licenseDocUrl must be a valid http(s) URL');
  }

  return trimmed;
};

interface ClinicFields {
  name?: string | null;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
}

const resolveClinic = (
  value: unknown,
  current?: ClinicFields | null,
) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'clinic must be an object');
  }

  const input = value as DoctorClinicPayload;
  const existing = current ?? {};

  return {
    name:
      input.name !== undefined
        ? resolveText(input.name, 'Clinic name', 120)
        : (existing.name ?? ''),
    city:
      input.city !== undefined
        ? resolveText(input.city, 'City', 80)
        : (existing.city ?? ''),
    address:
      input.address !== undefined
        ? resolveText(input.address, 'Address', 200)
        : (existing.address ?? ''),
    phone:
      input.phone !== undefined
        ? resolveText(input.phone, 'Clinic phone', 20)
        : (existing.phone ?? ''),
  };
};

const parseBooleanParam = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return undefined;

  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return undefined;
};

const parseNumberParam = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return undefined;

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const parsePositiveInt = (
  value: unknown,
  fallback: number,
  max?: number,
): number => {
  const parsed = parseNumberParam(value);
  if (parsed === undefined || parsed < 1) return fallback;

  const floored = Math.floor(parsed);
  return max !== undefined ? Math.min(max, floored) : floored;
};

const resolveVerificationStatus = (
  value: unknown,
): DoctorVerificationStatus => {
  if (typeof value !== 'string') {
    throw new AppError(
      400,
      `verificationStatus must be one of: ${DOCTOR_VERIFICATION_STATUSES.join(', ')}`,
    );
  }

  const normalized = value.trim().toUpperCase();

  if (
    !DOCTOR_VERIFICATION_STATUSES.includes(
      normalized as DoctorVerificationStatus,
    )
  ) {
    throw new AppError(
      400,
      `verificationStatus must be one of: ${DOCTOR_VERIFICATION_STATUSES.join(', ')}`,
    );
  }

  return normalized as DoctorVerificationStatus;
};

const buildSort = (sort: unknown): Record<string, 1 | -1> => {
  if (typeof sort !== 'string') {
    return { isVerified: -1, ratingAvg: -1, createdAt: -1 };
  }

  switch (sort.trim().toLowerCase()) {
    case 'fee_asc':
      return { baseFee: 1, ratingAvg: -1 };
    case 'fee_desc':
      return { baseFee: -1, ratingAvg: -1 };
    case 'rating':
      return { ratingAvg: -1, ratingCount: -1 };
    case 'experience':
      return { experienceYears: -1, ratingAvg: -1 };
    case 'newest':
      return { createdAt: -1 };
    default:
      return { isVerified: -1, ratingAvg: -1, createdAt: -1 };
  }
};

const getAllDoctors = async (
  query: DoctorListQuery = {},
): Promise<{ doctors: unknown[]; meta: DoctorListMeta }> => {
  const filter: Record<string, unknown> = {};

  if (typeof query.departmentId === 'string' && query.departmentId.trim()) {
    filter.departmentId = ensureObjectId(query.departmentId, 'departmentId');
  }

  if (typeof query.city === 'string' && query.city.trim()) {
    filter['clinic.city'] = {
      $regex: escapeRegex(query.city.trim()),
      $options: 'i',
    };
  }

  if (
    typeof query.verificationStatus === 'string' &&
    query.verificationStatus.trim()
  ) {
    filter.verificationStatus = resolveVerificationStatus(
      query.verificationStatus,
    );
  }

  const isVerified = parseBooleanParam(query.isVerified);
  if (isVerified !== undefined) {
    filter.isVerified = isVerified;
  }

  const isSuspended = parseBooleanParam(query.isSuspended);
  if (isSuspended !== undefined) {
    filter.isSuspended = isSuspended;
  }

  const minFee = parseNumberParam(query.minFee);
  const maxFee = parseNumberParam(query.maxFee);

  if (minFee !== undefined || maxFee !== undefined) {
    const feeFilter: Record<string, number> = {};
    if (minFee !== undefined && minFee >= 0) feeFilter.$gte = minFee;
    if (maxFee !== undefined && maxFee >= 0) feeFilter.$lte = maxFee;
    if (Object.keys(feeFilter).length > 0) filter.baseFee = feeFilter;
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
    const matchingUsers = await UserModel.find(
      { name: pattern },
      { _id: 1 },
    ).lean();
    const matchingUserIds = matchingUsers.map((user) => user._id);

    filter.$or = [
      ...(matchingUserIds.length > 0
        ? [{ userId: { $in: matchingUserIds } }]
        : []),
      { departmentName: pattern },
      { specialty: pattern },
      { subSpecialties: pattern },
      { qualifications: pattern },
      { registrationNo: pattern },
      { 'clinic.name': pattern },
      { 'clinic.city': pattern },
    ];
  }

  const page = parsePositiveInt(query.page, 1);
  const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  const skip = (page - 1) * limit;

  const [doctors, total] = await Promise.all([
    DoctorModel.find(filter)
      .populate('userId', 'name email image phone role status')
      .populate('departmentId', 'name slug departmentCode')
      .sort(buildSort(query.sort))
      .skip(skip)
      .limit(limit),
    DoctorModel.countDocuments(filter),
  ]);

  return {
    doctors,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const getDoctorById = async (id: unknown) => {
  const doctorId = ensureObjectId(id, 'doctorId');

  const doctor = await DoctorModel.findById(doctorId)
    .populate('userId', 'name email image phone role status')
    .populate('departmentId', 'name slug departmentCode');

  if (!doctor) {
    throw new AppError(404, 'Doctor profile not found');
  }

  return doctor;
};

const getMyProfile = async (userId: unknown) => {
  const id = ensureObjectId(userId, 'userId');

  await ensureOperator(id);

  return DoctorModel.findOne({ userId: id });
};

const upsertMyProfile = async (userId: unknown, payload: unknown) => {
  const id = ensureObjectId(userId, 'userId');

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'Profile payload is required');
  }

  const input = payload as DoctorProfilePayload;

  await ensureOperator(id);

  const existing = await DoctorModel.findOne({ userId: id });

  const departmentId =
    input.departmentId !== undefined
      ? ensureObjectId(input.departmentId, 'departmentId')
      : existing?.departmentId?.toString();

  if (!departmentId) {
    throw new AppError(400, 'Primary department is required');
  }

  const department = await DepartmentModel.findById(departmentId);

  if (!department) {
    throw new AppError(404, 'Selected department was not found');
  }

  const registrationNo =
    input.registrationNo !== undefined
      ? resolveRegistrationNo(input.registrationNo)
      : (existing?.registrationNo ?? '');

  const specialty =
    input.specialty !== undefined
      ? resolveText(input.specialty, 'Specialty', 120) ||
        department.name
      : (existing?.specialty || department.name);

  const subSpecialties =
    input.subSpecialties !== undefined
      ? resolveSubSpecialties(input.subSpecialties)
      : (existing?.subSpecialties ?? []);

  const qualifications =
    input.qualifications !== undefined
      ? resolveText(input.qualifications, 'Qualifications', 300)
      : (existing?.qualifications ?? '');

  const clinic =
    input.clinic !== undefined
      ? resolveClinic(input.clinic, existing?.clinic)
      : (existing?.clinic ?? { name: '', city: '', address: '', phone: '' });

  const baseFee =
    input.baseFee !== undefined
      ? resolveBaseFee(input.baseFee)
      : (existing?.baseFee ?? 0);

  const experienceYears =
    input.experienceYears !== undefined
      ? resolveExperienceYears(input.experienceYears)
      : (existing?.experienceYears ?? 0);

  const about =
    input.about !== undefined
      ? resolveText(input.about, 'About', 2000)
      : (existing?.about ?? '');

  const licenseDocUrl =
    input.licenseDocUrl !== undefined
      ? resolveLicenseDocUrl(input.licenseDocUrl)
      : (existing?.licenseDocUrl ?? '');

  // If a previously rejected specialist updates their credentials, send the
  // profile back to PENDING so admins can review it again.
  const resubmittedAfterRejection =
    existing?.verificationStatus === 'REJECTED' &&
    ((input.licenseDocUrl !== undefined &&
      licenseDocUrl !== existing.licenseDocUrl) ||
      (input.registrationNo !== undefined &&
        registrationNo !== existing.registrationNo));

  const updates: Record<string, unknown> = {
    departmentId,
    departmentName: department.name,
    registrationNo,
    specialty,
    subSpecialties,
    qualifications,
    clinic,
    baseFee,
    experienceYears,
    about,
    licenseDocUrl,
    ...(resubmittedAfterRejection
      ? { verificationStatus: 'PENDING', isVerified: false }
      : {}),
  };

  try {
    const doctor = await DoctorModel.findOneAndUpdate(
      { userId: id },
      {
        $set: updates,
        $setOnInsert: {
          userId: id,
          verificationStatus: 'PENDING',
          isVerified: false,
          isSuspended: false,
          ratingAvg: 0,
          ratingCount: 0,
        },
      },
      {
        returnDocument: 'after',
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    );

    if (!doctor) {
      throw new AppError(500, 'Could not save the clinic profile');
    }

    return doctor;
  } catch (error) {
    // Two concurrent first saves can race on the unique userId index: the
    // document now exists, so retry as a plain update.
    if (isDuplicateKeyError(error)) {
      const doctor = await DoctorModel.findOneAndUpdate(
        { userId: id },
        { $set: updates },
        { returnDocument: 'after', runValidators: true },
      );

      if (!doctor) {
        throw new AppError(500, 'Could not save the clinic profile');
      }

      return doctor;
    }

    throw error;
  }
};

const updateDoctorById = async (id: unknown, payload: unknown) => {
  const doctorId = ensureObjectId(id, 'doctorId');
  const existing = await DoctorModel.findById(doctorId);

  if (!existing) {
    throw new AppError(404, 'Doctor profile not found');
  }

  return upsertMyProfile(existing.userId.toString(), payload);
};

const updateDoctorVerification = async (id: unknown, payload: unknown) => {
  const doctorId = ensureObjectId(id, 'doctorId');

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'Verification payload is required');
  }

  const input = payload as DoctorVerificationPayload;
  const updates: Record<string, unknown> = {};

  if (input.verificationStatus !== undefined) {
    const status = resolveVerificationStatus(input.verificationStatus);
    updates.verificationStatus = status;
    updates.isVerified = status === 'APPROVED';
  }

  if (input.isVerified !== undefined) {
    if (typeof input.isVerified !== 'boolean') {
      throw new AppError(400, 'isVerified must be a boolean');
    }
    updates.isVerified = input.isVerified;
  }

  if (input.isSuspended !== undefined) {
    if (typeof input.isSuspended !== 'boolean') {
      throw new AppError(400, 'isSuspended must be a boolean');
    }
    updates.isSuspended = input.isSuspended;
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(
      400,
      'Provide verificationStatus, isVerified, or isSuspended to update',
    );
  }

  const doctor = await DoctorModel.findByIdAndUpdate(
    doctorId,
    { $set: updates },
    { returnDocument: 'after', runValidators: true },
  )
    .populate('userId', 'name email image phone role status')
    .populate('departmentId', 'name slug departmentCode');

  if (!doctor) {
    throw new AppError(404, 'Doctor profile not found');
  }

  return doctor;
};

const deleteDoctor = async (id: unknown) => {
  const doctorId = ensureObjectId(id, 'doctorId');

  const doctor = await DoctorModel.findByIdAndDelete(doctorId);

  if (!doctor) {
    throw new AppError(404, 'Doctor profile not found');
  }

  return doctor;
};

export const DoctorService = {
  getAllDoctors,
  getDoctorById,
  getMyProfile,
  upsertMyProfile,
  updateDoctorById,
  updateDoctorVerification,
  deleteDoctor,
};
