
# Project Context: Telegram Project Schedule Bot

## 📌 Executive Summary
A serverless Node.js Telegram Bot that fetches bi-weekly project schedules for team members from Supabase (PostgreSQL) and sends formatted schedule updates in Indonesian. Designed to replace an existing Make.com scenario for zero-cost, high-scalability performance serving 133+ team members.

---

## 🛠️ Tech Stack & Infrastructure
- **Runtime:** Node.js (v18+ native `fetch` support)
- **Deployment Platform:** Vercel (Serverless Edge/Node.js Function)
- **Database:** Supabase (PostgreSQL via REST API / PostgREST)
- **Messaging Platform:** Telegram Bot API (Webhook mode)
- **Utility Libraries:** `date-fns` (for Indonesian locale date formatting)

---

## 🔐 Environment Variables
Make sure to configure these in the Vercel Dashboard / `.env` file:

```env
TELEGRAM_BOT_TOKEN=8967799703:AAEWQgErGqCB2pZg7txkqwHUxS3rhO7kCHI
SUPABASE_URL=[https://ngnhaftmcaoqmdgifsbv.supabase.co](https://ngnhaftmcaoqmdgifsbv.supabase.co)
SUPABASE_API_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5nbmhhZnRtY2FvcW1kZ2lmc2J2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgzNzkzMzIsImV4cCI6MjA4Mzk1NTMzMn0.FadRlqWSOs4RfADjVa8qn4suPnZ4yn6IqWApVTwm85M
SUPABASE_AUTHORIZATION_KEY=Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5nbmhhZnRtY2FvcW1kZ2lmc2J2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgzNzkzMzIsImV4cCI6MjA4Mzk1NTMzMn0.FadRlqWSOs4RfADjVa8qn4suPnZ4yn6IqWApVTwm85M

```

---

## 📐 Data Flow & Logic Architecture

```
[ Telegram User ] ---> (Sends Name / Command)
                          │
                          ▼
            [ Vercel Serverless Function ]
                 (/api/webhook.js)
                          │
                          ├─► Case 1: Command (e.g., /start, /search)
                          │    └─► Return usage instructions
                          │
                          └─► Case 2: Name Query (e.g., "Hanif")
                               │
                               ▼
                    [ Supabase REST API ]
     (Query with Date Window + Case-Insensitive ILIKE Filter)
                               │
                               ▼
               [ Message Builder / Formatter ]
   Format: {Employee Name} - {Project Name} | {Hari}, {Tanggal}
                               │
                               ▼
                   [ Telegram API SendMessage ]

```

---

## 🗄️ Supabase Query Specifications

### Endpoint

`GET ${SUPABASE_URL}/rest/v1/schedules`

### Query Parameters

1. **Selection & Relation:** `select=date,employee_nik,project_name,employees!inner(name)`
2. **Dynamic Date Window:**
* Start Date (`date=gte.YYYY-MM-DD`): Monday of the current week.
* End Date (`date=lte.YYYY-MM-DD`): Sunday 4 weeks ahead.


3. **Filtering:** `employees.name=ilike.*{user_query}*` (Case-insensitive partial match)
4. **Ordering:** `order=date.asc`

---

## 💬 Message Response Specifications

### 1. Match Found Response Format

*Header:* `Schedule Found For {user_query}:`

*Body Line Format:* `{employee_name} - {project_name} | {Hari}, {DD} {Nama_Bulan} {YYYY}`

**Example Output:**

```text
Schedule Found For hanif:
Muhammad Hanif - CITA 2 | Senin, 13 Juli 2026
Muhammad Hanif - CITA 2 | Selasa, 14 Juli 2026

```

### 2. Not Found Response Format

```text
Sorry, no schedule found for '{user_query}'.

```

### 3. Command Response Format

```text
Please type your name directly without any slashes to search for your schedule. Example: Hanif

```

---

## ⚙️ Timezone Handling & Date Formatting

* **Database Date Storage:** ISO Date String (`YYYY-MM-DD`).
* **Parsing Rule:** Append `T00:00:00Z` when parsing strings to `Date` objects to force UTC context and prevent date shifting/day rollback bugs due to server local time zone offsets.
* **Locale:** `id` (Indonesian via `date-fns/locale`).

---

## 📂 Expected Directory Structure

```text
.
├── api/
│   └── webhook.js        # Main Vercel Serverless Handler
├── package.json          # Project dependencies
├── vercel.json           # Vercel configuration (optional)
├── .env.example          # Sample environment variables
└── CONTEXT.md            # This context file for AI assistance

```

---

## 🤖 Instructions for AI Coding Assistants (Antigravity Guidelines)

1. **Keep it Serverless-friendly:** Do not use heavy frameworks like Express unless necessary. Rely on Vercel's native `(req, res)` HTTP handler.
2. **Error Resilience:** Always wrap the main logic in `try-catch` blocks and return HTTP status `200 OK` to Telegram to prevent retry floods from Telegram Webhook delivery engines.
3. **Clean Code:** Separate helper functions (e.g., `sendTelegramMessage`, `formatScheduleList`) from the main HTTP handler function.

```

---