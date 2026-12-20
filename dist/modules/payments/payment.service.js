import crypto from 'node:crypto';
import { Types, isValidObjectId } from 'mongoose';
import AppError from '../../errors/AppError.js';
import env from '../../config/env.js';
import { PAYMENT_GATEWAYS, PAYMENT_METHODS, PAYMENT_STATUSES, PaymentModel, } from './payment.modeles.js';
import { PaymentGateway } from './payment.gateway.js';
const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const generateTransactionId = () => `TXN-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
const getCallbackBaseUrl = () => `${env.SERVER_URL.replace(/\/$/, '')}/api/v1/payments`;
const buildClientRedirect = (result, payment, message) => {
    const url = new URL(`/payment/${result}`, `${env.CLIENT_URL.replace(/\/$/, '')}/`);
    url.searchParams.set('transactionId', String(payment.transactionId));
    url.searchParams.set('appointmentId', String(payment.appointmentId));
    url.searchParams.set('status', String(payment.status));
    if (message) {
        url.searchParams.set('message', message);
    }
    return url.toString();
};
const assertObjectId = (value, field) => {
    if (!value || !isValidObjectId(String(value))) {
        throw new AppError(400, `${field} must be a valid ObjectId`);
    }
    return new Types.ObjectId(String(value));
};
const createPayment = async (input) => {
    const gateway = input.gateway || 'SSLCOMMERZ';
    if (!PAYMENT_GATEWAYS.includes(gateway)) {
        throw new AppError(400, 'gateway must be SSLCOMMERZ or STRIPE');
    }
    const appointmentId = assertObjectId(input.appointmentId, 'appointmentId');
    const patientId = assertObjectId(input.patientId, 'patientId');
    const doctorId = assertObjectId(input.doctorId, 'doctorId');
    const amount = roundMoney(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new AppError(400, 'amount must be a positive number');
    }
    const feePercent = Math.min(Math.max(env.PLATFORM_FEE_PERCENT, 0), 100);
    const platformFee = roundMoney((amount * feePercent) / 100);
    const doctorEarning = roundMoney(amount - platformFee);
    const paymentMethod = input.paymentMethod || 'Card';
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
        throw new AppError(400, 'paymentMethod must be bKash, Card or Nagad');
    }
    if (gateway === 'STRIPE' && paymentMethod !== 'Card') {
        throw new AppError(400, 'Stripe supports Card payments only');
    }
    const currency = (input.currency || 'BDT').toUpperCase();
    const customer = input.customer || {};
    const customerName = customer.name?.trim() || 'Patient';
    const customerEmail = customer.email?.trim() || 'patient@example.com';
    const customerPhone = customer.phone?.trim() || '01700000000';
    const customerAddress = customer.address?.trim() || 'N/A';
    const existing = await PaymentModel.findOne({ appointmentId });
    if (existing && existing.status === 'PAID') {
        throw new AppError(409, 'Payment for this appointment has already been completed');
    }
    const transactionId = generateTransactionId();
    let payment;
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
    }
    else {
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
    }
    catch (error) {
        if (!(error instanceof AppError) || error.statusCode >= 500) {
            payment.status = 'FAILED';
            payment.gatewayResponse = {
                error: error instanceof Error ? error.message : 'Gateway error',
            };
            await payment.save();
        }
        throw error;
    }
};
const findPaymentByTransactionId = async (transactionId) => {
    if (!transactionId) {
        throw new AppError(400, 'transactionId is required');
    }
    const payment = await PaymentModel.findOne({ transactionId });
    if (!payment) {
        throw new AppError(404, 'Payment not found');
    }
    return payment;
};
const markSslczPaidIfValid = async (payment, callback, valId) => {
    if (payment.status === 'PAID') {
        return payment;
    }
    const validation = await PaymentGateway.validateSslczPayment(valId);
    const status = String(validation.status || '').toUpperCase();
    const validatedTranId = String(validation.tran_id || '');
    const validatedAmount = Number(validation.amount);
    const validatedCurrency = String(validation.currency || '').toUpperCase();
    const isValid = (status === 'VALID' || status === 'VALIDATED') &&
        validatedTranId === payment.transactionId &&
        Math.abs(validatedAmount - payment.amount) < 0.01 &&
        validatedCurrency === payment.currency.toUpperCase();
    payment.gatewayResponse = { callback, validation };
    if (!isValid) {
        payment.status = 'FAILED';
        return payment.save();
    }
    payment.status = 'PAID';
    payment.paidAt = new Date();
    return payment.save();
};
const handleSslczSuccess = async (payload) => {
    const transactionId = String(payload.tran_id || payload.transactionId || '');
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
        return {
            payment,
            redirectUrl: buildClientRedirect('fail', payment, 'Missing payment validation id'),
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
        redirectUrl: buildClientRedirect('fail', updated, 'Payment validation failed'),
    };
};
const handleSslczIpn = async (payload) => {
    const transactionId = String(payload.tran_id || payload.transactionId || '');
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
const handleSslczFail = async (payload) => {
    const transactionId = String(payload.tran_id || payload.transactionId || '');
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
    const reason = String(payload.failedreason || payload.error || 'Payment failed');
    return {
        payment,
        redirectUrl: buildClientRedirect('fail', payment, reason),
    };
};
const handleSslczCancel = async (payload) => {
    const transactionId = String(payload.tran_id || payload.transactionId || '');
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
const handleStripeSuccess = async (sessionId, transactionId) => {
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
    const metadata = (session.metadata || {});
    const sessionTxnId = metadata.transactionId || String(session.client_reference_id || '');
    const amountTotal = Number(session.amount_total);
    const sessionCurrency = String(session.currency || '').toUpperCase();
    const isValid = session.payment_status === 'paid' &&
        sessionTxnId === payment.transactionId &&
        amountTotal === Math.round(payment.amount * 100) &&
        sessionCurrency === payment.currency.toUpperCase();
    payment.gatewayResponse = { session };
    if (!isValid) {
        payment.status = 'FAILED';
        await payment.save();
        return {
            payment,
            redirectUrl: buildClientRedirect('fail', payment, 'Stripe payment was not completed'),
        };
    }
    payment.status = 'PAID';
    payment.paidAt = new Date();
    await payment.save();
    return {
        payment,
        redirectUrl: buildClientRedirect('success', payment),
    };
};
const handleStripeCancel = async (transactionId) => {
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
            ? payment.gatewayResponse
            : {}),
        cancelledAt: new Date().toISOString(),
    };
    await payment.save();
    return {
        payment,
        redirectUrl: buildClientRedirect('cancel', payment, 'Payment cancelled'),
    };
};
const handleCancel = async (payload) => {
    const transactionId = String(payload.tran_id || payload.transactionId || '');
    const payment = await findPaymentByTransactionId(transactionId);
    if (payment.gateway === 'STRIPE') {
        return handleStripeCancel(transactionId);
    }
    return handleSslczCancel(payload);
};
const getAllPayments = async (filters) => {
    const query = {};
    if (filters.status) {
        const status = filters.status.toUpperCase();
        if (!PAYMENT_STATUSES.includes(status)) {
            throw new AppError(400, 'Invalid payment status filter');
        }
        query.status = status;
    }
    if (filters.gateway) {
        const gateway = filters.gateway.toUpperCase();
        if (!PAYMENT_GATEWAYS.includes(gateway)) {
            throw new AppError(400, 'Invalid gateway filter');
        }
        query.gateway = gateway;
    }
    return PaymentModel.find(query).sort({ createdAt: -1 });
};
const getPaymentByTransactionId = async (transactionId) => {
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
