import app from './app.js';
import connectDB from './config/db.js';
import env from './config/env.js';
import { AppointmentService } from './modules/appointments/appointment.service.js';
const EXPIRY_SWEEP_INTERVAL_MS = 60 * 1000;
const startServer = async () => {
    try {
        await connectDB();
        // Release unpaid bookings whose payment hold has expired.
        const sweepInterval = setInterval(() => {
            AppointmentService.releaseExpiredAppointments().catch((error) => {
                console.error('Appointment expiry sweep failed:', error);
            });
        }, EXPIRY_SWEEP_INTERVAL_MS);
        sweepInterval.unref();
        app.listen(env.PORT, () => {
            console.log(`Server running on port ${env.PORT}`);
        });
    }
    catch (error) {
        console.error('Application startup failed:', error);
        process.exit(1);
    }
};
startServer();
