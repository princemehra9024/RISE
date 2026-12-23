/* ==========================================================================
   RISE-DATA.JS — Unified Owner-Scoped Ecosystem Store (Firebase + Local Cache)
   Strictly preserves existing Firestore collections and enforces user ownership
   under users/{uid}/private/{bucket}. Private wellness/mood data is never
   shared with community, leaderboard, or Astra AI context.
   ========================================================================== */

import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { getSyllabus, syllabus as defaultSyllabus } from './syllabus.js';

export const todayISO = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const DEFAULTS = {
  academics: {
    assignments: [],
    exams: [],
    timetableEvents: [],
    revisionChecklist: {}
  },
  productivity: {
    tasks: [],
    projects: [],
    focusSessions: [],
    goals: [],
    habits: [],
    habitLogs: {}
  },
  wellness: {
    hydrationLogs: [],
    activityLogs: [],
    sleepLogs: [],
    moodCheckins: []
  },
  preferences: {
    dailyStudyTargetMins: 120,
    preferredStudyStart: '18:00',
    preferredStudyEnd: '22:00',
    wellnessTargets: {
      hydrationMl: 2500,
      sleepHours: 8,
      activityMins: 30
    },
    hiddenWidgets: [],
    notificationsConfig: {
      assignments: true,
      exams: true,
      classes: true,
      study: true,
      hydration: false,
      bedtime: false,
      browserPush: false
    }
  },
  notifications: {
    items: []
  }
};

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function getLocalKey(uid, bucket) {
  return `rise_v2_${uid || 'guest'}_${bucket}`;
}

export async function waitForCurrentUser(timeoutMs = 3500) {
  if (auth.currentUser) return auth.currentUser;
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) { done = true; unsub(); resolve(auth.currentUser || null); }
    }, timeoutMs);
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!done) { done = true; clearTimeout(timer); unsub(); resolve(user || null); }
    });
  });
}

export async function loadBucket(bucket, uidOverride = null) {
  const user = auth.currentUser;
  const uid = uidOverride || user?.uid || 'guest';
  const base = clone(DEFAULTS[bucket] || {});

  let localData = null;
  try {
    const raw = localStorage.getItem(getLocalKey(uid, bucket));
    if (raw) localData = JSON.parse(raw);
  } catch (e) { /* ignore */ }

  let merged = localData ? { ...base, ...localData } : base;

  if (user && uid !== 'guest') {
    try {
      const ref = doc(db, 'users', user.uid, 'private', bucket);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        merged = { ...base, ...snap.data() };
        try { localStorage.setItem(getLocalKey(uid, bucket), JSON.stringify(merged)); } catch (e) {}
      }
    } catch (err) {
      console.warn(`loadBucket(${bucket}) using local cache:`, err.message);
    }
  }

  // Safe one-time migration of legacy localStorage rise_tasks -> productivity.tasks
  if (bucket === 'productivity') {
    try {
      const legacyRaw = localStorage.getItem('rise_tasks');
      if (legacyRaw) {
        const legacyTasks = JSON.parse(legacyRaw);
        if (Array.isArray(legacyTasks) && legacyTasks.length > 0 && (!merged.tasks || merged.tasks.length === 0)) {
          merged.tasks = legacyTasks.map((t, i) => ({
            id: t.id || `legacy_${i}_${Date.now()}`,
            title: t.text || t.title || 'Untitled Task',
            category: t.category || 'Academic',
            priority: t.priority || 'Medium',
            dueDate: t.dueDate || todayISO(),
            subject: t.subject || '',
            completed: !!t.completed,
            status: t.completed ? 'Completed' : 'To-Do',
            createdAt: t.createdAt || new Date().toISOString()
          }));
          await saveBucket('productivity', merged, uid);
        }
      }
    } catch (e) { /* ignore legacy parse issues */ }
  }

  return merged;
}

export async function saveBucket(bucket, data, uidOverride = null) {
  const user = auth.currentUser;
  const uid = uidOverride || user?.uid || 'guest';
  const payload = { ...data, updatedAt: new Date().toISOString() };

  try {
    localStorage.setItem(getLocalKey(uid, bucket), JSON.stringify(payload));
  } catch (e) {
    console.warn('Could not cache locally:', e);
  }

  // Keep work.js legacy rise_tasks synced seamlessly if productivity.tasks changed
  if (bucket === 'productivity' && Array.isArray(data.tasks)) {
    try {
      const legacyShape = data.tasks.map(t => ({
        id: t.id,
        text: t.title,
        dueDate: t.dueDate || todayISO(),
        priority: t.priority || 'Medium',
        completed: !!t.completed,
        category: t.category || 'Academic',
        subject: t.subject || ''
      }));
      localStorage.setItem('rise_tasks', JSON.stringify(legacyShape));
    } catch (e) {}
  }

  if (user && uid !== 'guest') {
    try {
      const ref = doc(db, 'users', user.uid, 'private', bucket);
      await setDoc(ref, payload, { merge: true });
    } catch (err) {
      console.warn(`saveBucket(${bucket}) Firestore fallback:`, err.message);
    }
  }
  return payload;
}

export async function loadUserRootDoc() {
  const user = auth.currentUser;
  if (!user) return { profile: null, progress: {}, quizPoints: 0, quizzesPlayed: 0, badges: [] };
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) return snap.data();
  } catch (err) {
    console.warn('Could not load user root doc:', err.message);
  }
  return { profile: null, progress: {}, quizPoints: 0, quizzesPlayed: 0, badges: [] };
}

export function computeSyllabusStats(profile, progressData = {}) {
  const syl = getSyllabus(profile) || defaultSyllabus;
  let totalTopics = 0;
  let completedTopics = 0;
  const subjectStats = [];

  (syl?.subjects || []).forEach(sub => {
    let subTotal = 0;
    let subDone = 0;
    const remainingList = [];
    (sub.units || []).forEach((unit, ui) => {
      (unit.topics || []).forEach((topic, ti) => {
        totalTopics++;
        subTotal++;
        const val = progressData[`${sub.id}-${ui}-${ti}`];
        const isDone = val === true || val === 2;
        if (isDone) {
          completedTopics++;
          subDone++;
        } else {
          remainingList.push({ unit: unit.name, topic });
        }
      });
    });
    const pct = subTotal === 0 ? 0 : Math.round((subDone * 100) / subTotal);
    subjectStats.push({
      id: sub.id,
      name: sub.name,
      total: subTotal,
      completed: subDone,
      remaining: subTotal - subDone,
      pct,
      remainingList
    });
  });

  const overallPct = totalTopics === 0 ? 0 : Math.round((completedTopics * 100) / totalTopics);
  return {
    syllabus: syl,
    totalTopics,
    completedTopics,
    remainingTopics: totalTopics - completedTopics,
    overallPct,
    subjectStats
  };
}

export function getLegacyTimetables(semesterFilter = null) {
  try {
    const raw = localStorage.getItem('rise_timetables_json');
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    if (semesterFilter) return arr.filter(t => String(t.semester) === String(semesterFilter));
    return arr;
  } catch {
    return [];
  }
}

export function getTodayWeekdayName() {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()];
}

export async function pushNotification({ title, message, category = 'study', dedupeKey = null }) {
  const store = await loadBucket('notifications');
  const items = Array.isArray(store.items) ? store.items : [];
  if (dedupeKey && items.some(n => n.dedupeKey === dedupeKey)) {
    return store;
  }
  const item = {
    id: 'n_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    title,
    message,
    category,
    dedupeKey,
    read: false,
    createdAt: new Date().toISOString()
  };
  const updated = { items: [item, ...items].slice(0, 40) };
  await saveBucket('notifications', updated);
  window.dispatchEvent(new CustomEvent('rise:notifications-updated'));
  return updated;
}

/**
 * Generates contextual, rule-based smart reminders without repeating duplicates on the same day.
 */
export async function syncSmartNotifications() {
  const user = auth.currentUser;
  if (!user) return;
  const prefs = await loadBucket('preferences');
  const cfg = prefs.notificationsConfig || DEFAULTS.preferences.notificationsConfig;
  const acad = await loadBucket('academics');
  const today = todayISO();

  if (cfg.assignments && Array.isArray(acad.assignments)) {
    for (const a of acad.assignments) {
      if (a.status !== 'Completed' && a.status !== 'Submitted' && a.dueDate) {
        const diffDays = Math.ceil((new Date(a.dueDate) - new Date(today)) / 86400000);
        if (diffDays >= 0 && diffDays <= 2) {
          await pushNotification({
            title: diffDays === 0 ? `Due Today: ${a.title}` : `Upcoming Assignment: ${a.title}`,
            message: `${a.subject || 'Coursework'} is due on ${a.dueDate}.`,
            category: 'assignment',
            dedupeKey: `assign_${a.id}_${today}`
          });
        }
      }
    }
  }

  if (cfg.exams && Array.isArray(acad.exams)) {
    for (const ex of acad.exams) {
      if (ex.date) {
        const diffDays = Math.ceil((new Date(ex.date) - new Date(today)) / 86400000);
        if (diffDays >= 0 && diffDays <= 5) {
          await pushNotification({
            title: `Exam in ${diffDays} day${diffDays === 1 ? '' : 's'}: ${ex.subject}`,
            message: `${ex.title || 'Exam'} scheduled for ${ex.date}.`,
            category: 'exam',
            dedupeKey: `exam_${ex.id}_${today}`
          });
        }
      }
    }
  }

  if (cfg.hydration) {
    const well = await loadBucket('wellness');
    const todayMl = (well.hydrationLogs || []).filter(l => l.date === today).reduce((s, l) => s + Number(l.amountMl || 0), 0);
    const targetMl = prefs.wellnessTargets?.hydrationMl || 2500;
    if (todayMl < targetMl * 0.5 && new Date().getHours() >= 15) {
      await pushNotification({
        title: 'Hydration Check',
        message: `You've logged ${todayMl} ml of your ${targetMl} ml daily water target.`,
        category: 'hydration',
        dedupeKey: `hydration_${today}`
      });
    }
  }
}

/**
 * Returns strictly authorized academic & productivity context for Astra AI.
 * NEVER includes private wellness logs, sleep records, or mood check-ins.
 */
export async function getAuthorizedAIContext() {
  const user = auth.currentUser;
  if (!user) return null;

  const [root, acad, prod] = await Promise.all([
    loadUserRootDoc(),
    loadBucket('academics'),
    loadBucket('productivity')
  ]);

  const profile = root.profile || {};
  const sylStats = computeSyllabusStats(profile, root.progress || {});
  const pendingAssignments = (acad.assignments || [])
    .filter(a => a.status !== 'Completed')
    .slice(0, 6)
    .map(a => ({ title: a.title, subject: a.subject, dueDate: a.dueDate, status: a.status }));

  const upcomingExams = (acad.exams || [])
    .slice(0, 5)
    .map(e => ({ subject: e.subject, title: e.title, date: e.date }));

  const openTasks = (prod.tasks || [])
    .filter(t => !t.completed)
    .slice(0, 8)
    .map(t => ({ title: t.title, category: t.category, priority: t.priority, dueDate: t.dueDate }));

  const todayFocusMins = (prod.focusSessions || [])
    .filter(s => s.date === todayISO() && s.completed)
    .reduce((sum, s) => sum + Number(s.durationMins || 0), 0);

  return {
    studentName: profile.studentName || user.displayName || 'Student',
    course: profile.branch || 'IMCA',
    semester: profile.semester || '1',
    studyGoal: profile.goal || '',
    overallSyllabusPercent: sylStats.overallPct,
    subjects: sylStats.subjectStats.map(s => ({ name: s.name, completedPercent: s.pct, remainingTopics: s.remaining })),
    pendingAssignments,
    upcomingExams,
    openTasks,
    todayFocusMinutes: todayFocusMins,
    activeGoals: (prod.goals || []).slice(0, 5).map(g => ({ title: g.title, current: g.current, target: g.target }))
  };
}
