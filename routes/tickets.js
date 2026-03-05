const express = require('express');
const router = express.Router();
const db = require('../db/database');
const { emailNewTicket, emailAdminReply, emailTicketResolved, emailEmployeeReply } = require('./email');

function requireAuth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Not authenticated.' });
  const user = db.prepare('SELECT id, name, email, dept, role FROM users WHERE id = ?').get(req.session.userId);
  if (!user) return res.status(401).json({ error: 'User not found.' });
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
  next();
}

function genTicketId() {
  const count = db.prepare('SELECT COUNT(*) as c FROM tickets').get().c;
  return 'TKT-' + String(count + 1).padStart(3, '0');
}

function genMsgId() {
  return 'msg_' + Date.now() + Math.random().toString(36).slice(2, 6);
}

// GET /api/tickets — list tickets (employees see own, admins see all)
router.get('/', requireAuth, (req, res) => {
  let tickets;
  if (req.user.role === 'admin') {
    tickets = db.prepare('SELECT * FROM tickets ORDER BY updated_at DESC').all();
  } else {
    tickets = db.prepare('SELECT * FROM tickets WHERE employee_id = ? ORDER BY updated_at DESC').all(req.user.id);
  }

  // Attach message count
  const withCounts = tickets.map(t => {
    const msgCount = db.prepare('SELECT COUNT(*) as c FROM messages WHERE ticket_id = ?').get(t.id).c;
    const lastMsg = db.prepare('SELECT text FROM messages WHERE ticket_id = ? ORDER BY created_at DESC LIMIT 1').get(t.id);
    return { ...t, message_count: msgCount, preview: lastMsg?.text || '' };
  });

  res.json({ tickets: withCounts });
});

// GET /api/tickets/stats — admin stats
router.get('/stats', requireAuth, requireAdmin, (req, res) => {
  const total = db.prepare('SELECT COUNT(*) as c FROM tickets').get().c;
  const open = db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status='open'").get().c;
  const inprogress = db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status='inprogress'").get().c;
  const resolved = db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status='resolved'").get().c;
  const employees = db.prepare("SELECT COUNT(*) as c FROM users WHERE role='employee'").get().c;
  res.json({ total, open, inprogress, resolved, employees });
});

// GET /api/tickets/:id — single ticket with messages
router.get('/:id', requireAuth, (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });

  // Employees can only see own tickets
  if (req.user.role !== 'admin' && ticket.employee_id !== req.user.id)
    return res.status(403).json({ error: 'Access denied.' });

  const messages = db.prepare('SELECT * FROM messages WHERE ticket_id = ? ORDER BY created_at ASC').all(req.params.id);
  res.json({ ticket, messages });
});

// POST /api/tickets — create new ticket
router.post('/', requireAuth, async (req, res) => {
  try {
    const { title, category, message } = req.body;
    if (!title || !category || !message)
      return res.status(400).json({ error: 'Title, category and message are required.' });

    const validCategories = ['hr', 'pay', 'gen'];
    if (!validCategories.includes(category))
      return res.status(400).json({ error: 'Invalid category.' });

    const id = genTicketId();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO tickets (id, title, category, status, employee_id, employee_name, employee_email, created_at, updated_at)
      VALUES (?, ?, ?, 'open', ?, ?, ?, ?, ?)
    `).run(id, title.trim(), category, req.user.id, req.user.name, req.user.email, now, now);

    const msgId = genMsgId();
    db.prepare(`
      INSERT INTO messages (id, ticket_id, sender_type, sender_name, sender_email, text, created_at)
      VALUES (?, ?, 'employee', ?, ?, ?, ?)
    `).run(msgId, id, req.user.name, req.user.email, message.trim(), now);

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);

    // Send email to admins (non-blocking)
    emailNewTicket(ticket, message.trim()).catch(console.error);

    res.json({ success: true, ticket });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error.' });
  }
});

// POST /api/tickets/:id/reply — add a reply
router.post('/:id/reply', requireAuth, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim())
      return res.status(400).json({ error: 'Reply text is required.' });

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });

    if (req.user.role !== 'admin' && ticket.employee_id !== req.user.id)
      return res.status(403).json({ error: 'Access denied.' });

    if (ticket.status === 'resolved' || ticket.status === 'closed')
      return res.status(400).json({ error: 'Cannot reply to a resolved/closed ticket.' });

    const msgId = genMsgId();
    const now = new Date().toISOString();
    const isAdmin = req.user.role === 'admin';

    db.prepare(`
      INSERT INTO messages (id, ticket_id, sender_type, sender_name, sender_email, text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(msgId, ticket.id, isAdmin ? 'admin' : 'employee', req.user.name, req.user.email, text.trim(), now);

    // Update ticket status and timestamp
    const newStatus = isAdmin && ticket.status === 'open' ? 'inprogress' : ticket.status;
    db.prepare('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?').run(newStatus, now, ticket.id);

    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId);

    // Send emails (non-blocking)
    if (isAdmin) {
      emailAdminReply(ticket, text.trim(), req.user.name).catch(console.error);
    } else {
      emailEmployeeReply(ticket, text.trim()).catch(console.error);
    }

    res.json({ success: true, message: msg, newStatus });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error.' });
  }
});

// PATCH /api/tickets/:id/status — update status (admin only)
router.patch('/:id/status', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['open', 'inprogress', 'resolved', 'closed'];
    if (!validStatuses.includes(status))
      return res.status(400).json({ error: 'Invalid status.' });

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });

    const now = new Date().toISOString();
    db.prepare('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?').run(status, now, ticket.id);

    if (status === 'resolved') {
      emailTicketResolved(ticket, req.user.name).catch(console.error);
    }

    res.json({ success: true, status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error.' });
  }
});

// GET /api/tickets/admin/email-log — email log (admin only)
router.get('/admin/email-log', requireAuth, requireAdmin, (req, res) => {
  const logs = db.prepare('SELECT * FROM email_log ORDER BY created_at DESC LIMIT 100').all();
  res.json({ logs });
});

// GET /api/tickets/admin/employees — employee list (admin only)
router.get('/admin/employees', requireAuth, requireAdmin, (req, res) => {
  const employees = db.prepare("SELECT id, name, email, dept, role, created_at FROM users WHERE role='employee' ORDER BY created_at DESC").all();
  const withCounts = employees.map(e => {
    const count = db.prepare('SELECT COUNT(*) as c FROM tickets WHERE employee_id = ?').get(e.id).c;
    return { ...e, ticket_count: count };
  });
  res.json({ employees: withCounts });
});

module.exports = router;
