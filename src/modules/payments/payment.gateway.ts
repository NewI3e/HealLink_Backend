import AppError from '../../errors/AppError.js';
import env from '../../config/env.js';

const SSLCOMMERZ_SANDBOX_BASE = 'https://sandbox.sslcommerz.com';
const SSLCOMMERZ_LIVE_BASE = 'https://securepay.sslcommerz.com';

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

export const PaymentGateway = {
  createSslczSession,
  validateSslczPayment,
};
