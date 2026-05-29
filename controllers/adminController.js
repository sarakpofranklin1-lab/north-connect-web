import { dbGet, dbAll, dbRun } from '../db.js';

// Get analytics stats for the admin dashboard
export const getAnalytics = async (req, res) => {
  try {
    const totalUsers = await dbGet('SELECT COUNT(*) as count FROM users');
    const totalProperties = await dbGet('SELECT COUNT(*) as count FROM properties');
    const totalJobs = await dbGet('SELECT COUNT(*) as count FROM jobs');
    const totalApplications = await dbGet('SELECT COUNT(*) as count FROM applications');

    // Revenue calculation from approved payments
    const revenueResult = await dbGet(
      "SELECT SUM(amount) as total FROM payments WHERE status = 'approved'"
    );
    const revenue = revenueResult?.total || 0;

    // Active users: count of users created in the last 30 days
    const activeUsers = await dbGet(
      "SELECT COUNT(*) as count FROM users WHERE created_at >= date('now', '-30 days')"
    );

    // Most viewed properties & jobs
    const popularProperties = await dbAll(
      `SELECT p.id, p.title, p.views, pr.full_name as landlord_name
       FROM properties p
       JOIN profiles pr ON p.landlord_id = pr.user_id
       ORDER BY p.views DESC LIMIT 5`
    );

    const popularJobs = await dbAll(
      `SELECT j.id, j.title, j.company_name, j.views
       FROM jobs j
       ORDER BY j.views DESC LIMIT 5`
    );

    return res.status(200).json({
      totals: {
        users: totalUsers.count,
        properties: totalProperties.count,
        jobs: totalJobs.count,
        applications: totalApplications.count,
        revenue,
        activeUsers: activeUsers.count
      },
      popularProperties,
      popularJobs
    });
  } catch (err) {
    console.error('Analytics retrieval error:', err);
    return res.status(500).json({ message: 'Server error retrieving analytics.' });
  }
};

// Get pending verifications (users requesting badges)
export const getPendingVerifications = async (req, res) => {
  try {
    const verificationQueue = await dbAll(
      `SELECT u.id, u.phone, u.email, u.role, p.full_name, p.company_name, p.ghana_card_url, p.business_reg_url
       FROM users u
       JOIN profiles p ON u.id = p.user_id
       WHERE u.is_verified = 1 AND u.verification_badge = 'none' AND (p.ghana_card_url IS NOT NULL OR p.business_reg_url IS NOT NULL)`
    );
    return res.status(200).json(verificationQueue);
  } catch (err) {
    console.error('Verification queue retrieval error:', err);
    return res.status(500).json({ message: 'Server error retrieving verification queue.' });
  }
};

// Approve verification requests
export const approveVerification = async (req, res) => {
  const { userId } = req.params;
  const { approve } = req.body; // boolean

  try {
    const user = await dbGet('SELECT role FROM users WHERE id = ?', [userId]);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (approve) {
      const badgeType = user.role === 'landlord' ? 'verified_landlord' : (user.role === 'employer' ? 'verified_employer' : 'none');
      await dbRun(
        'UPDATE users SET verification_badge = ? WHERE id = ?',
        [badgeType, userId]
      );

      await dbRun(
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [
          userId,
          'Account Verified',
          `Congratulations! Your account has been verified, and you have received the ${badgeType.replace('_', ' ')} badge.`
        ]
      );

      return res.status(200).json({ message: 'User verification approved.' });
    } else {
      // Clear document inputs if rejected
      await dbRun(
        'UPDATE profiles SET ghana_card_url = NULL, business_reg_url = NULL WHERE user_id = ?',
        [userId]
      );

      await dbRun(
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [
          userId,
          'Verification Rejected',
          'Your verification request was rejected. Please upload valid documents.'
        ]
      );

      return res.status(200).json({ message: 'User verification rejected.' });
    }
  } catch (err) {
    console.error('Approve verification error:', err);
    return res.status(500).json({ message: 'Server error resolving verification.' });
  }
};

// Get pending MoMo payments for approval
export const getPendingPayments = async (req, res) => {
  try {
    const payments = await dbAll(
      `SELECT pay.*, u.phone as user_phone, p.full_name
       FROM payments pay
       JOIN users u ON pay.user_id = u.id
       JOIN profiles p ON u.id = p.user_id
       WHERE pay.status = 'pending'
       ORDER BY pay.created_at ASC`
    );
    return res.status(200).json(payments);
  } catch (err) {
    console.error('Pending payments error:', err);
    return res.status(500).json({ message: 'Server error retrieving payments.' });
  }
};

// Resolve payments (approve / reject)
export const resolvePayment = async (req, res) => {
  const { paymentId } = req.params;
  const { status } = req.body; // 'approved' or 'rejected'

  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ message: 'Invalid payment resolution status.' });
  }

  try {
    const payment = await dbGet('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (!payment) {
      return res.status(404).json({ message: 'Payment record not found.' });
    }

    if (payment.status !== 'pending') {
      return res.status(400).json({ message: 'Payment has already been processed.' });
    }

    await dbRun('UPDATE payments SET status = ? WHERE id = ?', [status, paymentId]);

    // Apply the upgrades if approved
    if (status === 'approved') {
      if (payment.purpose === 'featured_property') {
        await dbRun('UPDATE properties SET is_featured = 1 WHERE id = ?', [payment.target_id]);
      } else if (payment.purpose === 'featured_job') {
        await dbRun('UPDATE jobs SET is_featured = 1 WHERE id = ?', [payment.target_id]);
      } else if (payment.purpose === 'verification_badge') {
        // Automatically verify phone & set badge
        const targetUser = await dbGet('SELECT role FROM users WHERE id = ?', [payment.target_id]);
        const badge = targetUser.role === 'landlord' ? 'verified_landlord' : 'verified_employer';
        await dbRun(
          'UPDATE users SET is_verified = 1, verification_badge = ? WHERE id = ?',
          [badge, payment.target_id]
        );
      }

      // Notify user
      await dbRun(
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [
          payment.user_id,
          'Payment Approved',
          `Your Mobile Money payment NC-MOMO-${paymentId} of GHS ${payment.amount} has been approved.`
        ]
      );
    } else {
      // Notify user of rejection
      await dbRun(
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [
          payment.user_id,
          'Payment Rejected',
          `Your Mobile Money payment NC-MOMO-${paymentId} was rejected. Please contact support.`
        ]
      );
    }

    return res.status(200).json({ message: `Payment processed: ${status}` });
  } catch (err) {
    console.error('Resolve payment error:', err);
    return res.status(500).json({ message: 'Server error processing payment.' });
  }
};

// Get reported listings
export const getReports = async (req, res) => {
  try {
    const reports = await dbAll(
      `SELECT r.*, p.full_name as reporter_name
       FROM reports r
       LEFT JOIN profiles p ON r.user_id = p.user_id
       ORDER BY r.created_at DESC`
    );
    return res.status(200).json(reports);
  } catch (err) {
    console.error('Get reports error:', err);
    return res.status(500).json({ message: 'Server error retrieving reports.' });
  }
};

// Moderate content: Dismiss report or remove listing
export const resolveReport = async (req, res) => {
  const { reportId } = req.params;
  const { action } = req.body; // 'dismiss' or 'remove'

  if (!['dismiss', 'remove'].includes(action)) {
    return res.status(400).json({ message: 'Invalid moderation action.' });
  }

  try {
    const report = await dbGet('SELECT * FROM reports WHERE id = ?', [reportId]);
    if (!report) {
      return res.status(404).json({ message: 'Report not found.' });
    }

    if (action === 'remove') {
      if (report.item_type === 'property') {
        await dbRun('DELETE FROM properties WHERE id = ?', [report.item_id]);
      } else if (report.item_type === 'job') {
        await dbRun('DELETE FROM jobs WHERE id = ?', [report.item_id]);
      }
      await dbRun("UPDATE reports SET status = 'resolved' WHERE id = ?", [reportId]);
      return res.status(200).json({ message: 'Listing removed and report resolved.' });
    } else {
      await dbRun("UPDATE reports SET status = 'resolved' WHERE id = ?", [reportId]);
      return res.status(200).json({ message: 'Report dismissed.' });
    }
  } catch (err) {
    console.error('Resolve report error:', err);
    return res.status(500).json({ message: 'Server error moderating report.' });
  }
};
