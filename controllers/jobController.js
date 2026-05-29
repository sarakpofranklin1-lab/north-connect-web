import { dbGet, dbAll, dbRun } from '../db.js';

// Create a job posting
export const createJob = async (req, res) => {
  const {
    title, companyName, category, salary, employmentType,
    requirements, responsibilities, deadline, location, contactInfo
  } = req.body;

  if (!title || !companyName || !category || !employmentType || !location || !contactInfo) {
    return res.status(400).json({ message: 'Missing required job posting fields.' });
  }

  try {
    const result = await dbRun(
      `INSERT INTO jobs (
        employer_id, title, company_name, category, salary, employment_type,
        requirements, responsibilities, deadline, location, contact_info
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id, title, companyName, category, salary || 'Negotiable', employmentType,
        requirements || '', responsibilities || '', deadline || '', location, contactInfo
      ]
    );

    return res.status(201).json({
      message: 'Job listing posted successfully.',
      jobId: result.lastID
    });
  } catch (err) {
    console.error('Create job error:', err);
    return res.status(500).json({ message: 'Server error posting job.' });
  }
};

// Search job postings
export const getJobs = async (req, res) => {
  const { location, category, salaryMin, employmentType, featuredOnly } = req.query;

  let query = `
    SELECT j.*, u.verification_badge, u.is_verified
    FROM jobs j
    JOIN users u ON j.employer_id = u.id
    WHERE 1=1
  `;
  const params = [];

  if (location) {
    query += ' AND j.location LIKE ?';
    params.push(`%${location}%`);
  }
  if (category) {
    query += ' AND j.category = ?';
    params.push(category);
  }
  if (employmentType) {
    query += ' AND j.employment_type = ?';
    params.push(employmentType);
  }
  if (featuredOnly === 'true') {
    query += ' AND j.is_featured = 1';
  }

  query += ' ORDER BY j.is_featured DESC, j.created_at DESC';

  try {
    const jobs = await dbAll(query, params);
    const formatted = jobs.map(j => ({
      ...j,
      is_featured: j.is_featured === 1,
      is_verified: j.is_verified === 1
    }));
    return res.status(200).json(formatted);
  } catch (err) {
    console.error('Get jobs error:', err);
    return res.status(500).json({ message: 'Server error retrieving jobs.' });
  }
};

// Retrieve job details by ID (increment views)
export const getJobById = async (req, res) => {
  const { id } = req.params;

  try {
    const job = await dbGet(
      `SELECT j.*, u.verification_badge, u.is_verified
       FROM jobs j
       JOIN users u ON j.employer_id = u.id
       WHERE j.id = ?`,
      [id]
    );

    if (!job) {
      return res.status(404).json({ message: 'Job listing not found.' });
    }

    // Increment listing view count
    await dbRun('UPDATE jobs SET views = views + 1 WHERE id = ?', [id]);

    const formatted = {
      ...job,
      is_featured: job.is_featured === 1,
      is_verified: job.is_verified === 1
    };

    return res.status(200).json(formatted);
  } catch (err) {
    console.error('Get job by ID error:', err);
    return res.status(500).json({ message: 'Server error retrieving job details.' });
  }
};

// Submit job application
export const applyJob = async (req, res) => {
  const { jobId } = req.params;
  const { cvUrl, coverLetter } = req.body;

  if (!cvUrl) {
    return res.status(400).json({ message: 'CV URL is required to apply.' });
  }

  try {
    const job = await dbGet('SELECT employer_id, title FROM jobs WHERE id = ?', [jobId]);
    if (!job) {
      return res.status(404).json({ message: 'Job posting not found.' });
    }

    // Check if user already applied
    const applied = await dbGet(
      'SELECT id FROM applications WHERE job_id = ? AND seeker_id = ?',
      [jobId, req.user.id]
    );
    if (applied) {
      return res.status(400).json({ message: 'You have already applied for this job.' });
    }

    await dbRun(
      'INSERT INTO applications (job_id, seeker_id, cv_url, cover_letter) VALUES (?, ?, ?, ?)',
      [jobId, req.user.id, cvUrl, coverLetter || '']
    );

    // Notify the employer
    await dbRun(
      'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
      [
        job.employer_id,
        'New Job Application',
        `A job seeker has applied for your job listing: "${job.title}".`
      ]
    );

    return res.status(201).json({ message: 'Application submitted successfully.' });
  } catch (err) {
    console.error('Apply job error:', err);
    return res.status(500).json({ message: 'Server error submitting application.' });
  }
};

// Get job applications (Recruiter: view applications for their jobs; Seeker: view their own applications)
export const getApplications = async (req, res) => {
  try {
    if (req.user.role === 'employer') {
      // Return applications for jobs created by this employer
      const applications = await dbAll(
        `SELECT a.*, j.title as job_title, p.full_name as applicant_name, u.phone as applicant_phone, u.email as applicant_email
         FROM applications a
         JOIN jobs j ON a.job_id = j.id
         JOIN users u ON a.seeker_id = u.id
         JOIN profiles p ON u.id = p.user_id
         WHERE j.employer_id = ?
         ORDER BY a.created_at DESC`,
        [req.user.id]
      );
      return res.status(200).json(applications);
    } else if (req.user.role === 'job_seeker') {
      // Return applications sent by this job seeker
      const applications = await dbAll(
        `SELECT a.*, j.title as job_title, j.company_name, j.location, j.salary
         FROM applications a
         JOIN jobs j ON a.job_id = j.id
         WHERE a.seeker_id = ?
         ORDER BY a.created_at DESC`,
        [req.user.id]
      );
      return res.status(200).json(applications);
    } else if (req.user.role === 'admin') {
      // Return all applications
      const applications = await dbAll(
        `SELECT a.*, j.title as job_title, j.company_name, p.full_name as applicant_name
         FROM applications a
         JOIN jobs j ON a.job_id = j.id
         JOIN users u ON a.seeker_id = u.id
         JOIN profiles p ON u.id = p.user_id
         ORDER BY a.created_at DESC`
      );
      return res.status(200).json(applications);
    }

    return res.status(403).json({ message: 'Unauthorized role access.' });
  } catch (err) {
    console.error('Get applications error:', err);
    return res.status(500).json({ message: 'Server error retrieving applications.' });
  }
};

// Update application status (recruiter or admin)
export const updateApplicationStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body; // 'reviewed', 'accepted', 'rejected'

  if (!['reviewed', 'accepted', 'rejected'].includes(status)) {
    return res.status(400).json({ message: 'Invalid application status.' });
  }

  try {
    const app = await dbGet(
      `SELECT a.*, j.employer_id, j.title as job_title FROM applications a
       JOIN jobs j ON a.job_id = j.id
       WHERE a.id = ?`,
      [id]
    );

    if (!app) {
      return res.status(404).json({ message: 'Application not found.' });
    }

    if (app.employer_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized action.' });
    }

    await dbRun('UPDATE applications SET status = ? WHERE id = ?', [status, id]);

    // Send push notification simulation
    await dbRun(
      'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
      [
        app.seeker_id,
        'Application Update',
        `Your application for "${app.job_title}" has been marked as "${status}".`
      ]
    );

    return res.status(200).json({ message: `Application status updated to ${status}.` });
  } catch (err) {
    console.error('Update status error:', err);
    return res.status(500).json({ message: 'Server error updating status.' });
  }
};
