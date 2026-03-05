require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ── MIDDLEWARE ───────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// FIX: secure:false works on both HTTP (local) and HTTPS (Railway)
// secure:true blocks cookies on plain HTTP → causes "load failed" on login
app.use(session({
  secret: process.env.SESSION_SECRET || 'forehedge-dev-secret-key-do-not-use-in-prod',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false,       // must be false for local HTTP; Railway handles HTTPS at proxy level
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  }
}));

// ── STATIC FILES ─────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── API ROUTES ───────────────────────────────────────────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/tickets', require('./routes/tickets'));

// ── GLOBAL ERROR HANDLER ─────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[ERROR]', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});

// ── SPA FALLBACK ─────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── START ────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('\n🚀 Forehedge Portal running at http://localhost:' + PORT);
  console.log('   Environment : ' + (process.env.NODE_ENV || 'development'));
  console.log('   Gmail       : ' + (process.env.GMAIL_USER ? '✅ ' + process.env.GMAIL_USER : '⚠️  Not configured — emails will be skipped'));
  console.log('   Database    : ' + (process.env.DB_PATH || path.join(__dirname, 'data', 'forehedge.db')) + '\n');
});
