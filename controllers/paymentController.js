import { dbGet, dbAll, dbRun } from '../db.js';

// Simulate MoMo Payment Initiation
export const initiatePayment = async (req, res) => {
  const { amount, paymentMethod, phoneNumber, purpose, targetId } = req.body;

  if (!amount || !paymentMethod || !phoneNumber || !purpose || !targetId) {
    return res.status(400).json({ message: 'Missing payment fields.' });
  }

  if (!['momo_mtn', 'momo_telecel', 'momo_airteltigo'].includes(paymentMethod)) {
    return res.status(400).json({ message: 'Invalid Mobile Money provider.' });
  }

  if (!['featured_property', 'featured_job', 'verification_badge'].includes(purpose)) {
    return res.status(400).json({ message: 'Invalid payment purpose.' });
  }

  // Generate simulated Tx Reference: NC-MOMO-XXXXXXXX
  const txReference = `NC-MOMO-${Math.floor(10000000 + Math.random() * 90000000)}`;

  try {
    await dbRun(
      `INSERT INTO payments (user_id, amount, payment_method, phone_number, tx_reference, purpose, target_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, amount, paymentMethod, phoneNumber, txReference, purpose, targetId]
    );

    return res.status(201).json({
      message: 'Mobile Money payment initiated. Please authorize on your phone.',
      txReference,
      status: 'pending'
    });
  } catch (err) {
    console.error('Payment initiation error:', err);
    return res.status(500).json({ message: 'Server error initiating payment.' });
  }
};

// Fetch user payments history
export const getUserPayments = async (req, res) => {
  try {
    const payments = await dbAll(
      'SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );
    return res.status(200).json(payments);
  } catch (err) {
    console.error('Get payments error:', err);
    return res.status(500).json({ message: 'Server error retrieving payments.' });
  }
};

// Toggle Saved Items (Bookmark properties/jobs)
export const toggleSavedItem = async (req, res) => {
  const { itemType, itemId } = req.body;

  if (!['property', 'job'].includes(itemType) || !itemId) {
    return res.status(400).json({ message: 'Invalid item parameters.' });
  }

  try {
    const existing = await dbGet(
      'SELECT id FROM saved_items WHERE user_id = ? AND item_type = ? AND item_id = ?',
      [req.user.id, itemType, itemId]
    );

    if (existing) {
      // Remove bookmark
      await dbRun('DELETE FROM saved_items WHERE id = ?', [existing.id]);
      return res.status(200).json({ message: 'Item removed from saved list.', saved: false });
    } else {
      // Add bookmark
      await dbRun(
        'INSERT INTO saved_items (user_id, item_type, item_id) VALUES (?, ?, ?)',
        [req.user.id, itemType, itemId]
      );
      return res.status(201).json({ message: 'Item added to saved list.', saved: true });
    }
  } catch (err) {
    console.error('Toggle saved item error:', err);
    return res.status(500).json({ message: 'Server error toggling saved state.' });
  }
};

// Get Saved Items
export const getSavedItems = async (req, res) => {
  try {
    // Fetch properties bookmarks
    const properties = await dbAll(
      `SELECT p.*, u.verification_badge 
       FROM saved_items s
       JOIN properties p ON s.item_id = p.id
       JOIN users u ON p.landlord_id = u.id
       WHERE s.user_id = ? AND s.item_type = 'property'`,
      [req.user.id]
    );

    // Fetch jobs bookmarks
    const jobs = await dbAll(
      `SELECT j.*, u.verification_badge 
       FROM saved_items s
       JOIN jobs j ON s.item_id = j.id
       JOIN users u ON j.employer_id = u.id
       WHERE s.user_id = ? AND s.item_type = 'job'`,
      [req.user.id]
    );

    const formattedProperties = properties.map(p => ({
      ...p,
      is_rented: p.is_rented === 1,
      is_featured: p.is_featured === 1,
      images: JSON.parse(p.images || '[]')
    }));

    const formattedJobs = jobs.map(j => ({
      ...j,
      is_featured: j.is_featured === 1
    }));

    return res.status(200).json({
      properties: formattedProperties,
      jobs: formattedJobs
    });
  } catch (err) {
    console.error('Get saved items error:', err);
    return res.status(500).json({ message: 'Server error fetching saved items.' });
  }
};

// Report Listing (fraud/fake/incorrect info)
export const reportListing = async (req, res) => {
  const { itemType, itemId, reason, details } = req.body;

  if (!itemType || !itemId || !reason) {
    return res.status(400).json({ message: 'Missing report params: itemType, itemId, and reason.' });
  }

  try {
    await dbRun(
      'INSERT INTO reports (user_id, item_type, item_id, reason, details) VALUES (?, ?, ?, ?, ?)',
      [req.user.id || null, itemType, itemId, reason, details || '']
    );

    return res.status(201).json({ message: 'Report submitted successfully. Admin will review this listing.' });
  } catch (err) {
    console.error('Report error:', err);
    return res.status(500).json({ message: 'Server error submitting report.' });
  }
};

// Document upload for Landlord/Employer Verification
export const submitVerificationDocs = async (req, res) => {
  const { ghanaCardUrl, businessRegUrl } = req.body;

  try {
    if (req.user.role === 'landlord') {
      if (!ghanaCardUrl) {
        return res.status(400).json({ message: 'Ghana Card upload is required.' });
      }
      await dbRun(
        'UPDATE profiles SET ghana_card_url = ? WHERE user_id = ?',
        [ghanaCardUrl, req.user.id]
      );
    } else if (req.user.role === 'employer') {
      if (!businessRegUrl) {
        return res.status(400).json({ message: 'Business Registration certificate is required.' });
      }
      await dbRun(
        'UPDATE profiles SET business_reg_url = ? WHERE user_id = ?',
        [businessRegUrl, req.user.id]
      );
    } else {
      return res.status(400).json({ message: 'Only Landlords and Employers can apply for verification.' });
    }

    return res.status(200).json({ message: 'Verification documents uploaded. Pending admin review.' });
  } catch (err) {
    console.error('Verification upload error:', err);
    return res.status(500).json({ message: 'Server error submitting documents.' });
  }
};

// Fetch notifications
export const getNotifications = async (req, res) => {
  try {
    const notifications = await dbAll(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );
    return res.status(200).json(notifications);
  } catch (err) {
    console.error('Get notifications error:', err);
    return res.status(500).json({ message: 'Server error retrieving notifications.' });
  }
};

// Mark notifications read
export const markNotificationsRead = async (req, res) => {
  try {
    await dbRun(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ?',
      [req.user.id]
    );
    return res.status(200).json({ message: 'Notifications marked as read.' });
  } catch (err) {
    console.error('Update notifications error:', err);
    return res.status(500).json({ message: 'Server error updating notifications.' });
  }
};
