import crypto from 'node:crypto';
import { Types, isValidObjectId } from 'mongoose';
import AppError from '../../errors/AppError.js';
import env from '../../config/env.js';
import type { AuthenticatedUser } from '../../middleware/auth.js';
import {
  PAYMENT_GATEWAYS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PaymentModel,
  type PaymentDocument,
} from './payment.modeles.js';
import { AppointmentService } from '../appointments/appointment.service.js';
import { PaymentGateway } from './payment.gateway.js';

// Keep the linked appointment's payment status (and auto-confirmation on
// successful payment) in sync. Never let a sync failure break payment flows.
const syncAppointmentPayment = async (
  payment: PaymentDocument,
): Promise<void> => {
  try {
    if (payment.status === 'PAID') {
      await AppointmentService.applyPaymentResult(payment.appointmentId, 'PAID');
    } else if (payment.status === 'FAILED') {
      await AppointmentService.applyPaymentResult(
        payment.appointmentId,
        'FAILED',
      );
    }
  } catch (error) {
    console.error('Failed to sync appointment payment status:', error);
  }
};

type Gateway = (typeof PAYMENT_GATEWAYS)[number];
type PaymentMethod = (typeof PAYMENT_METHODS)[number];

interface InitiatePaymentInput {
  appointmentId: string;
  gateway?: Gateway;
  paymentMethod?: PaymentMethod;
  currency?: string;
}

interface PaymentExecutionResult {
  payment: PaymentDocument;
  redirectUrl: string;
}

const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const generateTransactionId = (): string =>
  `TXN-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const getCallbackBaseUrl = (): string =>
  `${env.SERVER_URL.replace(/\/$/, '')}/api/v1/payments`;

const buildClientRedirect = (
  result: 'success' | 'fail' | 'cancel',
  payment: PaymentDocument,
  message?: string,
): string => {
  const url = new URL(
    `/payment/${result}`,
    `${env.CLIENT_URL.replace(/\/$/, '')}/`,
  );
  url.searchParams.set('transactionId', String(payment.transactionId));
  url.searchParams.set('appointmentId', String(payment.appointmentId));
  url.searchParams.set('status', String(payment.status));
  if (message) {
    url.searchParams.set('message', message);
  }
  return url.toString();
};

const assertObjectId = (value: unknown, field: string): Types.ObjectId => {
  if (!value || !isValidObjectId(String(value))) {
    throw new AppError(400, `${field} must be a valid ObjectId`);
  }
  return new Types.ObjectId(String(value));
};

const createPayment = async (
  input: InitiatePaymentInput,
  authUser: AuthenticatedUser,
) => {
  if (
    !input ||
    typeof input !== 'object' ||
    typeof input.appointmentId !== 'string' ||
    !input.appointmentId.trim()
  ) {
    throw new AppError(400, 'appointmentId is required');
  }

  const gateway: Gateway = (input.gateway
    ? String(input.gateway).trim().toUpperCase()
    : 'SSLCOMMERZ') as Gateway;
  if (!PAYMENT_GATEWAYS.includes(gateway)) {
    throw new AppError(400, 'gateway must be SSLCOMMERZ or STRIPE');
  }

  const rawMethod = input.paymentMethod
    ? String(input.paymentMethod).trim()
    : 'Card';
  const paymentMethod = PAYMENT_METHODS.find(
    (method) => method.toLowerCase() === rawMethod.toLowerCase(),
  );
  if (!paymentMethod) {
    throw new AppError(400, 'paymentMethod must be bKash, Card or Nagad');
  }
  if (gateway === 'STRIPE' && paymentMethod !== 'Card') {
    throw new AppError(400, 'Stripe supports Card payments only');
  }

  // Patient, doctor, and payable amount are always derived from the stored
  // appointment — never trusted from the request body.
  const appointmentId = assertObjectId(input.appointmentId, 'appointmentId');
  const appointment = await AppointmentService.getAppointmentById(
    authUser,
    appointmentId.toString(),
  );

  if (appointment.patientId.toString() !== authUser.id) {
    throw new AppError(403, 'You can only pay for your own appointments');
  }

  if (appointment.paymentStatus === 'PAID') {
    throw new AppError(409, 'This appointment has already been paid');
  }

  if (
    appointment.paymentStatus === 'REFUNDED' ||
    appointment.status === 'CANCELLED' ||
    appointment.status === 'COMPLETED'
  ) {
    throw new AppError(400, 'This appointment can no longer be paid');
  }

  const amount = roundMoney(Number(appointment.totalPayable));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError(400, 'Appointment payable amount is invalid');
  }

  const patientId = appointment.patientId;
  const doctorId = appointment.doctorId;
  const platformFee = roundMoney(
    Math.min(Math.max(Number(appointment.platformFee) || 0, 0), amount),
  );
  const doctorEarning = roundMoney(amount - platformFee);

  const currency = (input.currency || 'BDT').toUpperCase();
  const customerName = String(
    appointment.patient?.name || authUser.name || '',
  ).trim() || 'Patient';
  const customerEmail =
    String(appointment.patient?.email || authUser.email || '').trim() ||
    'patient@example.com';
  const customerPhone =
    String(appointment.patient?.phone || '').trim() || '01700000000';
  const customerAddress =
    String(appointment.patient?.address || '').trim() || 'N/A';

  const existing = await PaymentModel.findOne({ appointmentId });
  if (existing && existing.status === 'PAID') {
    throw new AppError(
      409,
      'Payment for this appointment has already been completed',
    );
  }

  const transactionId = generateTransactionId();

  let payment: PaymentDocument;
  if (existing) {
    existing.patientId = patientId;
    existing.doctorId = doctorId;
    existing.transactionId = transactionId;
    existing.amount = amount;
    existing.platformFee = platformFee;
    existing.doctorEarning = doctorEarning;
    existing.currency = currency;
    existing.paymentMethod = paymentMethod;
    existing.gateway = gateway;
    existing.status = 'UNPAID';
    existing.gatewayResponse = {};
    existing.paidAt = null;
    payment = await existing.save();
  } else {
    payment = await PaymentModel.create({
      appointmentId,
      patientId,
      doctorId,
      transactionId,
      amount,
      platformFee,
      doctorEarning,
      currency,
      paymentMethod,
      gateway,
      status: 'UNPAID',
      gatewayResponse: {},
      paidAt: null,
    });
  }

  const callbackBase = getCallbackBaseUrl();

  try {
    if (gateway === 'SSLCOMMERZ') {
      const session = await PaymentGateway.createSslczSession({
        appointmentId: String(appointmentId),
        paymentId: String(payment._id),
        transactionId,
        amount,
        currency,
        successUrl: `${callbackBase}/success`,
        failUrl: `${callbackBase}/fail`,
        cancelUrl: `${callbackBase}/cancel`,
        ipnUrl: `${callbackBase}/ipn`,
        customerName,
        customerEmail,
        customerPhone,
        customerAddress,
        productName: `Doctor Appointment ${appointmentId}`,
      });

      payment.gatewayResponse = { session };
      await payment.save();

      return { payment, gatewayPageURL: session.gatewayPageUrl };
    }

    const session = await PaymentGateway.createStripeCheckoutSession({
      paymentId: String(payment._id),
      appointmentId: String(appointmentId),
      transactionId,
      amount,
      currency,
      customerEmail,
      productName: `Doctor Appointment ${appointmentId}`,
      successUrl: `${callbackBase}/success?session_id={CHECKOUT_SESSION_ID}&transactionId=${transactionId}`,
      cancelUrl: `${callbackBase}/cancel?transactionId=${transactionId}`,
    });

    payment.gatewayResponse = { session };
    await payment.save();

    return { payment, gatewayPageURL: session.checkoutUrl };
  } catch (error) {
    if (!(error instanceof AppError) || error.statusCode >= 500) {
      payment.status = 'FAILED';
      payment.gatewayResponse = {
        error: error instanceof Error ? error.message : 'Gateway error',
      };
      await payment.save();
      await syncAppointmentPayment(payment);
    }
    throw error;
  }
};

const findPaymentByTransactionId = async (
  transactionId: string,
): Promise<PaymentDocument> => {
  if (!transactionId) {
    throw new AppError(400, 'transactionId is required');
  }
  const payment = await PaymentModel.findOne({ transactionId });
  if (!payment) {
    throw new AppError(404, 'Payment not found');
  }
  return payment;
};

const markSslczPaidIfValid = async (
  payment: PaymentDocument,
  callback: Record<string, unknown>,
  valId: string,
): Promise<PaymentDocument> => {
  if (payment.status === 'PAID') {
    return payment;
  }

  const validation = await PaymentGateway.validateSslczPayment(valId);
  const status = String(validation.status || '').toUpperCase();
  const validatedTranId = String(validation.tran_id || '');
  const validatedAmount = Number(validation.amount);
  const validatedCurrency = String(validation.currency || '').toUpperCase();

  const isValid =
    (status === 'VALID' || status === 'VALIDATED') &&
    validatedTranId === payment.transactionId &&
    Math.abs(validatedAmount - payment.amount) < 0.01 &&
    validatedCurrency === payment.currency.toUpperCase();

  payment.gatewayResponse = { callback, validation };

  if (!isValid) {
    payment.status = 'FAILED';
    const failed = await payment.save();
    await syncAppointmentPayment(failed);
    return failed;
  }

  payment.status = 'PAID';
  payment.paidAt = new Date();
  const paid = await payment.save();
  await syncAppointmentPayment(paid);
  return paid;
};

const handleSslczSuccess = async (
  payload: Record<string, unknown>,
): Promise<PaymentExecutionResult> => {
  const transactionId = String(
    payload.tran_id || payload.transactionId || '',
  );
  const payment = await findPaymentByTransactionId(transactionId);

  if (payment.status === 'PAID') {
    return {
      payment,
      redirectUrl: buildClientRedirect('success', payment),
    };
  }

  const valId = String(payload.val_id || '');
  if (!valId) {
    payment.status = 'FAILED';
    payment.gatewayResponse = { callback: payload, error: 'Missing val_id' };
    await payment.save();
    await syncAppointmentPayment(payment);
    return {
      payment,
      redirectUrl: buildClientRedirect(
        'fail',
        payment,
        'Missing payment validation id',
      ),
    };
  }

  const updated = await markSslczPaidIfValid(payment, payload, valId);

  if (updated.status === 'PAID') {
    return {
      payment: updated,
      redirectUrl: buildClientRedirect('success', updated),
    };
  }

  return {
    payment: updated,
    redirectUrl: buildClientRedirect(
      'fail',
      updated,
      'Payment validation failed',
    ),
  };
};

const handleSslczIpn = async (
  payload: Record<string, unknown>,
): Promise<PaymentDocument> => {
  const transactionId = String(
    payload.tran_id || payload.transactionId || '',
  );
  const payment = await findPaymentByTransactionId(transactionId);

  if (payment.status === 'PAID') {
    return payment;
  }

  const valId = String(payload.val_id || '');
  if (!valId) {
    throw new AppError(400, 'val_id is required');
  }

  return markSslczPaidIfValid(payment, payload, valId);
};

const handleSslczFail = async (
  payload: Record<string, unknown>,
): Promise<PaymentExecutionResult> => {
  const transactionId = String(
    payload.tran_id || payload.transactionId || '',
  );
  const payment = await findPaymentByTransactionId(transactionId);

  if (payment.status === 'PAID') {
    return {
      payment,
      redirectUrl: buildClientRedirect('success', payment),
    };
  }

  payment.status = 'FAILED';
  payment.gatewayResponse = { callback: payload };
  await payment.save();
  await syncAppointmentPayment(payment);

  const reason = String(
    payload.failedreason || payload.error || 'Payment failed',
  );
  return {
    payment,
    redirectUrl: buildClientRedirect('fail', payment, reason),
  };
};

const handleSslczCancel = async (
  payload: Record<string, unknown>,
): Promise<PaymentExecutionResult> => {
  const transactionId = String(
    payload.tran_id || payload.transactionId || '',
  );
  const payment = await findPaymentByTransactionId(transactionId);

  if (payment.status === 'PAID') {
    return {
      payment,
      redirectUrl: buildClientRedirect('success', payment),
    };
  }

  payment.status = 'CANCELLED';
  payment.gatewayResponse = { callback: payload };
  await payment.save();

  return {
    payment,
    redirectUrl: buildClientRedirect('cancel', payment, 'Payment cancelled'),
  };
};

const handleStripeSuccess = async (
  sessionId: string,
  transactionId?: string,
): Promise<PaymentExecutionResult> => {
  if (!sessionId) {
    throw new AppError(400, 'session_id is required');
  }

  const payment = transactionId
    ? await findPaymentByTransactionId(transactionId)
    : await PaymentModel.findOne({
        'gatewayResponse.session.sessionId': sessionId,
      });

  if (!payment) {
    throw new AppError(404, 'Payment not found');
  }

  if (payment.status === 'PAID') {
    return {
      payment,
      redirectUrl: buildClientRedirect('success', payment),
    };
  }

  const session = await PaymentGateway.retrieveStripeSession(sessionId);
  const metadata = (session.metadata || {}) as Record<string, string>;
  const sessionTxnId = metadata.transactionId || String(session.client_reference_id || '');
  const amountTotal = Number(session.amount_total);
  const sessionCurrency = String(session.currency || '').toUpperCase();

  const isValid =
    session.payment_status === 'paid' &&
    sessionTxnId === payment.transactionId &&
    amountTotal === Math.round(payment.amount * 100) &&
    sessionCurrency === payment.currency.toUpperCase();

  payment.gatewayResponse = { session };

  if (!isValid) {
    payment.status = 'FAILED';
    await payment.save();
    await syncAppointmentPayment(payment);
    return {
      payment,
      redirectUrl: buildClientRedirect(
        'fail',
        payment,
        'Stripe payment was not completed',
      ),
    };
  }

  payment.status = 'PAID';
  payment.paidAt = new Date();
  await payment.save();
  await syncAppointmentPayment(payment);

  return {
    payment,
    redirectUrl: buildClientRedirect('success', payment),
  };
};

const handleStripeCancel = async (
  transactionId: string,
): Promise<PaymentExecutionResult> => {
  const payment = await findPaymentByTransactionId(transactionId);

  if (payment.status === 'PAID') {
    return {
      payment,
      redirectUrl: buildClientRedirect('success', payment),
    };
  }

  payment.status = 'CANCELLED';
  payment.gatewayResponse = {
    ...(typeof payment.gatewayResponse === 'object' &&
    payment.gatewayResponse !== null
      ? (payment.gatewayResponse as Record<string, unknown>)
      : {}),
    cancelledAt: new Date().toISOString(),
  };
  await payment.save();

  return {
    payment,
    redirectUrl: buildClientRedirect('cancel', payment, 'Payment cancelled'),
  };
};

const handleCancel = async (
  payload: Record<string, unknown>,
): Promise<PaymentExecutionResult> => {
  const transactionId = String(
    payload.tran_id || payload.transactionId || '',
  );
  const payment = await findPaymentByTransactionId(transactionId);

  if (payment.gateway === 'STRIPE') {
    return handleStripeCancel(transactionId);
  }
  return handleSslczCancel(payload);
};

const getAllPayments = async (filters: {
  status?: string;
  gateway?: string;
}): Promise<PaymentDocument[]> => {
  const query: Record<string, string> = {};

  if (filters.status) {
    const status = filters.status.toUpperCase();
    if (!PAYMENT_STATUSES.includes(status as (typeof PAYMENT_STATUSES)[number])) {
      throw new AppError(400, 'Invalid payment status filter');
    }
    query.status = status;
  }

  if (filters.gateway) {
    const gateway = filters.gateway.toUpperCase();
    if (!PAYMENT_GATEWAYS.includes(gateway as Gateway)) {
      throw new AppError(400, 'Invalid gateway filter');
    }
    query.gateway = gateway;
  }

  return PaymentModel.find(query).sort({ createdAt: -1 });
};

const getPaymentByTransactionId = async (
  transactionId: string,
): Promise<PaymentDocument> => {
  return findPaymentByTransactionId(transactionId);
};

export const PaymentService = {
  createPayment,
  handleSslczSuccess,
  handleSslczFail,
  handleSslczCancel,
  handleSslczIpn,
  handleStripeSuccess,
  handleStripeCancel,
  handleCancel,
  getAllPayments,
  getPaymentByTransactionId,
};
