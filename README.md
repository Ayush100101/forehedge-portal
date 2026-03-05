# 🎫 Forehedge Support Portal

Internal ticket/query management system for Forehedge employees.

---

## ✅ What This Does

- Employees register with their `@forehedge.org` email and raise support tickets
- **Real emails** are sent to the 3 admins when a new ticket is raised
- Admins reply via their dashboard — reply is **emailed to the employee** automatically
- All tickets are stored in a shared database — everyone sees live data
- 3 admin accounts are pre-configured: `alex.t@forehedge.org`, `mayank.burthoki@forehedge.org`, `hr@forehedge.org`

---

## 🚀 Deploy to Railway (Free, 24/7)

### Step 1 — Push code to GitHub
```bash
cd forehedge
git init
git add .
git commit -m "Initial commit"
# Create a new repo on GitHub, then:
git remote add origin https://github.com/YOUR_USERNAME/forehedge-portal.git
git push -u origin main
```

### Step 2 — Deploy on Railway
1. Go to [railway.app](https://railway.app) → Sign up (free)
2. Click **New Project** → **Deploy from GitHub repo**
3. Select your `forehedge-portal` repo
4. Railway auto-detects Node.js and deploys it

### Step 3 — Add a Persistent Volume (for database)
1. In Railway dashboard → your service → **Settings** → **Volumes**
2. Add volume: Mount Path = `/data`
3. This keeps your database across deploys

### Step 4 — Set Environment Variables
In Railway dashboard → your service → **Variables**, add:

```
NODE_ENV=production
SESSION_SECRET=some-long-random-string-here-make-it-secure
APP_URL=https://your-app-name.up.railway.app
GMAIL_USER=your-gmail@gmail.com
GMAIL_PASS=your-16-char-app-password
DB_PATH=/data/forehedge.db
```

### Step 5 — Done! 🎉
Your app will be live at the Railway URL. Share it with your team.

---

## 📧 Setting Up Gmail for Real Emails

> You **cannot** use your regular Gmail password. You need an **App Password**.

1. Go to [myaccount.google.com](https://myaccount.google.com)
2. **Security** → Enable **2-Step Verification** (if not already on)
3. **Security** → Search "App passwords" → Create one
4. Select **Mail** → **Other (custom name)** → type `Forehedge Portal`
5. Copy the **16-character password** (looks like: `abcd efgh ijkl mnop`)
6. Set `GMAIL_PASS=abcdefghijklmnop` (no spaces) in Railway variables
7. Set `GMAIL_USER=your-gmail@gmail.com`

---

## 🖥 Running Locally

```bash
# Install dependencies
npm install

# Create .env file
cp .env.example .env
# Edit .env with your Gmail credentials

# Start the server
npm start
# or for development with auto-reload:
npm run dev

# Open in browser
open http://localhost:3000
```

---

## 🔐 Default Admin Accounts

| Email | Password |
|-------|----------|
| alex.t@forehedge.org | Admin@123 |
| mayank.burthoki@forehedge.org | Admin@123 |
| hr@forehedge.org | Admin@123 |

> Change passwords after first login (you can update them in the database or add a change-password feature).

---

## 📁 Project Structure

```
forehedge/
├── server.js           # Express server entry point
├── package.json
├── railway.toml        # Railway deployment config
├── .env.example        # Environment variables template
├── db/
│   └── database.js     # SQLite schema & seed
├── routes/
│   ├── auth.js         # Login, register, logout
│   ├── tickets.js      # Ticket CRUD + replies
│   └── email.js        # Nodemailer email service
└── public/
    └── index.html      # Full frontend SPA
```

---

## 🛠 Tech Stack

- **Backend**: Node.js + Express
- **Database**: SQLite (via better-sqlite3) — zero config, persists on Railway volume
- **Emails**: Nodemailer + Gmail SMTP
- **Sessions**: express-session (cookie-based)
- **Frontend**: Vanilla JS SPA (no framework needed)
- **Deployment**: Railway (free tier)
