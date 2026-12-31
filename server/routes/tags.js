const express = require('express');
const crypto = require('node:crypto');
const { db } = require('../db');
const { requireAuth, requireUnlocked } = require('../auth');

const router = express.Router();
router.use(requireAuth, requireUnlocked);

router.get('/tags', (req, res) => {
  const rows = db
    .prepare(`
      SELECT t.id, t.name, t.color, t.created_at,
        (
          SELECT COUNT(*)
          FROM entry_tags et
          INNER JOIN entries e ON e.id = et.entry_id
          WHERE et.tag_id = t.id AND e.deleted_at IS NULL
        ) AS entry_count
      FROM tags t
      WHERE t.user_id = ?
      ORDER BY t.name COLLATE NOCASE ASC
    `)
    .all(req.user.id);

  return res.json({
    tags: rows.map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color,
      entryCount: Number(r.entry_count || 0),
      createdAt: r.created_at,
    })),
  });
});

router.post('/tags', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 48);
  const color = String(req.body?.color || '#7c5cbf').trim();
  if (!name) {
    return res.status(400).json({ error: 'Tag name is required.' });
  }
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#7c5cbf';
  const existing = db
    .prepare(`SELECT id FROM tags WHERE user_id = ? AND lower(name) = lower(?)`)
    .get(req.user.id, name);
  if (existing) {
    return res.status(409).json({ error: 'A tag with that name already exists.' });
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  db.prepare(`INSERT INTO tags (id, user_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)`).run(
    id,
    req.user.id,
    name,
    safeColor,
    nowIso
  );

  return res.status(201).json({
    tag: { id, name, color: safeColor, entryCount: 0, createdAt: nowIso },
  });
});

router.patch('/tags/:id', (req, res) => {
  const existing = db
    .prepare(`SELECT * FROM tags WHERE id = ? AND user_id = ?`)
    .get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Tag not found' });

  const fields = [];
  const params = [];

  if (typeof req.body?.name === 'string' && req.body.name.trim()) {
    const newName = req.body.name.trim().slice(0, 48);
    const conflict = db
      .prepare(`SELECT id FROM tags WHERE user_id = ? AND lower(name) = lower(?) AND id != ?`)
      .get(req.user.id, newName, existing.id);
    if (conflict) {
      return res.status(409).json({ error: 'Another tag already uses that name.' });
    }
    fields.push('name = ?');
    params.push(newName);
  }
  if (typeof req.body?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.color)) {
    fields.push('color = ?');
    params.push(req.body.color);
  }

  if (fields.length > 0) {
    params.push(existing.id, req.user.id);
    db.prepare(`UPDATE tags SET ${fields.join(', ')} WHERE id = ? AND user_id = ?`).run(...params);
  }

  const updated = db.prepare(`SELECT * FROM tags WHERE id = ?`).get(existing.id);
  const count = db
    .prepare(`
      SELECT COUNT(*) AS cnt FROM entry_tags et
      INNER JOIN entries e ON e.id = et.entry_id
      WHERE et.tag_id = ? AND e.deleted_at IS NULL
    `)
    .get(existing.id).cnt;

  return res.json({
    tag: {
      id: updated.id,
      name: updated.name,
      color: updated.color,
      entryCount: Number(count || 0),
      createdAt: updated.created_at,
    },
  });
});

router.delete('/tags/:id', (req, res) => {
  const result = db
    .prepare(`DELETE FROM tags WHERE id = ? AND user_id = ?`)
    .run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: 'Tag not found' });
  return res.json({ ok: true });
});

module.exports = router;
