const nodemailer = require('nodemailer');
const db = require('../db/database');

const ADMIN_EMAILS = ['hr@forehedge.org'];

// ── TRANSPORTER ─────────────────────────────────────────
function createTransporter() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_PASS, // App Password (not regular password)
    },
  });
}

// ── LOG EMAIL TO DB ──────────────────────────────────────
function logEmail(toArr, subject, body, type, status = 'sent') {
  db.prepare(`
    INSERT INTO email_log (to_addresses, subject, body, type, status)
    VALUES (?, ?, ?, ?, ?)
  `).run(JSON.stringify(toArr), subject, body || '', type, status);
}

// ── SEND EMAIL ───────────────────────────────────────────
async function sendEmail(to, subject, html, type) {
  const toArr = Array.isArray(to) ? to : [to];

  // Always log the attempt
  logEmail(toArr, subject, html, type, 'pending');

  if (!process.env.GMAIL_USER || !process.env.GMAIL_PASS) {
    console.log(`[EMAIL SKIPPED - no credentials] To: ${toArr.join(', ')} | ${subject}`);
    logEmail(toArr, subject, html, type, 'skipped_no_config');
    return;
  }

  try {
    const transporter = createTransporter();
    await transporter.sendMail({
      from: `"Forehedge Portal" <${process.env.GMAIL_USER}>`,
      to: toArr.join(', '),
      subject,
      html,
    });
    // Update status to sent
    db.prepare(`UPDATE email_log SET status='sent' WHERE rowid=(SELECT MAX(rowid) FROM email_log)`).run();
    console.log(`[EMAIL SENT] To: ${toArr.join(', ')} | ${subject}`);
  } catch (err) {
    console.error('[EMAIL ERROR]', err.message);
    db.prepare(`UPDATE email_log SET status='failed' WHERE rowid=(SELECT MAX(rowid) FROM email_log)`).run();
  }
}

// ── EMAIL TEMPLATES ──────────────────────────────────────
function baseTemplate(content) {
  return `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;background:#f4f6fb;padding:20px">
    <div style="background:#0a0c10;padding:18px 24px;border-radius:10px 10px 0 0;display:flex;align-items:center">
      <span style="font-family:Arial;font-size:1.3rem;font-weight:900;color:#fff;letter-spacing:-1px">
        Fore<span style="color:#4f8eff">hedge</span>
      </span>
      <span style="color:#6b7694;font-size:.8rem;margin-left:12px">Internal Support Portal</span>
    </div>
    <div style="background:#fff;padding:28px 24px;border-radius:0 0 10px 10px;border:1px solid #e2e8f0;border-top:none">
      ${content}
    </div>
    <div style="text-align:center;font-size:.75rem;color:#94a3b8;margin-top:14px">
      Forehedge Internal Portal · This is an automated message, please do not reply directly.
    </div>
  </div>`;
}

// New ticket → notify admins
async function emailNewTicket(ticket, firstMessage) {
  const categoryLabels = { hr: 'HR / Personal', pay: 'Payroll / Finance', gen: 'General Query' };
  const catLabel = categoryLabels[ticket.category] || ticket.category;

  const html = baseTemplate(`
    <h2 style="color:#0a0c10;font-size:1.2rem;margin:0 0 16px">🎫 New Support Ticket Raised</h2>
    <table style="width:100%;border-collapse:collapse;margin-bottom:20px">
      <tr><td style="padding:8px 0;color:#64748b;font-size:.85rem;width:120px">Ticket ID</td><td style="padding:8px 0;font-weight:600;color:#1e293b">${ticket.id}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:.85rem">Employee</td><td style="padding:8px 0;color:#1e293b">${ticket.employee_name}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:.85rem">Email</td><td style="padding:8px 0;color:#1e293b">${ticket.employee_email}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:.85rem">Category</td><td style="padding:8px 0;color:#1e293b">${catLabel}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:.85rem">Subject</td><td style="padding:8px 0;font-weight:600;color:#1e293b">${ticket.title}</td></tr>
    </table>
    <div style="background:#f8fafc;border-left:3px solid #4f8eff;padding:14px 16px;border-radius:0 6px 6px 0;margin-bottom:24px">
      <div style="font-size:.78rem;color:#64748b;margin-bottom:6px;font-weight:600">MESSAGE</div>
      <div style="color:#334155;line-height:1.6;font-size:.9rem">${firstMessage.replace(/\n/g, '<br>')}</div>
    </div>
    <a href="${process.env.APP_URL || 'http://localhost:3000'}/dashboard" 
       style="display:inline-block;background:#4f8eff;color:#fff;text-decoration:none;padding:11px 22px;border-radius:7px;font-weight:700;font-size:.88rem">
      View & Reply in Dashboard →
    </a>
  `);

  await sendEmail(ADMIN_EMAILS, `[${ticket.id}] New Ticket: ${ticket.title}`, html, 'new_ticket');
}

// Admin reply → notify employee
async function emailAdminReply(ticket, replyText, adminName) {
  const html = baseTemplate(`
    <h2 style="color:#0a0c10;font-size:1.2rem;margin:0 0 6px">💬 You have a reply on your ticket</h2>
    <p style="color:#64748b;font-size:.85rem;margin:0 0 20px">Ticket: <b style="color:#1e293b">[${ticket.id}] ${ticket.title}</b></p>
    <div style="background:#f8fafc;border-left:3px solid #7c3aed;padding:14px 16px;border-radius:0 6px 6px 0;margin-bottom:24px">
      <div style="font-size:.78rem;color:#64748b;margin-bottom:6px;font-weight:600">REPLY FROM ${adminName.toUpperCase()}</div>
      <div style="color:#334155;line-height:1.6;font-size:.9rem">${replyText.replace(/\n/g, '<br>')}</div>
    </div>
    <a href="${process.env.APP_URL || 'http://localhost:3000'}/dashboard"
       style="display:inline-block;background:#4f8eff;color:#fff;text-decoration:none;padding:11px 22px;border-radius:7px;font-weight:700;font-size:.88rem">
      View Ticket & Reply →
    </a>
    <p style="margin-top:20px;font-size:.8rem;color:#94a3b8">
      You can also reply directly through the Forehedge Portal.
    </p>
  `);

  await sendEmail(ticket.employee_email, `[${ticket.id}] Re: ${ticket.title}`, html, 'admin_reply');
}

// Ticket resolved → notify employee
async function emailTicketResolved(ticket, adminName) {
  const html = baseTemplate(`
    <h2 style="color:#0a0c10;font-size:1.2rem;margin:0 0 6px">✅ Your ticket has been resolved</h2>
    <p style="color:#64748b;font-size:.85rem;margin:0 0 20px">Ticket: <b style="color:#1e293b">[${ticket.id}] ${ticket.title}</b></p>
    <div style="background:#f0fdf4;border-left:3px solid #22c55e;padding:14px 16px;border-radius:0 6px 6px 0;margin-bottom:24px">
      <div style="color:#166534;line-height:1.6;font-size:.9rem">
        Your ticket has been marked as <b>Resolved</b> by ${adminName}.<br>
        If you still have questions, you can reopen this ticket from the portal.
      </div>
    </div>
    <a href="${process.env.APP_URL || 'http://localhost:3000'}/dashboard"
       style="display:inline-block;background:#4f8eff;color:#fff;text-decoration:none;padding:11px 22px;border-radius:7px;font-weight:700;font-size:.88rem">
      View in Portal →
    </a>
  `);

  await sendEmail(ticket.employee_email, `[${ticket.id}] Resolved: ${ticket.title}`, html, 'ticket_resolved');
}

// Employee reply → notify admins
async function emailEmployeeReply(ticket, replyText) {
  const html = baseTemplate(`
    <h2 style="color:#0a0c10;font-size:1.2rem;margin:0 0 6px">🔄 Employee replied on ticket</h2>
    <p style="color:#64748b;font-size:.85rem;margin:0 0 20px">Ticket: <b style="color:#1e293b">[${ticket.id}] ${ticket.title}</b></p>
    <div style="background:#f8fafc;border-left:3px solid #f59e0b;padding:14px 16px;border-radius:0 6px 6px 0;margin-bottom:24px">
      <div style="font-size:.78rem;color:#64748b;margin-bottom:6px;font-weight:600">REPLY FROM ${ticket.employee_name.toUpperCase()}</div>
      <div style="color:#334155;line-height:1.6;font-size:.9rem">${replyText.replace(/\n/g, '<br>')}</div>
    </div>
    <a href="${process.env.APP_URL || 'http://localhost:3000'}/dashboard"
       style="display:inline-block;background:#4f8eff;color:#fff;text-decoration:none;padding:11px 22px;border-radius:7px;font-weight:700;font-size:.88rem">
      View & Reply in Dashboard →
    </a>
  `);

  await sendEmail(ADMIN_EMAILS, `[${ticket.id}] Employee Reply: ${ticket.title}`, html, 'employee_reply');
}

module.exports = { emailNewTicket, emailAdminReply, emailTicketResolved, emailEmployeeReply };
