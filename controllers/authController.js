import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { dbGet, dbRun } from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'northconnectsecret12345';

// Mock OTP storage for simulation
const activeOtps = new Map(); // phone -> otp

// Send simulated OTP
export const requestOtp = async (req, res) => {
  const { phone } = req.body;
  if (!phone) {
    return res.status(400).json({ message: 'Phone number is required.' });
  }

  // Generate 6-digit OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  activeOtps.set(phone, otp);

  // Auto-remove OTP after 5 minutes
  setTimeout(() => activeOtps.delete(phone), 5 * 60 * 1000);

  // In production, send via SMS gateway. Locally, we return it in response for convenience.
  console.log(`[SMS Emulation] OTP for ${phone} is: ${otp}`);
  return res.status(200).json({ 
    message: 'OTP sent successfully (Simulated)', 
    otp: otp // Return for ease of local testing
  });
};

// Verify simulated OTP
export const verifyOtp = async (req, res) => {
  const { phone, otp } = req.body;
  if (!phone || !otp) {
    return res.status(400).json({ message: 'Phone and OTP are required.' });
  }

  const savedOtp = activeOtps.get(phone);
  if (savedOtp && savedOtp === otp) {
    activeOtps.delete(phone);
    
    // Mark user as phone verified in database
    await dbRun(`UPDATE users SET is_verified = 1 WHERE phone = ?`, [phone]);

    return res.status(200).json({ message: 'Phone number verified successfully.' });
  }

  return res.status(400).json({ message: 'Invalid or expired OTP.' });
};

// Register user
export const register = async (req, res) => {
  const { phone, email, password, role, fullName, companyName } = req.body;

  if (!password || !role || (!phone && !email)) {
    return res.status(400).json({ message: 'Required fields: Password, Role, and either Phone or Email.' });
  }

  if (!['tenant', 'landlord', 'job_seeker', 'employer', 'admin'].includes(role)) {
    return res.status(400).json({ message: 'Invalid user role.' });
  }

  try {
    // Check conflicts
    if (phone) {
      const existingPhone = await dbGet('SELECT id FROM users WHERE phone = ?', [phone]);
      if (existingPhone) {
        return res.status(400).json({ message: 'Phone number already registered.' });
      }
    }
    if (email) {
      const existingEmail = await dbGet('SELECT id FROM users WHERE email = ?', [email]);
      if (existingEmail) {
        return res.status(400).json({ message: 'Email already registered.' });
      }
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const result = await dbRun(
      'INSERT INTO users (phone, email, password, role) VALUES (?, ?, ?, ?)',
      [phone || null, email || null, hashedPassword, role]
    );
    const userId = result.lastID;

    // Create profile
    await dbRun(
      'INSERT INTO profiles (user_id, full_name, company_name) VALUES (?, ?, ?)',
      [userId, fullName || 'New User', companyName || null]
    );

    // Sign JWT
    const token = jwt.sign({ id: userId, role }, JWT_SECRET, { expiresIn: '7d' });

    return res.status(201).json({
      message: 'User registered successfully.',
      token,
      user: { id: userId, phone, email, role, isVerified: 0, verificationBadge: 'none' }
    });
  } catch (err) {
    console.error('Registration error:', err);
    return res.status(500).json({ message: 'Server error. Registration failed.' });
  }
};

// Login user
export const login = async (req, res) => {
  const { loginIdentifier, password } = req.body; // Can be email or phone

  if (!loginIdentifier || !password) {
    return res.status(400).json({ message: 'Credentials and password are required.' });
  }

  try {
    // Query by phone or email
    const user = await dbGet(
      'SELECT * FROM users WHERE phone = ? OR email = ?',
      [loginIdentifier, loginIdentifier]
    );

    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials.' });
    }

    // Fetch profile info
    const profile = await dbGet('SELECT * FROM profiles WHERE user_id = ?', [user.id]);

    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: {
        id: user.id,
        phone: user.phone,
        email: user.email,
        role: user.role,
        isVerified: user.is_verified === 1,
        verificationBadge: user.verification_badge,
        fullName: profile?.full_name,
        companyName: profile?.company_name
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Server error. Login failed.' });
  }
};

// Get profile
export const getProfile = async (req, res) => {
  try {
    const user = await dbGet(
      'SELECT id, phone, email, role, is_verified, verification_badge, created_at FROM users WHERE id = ?',
      [req.user.id]
    );
    const profile = await dbGet('SELECT * FROM profiles WHERE user_id = ?', [req.user.id]);

    return res.status(200).json({
      ...user,
      is_verified: user.is_verified === 1,
      profile: {
        fullName: profile?.full_name,
        companyName: profile?.company_name,
        ghanaCardUrl: profile?.ghana_card_url,
        businessRegUrl: profile?.business_reg_url,
        bio: profile?.bio,
        avatarUrl: profile?.avatar_url
      }
    });
  } catch (err) {
    console.error('Get profile error:', err);
    return res.status(500).json({ message: 'Server error retrieving profile.' });
  }
};

// Update profile
export const updateProfile = async (req, res) => {
  const { fullName, companyName, bio, avatarUrl } = req.body;

  try {
    await dbRun(
      `UPDATE profiles SET 
        full_name = COALESCE(?, full_name), 
        company_name = COALESCE(?, company_name), 
        bio = COALESCE(?, bio), 
        avatar_url = COALESCE(?, avatar_url)
      WHERE user_id = ?`,
      [fullName, companyName, bio, avatarUrl, req.user.id]
    );

    return res.status(200).json({ message: 'Profile updated successfully.' });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ message: 'Server error updating profile.' });
  }
};
