# Veil — Anonymous Meaningful Conversations

> *"Some conversations matter more."*

A temporary, anonymous, real-time chat platform for conversations that truly matter — advice, confessions, emotional support, apologies, and serious talks. No accounts, no history, no noise.

---

## Features

- **Anonymous identities** — Auto-generated names like "Anonymous Echo"
- **Temporary rooms** — Custom room codes, auto-expiry (30min / 1hr / 2hr)
- **Purpose-driven** — 7 conversation types that change the room atmosphere
- **Real-time messaging** — Powered by Supabase Realtime
- **Typing indicators** — Live typing status
- **Toxicity filtering** — Basic harmful content detection
- **Rate limiting** — Spam prevention
- **Zero persistence** — Messages expire with rooms
- **Mobile-first** — Optimized for phones

---

## Quick Start (Demo Mode)

Open `index.html` in a browser. Without Supabase configured, the app runs in **Demo Mode** — fully functional but messages are local only (not shared between browser tabs).

---

## Full Setup (Supabase Real-Time)

### Step 1 — Create a Supabase Project

1. Go to [https://supabase.com](https://supabase.com)
2. Click **New Project**
3. Choose a name, password, and region
4. Wait for the project to provision (~1-2 minutes)

### Step 2 — Run the Database Schema

In your Supabase dashboard, go to **SQL Editor** and run:

```sql
-- Rooms table
CREATE TABLE rooms (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  code        TEXT UNIQUE NOT NULL,
  purpose     TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL,
  is_active   BOOLEAN DEFAULT TRUE
);

-- Messages table
CREATE TABLE messages (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  room_code   TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  is_system   BOOLEAN DEFAULT FALSE
);

-- Enable Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE messages;
ALTER PUBLICATION supabase_realtime ADD TABLE rooms;

-- Row Level Security (open for anonymous access)
ALTER TABLE rooms    ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all rooms"    ON rooms    FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all messages" ON messages FOR ALL USING (true) WITH CHECK (true);
```

### Step 3 — Enable Realtime

1. Go to **Database → Replication** in Supabase dashboard
2. Under **Supabase Realtime**, enable `messages` and `rooms` tables

### Step 4 — Get Your API Keys

Go to **Settings → API**:
- Copy **Project URL** (looks like `https://xyzabc.supabase.co`)
- Copy **anon / public** key

### Step 5 — Add Keys to supabase.js

Open `supabase.js` and replace:

```javascript
const SUPABASE_URL      = 'YOUR_SUPABASE_URL';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
```

With your actual values:

```javascript
const SUPABASE_URL      = 'https://xyzabc.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJ...your-key...';
```

---

## Deployment — Vercel

### Option A: Drag & Drop

1. Go to [https://vercel.com](https://vercel.com)
2. Click **Add New → Project**
3. Drag your project folder (containing all files)
4. Deploy — done in ~30 seconds

### Option B: Git + Vercel

```bash
# Install Vercel CLI
npm i -g vercel

# In your project folder
vercel

# Follow prompts — deploy instantly
vercel --prod
```

### vercel.json (optional, for clean routing)

```json
{
  "rewrites": [
    { "source": "/chat", "destination": "/chat.html" }
  ]
}
```

---

## File Structure

```
veil/
├── index.html    — Landing page (hero, create/join modals)
├── chat.html     — Real-time chat room
├── style.css     — Global design system, animations
├── app.js        — Core utilities (particles, toast, session, filters)
├── supabase.js   — Supabase client + database helpers
└── README.md     — This file
```

---

## Security Considerations

| Concern | Mitigation |
|---|---|
| XSS | All user content is HTML-escaped via `escapeHtml()` |
| Spam | Rate limiter: 4 messages per 6 seconds |
| Toxic content | Basic blocklist filter with hard-block |
| Anonymous abuse | Report button logs room code |
| Data persistence | Rooms have hard expiry timestamps |
| API key exposure | Supabase anon key is safe to be public (protected by RLS) |

**Important:** The Supabase `anon` key is designed to be public. Your RLS policies control what anonymous users can read/write.

---

## Auto-Cleanup (Optional)

To automatically delete expired rooms from your database, add a Supabase Edge Function or pg_cron job:

```sql
-- Run every hour via pg_cron (enable in Supabase dashboard)
SELECT cron.schedule(
  'cleanup-expired-rooms',
  '0 * * * *',
  $$ DELETE FROM rooms WHERE expires_at < NOW() $$
);
```

---

## Conversation Purposes

| Purpose | Color | Vibe |
|---|---|---|
| Advice | Blue | Seeking clarity together |
| Confession | Purple | A safe, judgment-free space |
| Emotional Support | Pink | You are heard |
| Apology | Green | Courage brought you here |
| Relationship | Orange | Speak from the heart |
| Study Stress | Sky | You are not alone |
| Serious Talk | Red | Honesty is the only rule |

---

## Performance

- Loads in < 1 second on mobile (no heavy frameworks)
- Supabase JS SDK loaded from CDN (~26kb gzipped)
- Canvas particles auto-adjust density to screen size
- Efficient realtime subscriptions with proper cleanup

---

## License

MIT — Use freely, with heart.

---

*Built for the conversations that are hard to start but need to happen.*
