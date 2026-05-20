/* ============================================================
   VEIL — supabase.js
   Supabase client initialization and database helpers
   ============================================================

   SETUP INSTRUCTIONS:
   1. Go to https://supabase.com and create a free project
   2. Copy your Project URL and anon/public API key from:
      Project Settings → API → Project URL & anon key
   3. Replace SUPABASE_URL and SUPABASE_ANON_KEY below
   4. Run the SQL schema in your Supabase SQL editor (see README)

   DATABASE SCHEMA (run in Supabase SQL Editor):
   ─────────────────────────────────────────────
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

   -- Enable Realtime on messages and rooms
   ALTER PUBLICATION supabase_realtime ADD TABLE messages;
   ALTER PUBLICATION supabase_realtime ADD TABLE rooms;

   -- Row Level Security (RLS) - allow all for anonymous
   ALTER TABLE rooms    ENABLE ROW LEVEL SECURITY;
   ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

   CREATE POLICY "Allow all rooms"    ON rooms    FOR ALL USING (true) WITH CHECK (true);
   CREATE POLICY "Allow all messages" ON messages FOR ALL USING (true) WITH CHECK (true);

   -- Auto-cleanup function (optional, run as cron)
   CREATE OR REPLACE FUNCTION cleanup_expired_rooms()
   RETURNS void AS $$
   BEGIN
     DELETE FROM rooms WHERE expires_at < NOW();
   END;
   $$ LANGUAGE plpgsql;
   ─────────────────────────────────────────────
*/

/* ── Configuration ── */
// TODO: Replace these with your actual Supabase credentials
const SUPABASE_URL     = 'YOUR_SUPABASE_URL';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';

/* ── Initialize Supabase Client ── */
// Uses CDN global — loaded via <script> tag in HTML
let supabaseClient = null;

function getSupabaseClient() {
  if (!supabaseClient) {
    if (typeof supabase === 'undefined') {
      console.error('[Supabase] Library not loaded. Check your CDN script tag.');
      return null;
    }
    const { createClient } = supabase;
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      realtime: {
        params: { eventsPerSecond: 10 }
      }
    });
  }
  return supabaseClient;
}

/* ── Room Helpers ── */

/**
 * Create a new room in the database
 * @param {string} code - Unique room code (e.g. "K8X92")
 * @param {string} purpose - Conversation purpose
 * @param {number} durationMinutes - Room lifetime in minutes (default 60)
 */
async function createRoom(code, purpose, durationMinutes = 60) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Supabase not initialized');

  const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000).toISOString();

  const { data, error } = await db
    .from('rooms')
    .insert({ code, purpose, expires_at: expiresAt })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Fetch a room by its code and check if it's still active/valid
 * @param {string} code - Room code
 */
async function getRoom(code) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Supabase not initialized');

  const { data, error } = await db
    .from('rooms')
    .select('*')
    .eq('code', code.toUpperCase())
    .eq('is_active', true)
    .single();

  if (error) return null;

  // Check client-side expiry as well
  if (new Date(data.expires_at) < new Date()) {
    await markRoomInactive(code);
    return null;
  }

  return data;
}

/**
 * Mark a room as inactive (soft delete)
 * @param {string} code - Room code
 */
async function markRoomInactive(code) {
  const db = getSupabaseClient();
  if (!db) return;

  await db
    .from('rooms')
    .update({ is_active: false })
    .eq('code', code);
}

/* ── Message Helpers ── */

/**
 * Send a message to a room
 * @param {string} roomCode - Target room code
 * @param {string} senderName - Anonymous display name
 * @param {string} content - Message content
 * @param {boolean} isSystem - Whether it's a system message
 */
async function sendMessage(roomCode, senderName, content, isSystem = false) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Supabase not initialized');

  const { data, error } = await db
    .from('messages')
    .insert({
      room_code: roomCode,
      sender_name: senderName,
      content,
      is_system: isSystem
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Fetch all messages for a room
 * @param {string} roomCode - Room code
 */
async function getMessages(roomCode) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Supabase not initialized');

  const { data, error } = await db
    .from('messages')
    .select('*')
    .eq('room_code', roomCode)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data || [];
}

/**
 * Subscribe to new messages in a room (realtime)
 * @param {string} roomCode - Room code
 * @param {Function} onMessage - Callback for new messages
 * @returns {Object} Supabase channel (call .unsubscribe() on cleanup)
 */
function subscribeToMessages(roomCode, onMessage) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Supabase not initialized');

  const channel = db
    .channel(`room-messages-${roomCode}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `room_code=eq.${roomCode}`
      },
      (payload) => onMessage(payload.new)
    )
    .subscribe();

  return channel;
}

/**
 * Subscribe to presence (who's in the room) via broadcast
 * @param {string} roomCode - Room code
 * @param {string} userName - Current user's name
 * @param {Function} onPresenceChange - Callback with presence state
 * @returns {Object} Supabase channel
 */
function subscribeToPresence(roomCode, userName, onPresenceChange) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Supabase not initialized');

  const channel = db.channel(`room-presence-${roomCode}`, {
    config: { presence: { key: userName } }
  });

  channel
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const users = Object.values(state).flat().map(u => u.name || u.user_name || 'Anonymous');
      onPresenceChange(users);
    })
    .on('presence', { event: 'join' }, ({ newPresences }) => {
      // Presence join handled by sync
    })
    .on('presence', { event: 'leave' }, ({ leftPresences }) => {
      // Presence leave handled by sync
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ name: userName, joined_at: new Date().toISOString() });
      }
    });

  return channel;
}

/**
 * Subscribe to typing broadcast events
 * @param {string} roomCode - Room code
 * @param {string} myName - Current user name (to exclude self)
 * @param {Function} onTyping - Callback with typer name
 * @returns {Object} Supabase channel
 */
function subscribeToTyping(roomCode, myName, onTyping) {
  const db = getSupabaseClient();
  if (!db) throw new Error('Supabase not initialized');

  const channel = db
    .channel(`room-typing-${roomCode}`)
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (payload.name !== myName) {
        onTyping(payload.name, payload.isTyping);
      }
    })
    .subscribe();

  return channel;
}

/**
 * Broadcast typing status
 * @param {Object} channel - Typing channel
 * @param {string} name - Typer name
 * @param {boolean} isTyping
 */
function broadcastTyping(channel, name, isTyping) {
  if (!channel) return;
  channel.send({
    type: 'broadcast',
    event: 'typing',
    payload: { name, isTyping }
  });
}

/* ── Offline / Demo Mode ── */

/**
 * Check if Supabase is properly configured
 */
function isSupabaseConfigured() {
  return SUPABASE_URL !== 'YOUR_SUPABASE_URL' &&
         SUPABASE_ANON_KEY !== 'YOUR_SUPABASE_ANON_KEY';
}

/* ── Exports (module-style, attached to window for vanilla JS) ── */
window.SupabaseDB = {
  getClient:           getSupabaseClient,
  createRoom,
  getRoom,
  markRoomInactive,
  sendMessage,
  getMessages,
  subscribeToMessages,
  subscribeToPresence,
  subscribeToTyping,
  broadcastTyping,
  isConfigured:        isSupabaseConfigured
};
