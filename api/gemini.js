// ==========================================================================
// api/gemini.js — Secure Server-Side Gemini Proxy for Astra AI & Timetable OCR
// Reads GEMINI_API_KEY exclusively from server environment variables.
// ==========================================================================

const DEFAULT_SYSTEM_PROMPT = `You are Astra — a brilliant, calm, and encouraging academic & productivity study companion for university students inside RISE.
- Give clear, well-structured answers using proper markdown (headings, bold, lists, code blocks).
- For code: specify the language after triple backticks (e.g. \`\`\`python).
- For math and algorithms: explain step by step.
- Stay focused on academics, coursework, programming, exams, and healthy study planning.`;

function sanitizeAuthorizedContext(raw) {
  if (!raw || typeof raw !== 'object') return null;
  // Explicitly whitelist ONLY academic & productivity fields; strip any wellness/mood fields if passed.
  return {
    studentName: String(raw.studentName || 'Student').slice(0, 60),
    course: String(raw.course || '').slice(0, 40),
    semester: String(raw.semester || '').slice(0, 10),
    studyGoal: String(raw.studyGoal || '').slice(0, 160),
    overallSyllabusPercent: Number(raw.overallSyllabusPercent || 0),
    subjects: Array.isArray(raw.subjects) ? raw.subjects.slice(0, 12) : [],
    pendingAssignments: Array.isArray(raw.pendingAssignments) ? raw.pendingAssignments.slice(0, 6) : [],
    upcomingExams: Array.isArray(raw.upcomingExams) ? raw.upcomingExams.slice(0, 5) : [],
    openTasks: Array.isArray(raw.openTasks) ? raw.openTasks.slice(0, 8) : [],
    todayFocusMinutes: Number(raw.todayFocusMinutes || 0)
  };
}

module.exports = async function handler(req, res) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (req.method === 'GET') {
    return res.status(200).json({ configured: Boolean(apiKey) });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!apiKey) {
    console.warn('/api/gemini called without GEMINI_API_KEY environment variable configured.');
    return res.status(503).json({
      configured: false,
      error: 'The AI service is temporarily unavailable. Please try again later or enter items manually.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const mode = body.mode || 'chat';

    // 1. Timetable Image OCR Extraction Mode
    if (mode === 'timetable-ocr') {
      const { imageBase64, mimeType } = body;
      if (!imageBase64 || !mimeType) {
        return res.status(400).json({ error: 'Missing image data for timetable extraction.' });
      }

      const ocrPrompt = `Extract the class schedule from this timetable image.
Focus ONLY on Monday to Sunday. Return STRICTLY raw JSON with day names as keys and arrays of { "time": string, "subject": string } as values.`;

      const ocrUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
      const upstream = await fetch(ocrUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: ocrPrompt },
              { inline_data: { mime_type: mimeType, data: imageBase64 } }
            ]
          }]
        })
      });

      const data = await upstream.json();
      if (!upstream.ok || data.error) {
        return res.status(upstream.status || 500).json({ error: data.error?.message || 'Timetable OCR failed.' });
      }

      let textRes = (data.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      textRes = textRes.replace(/```json/g, '').replace(/```/g, '').trim();
      const schedule = JSON.parse(textRes);
      return res.status(200).json({ schedule });
    }

    // 2. Astra AI Chat Streaming Mode
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      return res.status(400).json({ error: 'No messages provided.' });
    }

    const safeContext = sanitizeAuthorizedContext(body.context);
    const systemText = safeContext
      ? `${DEFAULT_SYSTEM_PROMPT}\n\nAuthorized Student Academic Context (use only to tailor explanations & study advice):\n${JSON.stringify(safeContext)}`
      : DEFAULT_SYSTEM_PROMPT;

    const streamUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse&key=${apiKey}`;
    const upstream = await fetch(streamUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(m.content || '') }]
        })),
        systemInstruction: { parts: [{ text: systemText }] },
        generationConfig: { temperature: 0.7, maxOutputTokens: 4096, topP: 0.95 }
      })
    });

    if (!upstream.ok) {
      const err = await upstream.json().catch(() => ({}));
      return res.status(upstream.status).json({ error: err.error?.message || `Upstream HTTP ${upstream.status}` });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(decoder.decode(value, { stream: true }));
    }
    res.end();
  } catch (err) {
    console.error('/api/gemini error:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: err.message || 'Internal AI proxy error.' });
    }
    res.end();
  }
};
