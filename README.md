# 🤖 Telegram Project Schedule Bot & Mini App

A serverless Node.js Telegram Bot and Telegram Mini App (TMA) deployed on **Vercel** that fetches bi-weekly project schedule assignments for team members from **Supabase (PostgreSQL)** and sends formatted schedule updates in Indonesian. Designed for zero-cost, enterprise-grade scalability capable of supporting 10,000+ team members.

---

## ✨ Features

- ⚡ **Serverless & Ultra-Fast**: Runs on Vercel Serverless Functions with zero idle cost.
- 🗄️ **Supabase REST API**: Direct querying via PostgREST with dynamic date filtering from Today (WIB) onwards.
- 🔍 **Partial, Exact, & Multi-Name Search**: 
  - **Partial Search**: `hanif` -> matches `Muhammad Hanif`, `Hanif Al-Kauni`, etc. (`ilike.*query*`)
  - **Exact Search**: `'fernando'` or `"fernando"` -> matches only exact name `Fernando` (`ilike.query`)
  - **Multi-Name Auto Detection**: `hanif, naufal, 'reza'` -> automatically queries multiple team members simultaneously.
- 🚀 **Quick Schedule Filters**: Instant schedule lookup commands:
  - `/today` or `/hariini`: Schedules for Today
  - `/tomorrow` or `/besok`: Schedules for Tomorrow
  - `/weekend` or `/akhirpekan`: Schedules for Saturday & Sunday
  - `/thisweek` or `/mingguini`: Schedules for Monday through Sunday of current week (grouped & sent per day)
  - `/myweek <Nama>` or `/jadwalsaya <Nama>`: Individual full week schedule (Monday to Sunday) with detailed day & date formatting.
- 📊 **Project Search (`/project <NamaProject>`)**: Look up team members assigned to a specific project over the next 4 weeks (e.g., `/project PASGAR`).
- 👥 **Multi-Watchlist (`/watch Nama1, Nama2`)**: Track multiple team members in a single watchlist. Use `/watchlist` to view combined team schedules, or subscribe via `/remind` to receive combined daily updates at 18:00 WIB.
- 📱 **Telegram Mini App (TMA)**: Interactive, mobile-optimized Web App UI embedded directly inside Telegram (`https://weekend-schedule-psi.vercel.app/app`). Features live search, filter chips, dark mode theme sync, on-screen visual debug tracing panel (`APP_DEBUG`), and one-click `.ics` exports!
- 📆 **Calendar Export (`/export <Nama>`)**: Generates and attaches an iCalendar (`.ics`) file. Tap to import project schedules directly into Google Calendar or Apple Calendar!
- ⏰ **Automated Custom-Day Reminders with Self-Cleaning**: Powered by **Upstash Redis** and **Vercel Cron**. Users can subscribe to daily schedule notifications at 18:00 WIB for specific days (e.g. `/remind <Nama> Senin, Jumat` or `/remind <Nama> weekdays`, defaulting to every day if unconfigured). Stale/blocked chat IDs (403/400) are automatically cleaned up from database.
- 🛡️ **Multi-Layer Security Token Protection**: Optional secret token validation for Telegram Webhook (`TELEGRAM_SECRET_TOKEN`), Vercel Cron (`CRON_SECRET`), and REST API (`API_SECRET_TOKEN`).
- 💬 **Automatic Message Chunking**: Long responses exceeding Telegram's 4,096 character limit are safely split into clean ~3.9k character chunks.
- 🌐 **Indonesian Localization**: Strict WIB/UTC date parsing preventing timezone shifting (`Senin, 10 Agustus 2026`).

---

## 📐 System Architecture

```
[ Telegram User ] ---> (Sends Name / Command)
                          │
                          ▼
            [ Vercel Serverless Function ]
                 (/api/webhook.js)
                          │
                          ├─► Case 1: Slash Commands (e.g., /start, /help, /today, /myweek)
                          │    └─► Process command & send formatted response
                          │
                          └─► Case 2: Name Query (e.g., "Hanif" or "Hanif, Naufal")
                               │
                               ▼
                    [ Supabase REST API ]
     (Query: Today WIB to Sunday 4 weeks ahead)
                               │
                               ▼
                 [ Message Builder / Formatter ]
        Auto-chunked if text exceeds 4,096 characters
                               │
                               ▼
                    [ Telegram API SendMessage ]
```

---

## 💬 Message Response Formats

### 1. Match Found (Single / Multi-Name)
```text
Schedule Found For Hanif:
• Muhammad Hanif (Senin, 10 Agustus 2026): CITA 2
• Muhammad Hanif (Selasa, 11 Agustus 2026): PASGAR
```

### 2. Personal Weekly Schedule (`/myweek Hanif`)
```text
📆 Jadwal Minggu Ini untuk 'Hanif' (Senin, 10 Agustus 2026 - Minggu, 16 Agustus 2026):

• Senin, 10 Agustus 2026: CITA 2
• Selasa, 11 Agustus 2026: PASGAR
```

### 3. Bot Command (`/help`)
```text
🤖 Telegram Project Schedule Bot - Panduan Penggunaan
📌 1. Pencarian Jadwal Karyawan
...
[ 🚀 Buka Schedule App [BETA] ]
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

# Test a multi-name query
npm run test:local "Hanif, Naufal"

# Test a bot command
npm run test:local /help
```

### 4. Local HTTP Server
Run a local HTTP server simulating the Vercel routes at `http://localhost:3000/`:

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
   - `APP_DEBUG` *(Optional: set to true to display on-screen trace logs in Mini App)*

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
│   ├── webhook.js        # Vercel Serverless Webhook Route Handler & Command Router
│   ├── schedules.js      # REST API Endpoint for Telegram Mini App
│   └── cron.js           # Vercel Cron Job Handler (18:00 WIB Daily) with self-cleaning
├── lib/
│   ├── dates.js          # Date calculation & Indonesian localization helpers
│   ├── http.js           # Lightweight HTTP response polyfill
│   ├── redis.js          # Upstash Redis / Vercel KV REST API client
│   ├── supabase.js       # Supabase PostgREST data access layer
│   └── telegram.js       # Telegram API, message chunking, formatting & parallel fetch helpers
├── public/
│   ├── index.html        # Clean server status page (served on /)
│   └── app.html          # Telegram Mini App UI (served on /app)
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
