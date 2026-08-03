const express = require('express');
const router = express.Router();
const sharp = require('sharp');
const db = require('../db/database');

const MAX_AVATAR_SIZE = 2 * 1024 * 1024; // 2 MB decoded
const AVATAR_WIDTH = 256;
const AVATAR_HEIGHT = 256;
const JPEG_QUALITY = 80;
const ALLOWED_MIME_TYPES = ['jpeg', 'jpg', 'png', 'gif', 'webp'];
const AVATAR_DATA_URL_ERROR = 'Avatar must be a base64 image data URL';

// Ensure a single profile row exists
function ensureProfile() {
  const existing = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();
  if (!existing) {
    db.prepare('INSERT INTO user_profile (id) VALUES (1)').run();
  }
}

/**
 * Validate and compress an avatar image.
 * @param {string} avatar - Base64 data URL of the image.
 * @returns {Promise<string>} Compressed base64 JPEG data URL.
 */
async function processAvatar(avatar) {
  if (!avatar || avatar === '') {
    return avatar;
  }

  if (!avatar.startsWith('data:image')) {
    throw new Error(AVATAR_DATA_URL_ERROR);
  }

  const matches = avatar.match(/^data:image\/([a-zA-Z0-9.+]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) {
    throw new Error('Invalid image format');
  }

  const mimeType = matches[1].toLowerCase();
  if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
    throw new Error(`Unsupported image format: ${mimeType}. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`);
  }

  const buffer = Buffer.from(matches[2], 'base64');

  if (buffer.length > MAX_AVATAR_SIZE) {
    throw new Error(`Image exceeds ${MAX_AVATAR_SIZE / 1024 / 1024} MB limit`);
  }

  const processedBuffer = await sharp(buffer)
    .resize(AVATAR_WIDTH, AVATAR_HEIGHT, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: JPEG_QUALITY, progressive: true })
    .toBuffer();

  return `data:image/jpeg;base64,${processedBuffer.toString('base64')}`;
}

// Get profile
router.get('/', (req, res) => {
  ensureProfile();
  const profile = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();
  res.json(profile);
});

// Update profile
router.put('/', async (req, res) => {
  const { display_name, email, avatar } = req.body;
  ensureProfile();

  const existing = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();

  let newAvatar = avatar !== undefined ? avatar : existing.avatar;

  if (avatar && avatar.startsWith('data:image')) {
    try {
      newAvatar = await processAvatar(avatar);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  } else if (avatar !== undefined && avatar !== null && avatar !== '') {
    return res.status(400).json({ error: AVATAR_DATA_URL_ERROR });
  }

  const newDisplayName = display_name !== undefined ? display_name : existing.display_name;
  const newEmail = email !== undefined ? email : existing.email;

  try {
    db.prepare(
      "UPDATE user_profile SET display_name = ?, email = ?, avatar = ?, updated_at = datetime('now') WHERE id = 1"
    ).run(newDisplayName, newEmail, newAvatar);

    const profile = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();
    res.json(profile);
  } catch (error) {
    console.error('Failed to save profile:', error);
    const response = { error: 'Failed to save profile' };
    if (process.env.NODE_ENV !== 'production') {
      response.details = error.message;
    }
    return res.status(500).json(response);
  }
});

module.exports = router;
