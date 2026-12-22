import dotenv from 'dotenv';

dotenv.config();

interface EnvConfig {
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  DATABASE_URL: string;
  CLIENT_URL: string;
  SERVER_URL: string;
  PLATFORM_FEE_PERCENT: number;
  APPOINTMENT_HOLD_MINUTES: number;
  SSLCOMMERZ_STORE_ID?: string;
  SSLCOMMERZ_STORE_PASSWORD?: string;
  SSLCOMMERZ_IS_LIVE: boolean;
  STRIPE_SECRET_KEY?: string;
  IMGBB_API_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
}
const env: EnvConfig = {
  PORT: Number(process.env.PORT) || 5000,
  DATABASE_URL: process.env.DATABASE_URL as string,
  NODE_ENV:
    (process.env.NODE_ENV as EnvConfig['NODE_ENV']) || 'development',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:3000',
  SERVER_URL: process.env.SERVER_URL || 'http://localhost:5000',
  PLATFORM_FEE_PERCENT: Number(process.env.PLATFORM_FEE_PERCENT) || 10,
  APPOINTMENT_HOLD_MINUTES:
    Number(process.env.APPOINTMENT_HOLD_MINUTES) || 30,
  SSLCOMMERZ_STORE_ID: process.env.SSLCOMMERZ_STORE_ID,
  SSLCOMMERZ_STORE_PASSWORD: process.env.SSLCOMMERZ_STORE_PASSWORD,
  SSLCOMMERZ_IS_LIVE: process.env.SSLCOMMERZ_IS_LIVE === 'true',
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  IMGBB_API_KEY: process.env.IMGBB_API_KEY,
  // The AI key/model are named `Gemini_API_KEY` and `Model_NAME` in .env.
  GEMINI_API_KEY: process.env.Gemini_API_KEY?.trim(),
  GEMINI_MODEL:
    process.env.Model_NAME?.trim() || process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
  JWT_SECRET: process.env.JWT_SECRET || '',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
};
export default env;
