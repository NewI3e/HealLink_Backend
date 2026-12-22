import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { PaymentController } from './payment.controller.js';

const router = Router();

// ---------------------------------------------------------------------------
// 1. START PAYMENT
// POST /api/v1/payments/initiate
// Body: { appointmentId, gateway?, paymentMethod? }
// Requires the signed-in patient (USER). Patient, doctor, and amount are
// derived from the stored appointment.
// Creates a Payment record (status UNPAID) and opens a session with
// SSLCommerz (sandbox/live) or Stripe Checkout.
// Returns: { payment, gatewayPageURL } -> redirect the user to gatewayPageURL.
// ---------------------------------------------------------------------------
router.post('/initiate', requireAuth('USER'), PaymentController.initiatePayment);

// ---------------------------------------------------------------------------
// 2. GATEWAY CALLBACK: SUCCESS
// GET/POST /api/v1/payments/success
// SSLCommerz redirects here after a successful payment (POST).
// Stripe redirects here with ?session_id=...&transactionId=... (GET).
// Verifies the payment with the gateway, marks the record PAID + paidAt,
// then redirects the browser to: CLIENT_URL/payment/success
// ---------------------------------------------------------------------------
router.post('/success', PaymentController.handleSuccess);
router.get('/success', PaymentController.handleSuccess);

// ---------------------------------------------------------------------------
// 3. GATEWAY CALLBACK: FAILURE
// GET/POST /api/v1/payments/fail
// SSLCommerz redirects here when a payment attempt fails.
// Marks the record FAILED (unless already PAID), saves gateway response,
// then redirects to: CLIENT_URL/payment/fail
// ---------------------------------------------------------------------------
router.post('/fail', PaymentController.handleFail);
router.get('/fail', PaymentController.handleFail);

// ---------------------------------------------------------------------------
// 4. GATEWAY CALLBACK: CANCEL
// GET/POST /api/v1/payments/cancel
// SSLCommerz redirects here when the user cancels on the gateway page.
// Stripe redirects here with ?transactionId=... when checkout is cancelled.
// Marks the record CANCELLED (unless already PAID), then redirects to:
// CLIENT_URL/payment/cancel
// ---------------------------------------------------------------------------
router.post('/cancel', PaymentController.handleCancel);
router.get('/cancel', PaymentController.handleCancel);

// ---------------------------------------------------------------------------
// 5. SSLCommerz IPN (Instant Payment Notification)
// POST /api/v1/payments/ipn
// Server-to-server notification from SSLCommerz. Validates val_id and marks
// the payment PAID even if the user closes the browser before redirect.
// Responds with JSON: { success, status, transactionId }.
// ---------------------------------------------------------------------------
router.post('/ipn', PaymentController.handleIpn);

// ---------------------------------------------------------------------------
// 6. GET ALL PAYMENTS
// GET /api/v1/payments
// Optional query filters: ?status=PAID&gateway=SSLCOMMERZ
// Returns all payment records sorted by newest first.
// ---------------------------------------------------------------------------
router.get('/', PaymentController.getAllPayments);

// ---------------------------------------------------------------------------
// 7. CHECK PAYMENT STATUS
// GET /api/v1/payments/:transactionId
// Returns the stored payment record for the given transactionId.
// Used by the client success/fail/cancel pages to show final status.
// ---------------------------------------------------------------------------
router.get('/:transactionId', PaymentController.getPaymentByTransactionId);

export const PaymentRoutes = router;
