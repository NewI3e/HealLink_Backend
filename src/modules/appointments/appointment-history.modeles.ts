import {
  Schema,
  model,
  type HydratedDocumentFromSchema,
  type InferSchemaType,
} from 'mongoose';
import {
  APPOINTMENT_CHANGED_BY_ROLES,
  APPOINTMENT_STATUSES,
} from './appointment.modeles.js';

const appointmentHistorySchema = new Schema(
  {
    appointmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
      required: [true, 'appointmentId is required'],
      index: true,
    },
    status: {
      type: String,
      enum: APPOINTMENT_STATUSES,
      required: [true, 'status is required'],
    },
    note: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'History note cannot exceed 500 characters'],
    },
    // Null for SYSTEM events (payment webhooks, expiry sweeps).
    changedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    changedByRole: {
      type: String,
      enum: APPOINTMENT_CHANGED_BY_ROLES,
      required: true,
      default: 'SYSTEM',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'appointment_histories',
  },
);

appointmentHistorySchema.index({ appointmentId: 1, createdAt: 1 });

export type AppointmentHistory = InferSchemaType<
  typeof appointmentHistorySchema
>;
export type AppointmentHistoryDocument = HydratedDocumentFromSchema<
  typeof appointmentHistorySchema
>;

export const AppointmentHistoryModel = model(
  'AppointmentHistory',
  appointmentHistorySchema,
);
