# 🤖 Telegram Project Schedule Bot

A serverless Node.js Telegram Bot deployed on **Vercel** that fetches bi-weekly project schedules for team members from **Supabase (PostgreSQL)** and sends formatted schedule updates in Indonesian. Designed for zero-cost, high-scalability performance serving 133+ team members.

---

## ✨ Features

- ⚡ **Serverless & Ultra-Fast**: Runs on Vercel Serverless Functions with zero idle cost.
- 🗄️ **Supabase REST API**: Direct querying via PostgREST with dynamic date filtering.
- 🔍 **Partial & Exact Match Modes**: 
  - **Partial Search**: `fernando` -> matches `Fernando`, `Vicko Fernando`, etc. (`ilike.*query*`)
  - **Exact Search**: `'fernando'` or `"fernando"` -> matches only exact name `Fernando` (`ilike.query`)
- 🚀 **Quick Schedule Filters**: Instant schedule lookup commands:
  - `/today` or `hari ini`: Schedules for Today
  - `/tomorrow` or `besok`: Schedules for Tomorrow
  - `/weekend`: Schedules for Saturday & Sunday
  - `/thisweek`: Schedules for Monday through Sunday of current week
- 📊 **Project Search (`/project <NamaProject>`)**: Look up team members assigned to a specific project over the next 4 weeks (e.g. `/project PASGAR`).
- 👥 **Multi-Watchlist (`/watch Nama1, Nama2`)**: Track multiple team members in a single watchlist. Use `/watchlist` to view combined team schedules, or subscribe via `/remind` to receive combined daily updates at 18:00 WIB.
- 📱 **Telegram Mini App (TMA)**: Interactive, mobile-optimized Web App UI embedded directly inside Telegram (`https://weekend-schedule-psi.vercel.app/app`). Features live search, filter chips, dark mode theme sync, and one-click `.ics` exports!
- 📆 **Calendar Export (`/export <Nama>`)**: Generates and attaches an iCalendar (`.ics`) file. Tap to import project schedules directly into Google Calendar or Apple Calendar!
- 📅 **Smart Date Grouping**: Automatically combines multiple project assignments on the same day into a single clean line.
- ⏰ **Automated Daily Reminders**: Powered by **Vercel KV / Upstash Redis** and **Vercel Cron**. Users can subscribe to automated daily schedule notifications sent every day at 18:00 WIB (`/remind <Nama>`).
- 🌐 **Indonesian Localization**: Strict UTC date parsing preventing timezone shifting (`Senin, 3 Agustus 2026`).
- 🛠️ **Local Testing Utilities**: Built-in dev server (`npm run dev`) and CLI test runner (`npm run test:local <name>`).

---

## 📐 System Architecture

```
[ Telegram User ] ---> (Sends Name / Command)
                          │
                          ▼
            [ Vercel Serverless Function ]
                 (/api/webhook.js)
                          │
                          ├─► Case 1: Command (e.g., /start, /help)
                          │    └─► Return usage instructions
                          │
                          └─► Case 2: Name Query (e.g., "Hanif")
                               │
                               ▼
                    [ Supabase REST API ]
     (Query: Monday of current week to Sunday 4 weeks ahead)
                               │
                               ▼
                [ Message Builder / Formatter ]
    Format: {Employee Name} - {Project 1}, {Project 2} | {Hari}, {Tanggal}
                               │
                               ▼
                    [ Telegram API SendMessage ]
```

---

## 💬 Message Response Formats

### 1. Match Found (Grouped by Date)
```text
Schedule Found For Naufal:
Sultan Naufal Abdillah - PASGAR PH, PASGAR ID, PASGAR KSA | Senin, 3 Agustus 2026
```

### 2. Not Found
```text
Sorry, no schedule found for 'Naufal'.
```

### 3. Bot Command (`/start`, `/help`)
```text
Please type your name directly without any slashes to search for your schedule. Example: Hanif
```

---

## 🛠️ Local Development & Testing

### 1. Prerequisites
- **Node.js**: v18.0.0 or higher

### 2. Environment Variables Setup
Create a `.env` file in the root directory:

```env
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
SUPABASE_URL=https://your-supabase-project.supabase.co
SUPABASE_API_KEY=your_supabase_anon_key
SUPABASE_AUTHORIZATION_KEY=Bearer your_supabase_anon_key
```

### 3. Local CLI Test
Test queries directly in your terminal without starting a server:

```bash
# Test a name search query
npm run test:local Hanif

# Test a bot command
npm run test:local /start
```

### 4. Local HTTP Server
Run a local HTTP server simulating the Vercel webhook endpoint at `http://localhost:3000/api/webhook`:

```bash
npm run dev
```

---

## ☁️ Vercel Deployment Guide

1. **Import Repository to Vercel**:
   Connect your GitHub repository to [Vercel](https://vercel.com/new).

2. **Configure Environment Variables**:
   Add the following variables under **Settings > Environment Variables**:
   - `TELEGRAM_BOT_TOKEN`
   - `SUPABASE_URL`
   - `SUPABASE_API_KEY`
   - `SUPABASE_AUTHORIZATION_KEY`
   - `TELEGRAM_SECRET_TOKEN` *(Optional Security Token for Telegram Webhook)*
   - `CRON_SECRET` *(Optional Security Token for Vercel Cron)*
   - `API_SECRET_TOKEN` *(Optional Security Token for REST API)*

3. **Register Telegram Webhook (With Secret Token Protection)**:
   After deployment succeeds, register your Vercel URL with Telegram using secret token protection:

   ```text
   https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<YOUR-VERCEL-DOMAIN>.vercel.app/api/webhook&secret_token=<YOUR_TELEGRAM_SECRET_TOKEN>
   ```

---

## 📂 Directory Structure

```text
.
├── api/
│   ├── webhook.js        # Vercel Serverless Webhook Route Handler
│   └── cron.js           # Vercel Cron Job Handler (18:00 WIB Daily)
├── lib/
│   ├── dates.js          # Date calculation & Indonesian localization helpers
│   ├── http.js           # Lightweight HTTP response polyfill
│   ├── redis.js          # Upstash Redis / Vercel KV REST API client
│   ├── supabase.js       # Supabase PostgREST data access layer
│   └── telegram.js       # Telegram API, message formatting & parallel fetch helpers
├── .env.example          # Sample environment variables template
├── .gitignore            # Git ignore file (excludes secrets & dependencies)
├── package.json          # Node.js project manifest & scripts
├── server.js             # Local HTTP dev server
├── test-local.js         # Local CLI test script
├── vercel.json           # Vercel routing & cron configuration
└── README.md             # Project documentation
```

---

## 📄 License

Distributed under the [MIT License](LICENSE).
