import mongoose from 'mongoose';
import env from './env.js';
let cachedConnectionPromise = null;
const connectDB = async () => {
    if (mongoose.connection.readyState === 1) {
        return;
    }
    if (!env.DATABASE_URL) {
        throw new Error('DATABASE_URL is not configured');
    }
    if (!cachedConnectionPromise) {
        cachedConnectionPromise = mongoose
            .connect(env.DATABASE_URL)
            .then((conn) => {
            console.log('MongoDB connected successfully');
            return conn;
        })
            .catch((error) => {
            cachedConnectionPromise = null;
            console.error('MongoDB connection failed:', error);
            throw error;
        });
    }
    await cachedConnectionPromise;
};
export default connectDB;
