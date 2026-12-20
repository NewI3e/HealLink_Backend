import {
  Schema,
  model,
  type HydratedDocument,
  type InferSchemaType,
} from 'mongoose';

export const PAYMENT_GATEWAYS = ['SSLCOMMERZ', 'STRIPE'] as const;
export const PAYMENT_STATUSES = [
  'UNPAID',
  'PAID',
  'FAILED',
  'CANCELLED',
] as const;
export const PAYMENT_METHODS = ['bKash', 'Card', 'Nagad'] as const;

const paymentSchema = new Schema(
  {
    appointmentId: {
      type: Schema.Types.ObjectId,
      required: true,
      unique: true,
    },
    patientId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    doctorId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    transactionId: {
      type: String,
      required: true,
      unique: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    platformFee: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    doctorEarning: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    currency: {
      type: String,
      default: 'BDT',
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      default: 'Card',
    },
    gateway: {
      type: String,
      enum: PAYMENT_GATEWAYS,
      required: true,
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'UNPAID',
    },
    gatewayResponse: {
      type: Schema.Types.Mixed,
      default: {},
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

export type Payment = InferSchemaType<typeof paymentSchema>;
export type PaymentDocument = HydratedDocument<Payment>;

export const PaymentModel = model('Payment', paymentSchema);
