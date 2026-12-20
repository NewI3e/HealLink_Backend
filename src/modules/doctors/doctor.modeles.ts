import {
  Schema,
  model,
  type HydratedDocument,
  type InferSchemaType,
} from 'mongoose';

export const DOCTOR_VERIFICATION_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
] as const;

export type DoctorVerificationStatus =
  (typeof DOCTOR_VERIFICATION_STATUSES)[number];

const clinicSchema = new Schema(
  {
    name: {
      type: String,
      default: '',
      trim: true,
      maxlength: [120, 'Clinic name cannot exceed 120 characters'],
    },
    city: {
      type: String,
      default: '',
      trim: true,
      maxlength: [80, 'City cannot exceed 80 characters'],
    },
    address: {
      type: String,
      default: '',
      trim: true,
      maxlength: [200, 'Address cannot exceed 200 characters'],
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: [20, 'Clinic phone cannot exceed 20 characters'],
    },
  },
  { _id: false },
);

const doctorSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'userId is required'],
      unique: true,
      index: true,
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'departmentId is required'],
    },
    // Copy of the department name so doctors can be searched by specialty.
    departmentName: {
      type: String,
      default: '',
      trim: true,
    },
    // BMDC registration number printed on invoices (e.g. BMDC-12345 or BMDC-A-34102).
    registrationNo: {
      type: String,
      default: '',
      trim: true,
      uppercase: true,
    },
    // Primary specialty label shown on the clinic profile.
    specialty: {
      type: String,
      default: '',
      trim: true,
      maxlength: [120, 'Specialty cannot exceed 120 characters'],
    },
    // Sub-specialties / conditions treated (tag chips).
    subSpecialties: {
      type: [String],
      default: [],
    },
    // Degrees, e.g. "MBBS, FCPS".
    qualifications: {
      type: String,
      default: '',
      trim: true,
      maxlength: [300, 'Qualifications cannot exceed 300 characters'],
    },
    clinic: {
      type: clinicSchema,
      default: () => ({}),
    },
    baseFee: {
      type: Number,
      default: 0,
      min: [0, 'Base fee cannot be negative'],
    },
    experienceYears: {
      type: Number,
      default: 0,
      min: [0, 'Experience cannot be negative'],
    },
    about: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'About cannot exceed 2000 characters'],
    },
    // Uploaded license certificate (PDF) URL.
    licenseDocUrl: {
      type: String,
      default: '',
      trim: true,
    },
    verificationStatus: {
      type: String,
      enum: DOCTOR_VERIFICATION_STATUSES,
      default: 'PENDING',
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isSuspended: {
      type: Boolean,
      default: false,
    },
    ratingAvg: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    ratingCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

doctorSchema.index({ departmentId: 1, isVerified: -1, baseFee: 1 });
doctorSchema.index({ 'clinic.city': 1 });
doctorSchema.index({ verificationStatus: 1, isSuspended: 1 });

export type Doctor = InferSchemaType<typeof doctorSchema>;
export type DoctorDocument = HydratedDocument<Doctor>;

export const DoctorModel = model('Doctor', doctorSchema);
