# RISE — Architecture Audit & Ecosystem Integration Plan

> **Audit Date:** 2026-12-16  
> **Git Checkpoint:** `pre-ecosystem-upgrade` (`00e4a1d`)  
> **Live Reference:** `https://rise-one-eosin.vercel.app/index.html`

---

## 1. Discovered Stack & Runtime Architecture
- **Frontend:** Multi-page static HTML5, CSS3, and Vanilla JavaScript (ES Modules + classic scripts). No React/Next.js/Vite build step.
- **Hosting / Deployment:** Static root (`firebase.json` `public: "."`) deployed on Vercel (`rise-one-eosin.vercel.app`).
- **Authentication:** Firebase Authentication v10.12.2 (`GoogleAuthProvider`, `signInWithPopup`, `onAuthStateChanged`) via `firebase-config.js`.
- **Database:** Cloud Firestore v10.12.2 (`db` in `firebase-config.js`) governed by `firestore.rules`.
- **File Storage:** Firebase Storage v10.12.2 (`papers/{uid}/...`, `avatars/{uid}/...`, `timetables/{uid}/...`) governed by `storage.rules`.
- **AI Integrations:** Google Gemini API (`ai-study.js` for Astra AI chat; `timetable.js` for timetable image extraction).
- **Charts & Markdown:** Chart.js (`cdn.jsdelivr.net`), Marked.js + Highlight.js (`cdnjs.cloudflare.com`).
- **Installed Node Dependencies:** `puppeteer` (`package.json`, dev/testing).

---

## 2. Inventory of Existing Pages & Routes (All Preserved)

| Route | Purpose | Primary CSS | Primary JS | Data Sources |
|---|---|---|---|---|
| `index.html` | Auth gate, onboarding, Campus Dashboard, Community Feed, Semester Chat | `base.css`, `index.css`, `home.css`, `footer.css` | `script.js`, `home.js`, `rise-ui.js` | Firestore `users`, `posts`, `semester_chats`; `localStorage` cache |
| `study.html` | Study Hub (semester progress chart, subject cards, unit preview) | `base.css`, `index.css`, `footer.css` | `script.js`, `syllabus.js`, `rise-ui.js` | Firestore `users/{uid}` (`profile`, `progress`) |
| `topics.html` | Topic-level 3-state syllabus tracker + Astra AI deep-link | `base.css`, `topics.css` | `topics.js`, `syllabus.js` | Firestore `users/{uid}` (`profile`, `progress`) |
| `old-papers.html` | University PYQ repository (local PDFs + community uploads) | `base.css`, `old-papers.css`, `footer.css` | inline module + `syllabus.js` | Static `all-papar/*` + Firestore `papers` |
| `upload-paper.html` | Upload PYQ PDF/image & earn contribution points | `base.css`, `footer.css`, inline | inline module | Firebase Storage `papers/{uid}/*` + Firestore `papers`, `users/{uid}` |
| `ai-study.html` | Astra AI Study Assistant | `base.css`, `ai-study.css` | `ai-study.js` | Gemini API + `localStorage` (`rise_ai_chats_v2`) |
| `timetable.html` | Class Timetable extraction & viewer | `base.css`, `index.css`, `timetable.css`, `footer.css` | `timetable.js`, `rise-ui.js` | `localStorage` (`rise_timetables_json`) + Gemini Vision API |
| `events.html` | Events, Semester Quizzes, CSV import, Scoreboard, Badges | `base.css`, `index.css`, `events.css`, `footer.css` | `events.js`, `rise-ui.js` | Firestore `quizzes`, `quizzes/{id}/participants`, `users/{uid}` |
| `leaderboard.html` | Global Scholars Leaderboard | `base.css`, `index.css`, `leaderboard.css` | `leaderboard.js`, `rise-ui.js` | Firestore `users` (`quizPoints`, `quizzesPlayed`) |
| `work.html` | Projects / 100x Productivity (Tasks + Pomodoro Timer) | `base.css`, `index.css`, `work.css` | `work.js`, `rise-ui.js` | `localStorage` (`rise_tasks`) |
| `profile.html` | Student Profile, Badges, Subject Report, Rank, Back Subjects | `base.css`, `profile.css`, `footer.css` | `profile.js`, `syllabus.js` | Firestore `users`, `quizzes`; `localStorage` (`myEarnedBadges`) |
| `add-back-subject.html` | Add back subject to current semester tracking | `base.css`, `footer.css`, inline | inline module + `syllabus.js` | Firestore `users/{uid}` (`profile.backSubjects`) |

---

## 3. Existing Firestore Collections & Security Findings
1. `users/{userId}` — Signed-in users can read all profiles (used by `profile.js` and `leaderboard.js`) and write only their own document.
2. `users/{userId}/{document=**}` — **Audit Finding:** Currently `allow read: if request.auth != null;`, which would allow any authenticated student to read another student's subcollections. New private user subcollections (`private/*` for wellness, mood, notifications, preferences, tasks, assignments, focus sessions) MUST restrict `read` and `write` strictly to `request.auth != null && request.auth.uid == userId`.
3. `papers/{paperId}` — Public read, authenticated owner-enforced create/update/delete.
4. `quizzes/{quizId}` & `participants/{participantId}` — Public read/create/update (preserved).
5. `posts/{postId}` — Community feed posts (preserved).
6. `semester_chats/{semId}/messages/{msgId}` — Semester room messages (preserved).

---

## 4. Security & API Findings
- `ai-study.js` currently embeds a client-side `GEMINI_API_KEY`.
- `timetable.js` has a `YOUR_API_KEY_HERE` placeholder.
- **Remediation:** Add a Vercel serverless proxy (`/api/gemini.js`) reading `process.env.GEMINI_API_KEY`, remove embedded secrets from client JS, support authenticated context-aware requests in Astra AI (without sending private wellness/mood notes), and render clear setup states when `/api/gemini` is unconfigured.

---

## 5. Planned Ecosystem Enhancements (Backward-Compatible)
- **Design System Alignment:** Harmonize `base.css` with the calm Minimal Academic SaaS palette (`#F6F7F2` background, `#FFFFFF` surface, `#344C3B` deep green, `#78977B` primary sage, `#E8EFE5` soft sage, `#F0F5EC` light mint, `#252C28` main text, `#777F79` secondary text, `#E5EAE3` border, `#E4EDF7` soft blue, `#EAE6F5` soft lavender, `#F7E9DC` warm peach) harmonized with RISE's Golden R symbol (`#FFC928`), `Manrope` + `Inter` typography, and uniform Lucide SVG icons.
- **Unified 5-Section Navigation:** Reorganize sidebar into **MY CAMPUS**, **MY ACADEMICS**, **MY PRODUCTIVITY**, **MY WELLNESS**, and **MY PROGRESS** with all existing routes preserved.
- **New Integrated Pages & Modules:**
  - `academics.html` (Assignments Manager + Exam Preparation Workspace + Enhanced Timetable Editor/Weekly Grid)
  - `productivity.html` (Unified Task Manager migrating `rise_tasks`, Persistent Focus Timer sessions, Smart Scheduler engine, Goals & Habits) — while keeping `work.html` working as a direct route!
  - `wellness.html` (Optional Basic Wellness Overview, Hydration ml tracker, Manual Activity tracker, Sleep tracker, Private Mood check-in)
  - `analytics.html` (Unified 4-tab Analytics: Academic, Productivity, Wellness, Overall Progress + Personalized Profile/Preferences)
  - Centralized in-app **Notification Center** & **Dashboard Personalization** across the unified dashboard (`index.html`).
- **Private Data Storage (`rise-data.js`):** Owner-scoped Firestore subcollection `users/{uid}/private/{entity}` (with `localStorage` mirror scoped by `uid` for instant offline/unauthenticated preview resilience and safe migration of existing `rise_tasks` / `rise_timetables_json`), strictly protected by `firestore.rules`.
