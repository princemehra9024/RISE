/* ==========================================================================
   ACADEMIC-ICONS.JS — Custom Subject & Module SVG Illustrations for Stage 3
   Shared across Study Hub, Syllabus Tracker, Old Papers, Assignments & Exams
   ========================================================================== */

const PAL = {
  purple: '#5546D8',
  purpleDark: '#2F2483',
  lavender: '#F3F1FF',
  lavenderMid: '#DDD8FB',
  gold: '#F5C542',
  coral: '#F28B78',
  peach: '#FFE1D9',
  cream: '#FFF8EC',
  ink: '#191715',
  brown: '#594333'
};

const SUBJECT_ILLUSTRATIONS = {
  code: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="10" width="52" height="44" rx="12" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2"/>
      <path d="M6 20H58" stroke="${PAL.lavenderMid}" stroke-width="2"/>
      <circle cx="15" cy="15" r="2.2" fill="${PAL.coral}"/>
      <circle cx="22" cy="15" r="2.2" fill="${PAL.gold}"/>
      <circle cx="29" cy="15" r="2.2" fill="${PAL.purple}"/>
      <path d="M23 30L15 36.5L23 43" stroke="${PAL.purple}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M41 30L49 36.5L41 43" stroke="${PAL.purple}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M35 28L29 45" stroke="${PAL.gold}" stroke-width="2.6" stroke-linecap="round"/>
    </svg>`,
  database: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="12" y="14" width="40" height="38" rx="10" fill="${PAL.lavender}"/>
      <ellipse cx="32" cy="18" rx="17" ry="6.5" fill="${PAL.purple}"/>
      <path d="M15 18V30C15 33.6 22.6 36.5 32 36.5C41.4 36.5 49 33.6 49 30V18" stroke="${PAL.purple}" stroke-width="2.4" fill="#FFFFFF" fill-opacity="0.88"/>
      <path d="M15 30V43C15 46.6 22.6 49.5 32 49.5C41.4 49.5 49 46.6 49 43V30" stroke="${PAL.purple}" stroke-width="2.4" fill="${PAL.lavender}"/>
      <ellipse cx="32" cy="18" rx="17" ry="6.5" fill="${PAL.gold}" fill-opacity="0.85" stroke="${PAL.purple}" stroke-width="2"/>
      <circle cx="23" cy="36" r="2.2" fill="${PAL.coral}"/>
      <circle cx="23" cy="44" r="2.2" fill="${PAL.purple}"/>
    </svg>`,
  algorithms: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M32 16L18 33M32 16L46 33M18 33L12 48M18 33L26 48M46 33L40 48M46 33L52 48" stroke="${PAL.purple}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="32" cy="15" r="7" fill="${PAL.gold}" stroke="${PAL.purple}" stroke-width="2.2"/>
      <circle cx="18" cy="33" r="6" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2.2"/>
      <circle cx="46" cy="33" r="6" fill="${PAL.peach}" stroke="${PAL.coral}" stroke-width="2.2"/>
      <circle cx="12" cy="49" r="4.5" fill="#FFFFFF" stroke="${PAL.purple}" stroke-width="2"/>
      <circle cx="26" cy="49" r="4.5" fill="#FFFFFF" stroke="${PAL.purple}" stroke-width="2"/>
      <circle cx="40" cy="49" r="4.5" fill="#FFFFFF" stroke="${PAL.purple}" stroke-width="2"/>
      <circle cx="52" cy="49" r="4.5" fill="${PAL.purple}"/>
    </svg>`,
  web: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="7" y="12" width="50" height="40" rx="10" fill="#FFFFFF" stroke="${PAL.purple}" stroke-width="2.2"/>
      <path d="M7 22H57" stroke="${PAL.lavenderMid}" stroke-width="2"/>
      <rect x="13" y="27" width="16" height="19" rx="4" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="1.6"/>
      <rect x="33" y="27" width="18" height="8" rx="3" fill="${PAL.gold}"/>
      <rect x="33" y="38" width="18" height="8" rx="3" fill="${PAL.peach}" stroke="${PAL.coral}" stroke-width="1.4"/>
      <circle cx="14" cy="17" r="2" fill="${PAL.coral}"/>
      <circle cx="20" cy="17" r="2" fill="${PAL.gold}"/>
    </svg>`,
  hardware: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="16" y="16" width="32" height="32" rx="8" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2.4"/>
      <rect x="24" y="24" width="16" height="16" rx="4" fill="${PAL.gold}" stroke="${PAL.purple}" stroke-width="2"/>
      <path d="M24 9V16M32 9V16M40 9V16M24 48V55M32 48V55M40 48V55M9 24H16M9 32H16M9 40H16M48 24H55M48 32H55M48 40H55" stroke="${PAL.purple}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="32" cy="32" r="3" fill="${PAL.purple}"/>
    </svg>`,
  network: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="32" cy="32" r="20" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2.2"/>
      <ellipse cx="32" cy="32" rx="9" ry="20" stroke="${PAL.purple}" stroke-width="2"/>
      <path d="M13 26H51M13 38H51" stroke="${PAL.purple}" stroke-width="1.8"/>
      <circle cx="48" cy="16" r="5" fill="${PAL.gold}" stroke="${PAL.purple}" stroke-width="2"/>
      <circle cx="16" cy="47" r="4.5" fill="${PAL.coral}" stroke="#FFFFFF" stroke-width="1.5"/>
    </svg>`,
  security: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M32 9L50 16V31C50 43.2 42 51.5 32 55C22 51.5 14 43.2 14 31V16L32 9Z" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2.4" stroke-linejoin="round"/>
      <rect x="24" y="29" width="16" height="13" rx="3.5" fill="${PAL.gold}" stroke="${PAL.purple}" stroke-width="2"/>
      <path d="M27 29V25C27 22.2 29.2 20 32 20C34.8 20 37 22.2 37 25V29" stroke="${PAL.purple}" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="32" cy="35.5" r="2" fill="${PAL.purple}"/>
    </svg>`,
  ai: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="10" y="10" width="44" height="44" rx="14" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2"/>
      <path d="M32 17L35.6 28.4L47 32L35.6 35.6L32 47L28.4 35.6L17 32L28.4 28.4L32 17Z" fill="${PAL.gold}" stroke="${PAL.purple}" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="20" cy="20" r="2.8" fill="${PAL.coral}"/>
      <circle cx="45" cy="44" r="2.8" fill="${PAL.purple}"/>
    </svg>`,
  math: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="10" y="10" width="44" height="44" rx="12" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2.2"/>
      <path d="M18 44C22 44 24 22 32 22C40 22 42 44 46 44" stroke="${PAL.purple}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M16 44H48" stroke="${PAL.brown}" stroke-width="2" stroke-linecap="round"/>
      <circle cx="32" cy="22" r="4" fill="${PAL.gold}" stroke="${PAL.purple}" stroke-width="2"/>
      <path d="M19 18H27M23 14V22" stroke="${PAL.coral}" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`,
  graphics: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="9" y="12" width="46" height="40" rx="11" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2.2"/>
      <circle cx="24" cy="26" r="6" fill="${PAL.gold}"/>
      <path d="M15 45L28 31L37 39L43 33L50 45H15Z" fill="${PAL.purple}" fill-opacity="0.86"/>
      <circle cx="45" cy="22" r="4" fill="${PAL.coral}"/>
    </svg>`,
  docs: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="14" y="10" width="36" height="44" rx="8" fill="#FFFFFF" stroke="${PAL.purple}" stroke-width="2.2"/>
      <rect x="20" y="17" width="24" height="8" rx="3" fill="${PAL.lavender}"/>
      <path d="M21 31H43M21 38H39M21 45H33" stroke="${PAL.purple}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="46" cy="46" r="8" fill="${PAL.gold}" stroke="${PAL.purple}" stroke-width="2"/>
      <path d="M43 46L45.2 48.2L49.5 43.8" stroke="${PAL.ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  books: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12 18C12 14.7 14.7 12 18 12H31V50H18C14.7 50 12 47.3 12 44V18Z" fill="${PAL.lavender}" stroke="${PAL.purple}" stroke-width="2.2"/>
      <path d="M52 18C52 14.7 49.3 12 46 12H33V50H46C49.3 50 52 47.3 52 44V18Z" fill="#FFFFFF" stroke="${PAL.purple}" stroke-width="2.2"/>
      <path d="M18 22H26M18 29H26M38 22H46M38 29H44" stroke="${PAL.purple}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M36 12V24L40 21L44 24V12" fill="${PAL.gold}" stroke="${PAL.purple}" stroke-width="1.6"/>
    </svg>`
};

export function getSubjectIllustration(subjectId = '', subjectName = '') {
  const key = `${subjectId} ${subjectName}`.toLowerCase();

  if (/security|cyber|crypto|forensic/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.security;
  }
  if (/dbms|database|sql/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.database;
  }
  if (/artificial|intelligence|machine learning|\bai\b|\bml\b|data science|mining/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.ai;
  }
  if (/data struct|algorithm|daa|graph theory|discrete|automata|toc/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.algorithms;
  }
  if (/web|html|css|internet|multimedia/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.web;
  }
  if (/graphic|animation/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.graphics;
  }
  if (/architecture|operating|\bos\b|microprocessor|digital|hardware|embedded/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.hardware;
  }
  if (/network|cloud|mobile|android|iot|distributed/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.network;
  }
  if (/math|stat|probab|numerical|calculus|algebra|conm/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.math;
  }
  if (/software eng|\bsad\b|analysis|english|communication|management|report/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.docs;
  }
  if (/\b(c|cpp|c\+\+|java|python|oop|object oriented|program|compiler|system programming)\b/.test(key)) {
    return SUBJECT_ILLUSTRATIONS.code;
  }
  return SUBJECT_ILLUSTRATIONS.books;
}

export const MODULE_HERO_SVGS = {
  studyHub: `
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="14" y="24" width="92" height="72" rx="18" fill="${PAL.lavender}" fill-opacity="0.16" stroke="${PAL.gold}" stroke-width="2"/>
      <path d="M60 32L94 46L60 60L26 46L60 32Z" fill="${PAL.gold}" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
      <path d="M40 53V72C40 72 48 80 60 80C72 80 80 72 80 72V53" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
      <path d="M90 48V68" stroke="${PAL.gold}" stroke-width="3" stroke-linecap="round"/>
      <circle cx="90" cy="72" r="4" fill="${PAL.coral}"/>
    </svg>`,
  syllabusTracker: `
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="20" y="16" width="80" height="88" rx="16" fill="#FFFFFF" fill-opacity="0.12" stroke="${PAL.lavenderMid}" stroke-width="2"/>
      <rect x="34" y="34" width="52" height="12" rx="6" fill="${PAL.gold}"/>
      <rect x="34" y="54" width="38" height="12" rx="6" fill="${PAL.peach}"/>
      <rect x="34" y="74" width="46" height="12" rx="6" fill="${PAL.lavender}"/>
      <circle cx="26" cy="40" r="4" fill="${PAL.gold}"/>
      <circle cx="26" cy="60" r="4" fill="${PAL.coral}"/>
      <circle cx="26" cy="80" r="4" fill="${PAL.lavender}"/>
    </svg>`,
  oldPapers: `
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="30" y="18" width="62" height="78" rx="12" fill="${PAL.lavender}" fill-opacity="0.24" stroke="${PAL.lavenderMid}" stroke-width="2"/>
      <rect x="22" y="26" width="62" height="78" rx="12" fill="#FFFFFF" fill-opacity="0.96" stroke="${PAL.gold}" stroke-width="2.5"/>
      <rect x="33" y="38" width="26" height="8" rx="4" fill="${PAL.purple}"/>
      <path d="M33 56H72M33 67H66M33 78H58" stroke="${PAL.purpleDark}" stroke-width="3" stroke-linecap="round"/>
      <circle cx="84" cy="86" r="14" fill="${PAL.gold}" stroke="${PAL.ink}" stroke-width="2.2"/>
      <path d="M78 86L82 90L90 82" stroke="${PAL.ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  academics: `
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="18" y="24" width="54" height="72" rx="12" fill="#FFFFFF" fill-opacity="0.95" stroke="${PAL.lavenderMid}" stroke-width="2"/>
      <rect x="28" y="16" width="34" height="14" rx="7" fill="${PAL.gold}" stroke="${PAL.ink}" stroke-width="2"/>
      <path d="M30 44L34 48L42 40M30 60L34 64L42 56" stroke="${PAL.purple}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M47 44H62M47 60H60M30 76H58" stroke="${PAL.brown}" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="84" cy="72" r="22" fill="${PAL.lavender}" stroke="${PAL.gold}" stroke-width="2.5"/>
      <path d="M84 60V72L92 77" stroke="${PAL.purple}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
};
