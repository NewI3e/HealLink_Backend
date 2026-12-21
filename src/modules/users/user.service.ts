import bcrypt from 'bcryptjs';
import { Types, isValidObjectId } from 'mongoose';
import AppError from '../../errors/AppError.js';
import {
  EMAIL_REGEX,
  USER_ROLES,
  USER_STATUSES,
  UserModel,
  type UserDocument,
  type UserRole,
  type UserStatus,
} from './user.modeles.js';

export interface CreateUserInput {
  name: string;
  email: string;
  password?: string | null;
  role?: UserRole;
  phone?: string;
  image?: string;
  bio?: string;
  status?: UserStatus;
  savedDoctors?: string[];
}

export type UpdateUserInput = Partial<CreateUserInput>;

interface MongoDuplicateKeyError {
  code?: number;
  keyPattern?: Record<string, unknown>;
}

const isDuplicateKeyError = (error: unknown): boolean => {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as MongoDuplicateKeyError).code === 11000
  );
};

const validatePassword = (password: unknown): string => {
  if (typeof password !== 'string') {
    throw new AppError(400, 'Password must be a string');
  }

  if (password.length < 6) {
    throw new AppError(400, 'Password must be at least 6 characters long');
  }

  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password)) {
    throw new AppError(
      400,
      'Password must contain at least one uppercase letter and one lowercase letter',
    );
  }

  return password;
};

// `required` is false for Google-only accounts where password stays null.
const resolvePassword = (
  password: unknown,
  required = false,
): string | null => {
  if (password === undefined || password === null || password === '') {
    if (required) {
      throw new AppError(400, 'Password is required');
    }
    return null;
  }

  return validatePassword(password);
};

const resolveEmail = (email: unknown): string => {
  if (typeof email !== 'string' || !email.trim()) {
    throw new AppError(400, 'Email is required');
  }

  const normalized = email.trim().toLowerCase();

  if (!EMAIL_REGEX.test(normalized)) {
    throw new AppError(400, 'Please provide a valid email address');
  }

  return normalized;
};

const resolveName = (name: unknown): string => {
  if (typeof name !== 'string' || !name.trim()) {
    throw new AppError(400, 'Name is required');
  }

  const normalized = name.trim();

  if (normalized.length < 2) {
    throw new AppError(400, 'Name must be at least 2 characters long');
  }

  if (normalized.length > 80) {
    throw new AppError(400, 'Name cannot exceed 80 characters');
  }

  return normalized;
};

const resolveRole = (role: unknown): UserRole => {
  if (role === undefined || role === null) {
    return 'USER';
  }

  const normalized = String(role).trim().toUpperCase();

  if (!USER_ROLES.includes(normalized as UserRole)) {
    throw new AppError(400, `Role must be one of: ${USER_ROLES.join(', ')}`);
  }

  return normalized as UserRole;
};

const resolveStatus = (status: unknown): UserStatus => {
  if (status === undefined || status === null) {
    return 'ACTIVE';
  }

  const normalized = String(status).trim().toUpperCase();

  if (!USER_STATUSES.includes(normalized as UserStatus)) {
    throw new AppError(
      400,
      `Status must be one of: ${USER_STATUSES.join(', ')}`,
    );
  }

  return normalized as UserStatus;
};

const resolveOptionalString = (
  value: unknown,
  field: string,
  maxLength?: number,
): string | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return '';
  }

  if (typeof value !== 'string') {
    throw new AppError(400, `${field} must be a string`);
  }

  const normalized = value.trim();

  if (maxLength && normalized.length > maxLength) {
    throw new AppError(400, `${field} cannot exceed ${maxLength} characters`);
  }

  return normalized;
};

const resolveSavedDoctors = (value: unknown): Types.ObjectId[] | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    throw new AppError(400, 'savedDoctors must be an array of doctor ids');
  }

  const uniqueIds = new Set<string>();

  for (const item of value) {
    const id = typeof item === 'string' ? item.trim() : String(item ?? '');

    if (!isValidObjectId(id)) {
      throw new AppError(400, `Invalid doctor id: ${id || '(empty)'}`);
    }

    uniqueIds.add(id);
  }

  return [...uniqueIds].map((id) => new Types.ObjectId(id));
};

const ensureUserId = (id: string): void => {
  if (!isValidObjectId(id)) {
    throw new AppError(400, 'Invalid user id');
  }
};

const ensureDoctorId = (id: string): void => {
  if (!isValidObjectId(id)) {
    throw new AppError(400, 'Invalid doctor id');
  }
};

const getAllUsers = async (): Promise<UserDocument[]> => {
  return UserModel.find().sort({ createdAt: -1 });
};

const getUserById = async (id: string): Promise<UserDocument> => {
  ensureUserId(id);

  const user = await UserModel.findById(id);

  if (!user) {
    throw new AppError(404, 'User not found');
  }

  return user;
};

const createUser = async (
  payload: CreateUserInput,
): Promise<UserDocument> => {
  if (!payload || typeof payload !== 'object') {
    throw new AppError(400, 'User payload is required');
  }

  const name = resolveName(payload.name);
  const email = resolveEmail(payload.email);
  const password = resolvePassword(payload.password);
  const role = resolveRole(payload.role);
  const status = resolveStatus(payload.status);
  const phone = resolveOptionalString(payload.phone, 'Phone', 20) ?? '';
  const image = resolveOptionalString(payload.image, 'Image') ?? '';
  const bio = resolveOptionalString(payload.bio, 'Bio', 500) ?? '';
  const savedDoctors = resolveSavedDoctors(payload.savedDoctors);

  const existing = await UserModel.findOne({ email });

  if (existing) {
    throw new AppError(409, 'An account with this email already exists');
  }

  const user = new UserModel({
    name,
    email,
    password,
    role,
    phone,
    image,
    bio,
    status,
    savedDoctors: savedDoctors ?? [],
  });

  try {
    await user.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new AppError(409, 'An account with this email already exists');
    }
    throw error;
  }

  return user;
};

const updateUser = async (
  id: string,
  payload: UpdateUserInput,
): Promise<UserDocument> => {
  ensureUserId(id);

  if (!payload || typeof payload !== 'object') {
    throw new AppError(400, 'Update payload is required');
  }

  const user = await UserModel.findById(id);

  if (!user) {
    throw new AppError(404, 'User not found');
  }

  if (payload.name !== undefined) {
    user.name = resolveName(payload.name);
  }

  if (payload.email !== undefined) {
    const email = resolveEmail(payload.email);

    if (email !== user.email) {
      const duplicate = await UserModel.findOne({
        email,
        _id: { $ne: user._id },
      });

      if (duplicate) {
        throw new AppError(409, 'An account with this email already exists');
      }

      user.email = email;
    }
  }

  if (payload.role !== undefined) {
    user.role = resolveRole(payload.role);
  }

  if (payload.status !== undefined) {
    user.status = resolveStatus(payload.status);
  }

  if (payload.phone !== undefined) {
    user.phone = resolveOptionalString(payload.phone, 'Phone', 20) ?? '';
  }

  if (payload.image !== undefined) {
    user.image = resolveOptionalString(payload.image, 'Image') ?? '';
  }

  if (payload.bio !== undefined) {
    user.bio = resolveOptionalString(payload.bio, 'Bio', 500) ?? '';
  }

  if (payload.password !== undefined) {
    // Setting null/'' clears the local password (Google-only account).
    user.password = resolvePassword(payload.password);
  }

  if (payload.savedDoctors !== undefined) {
    user.savedDoctors = resolveSavedDoctors(payload.savedDoctors) ?? [];
  }

  try {
    await user.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new AppError(409, 'An account with this email already exists');
    }
    throw error;
  }

  return user;
};

const deleteUser = async (id: string): Promise<UserDocument> => {
  ensureUserId(id);

  const user = await UserModel.findByIdAndDelete(id);

  if (!user) {
    throw new AppError(404, 'User not found');
  }

  // Clean up Better Auth sessions and linked OAuth accounts so re-registering
  // with Google later does not fail with `unable_to_link_account`.
  const db = UserModel.db.db;
  if (db) {
    const userIdFilter = { userId: { $in: [user._id, user._id.toString()] } };
    await Promise.all([
      db.collection('accounts').deleteMany(userIdFilter),
      db.collection('sessions').deleteMany(userIdFilter),
    ]);
  }

  return user;
};

const addSavedDoctor = async (
  userId: string,
  doctorId: string,
): Promise<UserDocument> => {
  ensureUserId(userId);
  ensureDoctorId(doctorId);

  const user = await UserModel.findByIdAndUpdate(
    userId,
    { $addToSet: { savedDoctors: new Types.ObjectId(doctorId) } },
    { returnDocument: 'after', runValidators: true },
  );

  if (!user) {
    throw new AppError(404, 'User not found');
  }

  return user;
};

const removeSavedDoctor = async (
  userId: string,
  doctorId: string,
): Promise<UserDocument> => {
  ensureUserId(userId);
  ensureDoctorId(doctorId);

  const user = await UserModel.findByIdAndUpdate(
    userId,
    { $pull: { savedDoctors: new Types.ObjectId(doctorId) } },
    { returnDocument: 'after', runValidators: true },
  );

  if (!user) {
    throw new AppError(404, 'User not found');
  }

  return user;
};

// Reusable credential check for the upcoming auth module.
const verifyPassword = async (
  email: string,
  plainPassword: string,
): Promise<UserDocument | null> => {
  const normalizedEmail = resolveEmail(email);

  if (typeof plainPassword !== 'string' || !plainPassword) {
    return null;
  }

  const user = await UserModel.findOne({ email: normalizedEmail }).select(
    '+password',
  );

  if (!user) {
    return null;
  }

  const hashedPassword = user.password as unknown;

  if (typeof hashedPassword !== 'string' || !hashedPassword) {
    return null;
  }

  const isMatch = await bcrypt.compare(plainPassword, hashedPassword);

  return isMatch ? user : null;
};

export const UserService = {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  addSavedDoctor,
  removeSavedDoctor,
  verifyPassword,
};
