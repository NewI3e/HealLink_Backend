import express from 'express';
import cors from 'cors';
import connectDB from './config/db.js';
import routes from './routes/index.js';
import globalErrorHandler from './middleware/globalErrorHandler.js';
import { UPLOADS_BASE_DIR } from './modules/uploads/upload.routes.js';
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// Locally stored license certificates (PDF uploads).
app.use('/uploads', express.static(UPLOADS_BASE_DIR));
// Ensure MongoDB is connected before handling API routes (needed for Vercel serverless).
app.use('/api/v1', async (_req, _res, next) => {
    try {
        await connectDB();
        next();
    }
    catch (error) {
        next(error);
    }
});
app.use('/api/v1', routes);
app.get('/', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'Express TypeScript API is running',
    });
});
app.use(globalErrorHandler);
// Export the app for use in server.ts
export default app;
