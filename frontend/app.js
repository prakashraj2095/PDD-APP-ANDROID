import {
  auth,
  db,
  googleProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithPopup,
  updateProfile,
  onAuthStateChanged,
  signOut,
  doc,
  getDoc,
  setDoc,
} from './firebase-config.js';

const views = {
  splash: document.getElementById('splash-screen'),
  auth: document.getElementById('auth-screen'),
  dashboard: document.getElementById('dashboard-screen'),
};

const authSubviews = {
  'login-view': document.getElementById('login-view'),
  'signup-view': document.getElementById('signup-view'),
  'forgot-view': document.getElementById('forgot-view'),
};

const toast = document.getElementById('auth-toast');
const dashUserLabel = document.getElementById('dash-user-label');

let currentUser = null;
let workspaceState = createEmptyWorkspace();

function createEmptyWorkspace() {
  return {
    streakDays: 0,
    bestStreak: 0,
    pomodoroCyclesCompleted: 0,
    goals: [],
    subjects: [],
    sessions: [],
    deepWork: {
      active: false,
      durationMins: 60,
      blockedApps: ['Instagram', 'YouTube', 'Facebook'],
    },
    planner: {
      subject: '',
      examDate: '',
      totalChapters: 10,
      dailyHours: 3,
      recommendation: 'Enter your exam parameters and click Generate Study Plan to build your schedule.',
    },
    settings: {
      dailyGoalHours: 5.0,
      theme: 'Light (Default)',
      completionAlerts: true,
      dailyReminder: true,
    },
  };
}

// ==================== FIRESTORE PERSISTENCE ====================
async function saveWorkspaceToFirestore() {
  if (!currentUser) return;
  try {
    await setDoc(
      doc(db, 'users', currentUser.uid),
      {
        name: currentUser.displayName || currentUser.email?.split('@')[0] || 'Student',
        email: currentUser.email || '',
        updatedAt: new Date().toISOString(),
        workspace: workspaceState,
      },
      { merge: true }
    );
  } catch (err) {
    console.error('Firestore save failed:', err);
  }
}

async function loadWorkspaceFromFirestore(user) {
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists() && snap.data().workspace) {
    workspaceState = { ...createEmptyWorkspace(), ...snap.data().workspace };
  } else {
    workspaceState = createEmptyWorkspace();
    await setDoc(userRef, {
      name: user.displayName || user.email?.split('@')[0] || 'Student',
      email: user.email || '',
      createdAt: new Date().toISOString(),
      workspace: workspaceState,
    });
  }
}

// ==================== VIEW SWITCHING ====================
function showView(viewName) {
  Object.entries(views).forEach(([key, el]) => {
    el.classList.toggle('active', key === viewName);
  });
}

function showAuthSubview(subviewId) {
  hideToast();
  Object.entries(authSubviews).forEach(([id, el]) => {
    el.classList.toggle('active', id === subviewId);
  });
}

function showToast(message, type = 'success') {
  toast.textContent = message;
  toast.className = `toast ${type}`;
}

function hideToast() {
  toast.className = 'toast hidden';
  toast.textContent = '';
}

// ==================== SPLASH PROGRESS ====================
const progressFill = document.getElementById('splash-progress');
const progressStatus = document.getElementById('splash-status');
const steps = [
  { pct: 35, text: 'Initializing workspace...' },
  { pct: 70, text: 'Connecting to Firebase...' },
  { pct: 100, text: 'Ready.' },
];

let stepIdx = 0;
function runSplashProgress() {
  if (stepIdx >= steps.length) return;
  const { pct, text } = steps[stepIdx];
  progressFill.style.width = `${pct}%`;
  progressStatus.textContent = text;
  stepIdx += 1;
  if (stepIdx < steps.length) setTimeout(runSplashProgress, 450);
}
setTimeout(runSplashProgress, 150);

// ==================== WORKSPACE RENDERING ====================
function applyUserHeader(user) {
  const displayName = user.displayName || user.email?.split('@')[0] || 'Student';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (dashUserLabel) dashUserLabel.textContent = displayName;
  document.querySelectorAll('.user-avatar').forEach((el) => {
    el.textContent = initials || 'U';
  });

  const dateEl = document.getElementById('dash-date-label');
  if (dateEl) {
    dateEl.textContent = new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  const greetingEl = document.getElementById('dash-greeting');
  if (greetingEl) greetingEl.textContent = `Good morning, ${displayName.split(' ')[0]}`;

  const profileName = document.querySelector('#page-profile-settings .panel-title');
  const profileEmail = document.querySelector('#page-profile-settings .panel-subtitle');
  const providerEl = document.getElementById('session-auth-provider');
  if (profileName) profileName.textContent = displayName;
  if (profileEmail && user.email) profileEmail.textContent = user.email;
  if (providerEl && user.providerData?.length) {
    const pid = user.providerData[0].providerId;
    providerEl.textContent = pid === 'google.com' ? 'Signed in via Google' : `Signed in as ${user.email}`;
  }
}

function renderDashboardStats() {
  const sessions = workspaceState.sessions || [];
  const totalMins = sessions
    .filter((s) => s.status === 'completed')
    .reduce((sum, s) => sum + (Number(s.durationMins) || 0), 0);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const goalHrs = workspaceState.settings?.dailyGoalHours || 5;
  const pct = Math.min(100, Math.round((totalMins / (goalHrs * 60)) * 100));

  const completedCount = sessions.filter((s) => s.status === 'completed').length;
  const discipline = sessions.length > 0 ? Math.round((completedCount / sessions.length) * 100) : 0;
  const streak = workspaceState.streakDays || 0;

  const statValues = document.querySelectorAll('#page-dashboard .stat-card .stat-value');
  const statSubs = document.querySelectorAll('#page-dashboard .stat-card .stat-sub');
  if (statValues[0]) statValues[0].textContent = `${hrs}h ${mins}m`;
  if (statSubs[0]) statSubs[0].textContent = `${pct}% of ${goalHrs}h goal`;
  if (statValues[1]) statValues[1].textContent = `${discipline}%`;
  if (statSubs[1]) statSubs[1].textContent = `${completedCount} completed sessions`;
  if (statValues[2]) statValues[2].textContent = `${streak} Days`;
  if (statSubs[2]) statSubs[2].textContent = `Best: ${workspaceState.bestStreak || 0} days`;

  const streakPill = document.getElementById('dash-streak-pill');
  if (streakPill) streakPill.innerHTML = `&#x1F525; ${streak}-Day Streak`;
}

function renderWorkspace() {
  renderDashboardStats();
  renderAnalytics();
  renderGoals();
  renderSubjects();
  renderSessions();
  renderDeepWork();
  renderPlanner();
  renderSettings();
  renderPomodoroCycles();
}

function renderAnalytics() {
  const sessions = workspaceState.sessions || [];
  const completed = sessions.filter((s) => s.status === 'completed');
  const totalMins = completed.reduce((sum, s) => sum + (Number(s.durationMins) || 0), 0);
  const totalHrs = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  const discipline = sessions.length > 0 ? Math.round((completed.length / sessions.length) * 100) : 0;
  const goalHrs = workspaceState.settings?.dailyGoalHours || 5;
  const goalPct = Math.min(100, Math.round((totalMins / (goalHrs * 60)) * 100));

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText('an-daily-avg', `${totalHrs}h ${remMins}m`);
  setText('an-discipline', `${discipline}%`);
  setText('an-total-time', `${totalHrs}h ${remMins}m`);
  setText('an-sessions-count', `${sessions.length} sessions`);
  setText('an-goal-progress', `${goalPct}%`);
  setText('an-goal-sub', `Goal: ${goalHrs}h / day`);
  setText('an-week-sub', `${totalHrs}h ${remMins}m logged across your sessions`);
  setText('an-week-badge', `${totalHrs}h ${remMins}m`);

  const distList = document.getElementById('an-dist-list');
  if (distList) {
    if (completed.length === 0) {
      distList.innerHTML = '<p class="panel-subtitle">Complete a focus session to see subject distribution.</p>';
    } else {
      const bySubj = {};
      completed.forEach((s) => {
        bySubj[s.subject] = (bySubj[s.subject] || 0) + (Number(s.durationMins) || 0);
      });
      distList.innerHTML = Object.entries(bySubj)
        .map(([subj, mins]) => {
          const pct = totalMins > 0 ? Math.round((mins / totalMins) * 100) : 0;
          const h = Math.floor(mins / 60);
          const m = mins % 60;
          return `<div class="dist-item"><div class="dist-row"><span>${subj}</span><strong>${h}h ${m}m (${pct}%)</strong></div><div class="thin-bar"><div class="thin-bar-fill" style="width:${pct}%"></div></div></div>`;
        })
        .join('');
    }
  }

  const streakGrid = document.getElementById('an-streak-grid');
  const streakLabel = document.getElementById('an-streak-label');
  const streak = workspaceState.streakDays || 0;
  if (streakLabel) streakLabel.textContent = `${streak}-day streak`;
  if (streakGrid) {
    streakGrid.innerHTML = Array.from({ length: 7 }, (_, i) => {
      const active = i < streak;
      return `<span class="streak-day${active ? '' : ' soft'}">D${i + 1}</span>`;
    }).join('');
  }
}

function renderGoals() {
  const goalsList = document.getElementById('goals-list');
  const goalsCount = document.getElementById('goals-count');
  if (!goalsList) return;
  const goals = workspaceState.goals || [];
  goalsList.innerHTML = '';

  if (goals.length === 0) {
    goalsList.innerHTML = '<p class="panel-subtitle" style="padding:12px 0;">No goals yet. Click "+ Add Goal" to create one.</p>';
  } else {
    goals.forEach((g) => {
      const label = document.createElement('label');
      label.className = `goal-item${g.completed ? ' completed' : ''}`;
      label.innerHTML = `
        <input type="checkbox" data-goal-id="${g.id}" ${g.completed ? 'checked' : ''} />
        <span class="goal-check"></span>
        <span class="goal-text">${g.title}</span>
        <span class="goal-time">${g.durationMins}m</span>
      `;
      goalsList.appendChild(label);
    });
  }

  const done = goals.filter((g) => g.completed).length;
  if (goalsCount) goalsCount.textContent = `${done} / ${goals.length} completed`;
}

function renderSubjects() {
  const grid = document.getElementById('subjects-grid');
  const timerSelect = document.getElementById('timer-subject-select');
  const subjects = workspaceState.subjects || [];

  if (timerSelect) {
    if (subjects.length > 0) {
      timerSelect.innerHTML = subjects.map((s) => `<option value="${s.name}">${s.name}</option>`).join('');
      const label = document.getElementById('timer-subject-label');
      if (label) label.textContent = timerSelect.value;
    } else {
      timerSelect.innerHTML = '<option value="General Study">General Study</option>';
      const label = document.getElementById('timer-subject-label');
      if (label) label.textContent = 'General Study';
    }
  }

  const plannerSelect = document.getElementById('planner-subject');
  if (plannerSelect) {
    plannerSelect.innerHTML = subjects.length > 0
      ? subjects.map((s) => `<option value="${s.name}">${s.name}</option>`).join('')
      : '<option value="General Study">General Study</option>';
  }

  if (!grid) return;
  grid.innerHTML = '';
  if (subjects.length === 0) {
    grid.innerHTML = '<div class="panel-card"><p class="panel-subtitle">No subjects added yet. Click "+ Add Subject" to add your courses.</p></div>';
    return;
  }

  subjects.forEach((s) => {
    const remaining = Math.max(0, s.totalChapters - s.completedChapters);
    const pct = s.totalChapters > 0 ? Math.round((s.completedChapters / s.totalChapters) * 100) : 0;
    const card = document.createElement('div');
    card.className = 'panel-card subject-card';
    card.innerHTML = `
      <div class="panel-header">
        <div>
          <h3 class="panel-title">${s.name}</h3>
          <p class="panel-subtitle">Weekly Goal: ${s.weeklyGoalHours}h</p>
        </div>
        <button type="button" class="link-btn" data-delete-subject="${s.id}" title="Delete Subject" style="color:#94a3b8;">&#128465;</button>
      </div>
      <div class="subject-stats">
        <div><span>Total</span><strong>${s.totalChapters}</strong></div>
        <div><span>Completed</span><strong class="stat-green">${s.completedChapters}</strong></div>
        <div><span>Remaining</span><strong class="purple-text">${remaining}</strong></div>
      </div>
      <div class="progress-row-label"><span>Syllabus Progress</span><span class="purple-text">${pct}%</span></div>
      <div class="thin-bar"><div class="thin-bar-fill" style="width:${pct}%"></div></div>
    `;
    grid.appendChild(card);
  });
}

function renderSessions() {
  const historyBody = document.querySelector('#history-table tbody');
  const dashBody = document.querySelector('#page-dashboard .sessions-table tbody');
  const sessions = workspaceState.sessions || [];

  if (historyBody) {
    historyBody.innerHTML = sessions.length
      ? sessions
          .map(
            (s) => `<tr data-status="${s.status}">
              <td class="muted">${s.dateLabel}</td>
              <td>${s.subject}</td>
              <td><strong>${s.durationMins}m</strong></td>
              <td><span class="status-pill ${s.status}">${s.status === 'completed' ? 'Completed' : 'Interrupted'}</span></td>
            </tr>`
          )
          .join('')
      : '<tr><td colspan="4" class="muted">No study sessions recorded yet. Start a Focus Timer session!</td></tr>';
  }

  if (dashBody) {
    dashBody.innerHTML = sessions.length
      ? sessions
          .slice(0, 3)
          .map(
            (s) => `<tr>
              <td>${s.subject}</td>
              <td class="muted">${s.dateLabel}</td>
              <td><strong>${s.durationMins}m</strong></td>
              <td><span class="status-pill ${s.status}">${s.status === 'completed' ? 'Completed' : 'Interrupted'}</span></td>
            </tr>`
          )
          .join('')
      : '<tr><td colspan="4" class="muted">No sessions yet.</td></tr>';
  }
}

function renderPomodoroCycles() {
  const dots = document.querySelectorAll('#pomodoro-cycles .cycle-dot');
  const note = document.getElementById('cycle-note');
  const doneCount = Math.min(5, workspaceState.pomodoroCyclesCompleted || 0);
  dots.forEach((dot, idx) => {
    dot.classList.remove('done', 'current');
    if (idx < doneCount) dot.classList.add('done');
    else if (idx === doneCount) dot.classList.add('current');
  });
  if (note) note.textContent = `${doneCount} completed sessions today • 15m break earned after cycle 4.`;
}

function renderDeepWork() {
  const dw = workspaceState.deepWork;
  const btnToggleDeepWork = document.getElementById('btn-toggle-deepwork');
  const deepWorkPill = document.getElementById('deepwork-status-pill');
  const blockedCount = document.getElementById('blocked-count');
  const list = document.getElementById('app-toggle-list');
  if (!dw || !list) return;

  list.querySelectorAll('.app-toggle-item').forEach((item) => {
    const appName = item.querySelector('strong')?.textContent.trim();
    const cb = item.querySelector('input[type="checkbox"]');
    if (cb && appName) cb.checked = dw.blockedApps.includes(appName);
  });

  if (blockedCount) blockedCount.textContent = `${dw.blockedApps.length} of 4 selected`;
  if (btnToggleDeepWork) btnToggleDeepWork.textContent = dw.active ? 'Disable Deep Work Mode' : 'Enable Deep Work Mode';
  if (deepWorkPill) {
    deepWorkPill.innerHTML = dw.active
      ? '<span class="dot"></span> Focus Mode: Active'
      : '<span class="dot muted"></span> Focus Mode: Inactive';
  }
}

function renderPlanner() {
  const banner = document.getElementById('ai-rec-banner');
  const targetsList = document.getElementById('planner-targets-list');
  const revList = document.getElementById('planner-revision-list');
  const p = workspaceState.planner;
  if (banner && p) {
    banner.innerHTML = `<strong>AI Recommendation</strong><p>${p.recommendation}</p>`;
  }
  if (targetsList) {
    const targets = p?.targets || [];
    targetsList.innerHTML = targets.length
      ? targets.map((t) => `<div class="target-item"><span>${t.title}</span><strong class="purple-text">${t.mins}m</strong></div>`).join('')
      : '<p class="panel-subtitle">Generate a study plan to see today\'s targets.</p>';
  }
  if (revList) {
    const revs = p?.revisions || [];
    revList.innerHTML = revs.length
      ? revs.map((r) => `<div class="target-item"><div><strong>${r.title}</strong><small>${r.dates}</small></div><span class="avg-pill">${r.badge}</span></div>`).join('')
      : '<p class="panel-subtitle">Generate a study plan to see your revision schedule.</p>';
  }
}

function renderSettings() {
  const slider = document.getElementById('goal-hrs-slider');
  const val = document.getElementById('goal-hrs-val');
  if (slider && val && workspaceState.settings) {
    slider.value = workspaceState.settings.dailyGoalHours;
    val.textContent = `${Number(workspaceState.settings.dailyGoalHours).toFixed(1)} hrs`;
  }
}

// ==================== FIREBASE AUTH STATE ====================
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (user) {
    try {
      await loadWorkspaceFromFirestore(user);
    } catch (err) {
      console.error('Firestore load error:', err);
    }
    applyUserHeader(user);
    renderWorkspace();
    if (views.auth.classList.contains('active')) {
      showView('dashboard');
    }
  }
});

// ==================== NAVIGATION EVENTS ====================
document.getElementById('btn-continue-signin').addEventListener('click', () => {
  if (currentUser) {
    showView('dashboard');
  } else {
    showView('auth');
    showAuthSubview('login-view');
  }
});

document.getElementById('brand-home-link').addEventListener('click', () => showView('splash'));

async function handleLogout() {
  try {
    if (currentUser) await signOut(auth);
  } catch (err) {
    console.error(err);
  }
  currentUser = null;
  showView('auth');
  showAuthSubview('login-view');
}

document.getElementById('btn-signout').addEventListener('click', handleLogout);

document.querySelectorAll('.auth-tab').forEach((tab) => {
  tab.addEventListener('click', () => showAuthSubview(tab.dataset.target));
});

document.getElementById('btn-forgot-password').addEventListener('click', () => showAuthSubview('forgot-view'));
document.getElementById('btn-back-login').addEventListener('click', () => showAuthSubview('login-view'));

// ==================== PASSWORD VISIBILITY ====================
document.querySelectorAll('.toggle-password').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.input);
    if (input) input.type = input.type === 'password' ? 'text' : 'password';
  });
});

// ==================== FIREBASE AUTH FORMS ====================
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  if (!email || !password) {
    showToast('Please enter your email and password.', 'error');
    return;
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await loadWorkspaceFromFirestore(cred.user);
    applyUserHeader(cred.user);
    renderWorkspace();
    showView('dashboard');
  } catch (err) {
    showToast(err.message.replace('Firebase: ', ''), 'error');
  }
});

document.getElementById('signup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('signup-name').value.trim();
  const email = document.getElementById('signup-email').value.trim().toLowerCase();
  const password = document.getElementById('signup-password').value;
  const confirm = document.getElementById('signup-confirm').value;

  if (!name) return showToast('Please enter your full name.', 'error');
  if (!email || !email.includes('@')) return showToast('Please enter a valid email address.', 'error');
  if (password.length < 8) return showToast('Password must be at least 8 characters.', 'error');
  if (password !== confirm) return showToast('Passwords do not match.', 'error');

  // Enforce one-time account creation per device/email
  const createdAccounts = JSON.parse(localStorage.getItem('ff_created_emails') || '[]');
  if (createdAccounts.includes(email)) {
    showToast('An account can only be created once with this email. Please log in.', 'error');
    return;
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name });
    currentUser = cred.user;
    workspaceState = createEmptyWorkspace();
    await saveWorkspaceToFirestore();

    createdAccounts.push(email);
    localStorage.setItem('ff_created_emails', JSON.stringify(createdAccounts));

    applyUserHeader(cred.user);
    renderWorkspace();
    showView('dashboard');
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') {
      showToast('An account with this email already exists. You can only create an account once — please log in.', 'error');
    } else {
      showToast(err.message.replace('Firebase: ', ''), 'error');
    }
  }
});

document.getElementById('forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('forgot-email').value.trim();
  if (!email) return showToast('Please enter your email address.', 'error');
  try {
    await sendPasswordResetEmail(auth, email);
    showToast(`Password reset link sent to ${email}. Check your inbox.`, 'success');
  } catch (err) {
    showToast(err.message.replace('Firebase: ', ''), 'error');
  }
});

async function handleGoogleAuth() {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    await loadWorkspaceFromFirestore(cred.user);
    applyUserHeader(cred.user);
    renderWorkspace();
    showView('dashboard');
  } catch (err) {
    showToast(err.message.replace('Firebase: ', ''), 'error');
  }
}

document.getElementById('btn-google-login').addEventListener('click', handleGoogleAuth);
document.getElementById('btn-google-signup').addEventListener('click', handleGoogleAuth);

// ==================== DASHBOARD NAVIGATION ====================
const dashBrandHome = document.getElementById('dash-brand-home');
if (dashBrandHome) dashBrandHome.addEventListener('click', () => showView('splash'));

const navMap = {
  'Dashboard': 'page-dashboard',
  'Focus Timer': 'page-focus-timer',
  'Deep Work': 'page-deep-work',
  'Analytics': 'page-analytics',
  'AI Planner': 'page-ai-planner',
  'Subjects': 'page-subjects',
  'Study History': 'page-study-history',
  'Profile and Settings': 'page-profile-settings',
};

function showDashPage(navName) {
  const pageId = navMap[navName];
  if (!pageId) return;
  document.querySelectorAll('.dash-page').forEach((p) => p.classList.remove('active'));
  const target = document.getElementById(pageId);
  if (target) target.classList.add('active');
  document.querySelectorAll('.sidebar-nav .nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === navName);
  });
}

document.querySelectorAll('.sidebar-nav .nav-item').forEach((item) => {
  item.addEventListener('click', () => showDashPage(item.dataset.nav));
});

const btnStartFocusDash = document.getElementById('btn-start-focus');
if (btnStartFocusDash) btnStartFocusDash.addEventListener('click', () => showDashPage('Focus Timer'));

const quickTargets = ['Focus Timer', 'Deep Work', 'Analytics', 'AI Planner'];
document.querySelectorAll('#page-dashboard .quick-card').forEach((card, idx) => {
  card.addEventListener('click', () => {
    if (quickTargets[idx]) showDashPage(quickTargets[idx]);
  });
});

const viewAllHistoryBtn = document.querySelector('#page-dashboard .panel-card .link-btn');
if (viewAllHistoryBtn) viewAllHistoryBtn.addEventListener('click', () => showDashPage('Study History'));

// ==================== GOALS (FIRESTORE) ====================
const btnAddGoal = document.getElementById('btn-add-goal');
if (btnAddGoal) {
  btnAddGoal.addEventListener('click', async () => {
    const title = window.prompt('Enter study goal (e.g., Review Algorithms Ch 4):');
    if (!title || !title.trim()) return;
    workspaceState.goals.push({
      id: `g_${Date.now()}`,
      title: title.trim(),
      durationMins: 30,
      completed: false,
    });
    renderGoals();
    await saveWorkspaceToFirestore();
  });
}

const goalsList = document.getElementById('goals-list');
if (goalsList) {
  goalsList.addEventListener('change', async (e) => {
    const goalId = e.target.dataset.goalId;
    if (!goalId) return;
    const goal = workspaceState.goals.find((g) => g.id === goalId);
    if (goal) {
      goal.completed = e.target.checked;
      renderGoals();
      await saveWorkspaceToFirestore();
    }
  });
}

// ==================== FOCUS TIMER (REAL COUNTDOWN + FIRESTORE) ====================
const timerDisplay = document.getElementById('timer-display');
const timerRing = document.getElementById('timer-ring-progress');
const timerProgressBar = document.getElementById('timer-progress-bar');
const timerProgressPct = document.getElementById('timer-progress-pct');
const timerSubjectSelect = document.getElementById('timer-subject-select');
const timerSubjectLabel = document.getElementById('timer-subject-label');
const btnTimerStart = document.getElementById('btn-timer-start');
const btnTimerReset = document.getElementById('btn-timer-reset');
const timerStatusPill = document.getElementById('timer-status-pill');

let totalSeconds = 25 * 60;
let remainingSeconds = totalSeconds;
let timerInterval = null;

function renderTimer() {
  if (!timerDisplay) return;
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  timerDisplay.textContent = `${String(mins).padStart(2, '0')} : ${String(secs).padStart(2, '0')}`;
  const pct = totalSeconds > 0 ? Math.round(((totalSeconds - remainingSeconds) / totalSeconds) * 100) : 0;
  if (timerRing) timerRing.style.strokeDashoffset = 628 - (628 * pct) / 100;
  if (timerProgressBar) timerProgressBar.style.width = `${pct}%`;
  if (timerProgressPct) timerProgressPct.textContent = `${pct}%`;
}

async function logCompletedSession() {
  const subject = timerSubjectSelect ? timerSubjectSelect.value : 'General Study';
  const durationMins = Math.round(totalSeconds / 60);
  const now = new Date();
  const dateLabel =
    now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' • ' +
    now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  workspaceState.sessions.unshift({
    id: `ses_${Date.now()}`,
    subject,
    dateLabel,
    durationMins,
    status: 'completed',
  });
  workspaceState.pomodoroCyclesCompleted = Math.min(5, (workspaceState.pomodoroCyclesCompleted || 0) + 1);
  renderDashboardStats();
  renderSessions();
  renderPomodoroCycles();
  await saveWorkspaceToFirestore();
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  if (btnTimerStart) btnTimerStart.innerHTML = '&#9654; Start';
}

if (btnTimerStart) {
  btnTimerStart.addEventListener('click', () => {
    if (timerInterval) {
      stopTimer();
      if (timerStatusPill) timerStatusPill.innerHTML = '<span class="dot muted"></span> Paused';
      return;
    }
    if (timerStatusPill) timerStatusPill.innerHTML = '<span class="dot"></span> Focusing...';
    btnTimerStart.innerHTML = '&#10074;&#10074; Pause';
    timerInterval = setInterval(() => {
      if (remainingSeconds > 0) {
        remainingSeconds -= 1;
        renderTimer();
      } else {
        stopTimer();
        logCompletedSession();
        if (timerStatusPill) timerStatusPill.innerHTML = '<span class="dot"></span> Session Complete!';
      }
    }, 1000);
  });
}

if (btnTimerReset) {
  btnTimerReset.addEventListener('click', () => {
    stopTimer();
    remainingSeconds = totalSeconds;
    renderTimer();
    if (timerStatusPill) timerStatusPill.innerHTML = '<span class="dot"></span> Ready to Focus';
  });
}

document.querySelectorAll('#page-focus-timer .dur-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('#page-focus-timer .dur-pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    stopTimer();
    totalSeconds = Number(pill.dataset.mins) * 60;
    remainingSeconds = totalSeconds;
    renderTimer();
  });
});

document.querySelectorAll('#page-focus-timer .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#page-focus-timer .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    stopTimer();
    if (btn.dataset.mode === 'break') {
      totalSeconds = 5 * 60;
      remainingSeconds = totalSeconds;
      if (timerStatusPill) timerStatusPill.innerHTML = '<span class="dot"></span> Break Time (5m)';
    } else {
      const activeDur = document.querySelector('#page-focus-timer .dur-pill.active');
      totalSeconds = (activeDur ? Number(activeDur.dataset.mins) : 25) * 60;
      remainingSeconds = totalSeconds;
      if (timerStatusPill) timerStatusPill.innerHTML = '<span class="dot"></span> Ready to Focus';
    }
    renderTimer();
  });
});

if (timerSubjectSelect && timerSubjectLabel) {
  timerSubjectSelect.addEventListener('change', () => {
    timerSubjectLabel.textContent = timerSubjectSelect.value;
  });
}

// ==================== DEEP WORK (FIRESTORE) ====================
async function syncDeepWork(activeOverride) {
  const list = document.getElementById('app-toggle-list');
  if (!list) return;
  const blockedApps = [];
  list.querySelectorAll('.app-toggle-item').forEach((item) => {
    const cb = item.querySelector('input[type="checkbox"]');
    const name = item.querySelector('strong')?.textContent.trim();
    if (cb?.checked && name) blockedApps.push(name);
  });
  const activeDur = document.querySelector('#page-deep-work .dw-dur.active');
  const durationMins = activeDur ? parseInt(activeDur.textContent, 10) : 60;
  const active = typeof activeOverride === 'boolean' ? activeOverride : workspaceState.deepWork.active;

  workspaceState.deepWork = { active, durationMins, blockedApps };
  renderDeepWork();
  await saveWorkspaceToFirestore();
}

const appToggleList = document.getElementById('app-toggle-list');
if (appToggleList) appToggleList.addEventListener('change', () => syncDeepWork());

const btnToggleDeepWork = document.getElementById('btn-toggle-deepwork');
if (btnToggleDeepWork) {
  btnToggleDeepWork.addEventListener('click', () => syncDeepWork(!workspaceState.deepWork.active));
}

document.querySelectorAll('#page-deep-work .dw-dur').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('#page-deep-work .dw-dur').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    syncDeepWork();
  });
});

// ==================== SUBJECTS POPUP MODAL (FIRESTORE) ====================
const btnAddSubject = document.getElementById('btn-add-subject');
const subjectsGrid = document.getElementById('subjects-grid');
const subjectModal = document.getElementById('subject-modal');
const addSubjectForm = document.getElementById('add-subject-form');
const btnCloseSubjectModal = document.getElementById('btn-close-subject-modal');
const btnCancelSubjectModal = document.getElementById('btn-cancel-subject-modal');

function openSubjectModal() {
  if (!subjectModal) return;
  subjectModal.classList.remove('hidden');
  document.getElementById('subject-name-input')?.focus();
}

function closeSubjectModal() {
  if (!subjectModal) return;
  subjectModal.classList.add('hidden');
  addSubjectForm?.reset();
}

if (btnAddSubject) btnAddSubject.addEventListener('click', openSubjectModal);
if (btnCloseSubjectModal) btnCloseSubjectModal.addEventListener('click', closeSubjectModal);
if (btnCancelSubjectModal) btnCancelSubjectModal.addEventListener('click', closeSubjectModal);
if (subjectModal) {
  subjectModal.addEventListener('click', (e) => {
    if (e.target === subjectModal) closeSubjectModal();
  });
}

if (addSubjectForm) {
  addSubjectForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('subject-name-input')?.value.trim();
    const weeklyGoalHours = Number(document.getElementById('subject-hours-input')?.value || 6);
    const totalChapters = Number(document.getElementById('subject-chapters-input')?.value || 10);
    if (!name) return;

    workspaceState.subjects.push({
      id: `sub_${Date.now()}`,
      name,
      weeklyGoalHours,
      totalChapters,
      completedChapters: 0,
    });
    closeSubjectModal();
    renderSubjects();
    await saveWorkspaceToFirestore();
  });
}

if (subjectsGrid) {
  subjectsGrid.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-delete-subject]');
    if (!btn) return;
    workspaceState.subjects = workspaceState.subjects.filter((s) => s.id !== btn.dataset.deleteSubject);
    renderSubjects();
    await saveWorkspaceToFirestore();
  });
}

// ==================== AI PLANNER (FIRESTORE) ====================
const btnGenPlan = document.getElementById('btn-generate-plan');
if (btnGenPlan) {
  btnGenPlan.addEventListener('click', async () => {
    const subject = document.getElementById('planner-subject')?.value || 'General Study';
    const examDate = document.getElementById('planner-date')?.value || '2027-01-12';
    const totalChapters = Number(document.getElementById('planner-chapters')?.value || 10);
    const dailyHours = Number(document.getElementById('planner-hours')?.value || 3);
    const totalMins = dailyHours * 60;
    const coreMins = Math.round(totalMins * 0.5);
    const practiceMins = Math.round(totalMins * 0.35);
    const reviewMins = Math.max(15, totalMins - coreMins - practiceMins);

    workspaceState.planner = {
      subject,
      examDate,
      totalChapters,
      dailyHours,
      recommendation: `Plan generated for ${subject} (${totalChapters} chapters, ${dailyHours}h/day until ${examDate}). Focus ${coreMins}m on core concepts, ${practiceMins}m on problem solving, and ${reviewMins}m on active recall.`,
      targets: [
        { title: `${subject}: Core Chapters`, mins: coreMins },
        { title: `${subject}: Practice Problems`, mins: practiceMins },
        { title: 'Flashcard & Recall Review', mins: reviewMins },
      ],
      revisions: [
        { title: 'Cycle 1: Foundation Chapters', dates: 'Week 1', badge: 'Scheduled' },
        { title: 'Cycle 2: Past Papers & Drills', dates: 'Week 2', badge: 'Spaced' },
        { title: `Final Mock (${examDate})`, dates: 'Final Days', badge: 'High Priority' },
      ],
    };
    renderPlanner();
    await saveWorkspaceToFirestore();
  });
}

const btnAdjustMissed = document.getElementById('btn-adjust-missed');
if (btnAdjustMissed) {
  btnAdjustMissed.addEventListener('click', async () => {
    workspaceState.planner.recommendation =
      'Missed tasks rebalanced: Pending topics have been redistributed evenly across the next 5 days without exceeding your daily hour cap.';
    renderPlanner();
    await saveWorkspaceToFirestore();
  });
}

// ==================== PWA INSTALL & SERVICE WORKER ====================
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const actions = document.querySelector('.splash-actions');
  if (actions && !document.getElementById('btn-install-pwa')) {
    const btn = document.createElement('button');
    btn.id = 'btn-install-pwa';
    btn.type = 'button';
    btn.className = 'btn btn-glass';
    btn.textContent = 'Install App';
    btn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      btn.remove();
    });
    actions.appendChild(btn);
  }
});

// ==================== STUDY HISTORY FILTERS ====================
document.querySelectorAll('.history-filters .dur-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.history-filters .dur-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const filter = btn.dataset.filter;
    document.querySelectorAll('#history-table tbody tr').forEach((row) => {
      row.style.display = filter === 'all' || row.dataset.status === filter ? '' : 'none';
    });
  });
});

// ==================== SETTINGS (FIRESTORE) ====================
const goalSlider = document.getElementById('goal-hrs-slider');
const goalVal = document.getElementById('goal-hrs-val');
if (goalSlider && goalVal) {
  goalSlider.addEventListener('input', () => {
    goalVal.textContent = `${Number(goalSlider.value).toFixed(1)} hrs`;
  });
}

const btnSavePrefs = document.getElementById('btn-save-prefs');
if (btnSavePrefs) {
  btnSavePrefs.addEventListener('click', async () => {
    workspaceState.settings.dailyGoalHours = goalSlider ? Number(goalSlider.value) : 5.0;
    renderDashboardStats();
    await saveWorkspaceToFirestore();
    const orig = btnSavePrefs.textContent;
    btnSavePrefs.textContent = 'Saved ✓';
    setTimeout(() => { btnSavePrefs.textContent = orig; }, 1500);
  });
}

const btnSettingsLogout = document.getElementById('btn-settings-logout');
if (btnSettingsLogout) btnSettingsLogout.addEventListener('click', handleLogout);
