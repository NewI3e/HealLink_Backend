import {
  Schema,
  model,
  type HydratedDocumentFromSchema,
  type InferSchemaType,
} from 'mongoose';

export const APPOINTMENT_MODES = ['IN_PERSON', 'ONLINE'] as const;
export const APPOINTMENT_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export const APPOINTMENT_PAYMENT_STATUSES = [
  'UNPAID',
  'PAID',
  'FAILED',
  'REFUNDED',
] as const;
export const APPOINTMENT_CHANGED_BY_ROLES = [
  'USER',
  'OPERATOR',
  'ADMIN',
  'SYSTEM',
] as const;

export type AppointmentMode = (typeof APPOINTMENT_MODES)[number];
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export type AppointmentPaymentStatus =
  (typeof APPOINTMENT_PAYMENT_STATUSES)[number];
export type AppointmentChangedByRole =
  (typeof APPOINTMENT_CHANGED_BY_ROLES)[number];

export const APPOINTMENT_CODE_REGEX = /^APT-\d{6,8}$/;
export const APPOINTMENT_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const APPOINTMENT_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Unpaid bookings hold their slot for this many minutes before release. */
export const APPOINTMENT_HOLD_MINUTES = 30;

export const MAX_MEDICINES = 50;

// Patient snapshot captured at booking time so history never changes when the
// patient later edits their account profile.
const patientInfoSchema = new Schema(
  {
    name: {
      type: String,
      default: '',
      trim: true,
      maxlength: [80, 'Patient name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
      maxlength: [120, 'Patient email cannot exceed 120 characters'],
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: [20, 'Patient phone cannot exceed 20 characters'],
    },
    age: {
      type: Number,
      default: null,
      min: [0, 'Patient age cannot be negative'],
      max: [120, 'Patient age cannot exceed 120'],
    },
    gender: {
      type: String,
      default: '',
      trim: true,
      maxlength: [20, 'Patient gender cannot exceed 20 characters'],
    },
    address: {
      type: String,
      default: '',
      trim: true,
      maxlength: [200, 'Patient address cannot exceed 200 characters'],
    },
  },
  { _id: false },
);

const medicineSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Medicine name is required'],
      trim: true,
      maxlength: [120, 'Medicine name cannot exceed 120 characters'],
    },
    dosage: {
      type: String,
      default: '',
      trim: true,
      maxlength: [120, 'Medicine dosage cannot exceed 120 characters'],
    },
    duration: {
      type: String,
      default: '',
      trim: true,
      maxlength: [80, 'Medicine duration cannot exceed 80 characters'],
    },
    instructions: {
      type: String,
      default: '',
      trim: true,
      maxlength: [200, 'Medicine instructions cannot exceed 200 characters'],
    },
  },
  { _id: false },
);

const prescriptionSchema = new Schema(
  {
    diagnosis: {
      type: String,
      default: '',
      trim: true,
      maxlength: [1000, 'Diagnosis cannot exceed 1000 characters'],
    },
    medicines: {
      type: [medicineSchema],
      default: [],
    },
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Prescription notes cannot exceed 2000 characters'],
    },
    fileUrl: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'File URL cannot exceed 500 characters'],
    },
    issuedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false },
);

const reviewSchema = new Schema(
  {
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be between 1 and 5'],
      max: [5, 'Rating must be between 1 and 5'],
    },
    comment: {
      type: String,
      default: '',
      trim: true,
      maxlength: [1000, 'Review comment cannot exceed 1000 characters'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const appointmentSchema = new Schema(
  {
    // Public tracking code, e.g. APT-123456.
    appointmentCode: {
      type: String,
      required: [true, 'appointmentCode is required'],
      unique: true,
      trim: true,
      uppercase: true,
      match: [APPOINTMENT_CODE_REGEX, 'appointmentCode must look like APT-123456'],
    },
    patientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'patientId is required'],
      index: true,
    },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: [true, 'doctorId is required'],
      index: true,
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'departmentId is required'],
      index: true,
    },
    slotId: {
      type: Schema.Types.ObjectId,
      ref: 'Slot',
      required: [true, 'slotId is required'],
      index: true,
    },
    patient: {
      type: patientInfoSchema,
      default: () => ({}),
    },
    doctorName: {
      type: String,
      required: [true, 'doctorName is required'],
      trim: true,
      maxlength: [100, 'doctorName cannot exceed 100 characters'],
    },
    departmentName: {
      type: String,
      required: [true, 'departmentName is required'],
      trim: true,
      maxlength: [120, 'departmentName cannot exceed 120 characters'],
    },
    date: {
      type: String,
      required: [true, 'date is required'],
      trim: true,
      match: [APPOINTMENT_DATE_REGEX, 'date must use YYYY-MM-DD format'],
    },
    startTime: {
      type: String,
      required: [true, 'startTime is required'],
      trim: true,
      match: [APPOINTMENT_TIME_REGEX, 'startTime must use HH:mm format'],
    },
    endTime: {
      type: String,
      required: [true, 'endTime is required'],
      trim: true,
      match: [APPOINTMENT_TIME_REGEX, 'endTime must use HH:mm format'],
    },
    mode: {
      type: String,
      enum: APPOINTMENT_MODES,
      required: [true, 'mode is required'],
    },
    symptoms: {
      type: String,
      default: '',
      trim: true,
      maxlength: [1000, 'Symptoms cannot exceed 1000 characters'],
    },
    // Patient's booking instructions / note for the specialist.
    // Prescription-specific notes live under `prescription.notes`.
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: [1000, 'Notes cannot exceed 1000 characters'],
    },
    status: {
      type: String,
      enum: APPOINTMENT_STATUSES,
      default: 'PENDING',
      index: true,
    },
    consultationFee: {
      type: Number,
      required: [true, 'consultationFee is required'],
      min: [0, 'consultationFee cannot be negative'],
    },
    platformFee: {
      type: Number,
      default: 0,
      min: [0, 'platformFee cannot be negative'],
    },
    totalPayable: {
      type: Number,
      required: [true, 'totalPayable is required'],
      min: [0, 'totalPayable cannot be negative'],
    },
    paymentStatus: {
      type: String,
      enum: APPOINTMENT_PAYMENT_STATUSES,
      default: 'UNPAID',
      index: true,
    },
    attended: {
      type: Boolean,
      default: false,
    },
    // Unpaid pending bookings are auto-released once this moment passes.
    expiresAt: {
      type: Date,
      default: null,
    },
    // Prescription object (null until issued). Mirrored on the summary fields
    // below for easy querying without dot-notation.
    prescription: {
      type: prescriptionSchema,
      default: null,
    },
    diagnosis: {
      type: String,
      default: '',
      trim: true,
      maxlength: [1000, 'Diagnosis cannot exceed 1000 characters'],
    },
    medicines: {
      type: [medicineSchema],
      default: [],
    },
    fileUrl: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'File URL cannot exceed 500 characters'],
    },
    issuedAt: {
      type: Date,
      default: null,
    },
    // Patient review object (null until submitted). Mirrored on rating/comment.
    review: {
      type: reviewSchema,
      default: null,
    },
    rating: {
      type: Number,
      default: null,
      min: [1, 'Rating must be between 1 and 5'],
      max: [5, 'Rating must be between 1 and 5'],
    },
    comment: {
      type: String,
      default: '',
      trim: true,
      maxlength: [1000, 'Review comment cannot exceed 1000 characters'],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

appointmentSchema.index({ patientId: 1, createdAt: -1 });
appointmentSchema.index({ doctorId: 1, date: 1, startTime: 1 });
appointmentSchema.index({ slotId: 1, status: 1 });
appointmentSchema.index({ status: 1, paymentStatus: 1, expiresAt: 1 });
appointmentSchema.index({ departmentId: 1, date: 1 });

export type Appointment = InferSchemaType<typeof appointmentSchema>;
export type AppointmentDocument = HydratedDocumentFromSchema<
  typeof appointmentSchema
>;

export const AppointmentModel = model('Appointment', appointmentSchema);
