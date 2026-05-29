import { dbGet, dbAll, dbRun } from '../db.js';

// Create property listing
export const createProperty = async (req, res) => {
  const {
    title, type, rentMonthly, advanceMonths, region, city, area,
    description, bedrooms, bathrooms, amenities, gpsLocation,
    contactNumber, whatsappNumber, images
  } = req.body;

  // Validation
  if (!title || !type || !rentMonthly || !region || !city || !area || !contactNumber || !whatsappNumber) {
    return res.status(400).json({ message: 'Missing required property listing fields.' });
  }

  // Enforce Max 20 photos
  let imgArray = [];
  if (images) {
    imgArray = Array.isArray(images) ? images : JSON.parse(images || '[]');
    if (imgArray.length > 20) {
      return res.status(400).json({ message: 'Maximum of 20 images allowed.' });
    }
  }

  try {
    const result = await dbRun(
      `INSERT INTO properties (
        landlord_id, title, type, rent_monthly, advance_months, region, city, area,
        description, bedrooms, bathrooms, amenities, gps_location, contact_number, whatsapp_number, images
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id, title, type, rentMonthly, advanceMonths || 1, region, city, area,
        description || '', bedrooms || 1, bathrooms || 1,
        Array.isArray(amenities) ? amenities.join(',') : (amenities || ''),
        gpsLocation || '', contactNumber, whatsappNumber, JSON.stringify(imgArray)
      ]
    );

    return res.status(201).json({
      message: 'Property listing created successfully.',
      propertyId: result.lastID
    });
  } catch (err) {
    console.error('Create property error:', err);
    return res.status(500).json({ message: 'Server error creating listing.' });
  }
};

// Search properties with filters
export const getProperties = async (req, res) => {
  const { region, city, type, bedrooms, rentMin, rentMax, verifiedOnly, featuredOnly } = req.query;

  let query = `
    SELECT p.*, u.verification_badge, u.is_verified 
    FROM properties p 
    JOIN users u ON p.landlord_id = u.id 
    WHERE p.is_rented = 0
  `;
  const params = [];

  if (region) {
    query += ' AND p.region = ?';
    params.push(region);
  }
  if (city) {
    query += ' AND p.city LIKE ?';
    params.push(`%${city}%`);
  }
  if (type) {
    query += ' AND p.type = ?';
    params.push(type);
  }
  if (bedrooms) {
    query += ' AND p.bedrooms = ?';
    params.push(parseInt(bedrooms));
  }
  if (rentMin) {
    query += ' AND p.rent_monthly >= ?';
    params.push(parseFloat(rentMin));
  }
  if (rentMax) {
    query += ' AND p.rent_monthly <= ?';
    params.push(parseFloat(rentMax));
  }
  if (verifiedOnly === 'true') {
    query += " AND u.verification_badge = 'verified_landlord'";
  }
  if (featuredOnly === 'true') {
    query += ' AND p.is_featured = 1';
  }

  // Order featured listings first, then recent ones
  query += ' ORDER BY p.is_featured DESC, p.created_at DESC';

  try {
    const properties = await dbAll(query, params);
    
    // Parse images array for client
    const formatted = properties.map(p => ({
      ...p,
      is_rented: p.is_rented === 1,
      is_featured: p.is_featured === 1,
      is_verified: p.is_verified === 1,
      images: JSON.parse(p.images || '[]')
    }));

    return res.status(200).json(formatted);
  } catch (err) {
    console.error('Get properties error:', err);
    return res.status(500).json({ message: 'Server error retrieving properties.' });
  }
};

// Retrieve property details by ID (increment views)
export const getPropertyById = async (req, res) => {
  const { id } = req.params;

  try {
    const property = await dbGet(
      `SELECT p.*, u.verification_badge, u.is_verified, pr.full_name as landlord_name, pr.avatar_url
       FROM properties p
       JOIN users u ON p.landlord_id = u.id
       JOIN profiles pr ON u.id = pr.user_id
       WHERE p.id = ?`,
      [id]
    );

    if (!property) {
      return res.status(404).json({ message: 'Property listing not found.' });
    }

    // Increment listing view count
    await dbRun('UPDATE properties SET views = views + 1 WHERE id = ?', [id]);

    const formatted = {
      ...property,
      is_rented: property.is_rented === 1,
      is_featured: property.is_featured === 1,
      is_verified: property.is_verified === 1,
      images: JSON.parse(property.images || '[]'),
      amenities: property.amenities ? property.amenities.split(',') : []
    };

    return res.status(200).json(formatted);
  } catch (err) {
    console.error('Get property by ID error:', err);
    return res.status(500).json({ message: 'Server error fetching property details.' });
  }
};

// Update property listing
export const updateProperty = async (req, res) => {
  const { id } = req.params;
  const {
    title, type, rentMonthly, advanceMonths, region, city, area,
    description, bedrooms, bathrooms, amenities, gpsLocation,
    contactNumber, whatsappNumber, images
  } = req.body;

  try {
    const existing = await dbGet('SELECT landlord_id FROM properties WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ message: 'Property listing not found.' });
    }

    // Authorization check
    if (existing.landlord_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized action.' });
    }

    let imgString = undefined;
    if (images) {
      const imgArray = Array.isArray(images) ? images : JSON.parse(images || '[]');
      if (imgArray.length > 20) {
        return res.status(400).json({ message: 'Maximum of 20 images allowed.' });
      }
      imgString = JSON.stringify(imgArray);
    }

    await dbRun(
      `UPDATE properties SET
        title = COALESCE(?, title),
        type = COALESCE(?, type),
        rent_monthly = COALESCE(?, rent_monthly),
        advance_months = COALESCE(?, advance_months),
        region = COALESCE(?, region),
        city = COALESCE(?, city),
        area = COALESCE(?, area),
        description = COALESCE(?, description),
        bedrooms = COALESCE(?, bedrooms),
        bathrooms = COALESCE(?, bathrooms),
        amenities = COALESCE(?, amenities),
        gps_location = COALESCE(?, gps_location),
        contact_number = COALESCE(?, contact_number),
        whatsapp_number = COALESCE(?, whatsapp_number),
        images = COALESCE(?, images)
      WHERE id = ?`,
      [
        title, type, rentMonthly, advanceMonths, region, city, area,
        description, bedrooms, bathrooms,
        Array.isArray(amenities) ? amenities.join(',') : amenities,
        gpsLocation, contactNumber, whatsappNumber, imgString, id
      ]
    );

    return res.status(200).json({ message: 'Property listing updated successfully.' });
  } catch (err) {
    console.error('Update property error:', err);
    return res.status(500).json({ message: 'Server error updating property.' });
  }
};

// Toggle rented status
export const toggleRented = async (req, res) => {
  const { id } = req.params;
  const { isRented } = req.body; // boolean

  try {
    const existing = await dbGet('SELECT landlord_id FROM properties WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ message: 'Property listing not found.' });
    }

    if (existing.landlord_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized action.' });
    }

    await dbRun(
      'UPDATE properties SET is_rented = ? WHERE id = ?',
      [isRented ? 1 : 0, id]
    );

    return res.status(200).json({
      message: `Property marked as ${isRented ? 'rented' : 'available'}.`
    });
  } catch (err) {
    console.error('Toggle rented error:', err);
    return res.status(500).json({ message: 'Server error updating rented status.' });
  }
};
