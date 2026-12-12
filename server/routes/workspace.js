const express = require('express');
const pool = require('../db');
const authenticate = require('../middleware/auth');

const validateWebsite = require('../utils/validateWebsite');
const router = express.Router();

router.use(authenticate);

// GET PERSONAL WORKSPACE
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, html, css, created_at, updated_at
       FROM workspaces
       WHERE user_id = $1`,
      [req.user.userId]
    );

    res.json({
      workspace: result.rows[0] || null,
    });
  } catch (err) {
    console.error('Get workspace error:', err);

    res.status(500).json({
      error: 'Failed to load workspace.',
    });
  }
});

// SAVE PERSONAL WORKSPACE
router.put('/', async (req, res) => {
  const { html, css } = req.body || {};

  if (typeof html !== 'string' ||
      typeof css !== 'string') {
    return res.status(400).json({
      error: 'HTML and CSS must be strings.',
    });
  }

  if (
    Buffer.byteLength(html, 'utf8') > 100000 ||
    Buffer.byteLength(css, 'utf8') > 50000
  ) {
    return res.status(400).json({
      error: 'Workspace exceeds the allowed size.',
    });
  }

  let validated;
  try {
    validated = validateWebsite(html, css);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  try {
    const result = await pool.query(
      `INSERT INTO workspaces (user_id, html, css)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id)
       DO UPDATE SET
         html = EXCLUDED.html,
         css = EXCLUDED.css,
         updated_at = NOW()
       RETURNING id, html, css, created_at, updated_at`,
      [req.user.userId, validated.html, validated.css]
    );

    res.json({
      message: 'Workspace saved successfully.',
      workspace: result.rows[0],
    });
  } catch (err) {
    console.error('Save workspace error:', err);

    res.status(500).json({
      error: 'Failed to save workspace.',
    });
  }
});

module.exports = router;