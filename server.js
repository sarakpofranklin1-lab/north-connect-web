import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { initDb } from './db.js';

// Load controllers
import * as authCtrl from './controllers/authController.js';
import * as propCtrl from './controllers/propertyController.js';
import * as jobCtrl from './controllers/jobController.js';
import * as payCtrl from './controllers/paymentController.js';
import * as adminCtrl from './controllers/adminController.js';
import * as msgCtrl from './controllers/messageController.js';

// Load middlewares
import { auth, authorize } from './middleware/auth.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS and body parsers
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(morgan('dev'));

// Database Initialization
initDb().then(() => {
  console.log('Database system active.');
});

// Authentication Routes
app.post('/api/auth/register', authCtrl.register);
app.post('/api/auth/login', authCtrl.login);
app.get('/api/auth/profile', auth, authCtrl.getProfile);
app.put('/api/auth/profile', auth, authCtrl.updateProfile);
app.post('/api/auth/otp-request', authCtrl.requestOtp);
app.post('/api/auth/otp-verify', authCtrl.verifyOtp);

// Property Rental Routes
app.post('/api/properties', auth, authorize('landlord', 'admin'), propCtrl.createProperty);
app.get('/api/properties', propCtrl.getProperties);
app.get('/api/properties/:id', propCtrl.getPropertyById);
app.put('/api/properties/:id', auth, propCtrl.updateProperty);
app.put('/api/properties/:id/rent', auth, propCtrl.toggleRented);

// Job Vacancy Routes
app.post('/api/jobs', auth, authorize('employer', 'admin'), jobCtrl.createJob);
app.get('/api/jobs', jobCtrl.getJobs);
app.get('/api/jobs/:id', jobCtrl.getJobById);
app.post('/api/jobs/:jobId/apply', auth, authorize('job_seeker', 'admin'), jobCtrl.applyJob);
app.get('/api/jobs/applications', auth, jobCtrl.getApplications);
app.put('/api/jobs/applications/:id/status', auth, jobCtrl.updateApplicationStatus);

// Payments & Integrations
app.post('/api/payments/momo', auth, payCtrl.initiatePayment);
app.get('/api/payments', auth, payCtrl.getUserPayments);
app.post('/api/saved', auth, payCtrl.toggleSavedItem);
app.get('/api/saved', auth, payCtrl.getSavedItems);
app.post('/api/reports', auth, payCtrl.reportListing);
app.post('/api/verify/documents', auth, payCtrl.submitVerificationDocs);
app.get('/api/notifications', auth, payCtrl.getNotifications);
app.put('/api/notifications/read', auth, payCtrl.markNotificationsRead);

// Admin Dashboard Routes
app.get('/api/admin/analytics', auth, authorize('admin'), adminCtrl.getAnalytics);
app.get('/api/admin/verifications', auth, authorize('admin'), adminCtrl.getPendingVerifications);
app.put('/api/admin/verifications/:userId', auth, authorize('admin'), adminCtrl.approveVerification);
app.get('/api/admin/payments', auth, authorize('admin'), adminCtrl.getPendingPayments);
app.put('/api/admin/payments/:paymentId', auth, authorize('admin'), adminCtrl.resolvePayment);
app.get('/api/admin/reports', auth, authorize('admin'), adminCtrl.getReports);
app.put('/api/admin/reports/:reportId', auth, authorize('admin'), adminCtrl.resolveReport);

// Messaging Routes
app.get('/api/messages/conversations', auth, msgCtrl.getConversations);
app.get('/api/messages/:otherUserId', auth, msgCtrl.getMessages);
app.post('/api/messages', auth, msgCtrl.sendMessage);
app.put('/api/messages/:otherUserId/read', auth, msgCtrl.markAsRead);
app.delete('/api/messages/:messageId', auth, msgCtrl.deleteMessage);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', service: 'North Connect API' });
});

// Run server
app.listen(PORT, () => {
  console.log(`Server is running in production mode on port ${PORT}`);
});
