import AppError from '../../errors/AppError.js';
import env from '../../config/env.js';

const SSLCOMMERZ_SANDBOX_BASE = 'https://sandbox.sslcommerz.com';
const SSLCOMMERZ_LIVE_BASE = 'https://securepay.sslcommerz.com';
const STRIPE_API_BASE = 'https://api.stripe.com/v1';

const getSslczBaseUrl = (): string =>
  env.SSLCOMMERZ_IS_LIVE ? SSLCOMMERZ_LIVE_BASE : SSLCOMMERZ_SANDBOX_BASE;

const getSslczCredentials = (): { storeId: string; storePassword: string } => {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
    throw new AppError(
      503,
      'SSLCommerz is not configured. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD in .env',
    );
  }
  return {
    storeId: env.SSLCOMMERZ_STORE_ID,
    storePassword: env.SSLCOMMERZ_STORE_PASSWORD,
  };
};

interface SslczSessionParams {
  appointmentId: string;
  paymentId: string;
  transactionId: string;
  amount: number;
  currency: string;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  productName: string;
}

const createSslczSession = async (
  params: SslczSessionParams,
): Promise<{ gatewayPageUrl: string; raw: Record<string, unknown> }> => {
  const { storeId, storePassword } = getSslczCredentials();

  const body = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePassword,
    total_amount: params.amount.toFixed(2),
    currency: params.currency,
    tran_id: params.transactionId,
    success_url: params.successUrl,
    fail_url: params.failUrl,
    cancel_url: params.cancelUrl,
    ipn_url: params.ipnUrl,
    cus_name: params.customerName,
    cus_email: params.customerEmail,
    cus_phone: params.customerPhone,
    cus_add1: params.customerAddress,
    cus_city: 'Dhaka',
    cus_postcode: '1000',
    cus_country: 'Bangladesh',
    shipping_method: 'NO',
    product_name: params.productName,
    product_category: 'Healthcare',
    product_profile: 'general',
    num_of_item: '1',
    value_a: params.appointmentId,
    value_b: params.paymentId,
  });

  const response = await fetch(
    `${getSslczBaseUrl()}/gwprocess/v4/api.php`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    },
  );

  const data = (await response.json()) as Record<string, unknown>;

  if (!response.ok || data.status !== 'SUCCESS' || !data.GatewayPageURL) {
    const reason =
      (data.failedreason as string | undefined) ||
      `SSLCommerz session creation failed (status ${response.status})`;
    throw new AppError(502, reason);
  }

  return {
    gatewayPageUrl: String(data.GatewayPageURL),
    raw: data,
  };
};

const validateSslczPayment = async (
  valId: string,
): Promise<Record<string, unknown>> => {
  const { storeId, storePassword } = getSslczCredentials();

  const url = new URL(
    `${getSslczBaseUrl()}/validator/api/validationserverAPI.php`,
  );
  url.searchParams.set('val_id', valId);
  url.searchParams.set('store_id', storeId);
  url.searchParams.set('store_passwd', storePassword);
  url.searchParams.set('format', 'json');

  const response = await fetch(url);
  const data = (await response.json()) as Record<string, unknown>;

  if (!response.ok) {
    throw new AppError(
      502,
      `SSLCommerz validation failed (status ${response.status})`,
    );
  }

  return data;
};

const getStripeSecretKey = (): string => {
  if (!env.STRIPE_SECRET_KEY) {
    throw new AppError(
      503,
      'Stripe is not configured. Set STRIPE_SECRET_KEY in .env',
    );
  }
  return env.STRIPE_SECRET_KEY;
};

const stripeRequest = async (
  path: string,
  init: RequestInit = {},
): Promise<Record<string, unknown>> => {
  const secretKey = getStripeSecretKey();
  const response = await fetch(`${STRIPE_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
      ...(init.headers || {}),
    },
  });

  const data = (await response.json()) as Record<string, unknown>;

  if (!response.ok) {
    const error = data.error as { message?: string } | undefined;
    throw new AppError(
      502,
      error?.message ||
        `Stripe request failed (status ${response.status})`,
    );
  }

  return data;
};

interface StripeSessionParams {
  paymentId: string;
  appointmentId: string;
  transactionId: string;
  amount: number;
  currency: string;
  customerEmail: string;
  productName: string;
  successUrl: string;
  cancelUrl: string;
}

const createStripeCheckoutSession = async (
  params: StripeSessionParams,
): Promise<{ checkoutUrl: string; sessionId: string; raw: Record<string, unknown> }> => {
  const body = new URLSearchParams({
    mode: 'payment',
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    client_reference_id: params.transactionId,
    customer_email: params.customerEmail,
    'line_items[0][price_data][currency]': params.currency.toLowerCase(),
    'line_items[0][price_data][product_data][name]': params.productName,
    'line_items[0][price_data][unit_amount]': String(
      Math.round(params.amount * 100),
    ),
    'line_items[0][quantity]': '1',
    'payment_method_types[0]': 'card',
    'metadata[paymentId]': params.paymentId,
    'metadata[appointmentId]': params.appointmentId,
    'metadata[transactionId]': params.transactionId,
  });

  const data = await stripeRequest('/checkout/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!data.url || !data.id) {
    throw new AppError(502, 'Stripe did not return a checkout URL');
  }

  return {
    checkoutUrl: String(data.url),
    sessionId: String(data.id),
    raw: data,
  };
};

const retrieveStripeSession = async (
  sessionId: string,
): Promise<Record<string, unknown>> => {
  return stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}`);
};

export const PaymentGateway = {
  createSslczSession,
  validateSslczPayment,
  createStripeCheckoutSession,
  retrieveStripeSession,
};
