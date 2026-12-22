import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import { PaymentService } from './payment.service.js';
const redirectToClientFailure = (res, message) => {
    const url = new URL('/payment/fail', `${env.CLIENT_URL.replace(/\/$/, '')}/`);
    url.searchParams.set('message', message);
    res.redirect(302, url.toString());
};
const getPayload = (req) => ({
    ...req.query,
    ...(req.body || {}),
});
const initiatePayment = async (req, res, next) => {
    try {
        if (!req.authUser) {
            throw new AppError(401, 'Authentication token is required');
        }
        const result = await PaymentService.createPayment(req.body, req.authUser);
        res.status(201).json({
            success: true,
            data: {
                payment: result.payment,
                gatewayPageURL: result.gatewayPageURL,
            },
        });
    }
    catch (error) {
        next(error);
    }
};
const handleSuccess = async (req, res, next) => {
    try {
        const payload = getPayload(req);
        const sessionId = String(req.query.session_id || req.body?.session_id || '');
        const result = sessionId
            ? await PaymentService.handleStripeSuccess(sessionId, payload.transactionId ? String(payload.transactionId) : undefined)
            : await PaymentService.handleSslczSuccess(payload);
        res.redirect(302, result.redirectUrl);
    }
    catch (error) {
        if (error instanceof Error) {
            redirectToClientFailure(res, error.message);
            return;
        }
        next(error);
    }
};
const handleFail = async (req, res, next) => {
    try {
        const result = await PaymentService.handleSslczFail(getPayload(req));
        res.redirect(302, result.redirectUrl);
    }
    catch (error) {
        if (error instanceof Error) {
            redirectToClientFailure(res, error.message);
            return;
        }
        next(error);
    }
};
const handleCancel = async (req, res, next) => {
    try {
        const result = await PaymentService.handleCancel(getPayload(req));
        res.redirect(302, result.redirectUrl);
    }
    catch (error) {
        if (error instanceof Error) {
            redirectToClientFailure(res, error.message);
            return;
        }
        next(error);
    }
};
const handleIpn = async (req, res, next) => {
    try {
        const payment = await PaymentService.handleSslczIpn(getPayload(req));
        res.status(200).json({
            success: true,
            status: payment.status,
            transactionId: payment.transactionId,
        });
    }
    catch (error) {
        next(error);
    }
};
const getAllPayments = async (req, res, next) => {
    try {
        const data = await PaymentService.getAllPayments({
            status: req.query.status ? String(req.query.status) : undefined,
            gateway: req.query.gateway ? String(req.query.gateway) : undefined,
        });
        res.status(200).json({
            success: true,
            count: data.length,
            data,
        });
    }
    catch (error) {
        next(error);
    }
};
const getPaymentByTransactionId = async (req, res, next) => {
    try {
        const transactionId = String(req.params.transactionId);
        res.status(200).json({
            success: true,
            data: await PaymentService.getPaymentByTransactionId(transactionId),
        });
    }
    catch (error) {
        next(error);
    }
};
export const PaymentController = {
    initiatePayment,
    handleSuccess,
    handleFail,
    handleCancel,
    handleIpn,
    getAllPayments,
    getPaymentByTransactionId,
};
