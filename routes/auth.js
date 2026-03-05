const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const db = require('../db/database');

const ADMIN_EMAILS = ['hr@forehedge.org'];

function genId() {
  return 'u_' + Date.now() + Math.random().toString(36).slice(2, 7);
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, dept, password } = req.body;
    if (!name || !email || !dept || !password)
      return res.status(400).json({ error: 'All fields are required.' });

    const emailLower = email.toLowerCase().trim();

    if (!emailLower.endsWith('@forehedge.org'))
      return res.status(400).json({ error: 'Only @forehedge.org email addresses are allowed.' });

    if (password.length < 6)
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(emailLower);
    if (existing)
      return res.status(400).json({ error: 'An account with this email already exists.' });

    const role = ADMIN_EMAILS.includes(emailLower) ? 'admin' : 'employee';
    const hash = await bcrypt.hash(password, 10);
    const id = genId();

    db.prepare(`
      INSERT INTO users (id, name, email, password, dept, role)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, name.trim(), emailLower, hash, dept, role);

    const user = db.prepare('SELECT id, name, email, dept, role FROM users WHERE id = ?').get(id);
    req.session.userId = user.id;
    res.json({ success: true, user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: 'Email and password are required.' });

    const emailLower = email.toLowerCase().trim();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(emailLower);
    if (!user)
      return res.status(401).json({ error: 'Invalid email or password.' });

    const match = await bcrypt.compare(password, user.password);
    if (!match)
      return res.status(401).json({ error: 'Invalid email or password.' });

    req.session.userId = user.id;
    res.json({
      success: true,
      user: { id: user.id, name: user.name, email: user.email, dept: user.dept, role: user.role }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  if (!req.session.userId)
    return res.status(401).json({ error: 'Not authenticated.' });

  const user = db.prepare('SELECT id, name, email, dept, role FROM users WHERE id = ?').get(req.session.userId);
  if (!user)
    return res.status(401).json({ error: 'User not found.' });

  res.json({ user });
});

module.exports = router;
