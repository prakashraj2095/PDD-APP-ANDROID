const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3001;
const DB_PATH = path.join(__dirname, 'data', 'db.json');
const TOKEN_SECRET = process.env.TOKEN_SECRET || 'focusforge-dev-secret-key';

// ==================== PASSWORD & TOKEN HELPERS ====================
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(derived, 'hex'));
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

// ==================== DATABASE SEED & PERSISTENCE ====================
function createDefaultWorkspace() {
  return {
    streakDays: 14,
    bestStreak: 21,
    disciplineScore: 92,
    pomodoroCyclesCompleted: 3,
    goals: [
      { id: 'g1', title: 'DSA: Graph Traversal Problems', durationMins: 50, completed: true },
      { id: 'g2', title: 'OS: Deadlock & Semaphores Notes', durationMins: 50, completed: true },
      { id: 'g3', title: 'ML: Gradient Descent Revision', durationMins: 25, completed: false },
    ],
    subjects: [
      { id: 's1', name: 'Data Structures & Algorithms', weeklyGoalHours: 10, totalChapters: 16, completedChapters: 12 },
      { id: 's2', name: 'Operating Systems', weeklyGoalHours: 8, totalChapters: 14, completedChapters: 9 },
      { id: 's3', name: 'Machine Learning', weeklyGoalHours: 7, totalChapters: 12, completedChapters: 7 },
      { id: 's4', name: 'Database Management Systems', weeklyGoalHours: 5, totalChapters: 12, completedChapters: 11 },
    ],
    sessions: [
      { id: 'ses1', subject: 'Data Structures & Algorithms', dateLabel: 'Dec 17, 2026 • 09:30 AM', durationMins: 50, status: 'completed' },
      { id: 'ses2', subject: 'Operating Systems', dateLabel: 'Dec 17, 2026 • 08:15 AM', durationMins: 50, status: 'completed' },
      { id: 'ses3', subject: 'Machine Learning', dateLabel: 'Dec 16, 2026 • 07:45 PM', durationMins: 18, status: 'interrupted' },
      { id: 'ses4', subject: 'Database Management Systems', dateLabel: 'Dec 16, 2026 • 04:00 PM', durationMins: 90, status: 'completed' },
      { id: 'ses5', subject: 'Data Structures & Algorithms', dateLabel: 'Dec 15, 2026 • 10:00 AM', durationMins: 50, status: 'completed' },
      { id: 'ses6', subject: 'Operating Systems', dateLabel: 'Dec 14, 2026 • 06:30 PM', durationMins: 25, status: 'completed' },
    ],
    deepWork: {
      active: false,
      durationMins: 60,
      blockedApps: ['Instagram', 'YouTube', 'Facebook'],
    },
    planner: {
      subject: 'Data Structures & Algorithms',
      examDate: '2027-01-12',
      totalChapters: 16,
      dailyHours: 4,
      recommendation: 'With 26 days remaining and 4 chapters left in DSA, allocate 90m/day to Dynamic Programming and reserve Jan 5–11 for mock tests and spaced revision.',
    },
    settings: {
      dailyGoalHours: 5.0,
      theme: 'Light (Default)',
      completionAlerts: true,
      dailyReminder: true,
    },
  };
}

function loadDb() {
  if (!fs.existsSync(DB_PATH)) {
    const seed = {
      users: [
        {
          id: 'u1',
          name: 'Aarav Sharma',
          email: 'aarav.sharma@eng.edu',
          meta: 'B.Tech CS • Sem 8',
          passwordHash: hashPassword('password123'),
          workspace: createDefaultWorkspace(),
        },
      ],
    };
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2));
    return seed;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function saveDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

// ==================== HTTP HELPERS ====================
function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
  });
}

function getAuthUser(req, db) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const decoded = verifyToken(token);
  if (!decoded) return null;
  return db.users.find((u) => u.id === decoded.userId) || null;
}

// ==================== REQUEST ROUTER ====================
const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    const db = loadDb();

    // Health check
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, service: 'FocusForge API' });
    }

    // Register
    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const { name, email, password } = await readBody(req);
      if (!name || !email || !email.includes('@') || !password || password.length < 8) {
        return sendJson(res, 400, { error: 'Valid name, email, and 8+ char password required.' });
      }
      const normEmail = email.trim().toLowerCase();
      if (db.users.some((u) => u.email === normEmail)) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
      }
      const user = {
        id: `u_${Date.now()}`,
        name: name.trim(),
        email: normEmail,
        meta: 'B.Tech CS • Sem 8',
        passwordHash: hashPassword(password),
        workspace: createDefaultWorkspace(),
      };
      db.users.push(user);
      saveDb(db);
      return sendJson(res, 201, {
        message: 'Account created successfully.',
        user: { id: user.id, name: user.name, email: user.email, meta: user.meta },
      });
    }

    // Login
    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const { email, password } = await readBody(req);
      const normEmail = (email || '').trim().toLowerCase();
      const user = db.users.find((u) => u.email === normEmail);
      if (!user || !password || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: 'Invalid student email or password.' });
      }
      const token = signToken({ userId: user.id, email: user.email });
      return sendJson(res, 200, {
        token,
        user: { id: user.id, name: user.name, email: user.email, meta: user.meta },
      });
    }

    // Google / Demo SSO
    if (req.method === 'POST' && pathname === '/api/auth/google') {
      const user = db.users[0];
      const token = signToken({ userId: user.id, email: user.email });
      return sendJson(res, 200, {
        token,
        user: { id: user.id, name: user.name, email: user.email, meta: user.meta },
      });
    }

    // Forgot Password
    if (req.method === 'POST' && pathname === '/api/auth/forgot-password') {
      const { email } = await readBody(req);
      if (!email || !email.includes('@')) {
        return sendJson(res, 400, { error: 'Please enter a valid student email address.' });
      }
      return sendJson(res, 200, {
        message: `Password reset link sent to ${email.trim()}. Check your inbox.`,
      });
    }

    // Protected Workspace Routes
    const user = getAuthUser(req, db);
    if (!user) {
      return sendJson(res, 401, { error: 'Unauthorized. Please log in.' });
    }

    // Get full workspace
    if (req.method === 'GET' && pathname === '/api/workspace') {
      return sendJson(res, 200, {
        user: { id: user.id, name: user.name, email: user.email, meta: user.meta },
        workspace: user.workspace,
      });
    }

    // Toggle goal
    const goalMatch = pathname.match(/^\/api\/goals\/([^/]+)$/);
    if (req.method === 'PATCH' && goalMatch) {
      const goal = user.workspace.goals.find((g) => g.id === goalMatch[1]);
      if (!goal) return sendJson(res, 404, { error: 'Goal not found.' });
      const body = await readBody(req);
      goal.completed = typeof body.completed === 'boolean' ? body.completed : !goal.completed;
      saveDb(db);
      return sendJson(res, 200, { goals: user.workspace.goals });
    }

    // Log focus session
    if (req.method === 'POST' && pathname === '/api/sessions') {
      const { subject, durationMins, status } = await readBody(req);
      const now = new Date();
      const dateLabel = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
        ' • ' + now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const session = {
        id: `ses_${Date.now()}`,
        subject: subject || 'Data Structures & Algorithms',
        dateLabel,
        durationMins: Number(durationMins) || 25,
        status: status === 'interrupted' ? 'interrupted' : 'completed',
      };
      user.workspace.sessions.unshift(session);
      if (session.status === 'completed') {
        user.workspace.pomodoroCyclesCompleted = Math.min(5, user.workspace.pomodoroCyclesCompleted + 1);
      }
      saveDb(db);
      return sendJson(res, 201, {
        session,
        sessions: user.workspace.sessions,
        pomodoroCyclesCompleted: user.workspace.pomodoroCyclesCompleted,
      });
    }

    // Add subject
    if (req.method === 'POST' && pathname === '/api/subjects') {
      const { name, weeklyGoalHours, totalChapters } = await readBody(req);
      if (!name || !name.trim()) return sendJson(res, 400, { error: 'Subject name is required.' });
      const subject = {
        id: `sub_${Date.now()}`,
        name: name.trim(),
        weeklyGoalHours: Number(weeklyGoalHours) || 6,
        totalChapters: Number(totalChapters) || 10,
        completedChapters: 0,
      };
      user.workspace.subjects.push(subject);
      saveDb(db);
      return sendJson(res, 201, { subject, subjects: user.workspace.subjects });
    }

    // Delete subject
    const subMatch = pathname.match(/^\/api\/subjects\/([^/]+)$/);
    if (req.method === 'DELETE' && subMatch) {
      user.workspace.subjects = user.workspace.subjects.filter((s) => s.id !== subMatch[1]);
      saveDb(db);
      return sendJson(res, 200, { subjects: user.workspace.subjects });
    }

    // Deep work update
    if (req.method === 'PUT' && pathname === '/api/deepwork') {
      const body = await readBody(req);
      user.workspace.deepWork = {
        active: Boolean(body.active),
        durationMins: Number(body.durationMins) || 60,
        blockedApps: Array.isArray(body.blockedApps) ? body.blockedApps : user.workspace.deepWork.blockedApps,
      };
      saveDb(db);
      return sendJson(res, 200, { deepWork: user.workspace.deepWork });
    }

    // AI Planner generate
    if (req.method === 'POST' && pathname === '/api/planner/generate') {
      const { subject, examDate, totalChapters, dailyHours } = await readBody(req);
      const minsPerDay = Math.round(((Number(dailyHours) || 4) * 60) / 2);
      const rec = `Plan generated for ${subject || 'Selected Subject'} (${totalChapters || 16} chapters, ${dailyHours || 4}h/day until ${examDate || 'exam'}). Allocate ${minsPerDay}m/day to core chapters and reserve the final week for mock tests.`;
      user.workspace.planner = {
        subject: subject || user.workspace.planner.subject,
        examDate: examDate || user.workspace.planner.examDate,
        totalChapters: Number(totalChapters) || 16,
        dailyHours: Number(dailyHours) || 4,
        recommendation: rec,
      };
      saveDb(db);
      return sendJson(res, 200, { planner: user.workspace.planner });
    }

    // AI Planner adjust missed tasks
    if (req.method === 'POST' && pathname === '/api/planner/adjust') {
      user.workspace.planner.recommendation =
        'Missed tasks rebalanced: Pending topics have been redistributed evenly across the next 5 days without exceeding your daily hour cap.';
      saveDb(db);
      return sendJson(res, 200, { planner: user.workspace.planner });
    }

    // Save settings
    if (req.method === 'PUT' && pathname === '/api/settings') {
      const body = await readBody(req);
      user.workspace.settings = {
        ...user.workspace.settings,
        dailyGoalHours: Number(body.dailyGoalHours) || user.workspace.settings.dailyGoalHours,
        theme: body.theme || user.workspace.settings.theme,
        completionAlerts: typeof body.completionAlerts === 'boolean' ? body.completionAlerts : user.workspace.settings.completionAlerts,
        dailyReminder: typeof body.dailyReminder === 'boolean' ? body.dailyReminder : user.workspace.settings.dailyReminder,
      };
      saveDb(db);
      return sendJson(res, 200, { settings: user.workspace.settings });
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, () => {
  console.log(`FocusForge Backend API running at http://localhost:${PORT}`);
});
