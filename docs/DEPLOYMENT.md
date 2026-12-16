# RISE — Ecosystem Setup & Deployment Guide

## 1. Architecture Overview
- **Frontend**: Static HTML5 + CSS3 + Vanilla ES Modules (`base.css`, `rise-icons.js`, `rise-data.js`, `rise-ui.js`).
- **Backend / Database / Storage / Auth**: Firebase Authentication (Google Sign-In), Cloud Firestore (`users`, `posts`, `papers`, `quizzes`, `semester_chats`, plus owner-only `users/{uid}/private/{bucket}`), and Firebase Storage (`avatars/`, `papers/`, `timetables/`).
- **Serverless AI Proxy**: Vercel serverless function [`api/gemini.js`](../api/gemini.js) powering **Astra AI** (`ai-study.html`) and **Timetable Image OCR** (`timetable.html`) without exposing `GEMINI_API_KEY` in client code.

## 2. Environment Variables (Vercel / Serverless)
Add the following environment variable in your **Vercel Dashboard -> Project Settings -> Environment Variables** (or local `.env` when running `vercel dev`):

```env
GEMINI_API_KEY=<your-google-ai-studio-gemini-key>
```

> **Security Note**: Do NOT place any Gemini API key in client-side JS files. If `GEMINI_API_KEY` is unset, `ai-study.html` and `timetable.html` display a setup banner instead of making unauthenticated or mock responses.

## 3. Deploying Updated Firestore Security Rules
Owner-only private buckets (`users/{userId}/private/{document=**}`) were added to [`firestore.rules`](../firestore.rules) so private wellness, sleep, mood, tasks, and preferences remain restricted exclusively to `request.auth.uid == userId`:

```bash
firebase deploy --only firestore:rules
```

## 4. Deploying to Vercel
1. Push the repository to GitHub (`main` branch) or run `vercel --prod`.
2. Ensure `GEMINI_API_KEY` is configured in Vercel Environment Variables.
3. Verify `/api/gemini` returns `{"configured": true}` on a `GET` request.
