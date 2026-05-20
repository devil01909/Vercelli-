/* ============================================================
   VEIL — app.js
   Core application logic for the landing page (index.html)
   ============================================================ */

/* ── Anonymous Name Generator ── */
const ANONYMOUS_ADJECTIVES = [
  'Echo', 'Moon', 'Zero', 'Void', 'Mist', 'Storm', 'Drift',
  'Shade', 'Ember', 'Frost', 'Dusk', 'Dawn', 'Veil', 'Haze',
  'Tide', 'Ash', 'Lune', 'Nox', 'Sol', 'Arc', 'Wave', 'Flux',
  'Glow', 'Wisp', 'Rune', 'Star', 'Calm', 'Sage', 'Wren'
];

/**
 * Generate a random anonymous name
 * @returns {string} e.g. "Anonymous Echo"
 */
function generateAnonymousName() {
  const adj = ANONYMOUS_ADJECTIVES[Math.floor(Math.random() * ANONYMOUS_ADJECTIVES.length)];
  return `Anonymous ${adj}`;
}

/**
 * Generate a unique room code
 * @returns {string} 5-character alphanumeric code (uppercase)
 */
function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // removed ambiguous chars (0,1,I,O)
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/* ── Particle Animation System ── */
class ParticleSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.animationId = null;
    this.resize();
    this.init();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.canvas.width  = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  init() {
    const count = Math.min(60, Math.floor((window.innerWidth * window.innerHeight) / 18000));
    this.particles = Array.from({ length: count }, () => this.createParticle());
  }

  createParticle(fromBottom = false) {
    return {
      x:       Math.random() * this.canvas.width,
      y:       fromBottom ? this.canvas.height + 10 : Math.random() * this.canvas.height,
      size:    Math.random() * 1.5 + 0.3,
      speedX:  (Math.random() - 0.5) * 0.4,
      speedY:  -(Math.random() * 0.5 + 0.1),
      opacity: Math.random() * 0.5 + 0.1,
      hue:     Math.random() > 0.5 ? 220 : 270, // blue or purple
    };
  }

  draw() {
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    this.particles.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, 80%, 70%, ${p.opacity})`;
      ctx.fill();

      // Move
      p.x += p.speedX;
      p.y += p.speedY;
      p.opacity -= 0.0003;

      // Reset if faded or off-screen
      if (p.opacity <= 0 || p.y < -10 || p.x < -10 || p.x > canvas.width + 10) {
        Object.assign(p, this.createParticle(true));
        p.x = Math.random() * canvas.width;
      }
    });
  }

  start() {
    const loop = () => {
      this.draw();
      this.animationId = requestAnimationFrame(loop);
    };
    loop();
  }

  stop() {
    if (this.animationId) cancelAnimationFrame(this.animationId);
  }
}

/* ── Toast Notification System ── */
const Toast = {
  container: null,

  init() {
    this.container = document.getElementById('toast-container');
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'toast-container';
      document.body.appendChild(this.container);
    }
  },

  show(message, type = 'info', duration = 3000) {
    if (!this.container) this.init();
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    this.container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('out');
      setTimeout(() => toast.remove(), 300);
    }, duration);
  },

  success: (msg, dur) => Toast.show(msg, 'success', dur),
  error:   (msg, dur) => Toast.show(msg, 'error', dur),
  info:    (msg, dur) => Toast.show(msg, 'info', dur),
};

/* ── Session Storage Helpers ── */
const Session = {
  set(key, value) {
    try { sessionStorage.setItem(`veil_${key}`, JSON.stringify(value)); } catch(e) {}
  },
  get(key) {
    try { return JSON.parse(sessionStorage.getItem(`veil_${key}`)); } catch(e) { return null; }
  },
  remove(key) {
    try { sessionStorage.removeItem(`veil_${key}`); } catch(e) {}
  },
  clear() {
    try {
      Object.keys(sessionStorage)
        .filter(k => k.startsWith('veil_'))
        .forEach(k => sessionStorage.removeItem(k));
    } catch(e) {}
  }
};

/* ── Toxicity Filter ── */
const ToxicityFilter = {
  // Basic blocklist — expand as needed
  blockedWords: [
    'kill yourself', 'kys', 'die bitch', 'go die', 'fuck you',
    'nigger', 'faggot', 'retard', 'cunt', 'whore', 'slut'
  ],

  /**
   * Check if a message contains harmful content
   * @param {string} text
   * @returns {{ clean: boolean, flagged: boolean, reason?: string }}
   */
  check(text) {
    const lower = text.toLowerCase();
    for (const word of this.blockedWords) {
      if (lower.includes(word)) {
        return { clean: false, flagged: true, reason: 'This message contains harmful language.' };
      }
    }
    return { clean: true, flagged: false };
  },

  /**
   * Soft filter — replace bad words with asterisks
   * @param {string} text
   * @returns {string}
   */
  sanitize(text) {
    let sanitized = text;
    this.blockedWords.forEach(word => {
      const regex = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      sanitized = sanitized.replace(regex, '*'.repeat(word.length));
    });
    return sanitized;
  }
};

/* ── Rate Limiter (Message Cooldown) ── */
class RateLimiter {
  constructor(maxMessages = 3, windowMs = 5000) {
    this.maxMessages = maxMessages;
    this.windowMs    = windowMs;
    this.timestamps  = [];
  }

  canSend() {
    const now = Date.now();
    // Remove timestamps outside the window
    this.timestamps = this.timestamps.filter(t => now - t < this.windowMs);
    if (this.timestamps.length >= this.maxMessages) return false;
    this.timestamps.push(now);
    return true;
  }

  getRemainingMs() {
    if (this.timestamps.length === 0) return 0;
    const oldest = this.timestamps[0];
    return Math.max(0, this.windowMs - (Date.now() - oldest));
  }
}

/* ── Page Loader ── */
function hideLoader() {
  const loader = document.getElementById('page-loader');
  if (loader) {
    setTimeout(() => {
      loader.classList.add('hidden');
    }, 1200);
  }
}

/* ── Copy to Clipboard ── */
async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      // Fallback for older mobile browsers
      const el = document.createElement('textarea');
      el.value = text;
      el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
      document.body.appendChild(el);
      el.focus();
      el.select();
      document.execCommand('copy');
      el.remove();
    }
    return true;
  } catch (e) {
    console.warn('[Clipboard] Copy failed:', e);
    return false;
  }
}

/* ── Time Formatter ── */
function formatTime(date) {
  return new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatTimeRemaining(ms) {
  if (ms <= 0) return 'Expired';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  }
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/* ── Demo / Offline Mode ── */

// In-memory store for offline/demo mode (when Supabase isn't configured)
const DemoStore = {
  rooms: {},
  messages: {},
  listeners: {},

  createRoom(code, purpose, durationMinutes = 60) {
    const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000);
    this.rooms[code] = { code, purpose, expires_at: expiresAt.toISOString(), is_active: true };
    this.messages[code] = [];
    return this.rooms[code];
  },

  getRoom(code) {
    const room = this.rooms[code];
    if (!room || !room.is_active) return null;
    if (new Date(room.expires_at) < new Date()) {
      room.is_active = false;
      return null;
    }
    return room;
  },

  addMessage(roomCode, msg) {
    if (!this.messages[roomCode]) this.messages[roomCode] = [];
    this.messages[roomCode].push(msg);
    // Notify all listeners
    (this.listeners[roomCode] || []).forEach(cb => cb(msg));
  },

  getMessages(roomCode) {
    return this.messages[roomCode] || [];
  },

  subscribe(roomCode, callback) {
    if (!this.listeners[roomCode]) this.listeners[roomCode] = [];
    this.listeners[roomCode].push(callback);
    return {
      unsubscribe: () => {
        this.listeners[roomCode] = (this.listeners[roomCode] || []).filter(cb => cb !== callback);
      }
    };
  }
};

/* ── Export to Global ── */
window.VeilApp = {
  generateAnonymousName,
  generateRoomCode,
  ParticleSystem,
  Toast,
  Session,
  ToxicityFilter,
  RateLimiter,
  hideLoader,
  copyToClipboard,
  formatTime,
  formatTimeRemaining,
  DemoStore,
};
