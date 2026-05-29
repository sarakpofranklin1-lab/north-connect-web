import sqlite3 from 'sqlite3';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = join(__dirname, 'database.sqlite');

// Ensure database directory exists
if (!fs.existsSync(__dirname)) {
  fs.mkdirSync(__dirname, { recursive: true });
}

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
  } else {
    console.log('Connected to the SQLite database.');
  }
});

// Helper to run query and return Promise
export const dbRun = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
};

// Helper to get single row
export const dbGet = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

// Helper to get all rows
export const dbAll = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

// Initialize schema tables
export const initDb = async () => {
  try {
    // Users table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone TEXT UNIQUE,
        email TEXT UNIQUE,
        password TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('tenant', 'landlord', 'job_seeker', 'employer', 'admin')),
        is_verified INTEGER DEFAULT 0,
        verification_badge TEXT DEFAULT 'none' CHECK(verification_badge IN ('verified_landlord', 'verified_employer', 'none')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Profiles table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE,
        full_name TEXT NOT NULL,
        company_name TEXT,
        ghana_card_url TEXT,
        business_reg_url TEXT,
        bio TEXT,
        avatar_url TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Properties table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS properties (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        landlord_id INTEGER,
        title TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('single_room', 'chamber_hall', 'self_contained', 'apartment', 'house')),
        rent_monthly REAL NOT NULL,
        advance_months INTEGER DEFAULT 1,
        region TEXT NOT NULL,
        city TEXT NOT NULL,
        area TEXT NOT NULL,
        description TEXT,
        bedrooms INTEGER DEFAULT 1,
        bathrooms INTEGER DEFAULT 1,
        amenities TEXT, -- Comma-separated list or JSON array
        gps_location TEXT,
        contact_number TEXT NOT NULL,
        whatsapp_number TEXT NOT NULL,
        images TEXT, -- JSON string or comma-separated list
        is_rented INTEGER DEFAULT 0,
        is_featured INTEGER DEFAULT 0,
        views INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(landlord_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Jobs table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employer_id INTEGER,
        title TEXT NOT NULL,
        company_name TEXT NOT NULL,
        category TEXT NOT NULL,
        salary TEXT,
        employment_type TEXT NOT NULL CHECK(employment_type IN ('full_time', 'part_time', 'contract', 'internship')),
        requirements TEXT,
        responsibilities TEXT,
        deadline TEXT,
        location TEXT NOT NULL,
        contact_info TEXT NOT NULL,
        is_featured INTEGER DEFAULT 0,
        views INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(employer_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Applications table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id INTEGER,
        seeker_id INTEGER,
        cv_url TEXT NOT NULL,
        cover_letter TEXT,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'reviewed', 'accepted', 'rejected')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE,
        FOREIGN KEY(seeker_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Saved Items table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS saved_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        item_type TEXT NOT NULL CHECK(item_type IN ('property', 'job')),
        item_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, item_type, item_id),
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Reports table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        item_type TEXT NOT NULL CHECK(item_type IN ('property', 'job')),
        item_id INTEGER,
        reason TEXT NOT NULL,
        details TEXT,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'resolved')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Payments table
    await dbRun(`
      CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        amount REAL NOT NULL,
        payment_method TEXT NOT NULL CHECK(payment_method IN ('momo_mtn', 'momo_telecel', 'momo_airteltigo')),
        phone_number TEXT NOT NULL,
        tx_reference TEXT UNIQUE NOT NULL,
        purpose TEXT NOT NULL CHECK(purpose IN ('featured_property', 'featured_job', 'verification_badge')),
        target_id INTEGER, -- links to property_id, job_id, or user_id
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Notification queue for simulation
    await dbRun(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        is_read INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Messages table for user-to-user messaging
    await dbRun(`
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_id INTEGER NOT NULL,
        receiver_id INTEGER NOT NULL,
        item_type TEXT CHECK(item_type IN ('property', 'job', 'general')),
        item_id INTEGER,
        item_title TEXT,
        item_description TEXT,
        content TEXT NOT NULL,
        is_read INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY(receiver_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    console.log('Database schema initialized.');
  } catch (err) {
    console.error('Error initializing schema:', err.message);
  }
};

export default db;
