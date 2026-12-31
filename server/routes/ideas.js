const express = require('express');
const crypto = require('node:crypto');
const { db } = require('../db');
const { requireAuth, requireUnlocked } = require('../auth');

const router = express.Router();
router.use(requireAuth, requireUnlocked);

router.get('/ideas', (req, res) => {
  const rows = db
    .prepare(`SELECT id, category, message, rating, created_at FROM ideas WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(req.user.id);
  return res.json({
    ideas: rows.map((r) => ({
      id: r.id,
      category: r.category,
      message: r.message,
      rating: r.rating,
      createdAt: r.created_at,
    })),
  });
});

router.post('/ideas', (req, res) => {
  const message = String(req.body?.message || '').trim().slice(0, 2000);
  const category = ['idea', 'contact', 'translation', 'rating'].includes(req.body?.category)
    ? req.body.category
    : 'idea';
  const rating =
    typeof req.body?.rating === 'number' && req.body.rating >= 1 && req.body.rating <= 5
      ? Math.round(req.body.rating)
      : null;

  if (!message && rating === null) {
    return res.status(400).json({ error: 'Please write a message first.' });
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  db.prepare(`INSERT INTO ideas (id, user_id, category, message, rating, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    id,
    req.user.id,
    category,
    message || `Rated ${rating}/5 stars`,
    rating,
    nowIso
  );

  return res.status(201).json({
    idea: { id, category, message: message || `Rated ${rating}/5 stars`, rating, createdAt: nowIso },
  });
});

module.exports = router;
