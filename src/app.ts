import path from 'node:path';
import express from 'express';
import cors from 'cors';
import routes from './routes/index.js';
import globalErrorHandler from './middleware/globalErrorHandler.js';


const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Locally stored license certificates (PDF uploads).
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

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