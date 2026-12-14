/* ==========================================================================
   Finley's Grand Line Timetable (7IBA) — Application Logic
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'finley_grand_line_timetable_v1';
  const PIN_UNLOCK_KEY = 'finley_grand_line_unlocked_v1';
  const PIN_CUSTOM_KEY = 'finley_grand_line_pin_v1';
  const DEFAULT_PIN = '7184'; // 7IBA
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const BREAK_LETTERS = ['B', 'R', 'E', 'A', 'K'];
  const MAX_LESSONS = 8;

  const DEFAULT_SCHEDULE = {
    dayStart: '08:40',
    regMins: 15,
    numLessons: 5,
    lessonMins: 55,
    numBreaks: 1,
    breakMins: 20,
    lunchMins: 55,
    showBeforeClubs: false,
    beforeClubMins: 45,
    showAfterClubs: false,
    afterClubMins: 55
  };

  function clampInt(val, min, max, fallback) {
    const n = parseInt(val, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function sanitizeSchedule(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    return {
      dayStart: typeof s.dayStart === 'string' && /^\d{2}:\d{2}$/.test(s.dayStart) ? s.dayStart : DEFAULT_SCHEDULE.dayStart,
      regMins: clampInt(s.regMins, 0, 60, DEFAULT_SCHEDULE.regMins),
      numLessons: clampInt(s.numLessons, 1, MAX_LESSONS, DEFAULT_SCHEDULE.numLessons),
      lessonMins: clampInt(s.lessonMins, 15, 120, DEFAULT_SCHEDULE.lessonMins),
      numBreaks: clampInt(s.numBreaks, 0, 2, DEFAULT_SCHEDULE.numBreaks),
      breakMins: clampInt(s.breakMins, 5, 60, DEFAULT_SCHEDULE.breakMins),
      lunchMins: clampInt(s.lunchMins, 0, 120, DEFAULT_SCHEDULE.lunchMins),
      showBeforeClubs: Boolean(s.showBeforeClubs),
      beforeClubMins: clampInt(s.beforeClubMins, 15, 120, DEFAULT_SCHEDULE.beforeClubMins),
      showAfterClubs: Boolean(s.showAfterClubs),
      afterClubMins: clampInt(s.afterClubMins, 15, 120, DEFAULT_SCHEDULE.afterClubMins)
    };
  }

  function hhmmToMinutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function minutesToHHMM(totalMins) {
    const safe = ((totalMins % 1440) + 1440) % 1440;
    const h = Math.floor(safe / 60);
    const m = safe % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function buildTimeSlots(schedule) {
    const cfg = sanitizeSchedule(schedule);
    const slots = [];
    const dayStartMins = hhmmToMinutes(cfg.dayStart);

    // Optional Before-School Clubs & Activities
    if (cfg.showBeforeClubs) {
      const beforeStart = Math.max(0, dayStartMins - cfg.beforeClubMins);
      slots.push({
        id: 'before_club',
        start: minutesToHHMM(beforeStart),
        end: minutesToHHMM(dayStartMins),
        label: 'Before School',
        type: 'lesson',
        isClub: true
      });
    }

    let cursor = dayStartMins;

    // Registration / Form
    if (cfg.regMins > 0) {
      slots.push({
        id: 'reg',
        start: minutesToHHMM(cursor),
        end: minutesToHHMM(cursor + cfg.regMins),
        label: 'Reg / Form',
        type: 'lesson'
      });
      cursor += cfg.regMins;
    }

    const n = cfg.numLessons;
    const break1After =
      cfg.numBreaks >= 1 && n >= 3
        ? (n >= 5 ? 2 : 1)
        : (cfg.numBreaks >= 1 && n === 2 && cfg.lunchMins === 0 ? 1 : null);

    const lunchAfter =
      cfg.lunchMins > 0 && n >= 2
        ? (n === 5 ? 3 : Math.min(n - 1, Math.max((break1After || 0) + 1, Math.ceil(n / 2))))
        : null;

    let break2After =
      cfg.numBreaks >= 2 && n >= 4
        ? Math.min(n - 1, (lunchAfter || (break1After || 1) + 1) + 1)
        : null;
    if (break2After === lunchAfter || break2After === break1After) {
      break2After = null;
    }

    for (let p = 1; p <= n; p++) {
      slots.push({
        id: `p${p}`,
        start: minutesToHHMM(cursor),
        end: minutesToHHMM(cursor + cfg.lessonMins),
        label: `Period ${p}`,
        type: 'lesson'
      });
      cursor += cfg.lessonMins;

      if (p === break1After) {
        slots.push({
          id: 'break1',
          start: minutesToHHMM(cursor),
          end: minutesToHHMM(cursor + cfg.breakMins),
          label: cfg.numBreaks > 1 ? 'Break 1' : 'Break',
          type: 'break'
        });
        cursor += cfg.breakMins;
      }

      if (p === lunchAfter) {
        slots.push({
          id: 'lunch',
          start: minutesToHHMM(cursor),
          end: minutesToHHMM(cursor + cfg.lunchMins),
          label: 'Lunch',
          type: 'lunch'
        });
        cursor += cfg.lunchMins;
      }

      if (p === break2After) {
        slots.push({
          id: 'break2',
          start: minutesToHHMM(cursor),
          end: minutesToHHMM(cursor + cfg.breakMins),
          label: 'Break 2',
          type: 'break'
        });
        cursor += cfg.breakMins;
      }
    }

    // Optional After-School Clubs & Activities
    if (cfg.showAfterClubs) {
      slots.push({
        id: 'after_club',
        start: minutesToHHMM(cursor),
        end: minutesToHHMM(cursor + cfg.afterClubMins),
        label: 'After School',
        type: 'lesson',
        isClub: true
      });
    }

    return slots;
  }

  function getAllLessonSlotIds() {
    const ids = ['before_club', 'reg'];
    for (let p = 1; p <= MAX_LESSONS; p++) ids.push(`p${p}`);
    ids.push('after_club');
    return ids;
  }

  // Available Visual Themes
  const THEMES = {
    onepiece: {
      name: 'One Piece',
      sub: 'Grand Line Logbook',
      eyebrow: 'GRAND LINE LOGBOOK • STRAW HAT EDITION',
      themeColor: '#0b2545',
      swatch: 'linear-gradient(135deg, #0b2545 42%, #ffb703 42%, #c1121f 100%)'
    },
    dbz: {
      name: 'Dragon Ball Z',
      sub: 'Super Saiyan Energy',
      eyebrow: 'CAPSULE CORP • SUPER SAIYAN EDITION',
      themeColor: '#ea580c',
      swatch: 'linear-gradient(135deg, #f97316 45%, #1d3575 45%, #facc15 100%)'
    },
    gtavi: {
      name: 'GTA VI',
      sub: 'Vice City Neon',
      eyebrow: 'VICE CITY • LEONIDA EDITION',
      themeColor: '#120b24',
      swatch: 'linear-gradient(135deg, #ff2e97 35%, #00f0ff 70%, #ff9f1c 100%)'
    },
    cyberpunk: {
      name: 'Cyberpunk',
      sub: 'Night City 2077',
      eyebrow: 'NIGHT CITY HUD • CYBERNETICS EDITION',
      themeColor: '#07080d',
      swatch: 'linear-gradient(135deg, #0a0b10 42%, #fcee0a 42%, #00f0ff 100%)'
    },
    papercraft: {
      name: 'Paper Craft',
      sub: 'Handmade Collage',
      eyebrow: 'HANDMADE NOTEBOOK • PAPER CRAFT EDITION',
      themeColor: '#3d5a80',
      swatch: 'linear-gradient(135deg, #f5efe6 38%, #e05a47 38%, #52b788 100%)'
    },
    ghibli: {
      name: 'Studio Ghibli',
      sub: 'Meadow & Sky',
      eyebrow: 'FOREST & SKY • STUDIO GHIBLI EDITION',
      themeColor: '#2d5a4c',
      swatch: 'linear-gradient(135deg, #2d5a4c 40%, #5c9ead 75%, #e9c46a 100%)'
    }
  };

  // Straw Hat Crew Color Palette
  const CREW_COLORS = {
    nami:      { name: 'Nami Orange',     short: 'Maths',   hex: '#ea580c', bg: 'rgba(234, 88, 12, 0.12)' },
    robin:     { name: 'Robin Purple',    short: 'English', hex: '#7c3aed', bg: 'rgba(124, 58, 237, 0.12)' },
    franky:    { name: 'Franky Cyan',     short: 'Science', hex: '#0891b2', bg: 'rgba(8, 145, 178, 0.12)' },
    zoro:      { name: 'Zoro Green',      short: 'Spanish', hex: '#15803d', bg: 'rgba(21, 128, 61, 0.12)' },
    gold:      { name: 'Grand Line Gold', short: 'Hist/Geo',hex: '#b45309', bg: 'rgba(180, 83, 9, 0.13)' },
    luffy:     { name: 'Luffy Red',       short: 'P.E.',    hex: '#c1121f', bg: 'rgba(193, 18, 31, 0.12)' },
    merry:     { name: 'Merry Navy',      short: 'Form',    hex: '#1d4ed8', bg: 'rgba(29, 78, 216, 0.11)' },
    usopp:     { name: 'Usopp Ochre',     short: 'Art/DT',  hex: '#d97706', bg: 'rgba(217, 119, 6, 0.13)' },
    cyborg:    { name: 'Cyborg Teal',     short: 'IT/Comp', hex: '#0f766e', bg: 'rgba(15, 118, 110, 0.12)' },
    brook:     { name: 'Brook Indigo',    short: 'Music',   hex: '#4f46e5', bg: 'rgba(79, 70, 229, 0.12)' },
    poneglyph: { name: 'Poneglyph Slate', short: 'R.S.',    hex: '#475569', bg: 'rgba(71, 85, 105, 0.13)' },
    chopper:   { name: 'Chopper Rose',    short: 'PSHE',    hex: '#be185d', bg: 'rgba(190, 24, 93, 0.12)' }
  };

  // Pre-loaded Default Timetable Data (7IBA)
  function getDefaultLessons() {
    return {
      Monday: {
        reg:   { subject: 'Form',     room: 'C03',  classCode: '7IBA',     teacher: 'IBA', color: 'merry',  note: '' },
        p1:    { subject: 'Form',     room: 'C03',  classCode: '7x/Pm5',   teacher: 'IBA', color: 'merry',  note: '' },
        p2:    { subject: 'Art / DT', room: 'DT1',  classCode: '7x/ArDt1', teacher: 'CHI', color: 'usopp',  note: '' },
        p3:    { subject: 'Spanish',  room: 'C02',  classCode: '7x/Sp3',   teacher: 'JJF', color: 'zoro',   note: '' },
        p4:    { subject: 'Science',  room: 'L8',   classCode: '7x/Sc1',   teacher: 'ARO', color: 'franky', note: '' },
        p5:    { subject: 'English',  room: 'C23',  classCode: '7x/En3',   teacher: 'EAS', color: 'robin',  note: '' },
        p6:    null,
        pmreg: null
      },
      Tuesday: {
        reg:   { subject: 'Form',                         room: 'C03',  classCode: '7IBA',   teacher: 'IBA', color: 'merry',   note: '' },
        p1:    { subject: 'Personal Development (PSHE)',  room: 'C15',  classCode: '7x/Pd3', teacher: 'JTU', color: 'chopper', note: '' },
        p2:    { subject: 'English',                      room: 'C23',  classCode: '7x/En3', teacher: 'EAS', color: 'robin',   note: '' },
        p3:    { subject: 'Computing / IT',               room: 'C13',  classCode: '7x/Co1', teacher: 'NBR', color: 'cyborg',  note: '' },
        p4:    { subject: 'Science',                      room: 'L7',   classCode: '7x/Sc1', teacher: 'DSU', color: 'franky',  note: '' },
        p5:    { subject: 'Maths',                        room: 'C025', classCode: '7x/Ma1', teacher: 'MJA', color: 'nami',    note: '' },
        p6:    null,
        pmreg: null
      },
      Wednesday: {
        reg:   { subject: 'Form',              room: 'C03',  classCode: '7IBA',   teacher: 'IBA', color: 'merry',     note: '' },
        p1:    { subject: 'Maths',             room: 'C025', classCode: '7x/Ma1', teacher: 'MJA', color: 'nami',      note: '' },
        p2:    { subject: 'English',           room: 'C23',  classCode: '7x/En3', teacher: 'EAS', color: 'robin',     note: '' },
        p3:    { subject: 'Religious Studies', room: 'L5',   classCode: '7x/Rs3', teacher: 'STH', color: 'poneglyph', note: '' },
        p4:    { subject: 'Geography',         room: 'C022', classCode: '7x/Gg3', teacher: 'JTH', color: 'gold',      note: '' },
        p5:    { subject: 'Science',           room: 'L7',   classCode: '7x/Sc1', teacher: 'DSU', color: 'franky',    note: '' },
        p6:    null,
        pmreg: null
      },
      Thursday: {
        reg:   { subject: 'Form',    room: 'C03',  classCode: '7IBA',   teacher: 'IBA', color: 'merry', note: '' },
        p1:    { subject: 'Music',   room: 'C02',  classCode: '7x/Mu1', teacher: 'GSW', color: 'brook', note: '' },
        p2:    { subject: 'Spanish', room: 'C02',  classCode: '7x/Sp3', teacher: 'JJF', color: 'zoro',  note: '' },
        p3:    { subject: 'Maths',   room: 'C025', classCode: '7x/Ma1', teacher: 'RAS', color: 'nami',  note: '' },
        p4:    { subject: 'Maths',   room: 'C026', classCode: '7x/Ma1', teacher: 'RAS', color: 'nami',  note: '' },
        p5:    { subject: 'English', room: 'C23',  classCode: '7x/En3', teacher: 'EAS', color: 'robin', note: '' },
        p6:    null,
        pmreg: null
      },
      Friday: {
        reg:   { subject: 'Form',    room: 'C03',  classCode: '7IBA',   teacher: 'IBA', color: 'merry',  note: '' },
        p1:    { subject: 'English', room: 'C23',  classCode: '7x/En3', teacher: 'EAS', color: 'robin',  note: '' },
        p2:    { subject: 'Maths',   room: 'C025', classCode: '7x/Ma1', teacher: 'MJA', color: 'nami',   note: '' },
        p3:    { subject: 'Science', room: 'L8',   classCode: '7x/Sc1', teacher: 'ARO', color: 'franky', note: '' },
        p4:    { subject: 'History', room: 'C2',   classCode: '7x/Hi3', teacher: 'EPU', color: 'gold',   note: '' },
        p5:    { subject: 'P.E.',    room: 'FS',   classCode: '7x/Pe1', teacher: 'RSN', color: 'luffy',  note: 'Bring PE kit' },
        p6:    null,
        pmreg: { subject: 'Form',    room: 'C03',  classCode: '7IBA',   teacher: 'IBA', color: 'merry',  note: '' }
      }
    };
  }

  // Application State
  let state = loadState();
  let selectedMobileDay = getInitialMobileDay();
  let swapMode = false;
  let swapSource = null; // { day, slotId }
  let dragSource = null; // { day, slotId }
  let selectedColorKey = 'nami';
  let lastLiveKey = '';
  let toastTimeout = null;

  // DOM References
  const desktopBody = document.getElementById('desktopTimetableBody');
  const mobileBody = document.getElementById('mobileTimetableBody');
  const dayTabs = Array.from(document.querySelectorAll('.day-tab'));
  const dayHeaders = Array.from(document.querySelectorAll('[data-day-header]'));
  const crewLegend = document.getElementById('crewLegend');

  const swapModeBtn = document.getElementById('swapModeBtn');
  const swapBtnLabel = document.getElementById('swapBtnLabel');
  const swapBanner = document.getElementById('swapBanner');
  const swapInstruction = document.getElementById('swapInstruction');
  const cancelSwapBtn = document.getElementById('cancelSwapBtn');

  const liveStatusPill = document.getElementById('liveStatusPill');
  const ukClockText = document.getElementById('ukClockText');
  const liveHeadline = document.getElementById('liveHeadline');
  const liveSubline = document.getElementById('liveSubline');
  const countdownLabel = document.getElementById('countdownLabel');
  const countdownTimer = document.getElementById('countdownTimer');

  // Edit Modal DOM
  const editModalOverlay = document.getElementById('editModalOverlay');
  const closeEditModalBtn = document.getElementById('closeEditModal');
  const cancelEditBtn = document.getElementById('cancelEditBtn');
  const clearLessonBtn = document.getElementById('clearLessonBtn');
  const editLessonForm = document.getElementById('editLessonForm');
  const editSlotMeta = document.getElementById('editSlotMeta');
  const editDayInput = document.getElementById('editDay');
  const editSlotIdInput = document.getElementById('editSlotId');
  const inputSubject = document.getElementById('inputSubject');
  const inputRoom = document.getElementById('inputRoom');
  const inputClass = document.getElementById('inputClass');
  const inputTeacher = document.getElementById('inputTeacher');
  const inputNote = document.getElementById('inputNote');
  const colorSwatchPicker = document.getElementById('colorSwatchPicker');

  // Settings & Confirm Modals DOM
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsModalOverlay = document.getElementById('settingsModalOverlay');
  const closeSettingsModalBtn = document.getElementById('closeSettingsModal');
  const settingNumLessons = document.getElementById('settingNumLessons');
  const settingLessonMins = document.getElementById('settingLessonMins');
  const settingNumBreaks = document.getElementById('settingNumBreaks');
  const settingBreakMins = document.getElementById('settingBreakMins');
  const settingLunchMins = document.getElementById('settingLunchMins');
  const toggleBeforeClubs = document.getElementById('toggleBeforeClubs');
  const beforeClubDurationWrap = document.getElementById('beforeClubDurationWrap');
  const settingBeforeClubMins = document.getElementById('settingBeforeClubMins');
  const toggleAfterClubs = document.getElementById('toggleAfterClubs');
  const afterClubDurationWrap = document.getElementById('afterClubDurationWrap');
  const settingAfterClubMins = document.getElementById('settingAfterClubMins');
  const exportJsonBtn = document.getElementById('exportJsonBtn');
  const importJsonBtn = document.getElementById('importJsonBtn');
  const importFileInput = document.getElementById('importFileInput');
  const resetTimetableBtn = document.getElementById('resetTimetableBtn');
  const themePickerGrid = document.getElementById('themePickerGrid');
  const logbookEyebrow = document.querySelector('.logbook-eyebrow');
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');

  const confirmModalOverlay = document.getElementById('confirmModalOverlay');
  const cancelResetBtn = document.getElementById('cancelResetBtn');
  const confirmResetBtn = document.getElementById('confirmResetBtn');
  const toastEl = document.getElementById('toast');

  // PIN Lock DOM
  const pinLockOverlay = document.getElementById('pinLockOverlay');
  const pinDots = Array.from(document.querySelectorAll('#pinDots .pin-dot'));
  const pinDotsContainer = document.getElementById('pinDots');
  const pinErrorMsg = document.getElementById('pinErrorMsg');
  const pinDigitBtns = Array.from(document.querySelectorAll('[data-pin-digit]'));
  const pinClearBtn = document.getElementById('pinClearBtn');
  const pinBackBtn = document.getElementById('pinBackBtn');
  const pinRememberCheckbox = document.getElementById('pinRememberCheckbox');
  const changePinBtn = document.getElementById('changePinBtn');
  const lockNowBtn = document.getElementById('lockNowBtn');
  let enteredPin = '';

  /* ------------------------------------------------------------------------
     State Persistence
     ------------------------------------------------------------------------ */

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.lessons && typeof parsed.lessons === 'object') {
          const schedule = parsed.schedule
            ? sanitizeSchedule(parsed.schedule)
            : sanitizeSchedule({ ...DEFAULT_SCHEDULE, showAfterClubs: Boolean(parsed.showAfterSchool) });
          const theme = THEMES[parsed.theme] ? parsed.theme : 'onepiece';
          return {
            lessons: mergeWithDefaultStructure(parsed.lessons),
            schedule,
            theme
          };
        }
      }
    } catch (err) {
      console.warn('Could not read saved timetable, loading defaults:', err);
    }
    return {
      lessons: mergeWithDefaultStructure(getDefaultLessons()),
      schedule: { ...DEFAULT_SCHEDULE },
      theme: 'onepiece'
    };
  }

  function mergeWithDefaultStructure(savedLessons) {
    const defaults = getDefaultLessons();
    const slotIds = getAllLessonSlotIds();
    const merged = {};
    DAYS.forEach((day) => {
      merged[day] = {};
      slotIds.forEach((slotId) => {
        if (savedLessons[day] && Object.prototype.hasOwnProperty.call(savedLessons[day], slotId)) {
          merged[day][slotId] = savedLessons[day][slotId];
        } else if (slotId === 'after_club' && savedLessons[day]?.p6) {
          merged[day][slotId] = savedLessons[day].p6;
        } else {
          merged[day][slotId] = defaults[day]?.[slotId] ?? null;
        }
      });
    });
    return merged;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to save timetable to localStorage:', err);
      showToast('Could not save to browser storage.');
    }
  }

  /* ------------------------------------------------------------------------
     UK Time & Live Status Calculation
     ------------------------------------------------------------------------ */

  function getUKNow() {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const parts = fmt.formatToParts(now);
    const map = {};
    parts.forEach((p) => {
      map[p.type] = p.value;
    });
    const hour = Number(map.hour === '24' ? 0 : map.hour);
    const minute = Number(map.minute);
    const second = Number(map.second);
    return {
      weekday: map.weekday,
      hour,
      minute,
      second,
      totalSeconds: hour * 3600 + minute * 60 + second,
      clockString: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')} UK`
    };
  }

  function getInitialMobileDay() {
    const uk = getUKNow();
    return DAYS.includes(uk.weekday) ? uk.weekday : 'Monday';
  }

  function timeToSeconds(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 3600 + m * 60;
  }

  function formatCountdown(seconds) {
    const safe = Math.max(0, Math.floor(seconds));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) {
      return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function getVisibleSlots() {
    return buildTimeSlots(state.schedule);
  }

  function computeLiveStatus() {
    const uk = getUKNow();
    const isSchoolDay = DAYS.includes(uk.weekday);
    const slots = getVisibleSlots();

    let currentSlot = null;
    let nextSlot = null;

    if (isSchoolDay) {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const startSec = timeToSeconds(s.start);
        const endSec = timeToSeconds(s.end);
        if (uk.totalSeconds >= startSec && uk.totalSeconds < endSec) {
          currentSlot = s;
          nextSlot = slots[i + 1] || null;
          break;
        }
        if (uk.totalSeconds < startSec && !nextSlot) {
          nextSlot = s;
          break;
        }
      }
    }

    return {
      uk,
      isSchoolDay,
      activeDay: isSchoolDay ? uk.weekday : null,
      currentSlot,
      nextSlot
    };
  }

  function describeSlot(day, slot) {
    if (!slot) return 'Home Time';
    if (slot.type === 'break') return 'Break — Grand Line Island Stop';
    if (slot.type === 'lunch') return "Sanji's Galley — Lunch";
    const lesson = state.lessons[day]?.[slot.id];
    if (!lesson || !lesson.subject) return `${slot.label} (Free Slot)`;
    const roomPart = lesson.room ? ` in ${lesson.room}` : '';
    const teacherPart = lesson.teacher ? ` (${lesson.teacher})` : '';
    return `${lesson.subject}${roomPart}${teacherPart}`;
  }

  function updateLiveBanner() {
    const status = computeLiveStatus();
    const { uk, isSchoolDay, activeDay, currentSlot, nextSlot } = status;

    ukClockText.textContent = `${uk.weekday} • ${uk.clockString}`;

    if (isSchoolDay && currentSlot) {
      const remaining = timeToSeconds(currentSlot.end) - uk.totalSeconds;
      liveStatusPill.textContent = 'LIVE NOW';
      liveStatusPill.classList.add('active-now');
      liveHeadline.textContent = `Now (${currentSlot.start}–${currentSlot.end}): ${describeSlot(activeDay, currentSlot)}`;
      if (nextSlot) {
        liveSubline.textContent = `Up Next at ${nextSlot.start}: ${describeSlot(activeDay, nextSlot)}`;
      } else {
        liveSubline.textContent = `Up Next at ${currentSlot.end}: Set Sail for Home!`;
      }
      countdownLabel.textContent = 'BELL RINGS IN';
      countdownTimer.textContent = formatCountdown(remaining);
    } else if (isSchoolDay && nextSlot) {
      const untilStart = timeToSeconds(nextSlot.start) - uk.totalSeconds;
      liveStatusPill.textContent = 'UP NEXT';
      liveStatusPill.classList.remove('active-now');
      liveHeadline.textContent = `Before School • First Up (${nextSlot.start}): ${describeSlot(activeDay, nextSlot)}`;
      liveSubline.textContent = 'Check your bag, Log Pose, and equipment notes!';
      countdownLabel.textContent = 'STARTS IN';
      countdownTimer.textContent = formatCountdown(untilStart);
    } else {
      // After school or weekend
      const nextSchoolDay = getNextSchoolDay(uk.weekday);
      const firstSlot = getVisibleSlots()[0];
      liveStatusPill.textContent = isSchoolDay ? 'VOYAGE COMPLETE' : 'SHORE LEAVE';
      liveStatusPill.classList.remove('active-now');
      liveHeadline.textContent = isSchoolDay
        ? `School's finished for ${uk.weekday}!`
        : 'Weekend Shore Leave on the Thousand Sunny!';
      liveSubline.textContent = `Next Voyage: ${nextSchoolDay} at ${firstSlot.start} — ${describeSlot(nextSchoolDay, firstSlot)}`;
      countdownLabel.textContent = 'NEXT DAY';
      countdownTimer.textContent = nextSchoolDay.slice(0, 3).toUpperCase();
    }

    // Re-render highlights if active day or slot changed
    const liveKey = `${activeDay || 'none'}_${currentSlot ? currentSlot.id : 'none'}`;
    if (liveKey !== lastLiveKey) {
      lastLiveKey = liveKey;
      renderAll();
    }
  }

  function getNextSchoolDay(weekday) {
    const idx = DAYS.indexOf(weekday);
    if (idx === -1 || idx === DAYS.length - 1) return 'Monday';
    return DAYS[idx + 1];
  }

  /* ------------------------------------------------------------------------
     SVG Helpers (Sanji's Galley Meat-on-the-Bone Icon)
     ------------------------------------------------------------------------ */

  const MEAT_SVG = `
    <svg width="34" height="24" viewBox="0 0 48 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="3" y="13" width="42" height="6" rx="3" fill="#fffdf5" stroke="#0b2545" stroke-width="2"/>
      <circle cx="5" cy="12" r="3.5" fill="#fffdf5" stroke="#0b2545" stroke-width="1.8"/>
      <circle cx="5" cy="20" r="3.5" fill="#fffdf5" stroke="#0b2545" stroke-width="1.8"/>
      <circle cx="43" cy="12" r="3.5" fill="#fffdf5" stroke="#0b2545" stroke-width="1.8"/>
      <circle cx="43" cy="20" r="3.5" fill="#fffdf5" stroke="#0b2545" stroke-width="1.8"/>
      <ellipse cx="24" cy="16" rx="14" ry="10.5" fill="#b45309" stroke="#0b2545" stroke-width="2.2"/>
      <ellipse cx="24" cy="14" rx="10" ry="5.5" fill="#d97706" opacity="0.65"/>
      <circle cx="19" cy="13" r="2.2" fill="#fde68a" opacity="0.8"/>
    </svg>
  `;

  /* ------------------------------------------------------------------------
     Rendering: Desktop Grid, Mobile Day View, Legend & Swatches
     ------------------------------------------------------------------------ */

  function renderAll() {
    const live = computeLiveStatus();
    renderHeadersAndTabs(live.activeDay);
    renderDesktopGrid(live);
    renderMobileDayView(live);
    renderCrewLegend();
  }

  function renderHeadersAndTabs(activeDay) {
    dayHeaders.forEach((th) => {
      const day = th.getAttribute('data-day-header');
      th.classList.toggle('is-today-col', day === activeDay);
    });

    dayTabs.forEach((btn) => {
      const day = btn.getAttribute('data-day');
      btn.classList.toggle('active', day === selectedMobileDay);
      btn.classList.toggle('is-today', day === activeDay);
    });
  }

  function createLessonCardElement(day, slot, live) {
    const lesson = state.lessons[day]?.[slot.id] || null;
    const isCurrent = live.activeDay === day && live.currentSlot?.id === slot.id;
    const isSwapSelected = swapSource && swapSource.day === day && swapSource.slotId === slot.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lesson-card';
    btn.dataset.day = day;
    btn.dataset.slotId = slot.id;
    btn.draggable = true;

    if (isCurrent) btn.classList.add('is-current');
    if (slot.isClub) btn.classList.add('is-club-slot');
    if (swapMode) btn.classList.add('swap-selectable');
    if (isSwapSelected) btn.classList.add('swap-selected');

    if (!lesson || !lesson.subject) {
      btn.classList.add('is-empty');
      btn.innerHTML = `
        ${isCurrent ? '<span class="live-now-tag">NOW</span>' : ''}
        <span class="empty-slot-text">${slot.isClub ? '+ Add Club / Activity' : '+ Add Lesson'}</span>
      `;
    } else {
      const crew = CREW_COLORS[lesson.color] || CREW_COLORS.merry;
      btn.style.setProperty('--badge-color', crew.hex);
      btn.style.setProperty('--badge-bg', crew.bg);

      const metaChips = [];
      if (lesson.room) metaChips.push(`<span class="meta-chip room-chip">${escapeHtml(lesson.room)}</span>`);
      if (lesson.teacher) metaChips.push(`<span class="meta-chip">${escapeHtml(lesson.teacher)}</span>`);
      if (lesson.classCode) metaChips.push(`<span class="meta-chip">${escapeHtml(lesson.classCode)}</span>`);

      const noteHtml = lesson.note
        ? `<div class="lesson-note-pill" title="${escapeHtml(lesson.note)}">📌 ${escapeHtml(lesson.note)}</div>`
        : '';

      btn.innerHTML = `
        ${isCurrent ? '<span class="live-now-tag">NOW</span>' : ''}
        <div class="lesson-top">
          <span class="lesson-subject">${escapeHtml(lesson.subject)}</span>
          <span class="crew-dot">${escapeHtml(crew.short)}</span>
        </div>
        <div class="lesson-meta">${metaChips.join('')}</div>
        ${noteHtml}
      `;
    }

    // Click handler (either swap or edit)
    btn.addEventListener('click', () => handleLessonClick(day, slot.id));

    // Desktop Drag & Drop handlers
    btn.addEventListener('dragstart', (e) => {
      dragSource = { day, slotId: slot.id };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', `${day}|${slot.id}`);
    });

    btn.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      btn.classList.add('drag-over');
    });

    btn.addEventListener('dragleave', () => {
      btn.classList.remove('drag-over');
    });

    btn.addEventListener('drop', (e) => {
      e.preventDefault();
      btn.classList.remove('drag-over');
      if (dragSource && (dragSource.day !== day || dragSource.slotId !== slot.id)) {
        swapLessons(dragSource, { day, slotId: slot.id });
      }
      dragSource = null;
    });

    btn.addEventListener('dragend', () => {
      dragSource = null;
      document.querySelectorAll('.lesson-card.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });

    return btn;
  }

  function renderDesktopGrid(live) {
    desktopBody.innerHTML = '';
    const slots = getVisibleSlots();

    slots.forEach((slot) => {
      const tr = document.createElement('tr');

      // Time column
      const timeTd = document.createElement('td');
      timeTd.className = `time-cell ${slot.isClub ? 'is-club-time' : ''}`;
      timeTd.innerHTML = `
        <span class="time-range">${slot.start}–${slot.end}</span>
        <span class="period-label">${slot.label}</span>
      `;
      tr.appendChild(timeTd);

      if (slot.type === 'break') {
        const isCurrentBreak = Boolean(live.activeDay && live.currentSlot?.id === slot.id);
        DAYS.forEach((day, idx) => {
          const td = document.createElement('td');
          td.className = 'milestone-break-cell';
          if (isCurrentBreak && live.activeDay === day) {
            td.classList.add('is-current-milestone');
          }
          td.textContent = BREAK_LETTERS[idx];
          tr.appendChild(td);
        });
      } else if (slot.type === 'lunch') {
        const isCurrentLunch = Boolean(live.activeDay && live.currentSlot?.id === 'lunch');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.className = 'milestone-lunch-cell';
        if (isCurrentLunch) td.classList.add('is-current-milestone');
        td.innerHTML = `
          <div class="lunch-banner-inner">
            ${MEAT_SVG}
            <span class="lunch-title">SANJI'S GALLEY — LUNCH</span>
            <span class="lunch-sub">7/Lunch &bull; Refuel for the New World</span>
            ${MEAT_SVG}
          </div>
        `;
        tr.appendChild(td);
      } else {
        DAYS.forEach((day) => {
          const td = document.createElement('td');
          td.className = 'lesson-td';
          td.appendChild(createLessonCardElement(day, slot, live));
          tr.appendChild(td);
        });
      }

      desktopBody.appendChild(tr);
    });
  }

  function renderMobileDayView(live) {
    mobileBody.innerHTML = '';
    const slots = getVisibleSlots();
    const dayIdx = DAYS.indexOf(selectedMobileDay);

    slots.forEach((slot) => {
      if (slot.type === 'break') {
        const isCurrent = live.activeDay === selectedMobileDay && live.currentSlot?.id === slot.id;
        const div = document.createElement('div');
        div.className = `mobile-milestone-card is-break ${isCurrent ? 'is-current-milestone' : ''}`;
        div.innerHTML = `
          <div>
            <div style="font-family: var(--font-display); font-size: 1.25rem; letter-spacing: 0.08em;">
              B-R-E-A-K (${BREAK_LETTERS[dayIdx] || 'B'})
            </div>
            <div style="font-size: 0.76rem; color: #f4e8c1; opacity: 0.9;">Grand Line Island Stop</div>
          </div>
          <div style="font-size: 0.82rem; font-variant-numeric: tabular-nums;">${slot.start}–${slot.end}</div>
        `;
        mobileBody.appendChild(div);
        return;
      }

      if (slot.type === 'lunch') {
        const isCurrent = live.activeDay === selectedMobileDay && live.currentSlot?.id === 'lunch';
        const div = document.createElement('div');
        div.className = `mobile-milestone-card is-lunch ${isCurrent ? 'is-current-milestone' : ''}`;
        div.innerHTML = `
          <div style="display:flex; align-items:center; gap:10px;">
            ${MEAT_SVG}
            <div>
              <div style="font-family: var(--font-display); font-size: 1.2rem; color: var(--gold);">SANJI'S GALLEY — LUNCH</div>
              <div style="font-size: 0.75rem; opacity: 0.92;">7/Lunch</div>
            </div>
          </div>
          <div style="font-size: 0.82rem; font-variant-numeric: tabular-nums;">${slot.start}–${slot.end}</div>
        `;
        mobileBody.appendChild(div);
        return;
      }

      const row = document.createElement('div');
      row.className = 'mobile-slot-row';

      const timePill = document.createElement('div');
      timePill.className = `mobile-time-pill ${slot.isClub ? 'is-club-time' : ''}`;
      timePill.innerHTML = `
        <span class="time-range">${slot.start}</span>
        <span class="time-range" style="opacity:0.75;">${slot.end}</span>
        <span class="period-label">${slot.label}</span>
      `;

      row.appendChild(timePill);
      row.appendChild(createLessonCardElement(selectedMobileDay, slot, live));
      mobileBody.appendChild(row);
    });
  }

  function renderCrewLegend() {
    const featured = ['nami', 'robin', 'franky', 'zoro', 'gold', 'luffy', 'merry'];
    crewLegend.innerHTML = featured
      .map((key) => {
        const c = CREW_COLORS[key];
        return `
          <span class="legend-chip">
            <span class="legend-swatch" style="background:${c.hex};"></span>
            ${c.short} (${c.name.split(' ')[0]})
          </span>
        `;
      })
      .join('');
  }

  function renderColorSwatches() {
    colorSwatchPicker.innerHTML = '';
    Object.entries(CREW_COLORS).forEach(([key, info]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch-option ${key === selectedColorKey ? 'selected' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(key === selectedColorKey));
      btn.innerHTML = `
        <span class="swatch-dot" style="background:${info.hex};"></span>
        <span>${info.name}</span>
      `;
      btn.addEventListener('click', () => {
        selectedColorKey = key;
        renderColorSwatches();
      });
      colorSwatchPicker.appendChild(btn);
    });
  }

  /* ------------------------------------------------------------------------
     Swap Mode & Lesson Editing
     ------------------------------------------------------------------------ */

  function toggleSwapMode(forceState) {
    swapMode = typeof forceState === 'boolean' ? forceState : !swapMode;
    swapSource = null;
    swapModeBtn.setAttribute('aria-pressed', String(swapMode));
    swapBtnLabel.textContent = swapMode ? 'Exit Swap Mode' : 'Swap Lessons';
    swapBanner.classList.toggle('hidden', !swapMode);
    swapInstruction.textContent = 'Tap or click the first lesson you want to move (or drag & drop on desktop).';
    renderAll();
  }

  function handleLessonClick(day, slotId) {
    if (swapMode) {
      if (!swapSource) {
        swapSource = { day, slotId };
        const lesson = state.lessons[day]?.[slotId];
        const name = lesson?.subject || 'Empty Slot';
        swapInstruction.textContent = `Selected "${name}" (${day}). Now tap the second slot to swap with.`;
        renderAll();
      } else if (swapSource.day === day && swapSource.slotId === slotId) {
        swapSource = null;
        swapInstruction.textContent = 'Selection cleared. Tap any lesson to start a swap.';
        renderAll();
      } else {
        swapLessons(swapSource, { day, slotId });
        swapSource = null;
        swapInstruction.textContent = 'Swapped! Tap another pair of lessons or click Done.';
      }
      return;
    }

    openEditModal(day, slotId);
  }

  function swapLessons(a, b) {
    const temp = state.lessons[a.day][a.slotId];
    state.lessons[a.day][a.slotId] = state.lessons[b.day][b.slotId];
    state.lessons[b.day][b.slotId] = temp;
    saveState();
    renderAll();
    updateLiveBanner();
    showToast(`Swapped ${a.day} & ${b.day} lessons!`);
  }

  function openEditModal(day, slotId) {
    const slot = getVisibleSlots().find((s) => s.id === slotId) || { start: '', end: '', label: slotId, isClub: false };
    const lesson = state.lessons[day]?.[slotId] || {
      subject: '',
      room: '',
      classCode: '',
      teacher: '',
      color: 'merry',
      note: ''
    };

    editDayInput.value = day;
    editSlotIdInput.value = slotId;
    editSlotMeta.textContent = `${day.toUpperCase()} • ${slot.start} – ${slot.end} • ${slot.label.toUpperCase()}`;

    inputSubject.placeholder = slot.isClub
      ? 'e.g., Football Club, Chess, Homework Club'
      : 'e.g., Maths, Science, Free Slot';
    inputSubject.value = lesson.subject || '';
    inputRoom.value = lesson.room || '';
    inputClass.value = lesson.classCode || '';
    inputTeacher.value = lesson.teacher || '';
    inputNote.value = lesson.note || '';
    selectedColorKey = CREW_COLORS[lesson.color] ? lesson.color : 'merry';

    renderColorSwatches();
    editModalOverlay.classList.remove('hidden');
    inputSubject.focus();
  }

  function closeEditModal() {
    editModalOverlay.classList.add('hidden');
  }

  function handleSaveLesson(e) {
    e.preventDefault();
    const day = editDayInput.value;
    const slotId = editSlotIdInput.value;
    const subject = inputSubject.value.trim();

    if (!subject) {
      state.lessons[day][slotId] = null;
    } else {
      state.lessons[day][slotId] = {
        subject,
        room: inputRoom.value.trim(),
        classCode: inputClass.value.trim(),
        teacher: inputTeacher.value.trim(),
        color: selectedColorKey,
        note: inputNote.value.trim()
      };
    }

    saveState();
    closeEditModal();
    renderAll();
    updateLiveBanner();
    showToast('Logbook updated!');
  }

  function handleClearLesson() {
    const day = editDayInput.value;
    const slotId = editSlotIdInput.value;
    state.lessons[day][slotId] = null;
    saveState();
    closeEditModal();
    renderAll();
    updateLiveBanner();
    showToast('Slot cleared.');
  }

  /* ------------------------------------------------------------------------
     Settings, Export / Import JSON & Reset
     ------------------------------------------------------------------------ */

  function applyTheme(themeId) {
    const id = THEMES[themeId] ? themeId : 'onepiece';
    const theme = THEMES[id];
    document.documentElement.setAttribute('data-theme', id);
    document.body.setAttribute('data-theme', id);
    if (logbookEyebrow) logbookEyebrow.textContent = theme.eyebrow;
    if (themeColorMeta) themeColorMeta.setAttribute('content', theme.themeColor);
  }

  function renderThemePicker() {
    if (!themePickerGrid) return;
    themePickerGrid.innerHTML = '';
    Object.entries(THEMES).forEach(([id, info]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = state.theme === id;
      btn.className = `theme-option ${isSelected ? 'selected' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(isSelected));
      btn.innerHTML = `
        <span class="theme-swatch-preview" style="background:${info.swatch};"></span>
        <span class="theme-option-text">
          <span class="theme-option-name">${info.name}</span>
          <span class="theme-option-sub">${info.sub}</span>
        </span>
      `;
      btn.addEventListener('click', () => {
        state.theme = id;
        applyTheme(id);
        saveState();
        renderThemePicker();
        showToast(`${info.name} theme activated!`);
      });
      themePickerGrid.appendChild(btn);
    });
  }

  function syncSettingsUI() {
    renderThemePicker();
    const cfg = state.schedule;
    settingNumLessons.value = cfg.numLessons;
    settingLessonMins.value = cfg.lessonMins;
    settingNumBreaks.value = String(cfg.numBreaks);
    settingBreakMins.value = cfg.breakMins;
    settingLunchMins.value = cfg.lunchMins;
    toggleBeforeClubs.checked = cfg.showBeforeClubs;
    settingBeforeClubMins.value = cfg.beforeClubMins;
    beforeClubDurationWrap.classList.toggle('hidden', !cfg.showBeforeClubs);
    toggleAfterClubs.checked = cfg.showAfterClubs;
    settingAfterClubMins.value = cfg.afterClubMins;
    afterClubDurationWrap.classList.toggle('hidden', !cfg.showAfterClubs);
  }

  function applyScheduleFromSettings(message) {
    state.schedule = sanitizeSchedule({
      ...state.schedule,
      numLessons: settingNumLessons.value,
      lessonMins: settingLessonMins.value,
      numBreaks: settingNumBreaks.value,
      breakMins: settingBreakMins.value,
      lunchMins: settingLunchMins.value,
      showBeforeClubs: toggleBeforeClubs.checked,
      beforeClubMins: settingBeforeClubMins.value,
      showAfterClubs: toggleAfterClubs.checked,
      afterClubMins: settingAfterClubMins.value
    });
    syncSettingsUI();
    saveState();
    renderAll();
    updateLiveBanner();
    if (message) showToast(message);
  }

  function openSettingsModal() {
    syncSettingsUI();
    settingsModalOverlay.classList.remove('hidden');
  }

  function closeSettingsModal() {
    settingsModalOverlay.classList.add('hidden');
  }

  function exportTimetableJson() {
    const payload = {
      app: "Finley's Grand Line Timetable (7IBA)",
      version: 2,
      exportedAt: new Date().toISOString(),
      theme: state.theme,
      schedule: state.schedule,
      lessons: state.lessons
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'finley-7iba-grand-line-timetable.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Timetable exported as JSON!');
  }

  function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !parsed.lessons || typeof parsed.lessons !== 'object') {
          throw new Error('Invalid timetable format');
        }
        const schedule = parsed.schedule
          ? sanitizeSchedule(parsed.schedule)
          : sanitizeSchedule({ ...DEFAULT_SCHEDULE, showAfterClubs: Boolean(parsed.showAfterSchool) });
        state = {
          lessons: mergeWithDefaultStructure(parsed.lessons),
          schedule,
          theme: THEMES[parsed.theme] ? parsed.theme : (state.theme || 'onepiece')
        };
        applyTheme(state.theme);
        saveState();
        syncSettingsUI();
        renderAll();
        updateLiveBanner();
        closeSettingsModal();
        showToast('Timetable imported successfully!');
      } catch (err) {
        showToast('Invalid JSON file. Please pick a valid timetable backup.');
      } finally {
        importFileInput.value = '';
      }
    };
    reader.readAsText(file);
  }

  function resetToOriginal() {
    state = {
      lessons: mergeWithDefaultStructure(getDefaultLessons()),
      schedule: { ...DEFAULT_SCHEDULE },
      theme: 'onepiece'
    };
    applyTheme(state.theme);
    saveState();
    syncSettingsUI();
    confirmModalOverlay.classList.add('hidden');
    closeSettingsModal();
    renderAll();
    updateLiveBanner();
    showToast('Restored original 7IBA timetable!');
  }

  /* ------------------------------------------------------------------------
     Utilities & Event Wiring
     ------------------------------------------------------------------------ */

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2800);
  }

  function registerEvents() {
    dayTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMobileDay = btn.getAttribute('data-day');
        renderAll();
      });
    });

    swapModeBtn.addEventListener('click', () => toggleSwapMode());
    cancelSwapBtn.addEventListener('click', () => toggleSwapMode(false));

    // Edit Modal
    editLessonForm.addEventListener('submit', handleSaveLesson);
    closeEditModalBtn.addEventListener('click', closeEditModal);
    cancelEditBtn.addEventListener('click', closeEditModal);
    clearLessonBtn.addEventListener('click', handleClearLesson);
    editModalOverlay.addEventListener('click', (e) => {
      if (e.target === editModalOverlay) closeEditModal();
    });

    // Settings Modal
    settingsBtn.addEventListener('click', openSettingsModal);
    closeSettingsModalBtn.addEventListener('click', closeSettingsModal);
    settingsModalOverlay.addEventListener('click', (e) => {
      if (e.target === settingsModalOverlay) closeSettingsModal();
    });

    [
      settingNumLessons,
      settingLessonMins,
      settingNumBreaks,
      settingBreakMins,
      settingLunchMins,
      settingBeforeClubMins,
      settingAfterClubMins
    ].forEach((el) => {
      el.addEventListener('change', () => applyScheduleFromSettings('Schedule updated!'));
    });

    toggleBeforeClubs.addEventListener('change', () => {
      applyScheduleFromSettings(
        toggleBeforeClubs.checked ? 'Before-school clubs enabled' : 'Before-school clubs hidden'
      );
    });

    toggleAfterClubs.addEventListener('change', () => {
      applyScheduleFromSettings(
        toggleAfterClubs.checked ? 'After-school clubs enabled' : 'After-school clubs hidden'
      );
    });

    exportJsonBtn.addEventListener('click', exportTimetableJson);
    importJsonBtn.addEventListener('click', () => importFileInput.click());
    importFileInput.addEventListener('change', handleImportFile);

    resetTimetableBtn.addEventListener('click', () => {
      confirmModalOverlay.classList.remove('hidden');
    });

    // PIN Lock Controls
    pinDigitBtns.forEach((btn) => {
      btn.addEventListener('click', () => handlePinDigit(btn.getAttribute('data-pin-digit')));
    });
    pinClearBtn.addEventListener('click', clearPinEntry);
    pinBackBtn.addEventListener('click', () => {
      if (enteredPin.length > 0) {
        enteredPin = enteredPin.slice(0, -1);
        updatePinDots();
      }
    });
    lockNowBtn.addEventListener('click', () => {
      localStorage.removeItem(PIN_UNLOCK_KEY);
      sessionStorage.removeItem(PIN_UNLOCK_KEY);
      closeSettingsModal();
      showPinLock();
    });
    changePinBtn.addEventListener('click', () => {
      const next = prompt('Enter a new 4-digit PIN for this device:');
      if (next === null) return;
      const trimmed = next.trim();
      if (!/^\d{4}$/.test(trimmed)) {
        showToast('PIN must be exactly 4 digits.');
        return;
      }
      localStorage.setItem(PIN_CUSTOM_KEY, trimmed);
      showToast('PIN updated on this device!');
    });

    document.addEventListener('keydown', (e) => {
      if (!pinLockOverlay.classList.contains('hidden')) {
        if (/^\d$/.test(e.key)) {
          handlePinDigit(e.key);
        } else if (e.key === 'Backspace') {
          enteredPin = enteredPin.slice(0, -1);
          updatePinDots();
        } else if (e.key === 'Escape') {
          clearPinEntry();
        }
      }
    });
    cancelResetBtn.addEventListener('click', () => {
      confirmModalOverlay.classList.add('hidden');
    });
    confirmResetBtn.addEventListener('click', resetToOriginal);
    confirmModalOverlay.addEventListener('click', (e) => {
      if (e.target === confirmModalOverlay) confirmModalOverlay.classList.add('hidden');
    });

    // Escape key closes open modals
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!confirmModalOverlay.classList.contains('hidden')) {
          confirmModalOverlay.classList.add('hidden');
        } else if (!editModalOverlay.classList.contains('hidden')) {
          closeEditModal();
        } else if (!settingsModalOverlay.classList.contains('hidden')) {
          closeSettingsModal();
        } else if (swapMode) {
          toggleSwapMode(false);
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Secret PIN Lock Screen
     ------------------------------------------------------------------------ */

  function getActivePin() {
    return localStorage.getItem(PIN_CUSTOM_KEY) || DEFAULT_PIN;
  }

  function isUnlocked() {
    return (
      localStorage.getItem(PIN_UNLOCK_KEY) === '1' ||
      sessionStorage.getItem(PIN_UNLOCK_KEY) === '1'
    );
  }

  function showPinLock() {
    enteredPin = '';
    pinErrorMsg.textContent = '';
    updatePinDots();
    document.body.classList.add('is-locked');
    pinLockOverlay.classList.remove('hidden');
  }

  function hidePinLock() {
    document.body.classList.remove('is-locked');
    pinLockOverlay.classList.add('hidden');
  }

  function clearPinEntry() {
    enteredPin = '';
    pinErrorMsg.textContent = '';
    updatePinDots();
  }

  function updatePinDots() {
    pinDots.forEach((dot, idx) => {
      dot.classList.toggle('filled', idx < enteredPin.length);
    });
  }

  function handlePinDigit(digit) {
    if (enteredPin.length >= 4) return;
    enteredPin += digit;
    pinErrorMsg.textContent = '';
    updatePinDots();

    if (enteredPin.length === 4) {
      if (enteredPin === getActivePin()) {
        if (pinRememberCheckbox.checked) {
          localStorage.setItem(PIN_UNLOCK_KEY, '1');
        } else {
          sessionStorage.setItem(PIN_UNLOCK_KEY, '1');
        }
        setTimeout(() => {
          hidePinLock();
          showToast('Welcome aboard, Finley!');
        }, 120);
      } else {
        pinErrorMsg.textContent = 'Wrong PIN! Try again.';
        pinDotsContainer.classList.remove('shake');
        void pinDotsContainer.offsetWidth;
        pinDotsContainer.classList.add('shake');
        setTimeout(() => {
          enteredPin = '';
          updatePinDots();
        }, 380);
      }
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service worker registration skipped:', err);
      });
    }
  }

  // Initialize App
  applyTheme(state.theme);
  registerEvents();
  renderAll();
  updateLiveBanner();
  setInterval(updateLiveBanner, 1000);
  registerServiceWorker();
  if (!isUnlocked()) {
    showPinLock();
  }
})();
