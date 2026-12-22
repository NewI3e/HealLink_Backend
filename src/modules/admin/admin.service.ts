import { isValidObjectId } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { AuthenticatedUser } from '../../middleware/auth.js';
import {
  DOCTOR_VERIFICATION_STATUSES,
  DoctorModel,
  type DoctorVerificationStatus,
} from '../doctors/doctor.modeles.js';
import { DoctorService } from '../doctors/doctor.service.js';
import {
  PAYMENT_GATEWAYS,
  PAYMENT_STATUSES,
  PaymentModel,
} from '../payments/payment.modeles.js';
import { SlotModel } from '../slots/slot.modeles.js';
import {
  USER_ROLES,
  USER_STATUSES,
  UserModel,
  type UserRole,
  type UserStatus,
} from '../users/user.modeles.js';
import { UserService } from '../users/user.service.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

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

const ensureObjectId = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !isValidObjectId(value.trim())) {
    throw new AppError(400, `${field} must be a valid id`);
  }
  return value.trim();
};

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Global Overview Analytics:
 * - Total platform revenue, platform fee, doctor earnings, gateway breakdown
 * - Total users & role/status counts
 * - Doctor verification counts
 * - Active appointments (booked slots) & slot capacity
 * - Top specialties by specialist count
 */
const getOverviewAnalytics = async () => {
  const [
    revenueAgg,
    gatewayAgg,
    userRoleAgg,
    userStatusAgg,
    doctorStatsAgg,
    slotStatsAgg,
    topSpecialtiesAgg,
  ] = await Promise.all([
    PaymentModel.aggregate<{
      _id: null;
      totalRevenue: number;
      totalPlatformFee: number;
      totalDoctorEarning: number;
      paidCount: number;
    }>([
      { $match: { status: 'PAID' } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$amount' },
          totalPlatformFee: { $sum: '$platformFee' },
          totalDoctorEarning: { $sum: '$doctorEarning' },
          paidCount: { $sum: 1 },
        },
      },
    ]),
    PaymentModel.aggregate<{
      _id: string;
      totalAmount: number;
      count: number;
    }>([
      { $match: { status: 'PAID' } },
      {
        $group: {
          _id: '$gateway',
          totalAmount: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]),
    UserModel.aggregate<{ _id: UserRole; count: number }>([
      { $group: { _id: '$role', count: { $sum: 1 } } },
    ]),
    UserModel.aggregate<{ _id: UserStatus; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    DoctorModel.aggregate<{
      _id: null;
      totalDoctors: number;
      pendingVerifications: number;
      approvedDoctors: number;
      rejectedDoctors: number;
      verifiedDoctors: number;
      suspendedDoctors: number;
    }>([
      {
        $group: {
          _id: null,
          totalDoctors: { $sum: 1 },
          pendingVerifications: {
            $sum: { $cond: [{ $eq: ['$verificationStatus', 'PENDING'] }, 1, 0] },
          },
          approvedDoctors: {
            $sum: { $cond: [{ $eq: ['$verificationStatus', 'APPROVED'] }, 1, 0] },
          },
          rejectedDoctors: {
            $sum: { $cond: [{ $eq: ['$verificationStatus', 'REJECTED'] }, 1, 0] },
          },
          verifiedDoctors: {
            $sum: { $cond: ['$isVerified', 1, 0] },
          },
          suspendedDoctors: {
            $sum: { $cond: ['$isSuspended', 1, 0] },
          },
        },
      },
    ]),
    SlotModel.aggregate<{
      _id: null;
      totalSlots: number;
      bookedSlots: number;
      openSlots: number;
    }>([
      {
        $group: {
          _id: null,
          totalSlots: { $sum: 1 },
          bookedSlots: { $sum: { $cond: ['$isBooked', 1, 0] } },
          openSlots: { $sum: { $cond: ['$isBooked', 0, 1] } },
        },
      },
    ]),
    DoctorModel.aggregate<{
      _id: string;
      doctorCount: number;
      verifiedCount: number;
      avgFee: number;
    }>([
      {
        $project: {
          specialtyName: {
            $cond: [
              { $gt: [{ $strLenCP: { $ifNull: ['$departmentName', ''] } }, 0] },
              '$departmentName',
              { $ifNull: ['$specialty', 'General Practice'] },
            ],
          },
          isVerified: 1,
          baseFee: 1,
        },
      },
      {
        $group: {
          _id: '$specialtyName',
          doctorCount: { $sum: 1 },
          verifiedCount: { $sum: { $cond: ['$isVerified', 1, 0] } },
          avgFee: { $avg: '$baseFee' },
        },
      },
      { $sort: { doctorCount: -1, _id: 1 } },
      { $limit: 6 },
    ]),
  ]);

  const revenueSummary = revenueAgg[0] ?? {
    totalRevenue: 0,
    totalPlatformFee: 0,
    totalDoctorEarning: 0,
    paidCount: 0,
  };

  const roleCounts: Record<UserRole, number> = {
    USER: 0,
    OPERATOR: 0,
    ADMIN: 0,
  };
  for (const row of userRoleAgg) {
    if (row._id in roleCounts) roleCounts[row._id] = row.count;
  }

  const statusCounts: Record<UserStatus, number> = {
    ACTIVE: 0,
    SUSPENDED: 0,
  };
  for (const row of userStatusAgg) {
    if (row._id in statusCounts) statusCounts[row._id] = row.count;
  }

  const totalUsers = statusCounts.ACTIVE + statusCounts.SUSPENDED;
  const doctorStats = doctorStatsAgg[0] ?? {
    totalDoctors: 0,
    pendingVerifications: 0,
    approvedDoctors: 0,
    rejectedDoctors: 0,
    verifiedDoctors: 0,
    suspendedDoctors: 0,
  };
  const slotStats = slotStatsAgg[0] ?? {
    totalSlots: 0,
    bookedSlots: 0,
    openSlots: 0,
  };

  return {
    revenue: {
      totalRevenue: Math.round(revenueSummary.totalRevenue * 100) / 100,
      totalPlatformFee: Math.round(revenueSummary.totalPlatformFee * 100) / 100,
      totalDoctorEarning:
        Math.round(revenueSummary.totalDoctorEarning * 100) / 100,
      paidCount: revenueSummary.paidCount,
      byGateway: gatewayAgg.map((item) => ({
        gateway: item._id,
        totalAmount: Math.round(item.totalAmount * 100) / 100,
        count: item.count,
      })),
    },
    users: {
      totalUsers,
      activeUsers: statusCounts.ACTIVE,
      suspendedUsers: statusCounts.SUSPENDED,
      byRole: roleCounts,
    },
    doctors: {
      totalDoctors: doctorStats.totalDoctors,
      pendingVerifications: doctorStats.pendingVerifications,
      approvedDoctors: doctorStats.approvedDoctors,
      rejectedDoctors: doctorStats.rejectedDoctors,
      verifiedDoctors: doctorStats.verifiedDoctors,
      suspendedDoctors: doctorStats.suspendedDoctors,
    },
    appointments: {
      activeAppointments: slotStats.bookedSlots,
      bookedSlots: slotStats.bookedSlots,
      openSlots: slotStats.openSlots,
      totalSlots: slotStats.totalSlots,
    },
    topSpecialties: topSpecialtiesAgg.map((item) => ({
      name: item._id,
      doctorCount: item.doctorCount,
      verifiedCount: item.verifiedCount,
      avgFee: Math.round((item.avgFee ?? 0) * 100) / 100,
    })),
  };
};

interface AdminDoctorQuery {
  verificationStatus?: unknown;
  isVerified?: unknown;
  isSuspended?: unknown;
  search?: unknown;
  page?: unknown;
  limit?: unknown;
}

const getDoctorsForVerification = async (query: AdminDoctorQuery = {}) => {
  const filter: Record<string, unknown> = {};

  if (
    typeof query.verificationStatus === 'string' &&
    query.verificationStatus.trim()
  ) {
    const normalized = query.verificationStatus.trim().toUpperCase();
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
    filter.verificationStatus = normalized;
  }

  if (typeof query.isVerified === 'string') {
    if (query.isVerified === 'true') filter.isVerified = true;
    if (query.isVerified === 'false') filter.isVerified = false;
  }

  if (typeof query.isSuspended === 'string') {
    if (query.isSuspended === 'true') filter.isSuspended = true;
    if (query.isSuspended === 'false') filter.isSuspended = false;
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
    const matchingUsers = await UserModel.find({
      $or: [{ name: regex }, { email: regex }],
    })
      .select('_id')
      .lean();

    filter.$or = [
      { registrationNo: regex },
      { specialty: regex },
      { departmentName: regex },
      { 'clinic.name': regex },
      { 'clinic.city': regex },
      ...(matchingUsers.length > 0
        ? [{ userId: { $in: matchingUsers.map((u) => u._id) } }]
        : []),
    ];
  }

  const page = parsePositiveInt(query.page, 1, 10000);
  const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  const skip = (page - 1) * limit;

  const [doctors, total] = await Promise.all([
    DoctorModel.find(filter)
      .populate('userId', 'name email image phone role status')
      .populate('departmentId', 'name slug departmentCode')
      .sort({ createdAt: -1 })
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

const updateDoctorStatus = async (doctorId: unknown, payload: unknown) => {
  return DoctorService.updateDoctorVerification(doctorId, payload);
};

interface AdminUserQuery {
  role?: unknown;
  status?: unknown;
  search?: unknown;
  page?: unknown;
  limit?: unknown;
}

const getUsers = async (query: AdminUserQuery = {}) => {
  const filter: Record<string, unknown> = {};

  if (typeof query.role === 'string' && query.role.trim()) {
    const normalized = query.role.trim().toUpperCase();
    if (!USER_ROLES.includes(normalized as UserRole)) {
      throw new AppError(400, `role must be one of: ${USER_ROLES.join(', ')}`);
    }
    filter.role = normalized;
  }

  if (typeof query.status === 'string' && query.status.trim()) {
    const normalized = query.status.trim().toUpperCase();
    if (!USER_STATUSES.includes(normalized as UserStatus)) {
      throw new AppError(
        400,
        `status must be one of: ${USER_STATUSES.join(', ')}`,
      );
    }
    filter.status = normalized;
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  const page = parsePositiveInt(query.page, 1, 10000);
  const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    UserModel.countDocuments(filter),
  ]);

  return {
    users,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const updateUserRoleOrStatus = async (
  authUser: AuthenticatedUser,
  targetUserId: unknown,
  payload: unknown,
) => {
  const userId = ensureObjectId(targetUserId, 'userId');

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'Role or status update payload is required');
  }

  const input = payload as { role?: unknown; status?: unknown };
  const updates: { role?: UserRole; status?: UserStatus } = {};

  if (input.role !== undefined) {
    if (typeof input.role !== 'string') {
      throw new AppError(400, `role must be one of: ${USER_ROLES.join(', ')}`);
    }
    const normalized = input.role.trim().toUpperCase() as UserRole;
    if (!USER_ROLES.includes(normalized)) {
      throw new AppError(400, `role must be one of: ${USER_ROLES.join(', ')}`);
    }
    if (authUser.id === userId && normalized !== 'ADMIN') {
      throw new AppError(400, 'You cannot remove your own ADMIN role');
    }
    updates.role = normalized;
  }

  if (input.status !== undefined) {
    if (typeof input.status !== 'string') {
      throw new AppError(
        400,
        `status must be one of: ${USER_STATUSES.join(', ')}`,
      );
    }
    const normalized = input.status.trim().toUpperCase() as UserStatus;
    if (!USER_STATUSES.includes(normalized)) {
      throw new AppError(
        400,
        `status must be one of: ${USER_STATUSES.join(', ')}`,
      );
    }
    if (authUser.id === userId && normalized === 'SUSPENDED') {
      throw new AppError(400, 'You cannot suspend your own ADMIN account');
    }
    updates.status = normalized;
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(400, 'Provide role or status to update');
  }

  return UserService.updateUser(userId, updates);
};

interface AdminTransactionQuery {
  status?: unknown;
  gateway?: unknown;
  search?: unknown;
  fromDate?: unknown;
  toDate?: unknown;
  page?: unknown;
  limit?: unknown;
}

const getTransactions = async (query: AdminTransactionQuery = {}) => {
  const filter: Record<string, unknown> = {};

  if (typeof query.status === 'string' && query.status.trim()) {
    const normalized = query.status.trim().toUpperCase();
    if (
      !PAYMENT_STATUSES.includes(
        normalized as (typeof PAYMENT_STATUSES)[number],
      )
    ) {
      throw new AppError(
        400,
        `status must be one of: ${PAYMENT_STATUSES.join(', ')}`,
      );
    }
    filter.status = normalized;
  }

  if (typeof query.gateway === 'string' && query.gateway.trim()) {
    const normalized = query.gateway.trim().toUpperCase();
    if (
      !PAYMENT_GATEWAYS.includes(
        normalized as (typeof PAYMENT_GATEWAYS)[number],
      )
    ) {
      throw new AppError(
        400,
        `gateway must be one of: ${PAYMENT_GATEWAYS.join(', ')}`,
      );
    }
    filter.gateway = normalized;
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [{ transactionId: regex }, { paymentMethod: regex }];
  }

  if (
    (typeof query.fromDate === 'string' && query.fromDate.trim()) ||
    (typeof query.toDate === 'string' && query.toDate.trim())
  ) {
    const createdAt: Record<string, Date> = {};
    if (typeof query.fromDate === 'string' && query.fromDate.trim()) {
      const from = new Date(query.fromDate.trim());
      if (!Number.isNaN(from.getTime())) createdAt.$gte = from;
    }
    if (typeof query.toDate === 'string' && query.toDate.trim()) {
      const to = new Date(query.toDate.trim());
      if (!Number.isNaN(to.getTime())) createdAt.$lte = to;
    }
    if (Object.keys(createdAt).length > 0) {
      filter.createdAt = createdAt;
    }
  }

  const page = parsePositiveInt(query.page, 1, 10000);
  const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  const skip = (page - 1) * limit;

  const [payments, total, summaryAgg] = await Promise.all([
    PaymentModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    PaymentModel.countDocuments(filter),
    PaymentModel.aggregate<{
      _id: null;
      totalAmount: number;
      totalPlatformFee: number;
      totalDoctorEarning: number;
    }>([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalAmount: { $sum: '$amount' },
          totalPlatformFee: { $sum: '$platformFee' },
          totalDoctorEarning: { $sum: '$doctorEarning' },
        },
      },
    ]),
  ]);

  // Enrich with patient and doctor metadata for the audit table.
  const patientIds = [...new Set(payments.map((p) => String(p.patientId)))];
  const doctorIds = [...new Set(payments.map((p) => String(p.doctorId)))];

  const [patients, doctors] = await Promise.all([
    patientIds.length > 0
      ? UserModel.find({ _id: { $in: patientIds } })
          .select('name email')
          .lean()
      : [],
    doctorIds.length > 0
      ? DoctorModel.find({ _id: { $in: doctorIds } })
          .populate('userId', 'name email')
          .select('userId departmentName specialty registrationNo clinic.name')
          .lean()
      : [],
  ]);

  const patientMap = new Map(patients.map((u) => [String(u._id), u]));
  const doctorMap = new Map(doctors.map((d) => [String(d._id), d]));

  const transactions = payments.map((payment) => {
    const patient = patientMap.get(String(payment.patientId));
    const doctor = doctorMap.get(String(payment.doctorId));
    const doctorUser =
      doctor && typeof doctor.userId === 'object' && doctor.userId
        ? (doctor.userId as unknown as { name?: string; email?: string })
        : null;

    return {
      ...payment,
      patient: patient
        ? { _id: patient._id, name: patient.name, email: patient.email }
        : null,
      doctor: doctor
        ? {
            _id: doctor._id,
            name: doctorUser?.name ?? null,
            specialty: doctor.departmentName || doctor.specialty,
            registrationNo: doctor.registrationNo ?? '',
            clinicName: doctor.clinic?.name ?? '',
          }
        : null,
    };
  });

  const summary = summaryAgg[0] ?? {
    totalAmount: 0,
    totalPlatformFee: 0,
    totalDoctorEarning: 0,
  };

  return {
    transactions,
    summary: {
      totalAmount: Math.round(summary.totalAmount * 100) / 100,
      totalPlatformFee: Math.round(summary.totalPlatformFee * 100) / 100,
      totalDoctorEarning: Math.round(summary.totalDoctorEarning * 100) / 100,
    },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const AdminService = {
  getOverviewAnalytics,
  getDoctorsForVerification,
  updateDoctorStatus,
  getUsers,
  updateUserRoleOrStatus,
  getTransactions,
};
