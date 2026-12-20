import mongoose from 'mongoose';
import env from './env.js';
const connectDB = async () => {
    try {
        await mongoose.connect(env.DATABASE_URL);
        console.log('MongoDB connected successfully');
    }
    catch (error) {
        console.error('MongoDB connection failed:', error);
        throw error;
    }
};
export default connectDB;
