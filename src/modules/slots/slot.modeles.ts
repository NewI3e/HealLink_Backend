import {
  Schema,
  model,
  type HydratedDocument,
  type InferSchemaType,
} from 'mongoose';

export const SLOT_MODES = ['IN_PERSON', 'ONLINE'] as const;
export type SlotMode = (typeof SLOT_MODES)[number];

export const SLOT_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const SLOT_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const slotSchema = new Schema(
  {
    // Injected strictly from the authenticated JWT's Doctor profile.
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: [true, 'doctorId is required'],
      index: true,
    },
    // Injected from the authenticated user's name.
    doctorName: {
      type: String,
      required: [true, 'doctorName is required'],
      trim: true,
      maxlength: [100, 'doctorName cannot exceed 100 characters'],
    },
    // Injected from the Doctor profile's clinic.name.
    clinicName: {
      type: String,
      default: '',
      trim: true,
      maxlength: [120, 'clinicName cannot exceed 120 characters'],
    },
    // Calendar date in YYYY-MM-DD format (e.g. 2026-12-20).
    date: {
      type: String,
      required: [true, 'date is required'],
      trim: true,
      match: [SLOT_DATE_REGEX, 'date must use YYYY-MM-DD format'],
    },
    // 24-hour time in HH:mm format (e.g. 10:00).
    startTime: {
      type: String,
      required: [true, 'startTime is required'],
      trim: true,
      match: [SLOT_TIME_REGEX, 'startTime must use HH:mm format (e.g. 10:00)'],
    },
    // 24-hour time in HH:mm format (e.g. 10:30).
    endTime: {
      type: String,
      required: [true, 'endTime is required'],
      trim: true,
      match: [SLOT_TIME_REGEX, 'endTime must use HH:mm format (e.g. 10:30)'],
    },
    fee: {
      type: Number,
      required: [true, 'fee is required'],
      min: [0, 'fee cannot be negative'],
    },
    mode: {
      type: String,
      enum: SLOT_MODES,
      required: [true, 'mode is required'],
    },
    isBooked: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

// Prevent exact duplicate slots for the same doctor, date, and window.
slotSchema.index(
  { doctorId: 1, date: 1, startTime: 1, endTime: 1 },
  { unique: true },
);
slotSchema.index({ doctorId: 1, date: 1, isBooked: 1 });
slotSchema.index({ date: 1, mode: 1, isBooked: 1 });

export type Slot = InferSchemaType<typeof slotSchema>;
export type SlotDocument = HydratedDocument<Slot>;

export const SlotModel = model('Slot', slotSchema);
