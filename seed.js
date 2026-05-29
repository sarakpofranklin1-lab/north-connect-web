import bcrypt from 'bcryptjs';
import { dbRun, initDb } from './db.js';

const seed = async () => {
  console.log('Seeding database with high-quality mock data...');
  await initDb();

  // Create hashed passwords
  const passwordHash = await bcrypt.hash('Password123', 10);

  try {
    // 1. Create Users
    console.log('Creating users...');
    
    // Admin
    await dbRun(
      `INSERT OR IGNORE INTO users (id, phone, email, password, role, is_verified, verification_badge)
       VALUES (1, '0240000000', 'admin@northconnect.com', ?, 'admin', 1, 'none')`,
      [passwordHash]
    );
    await dbRun(`INSERT OR IGNORE INTO profiles (user_id, full_name, company_name) VALUES (1, 'System Administrator', 'North Connect Ltd')`);

    // Landlord (Verified)
    await dbRun(
      `INSERT OR IGNORE INTO users (id, phone, email, password, role, is_verified, verification_badge)
       VALUES (2, '0241111111', 'landlord@northconnect.com', ?, 'landlord', 1, 'verified_landlord')`,
      [passwordHash]
    );
    await dbRun(`INSERT OR IGNORE INTO profiles (user_id, full_name, company_name, bio) VALUES (2, 'Kwame Mensah', 'Mensah Rentals', 'Providing affordable and high-quality houses in Accra and Kumasi.')`);

    // Employer (Verified)
    await dbRun(
      `INSERT OR IGNORE INTO users (id, phone, email, password, role, is_verified, verification_badge)
       VALUES (3, '0242222222', 'employer@northconnect.com', ?, 'employer', 1, 'verified_employer')`,
      [passwordHash]
    );
    await dbRun(`INSERT OR IGNORE INTO profiles (user_id, full_name, company_name, bio) VALUES (3, 'Ama Serwaa', 'Kofi & Co. Tech Solutions', 'Leading tech agency building solutions across West Africa.')`);

    // Tenant (Standard)
    await dbRun(
      `INSERT OR IGNORE INTO users (id, phone, email, password, role, is_verified, verification_badge)
       VALUES (4, '0243333333', 'tenant@northconnect.com', ?, 'tenant', 0, 'none')`,
      [passwordHash]
    );
    await dbRun(`INSERT OR IGNORE INTO profiles (user_id, full_name) VALUES (4, 'Yao Boateng')`);

    // Job Seeker (Standard)
    await dbRun(
      `INSERT OR IGNORE INTO users (id, phone, email, password, role, is_verified, verification_badge)
       VALUES (5, '0244444444', 'seeker@northconnect.com', ?, 'job_seeker', 0, 'none')`,
      [passwordHash]
    );
    await dbRun(`INSERT OR IGNORE INTO profiles (user_id, full_name, bio) VALUES (5, 'Esi Addo', 'Experienced frontend developer and designer.')`);

    // 2. Create Property Listings
    console.log('Creating property listings...');
    const properties = [
      {
        landlord_id: 2,
        title: 'Modern 2-Bedroom Self-Contained Apartment',
        type: 'apartment',
        rent_monthly: 1200,
        advance_months: 6,
        region: 'Greater Accra',
        city: 'East Legon',
        area: 'Ashaley Botwe Road',
        description: 'Newly built, spacious self-contained apartment with security, water reservoir (polytank), secure parking space, and close proximity to the main road.',
        bedrooms: 2,
        bathrooms: 2,
        amenities: 'Water Flowing,Fenced Yard,Prepaid Meter,Car Parking,Gated Community',
        gps_location: 'GA-123-4567',
        contact_number: '0241111111',
        whatsapp_number: '0241111111',
        images: JSON.stringify(['https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=600&auto=format&fit=crop&q=60']),
        is_rented: 0,
        is_featured: 1, // Featured Property
        views: 124
      },
      {
        landlord_id: 2,
        title: 'Furnished Chamber and Hall Self-Contained',
        type: 'self_contained',
        rent_monthly: 600,
        advance_months: 12,
        region: 'Ashanti',
        city: 'Kumasi',
        area: 'Oforikrom near KNUST',
        description: 'Perfect chamber and hall apartment for students or young professionals. Fully furnished with air conditioner, television, bed, and refrigerator.',
        bedrooms: 1,
        bathrooms: 1,
        amenities: 'Furnished,Air Conditioning,Prepaid Meter,Kitchenette',
        gps_location: 'AK-456-7890',
        contact_number: '0241111111',
        whatsapp_number: '0241111111',
        images: JSON.stringify(['https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=600&auto=format&fit=crop&q=60']),
        is_rented: 0,
        is_featured: 0,
        views: 89
      },
      {
        landlord_id: 2,
        title: 'Executive 4-Bedroom House for Rent',
        type: 'house',
        rent_monthly: 3500,
        advance_months: 12,
        region: 'Greater Accra',
        city: 'Spintex',
        area: 'Community 18',
        description: 'Large family house with fully fitted kitchen, standby generator, remote gate, boys quarters, and beautifully landscaped garden.',
        bedrooms: 4,
        bathrooms: 3.5,
        amenities: 'Gated Community,Backup Generator,Fenced Yard,Fitted Kitchen,Boy\'s Quarters',
        gps_location: 'GA-999-1111',
        contact_number: '0241111111',
        whatsapp_number: '0241111111',
        images: JSON.stringify(['https://images.unsplash.com/photo-1580587771525-78b9dba3b914?w=600&auto=format&fit=crop&q=60']),
        is_rented: 0,
        is_featured: 0,
        views: 45
      }
    ];

    for (const prop of properties) {
      await dbRun(
        `INSERT INTO properties (
          landlord_id, title, type, rent_monthly, advance_months, region, city, area,
          description, bedrooms, bathrooms, amenities, gps_location, contact_number, whatsapp_number, images, is_rented, is_featured, views
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          prop.landlord_id, prop.title, prop.type, prop.rent_monthly, prop.advance_months,
          prop.region, prop.city, prop.area, prop.description, prop.bedrooms, prop.bathrooms,
          prop.amenities, prop.gps_location, prop.contact_number, prop.whatsapp_number,
          prop.images, prop.is_rented, prop.is_featured, prop.views
        ]
      );
    }

    // 3. Create Job Listings
    console.log('Creating job vacancies...');
    const jobs = [
      {
        employer_id: 3,
        title: 'Senior Frontend React Developer',
        company_name: 'Kofi & Co. Tech Solutions',
        category: 'Information Technology',
        salary: 'GHS 8,000 - 12,000 per month',
        employment_type: 'full_time',
        requirements: 'Minimum 4 years experience with React/Next.js and modern state management. Ability to design pixel-perfect layouts using clean CSS.',
        responsibilities: 'Build interactive dashboards, integrate RESTful APIs, and coordinate with backend engineers. Oversee junior front-end team.',
        deadline: '2026-07-31',
        location: 'Accra (Hybrid)',
        contact_info: 'jobs@kofitech.com',
        is_featured: 1, // Featured Job
        views: 180
      },
      {
        employer_id: 3,
        title: 'Property Sales Agent',
        company_name: 'Mensah Rentals',
        category: 'Sales & Marketing',
        salary: 'GHS 2,500 + Commission',
        employment_type: 'contract',
        requirements: 'Excellent communication and negotiating skills. Prior experience in real estate sales or marketing in Ghana is an advantage.',
        responsibilities: 'Meet prospective clients, conduct property viewings, process rental contracts, and market listings on social media channels.',
        deadline: '2026-06-30',
        location: 'East Legon, Accra',
        contact_info: 'hr@mensahrentals.com',
        is_featured: 0,
        views: 74
      }
    ];

    for (const job of jobs) {
      await dbRun(
        `INSERT INTO jobs (
          employer_id, title, company_name, category, salary, employment_type,
          requirements, responsibilities, deadline, location, contact_info, is_featured, views
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          job.employer_id, job.title, job.company_name, job.category, job.salary,
          job.employment_type, job.requirements, job.responsibilities, job.deadline,
          job.location, job.contact_info, job.is_featured, job.views
        ]
      );
    }

    // 4. Create Job Applications
    console.log('Creating job applications...');
    await dbRun(
      `INSERT INTO applications (job_id, seeker_id, cv_url, cover_letter, status)
       VALUES (1, 5, 'https://raw.githubusercontent.com/pdf-examples/sample.pdf', 'I am excited to apply for the Senior Frontend developer role. I have extensive experience building scalable web solutions.', 'pending')`
    );

    // 5. Create Simulated Payments
    console.log('Creating payments logs...');
    // Approved Payment
    await dbRun(
      `INSERT INTO payments (id, user_id, amount, payment_method, phone_number, tx_reference, purpose, target_id, status)
       VALUES (1, 2, 100.00, 'momo_mtn', '0241111111', 'NC-MOMO-77112233', 'featured_property', 1, 'approved')`
    );
    // Pending Payment
    await dbRun(
      `INSERT INTO payments (id, user_id, amount, payment_method, phone_number, tx_reference, purpose, target_id, status)
       VALUES (2, 3, 150.00, 'momo_telecel', '0202222222', 'NC-MOMO-88334411', 'featured_job', 1, 'pending')`
    );

    // 6. Create Fraud Reports
    console.log('Creating listings reports...');
    await dbRun(
      `INSERT INTO reports (user_id, item_type, item_id, reason, details, status)
       VALUES (4, 'property', 2, 'incorrect_information', 'The monthly rent is actually 800 GHS instead of 600 GHS listed.', 'pending')`
    );

    // 7. Create User Notifications
    console.log('Creating demo user notifications...');
    await dbRun(
      `INSERT INTO notifications (user_id, title, message, is_read)
       VALUES (2, 'Listing Approved', 'Your 2-Bedroom self-contained apartment is now active and featured.', 0)`
    );

    console.log('Database successfully seeded!');
  } catch (err) {
    console.error('Seeding failed:', err.message);
  }
};

seed();
