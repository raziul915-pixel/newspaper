/* =========================================================
   রবিরেখা (Robirekha) — Data-Driven Broadsheet + Offline PWA
   Single Source of Truth: data/latest.json & data/editions.json
   ========================================================= */

(function () {
  const TOTAL_PAGES = 4;
  const SITE_URL = 'https://robirekha.pages.dev';
  const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const BN_DAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
  const BN_GREG_MONTHS = [
    'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
    'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'
  ];
  const BN_CAL_MONTHS = [
    'বৈশাখ', 'জ্যৈষ্ঠ', 'আষাঢ়', 'শ্রাবণ', 'ভাদ্র', 'আশ্বিন',
    'কার্তিক', 'অগ্রহায়ণ', 'পৌষ', 'মাঘ', 'ফাল্গুন', 'চৈত্র'
  ];
  const BN_HIJRI_MONTHS = [
    'মহররম', 'সফর', 'রবিউল আউয়াল', 'রবিউস সানি', 'জমাদিউল আউয়াল', 'জমাদিউস সানি',
    'রজব', 'শাবান', 'রমজান', 'শাওয়াল', 'জিলকদ', 'জিলহজ'
  ];
  const PAGE_NAMES = {
    1: 'প্রথম পাতা (রাজনীতি)',
    2: 'জাতীয় স্বার্থ',
    3: 'আন্তর্জাতিক',
    4: 'সিএসই ও প্রযুক্তি'
  };
  const THEMES = [
    { id: 'light', icon: '☀', label: 'Light', toast: 'Light Mode চালু হয়েছে', color: '#141a21' },
    { id: 'sepia', icon: '📜', label: 'Paper', toast: 'Warm Paper Mode চালু হয়েছে', color: '#2b221a' },
    { id: 'dark', icon: '🌙', label: 'Dark', toast: 'Dark Mode চালু হয়েছে', color: '#0d1117' }
  ];
  const FONT_SIZES = [15, 17, 19, 21, 24];
  const FONT_LABELS = ['ছোট', 'মাঝারি', 'স্বাভাবিক', 'বড়', 'অতি বড়'];

  // App state
  let editionData = window.ROBIREKHA_EDITION || null;
  let editionsCatalog = window.ROBIREKHA_EDITIONS || { latest: '2027-01-01', editions: [] };
  let activeEditionDate = editionData ? editionData.meta.date : '2027-01-01';
  let articlesMap = editionData ? editionData.articles : {};
  let articleIds = Object.keys(articlesMap);

  let currentPage = 1;
  let currentArticleId = null;
  let lastTriggerEl = null;
  let renderedPages = new Set();
  let pageNodeCache = {};
  let weatherMetric = 'temp';
  let weatherUnit = 'C';
  let weatherOpen = false;
  let editionLoadSeq = 0;
  let editionAbortCtrl = null;
  let focusTimer = null;
  let lastMostReadSig = '';
  let fontIdx = 2;
  let themeIdx = 0;
  let savedIds = [];
  let readCounts = {};
  let reactionsState = {};
  let userReacted = {};
  let toastTimer = null;
  let isSpeaking = false;

  // Restore user preferences from localStorage safely
  try {
    const f = localStorage.getItem('robirekha_font_idx');
    if (f !== null && FONT_SIZES[Number(f)]) fontIdx = Number(f);

    const t = localStorage.getItem('robirekha_theme');
    const ti = THEMES.findIndex((x) => x.id === t);
    if (ti !== -1) themeIdx = ti;

    const s = JSON.parse(localStorage.getItem('robirekha_saved') || '[]');
    if (Array.isArray(s)) savedIds = s;

    const rc = JSON.parse(localStorage.getItem('robirekha_reads') || '{}');
    if (rc && typeof rc === 'object') readCounts = rc;

    const rx = JSON.parse(localStorage.getItem('robirekha_reactions') || '{}');
    if (rx && typeof rx === 'object') reactionsState = rx;

    const ur = JSON.parse(localStorage.getItem('robirekha_user_reacted') || '{}');
    if (ur && typeof ur === 'object') userReacted = ur;
  } catch (_) {}

  // DOM References
  const stage = document.getElementById('broadsheet-stage');
  const tabs = Array.from(document.querySelectorAll('.page-tab'));
  const prevBtn = document.getElementById('btn-prev-page');
  const nextBtn = document.getElementById('btn-next-page');
  const liveAnnouncer = document.getElementById('epaper-live-region');
  const backToTopBtn = document.getElementById('btn-back-to-top');
  const toastBanner = document.getElementById('toast-banner');

  const themeBtn = document.getElementById('btn-cycle-theme');
  const themeIcon = document.getElementById('theme-icon');
  const themeLabel = document.getElementById('theme-label');
  const epaperModeBtn = document.getElementById('btn-epaper-mode');

  const archiveBtn = document.getElementById('btn-open-archive');
  const archiveBackdrop = document.getElementById('archive-modal-backdrop');
  const archiveCloseBtn = document.getElementById('archive-close-btn');
  const archiveList = document.getElementById('archive-editions-list');
  const archiveNoticeBar = document.getElementById('archive-notice-bar');
  const archiveNoticeText = document.getElementById('archive-notice-text');
  const returnLatestBtn = document.getElementById('btn-return-latest');

  const openSavedBtn = document.getElementById('btn-open-saved');
  const savedCountBadge = document.getElementById('saved-count-badge');
  const savedBackdrop = document.getElementById('saved-modal-backdrop');
  const savedCloseBtn = document.getElementById('saved-close-btn');
  const savedArticlesList = document.getElementById('saved-articles-list');

  const modalBackdrop = document.getElementById('reader-modal-backdrop');
  const modalSheet = document.getElementById('reader-modal-sheet');
  const modalDragHandle = document.getElementById('modal-drag-handle');
  const modalBody = document.getElementById('reader-modal-body');
  const progressFill = document.getElementById('reading-progress-fill');
  const modalSection = document.getElementById('modal-section');
  const modalReadTime = document.getElementById('modal-read-time');
  const modalHeadline = document.getElementById('modal-headline');
  const modalDeck = document.getElementById('modal-deck');
  const modalByline = document.getElementById('modal-byline');
  const modalDate = document.getElementById('modal-date');
  const modalFigure = document.getElementById('modal-figure');
  const modalImg = document.getElementById('modal-img');
  const modalCaption = document.getElementById('modal-caption');
  const modalHighlights = document.getElementById('modal-highlights');
  const modalHighlightsList = document.getElementById('modal-highlights-list');
  const modalContent = document.getElementById('modal-article-content');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const fontDecBtn = document.getElementById('btn-font-dec');
  const fontResetBtn = document.getElementById('btn-font-reset');
  const fontIncBtn = document.getElementById('btn-font-inc');
  const fontIndicator = document.getElementById('font-size-indicator');
  const modalPrevStoryBtn = document.getElementById('btn-modal-prev-story');
  const modalNextStoryBtn = document.getElementById('btn-modal-next-story');
  const modalBookmarkBtn = document.getElementById('btn-modal-bookmark');
  const modalShareBtn = document.getElementById('btn-modal-share');
  const modalSpeakBtn = document.getElementById('btn-modal-speak');
  const modalSourceLink = document.getElementById('modal-source-link');
  const reactionsBar = document.getElementById('reactions-bar');

  const lightbox = document.getElementById('photo-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxCloseBtn = document.getElementById('lightbox-close-btn');
  const lightboxZoomToggle = document.getElementById('lightbox-zoom-toggle');

  /* =========================================================
     Helpers: Bengali Numerals, Escaping & Auto Calendar Dates
     ========================================================= */
  function toBnNum(n) {
    return String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Computes exact Gregorian, Revised Bangladesh Bengali Calendar, and Hijri dates
   * automatically from any YYYY-MM-DD ISO string.
   */
  function formatEditionDates(isoDate) {
    const parts = (isoDate || '2027-01-01').split('-').map(Number);
    const y = parts[0] || 2027;
    const m = parts[1] || 1;
    const d = parts[2] || 1;
    const dt = new Date(y, m - 1, d);
    const dayName = BN_DAYS[dt.getDay()];
    const gregorian = `${toBnNum(d)} ${BN_GREG_MONTHS[m - 1]} ${toBnNum(y)}`;

    // Revised Bangladesh Bengali Calendar (Pohela Boishakh = April 14)
    const isLeap = (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
    const boishakhStart = new Date(y, 3, 14);
    let bnYear = y - 593;
    let startOfBnYear = boishakhStart;
    if (dt < boishakhStart) {
      bnYear = y - 594;
      startOfBnYear = new Date(y - 1, 3, 14);
    }
    const dayOfBnYear = Math.floor((dt - startOfBnYear) / 86400000);
    const bnMonthDays = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, isLeap ? 30 : 29, 30];
    let rem = dayOfBnYear;
    let bm = 0;
    while (bm < 11 && rem >= bnMonthDays[bm]) {
      rem -= bnMonthDays[bm];
      bm++;
    }
    const bnDateStr = `${toBnNum(rem + 1)} ${BN_CAL_MONTHS[bm]} ${toBnNum(bnYear)}`;

    // Hijri Calendar via Intl Islamic Umm al-Qura with clean fallback
    let hijriStr = '';
    try {
      const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        day: 'numeric', month: 'numeric', year: 'numeric'
      });
      const hp = fmt.formatToParts(dt);
      const hd = Number((hp.find((p) => p.type === 'day') || {}).value);
      const hm = Number((hp.find((p) => p.type === 'month') || {}).value);
      const hy = Number((hp.find((p) => p.type === 'year') || {}).value);
      if (hd && hm >= 1 && hm <= 12 && hy) {
        hijriStr = `${toBnNum(hd)} ${BN_HIJRI_MONTHS[hm - 1]} ${toBnNum(hy)}`;
      }
    } catch (_) {}

    return {
      dayName,
      gregorian,
      fullDate: `${dayName}, ${gregorian}`,
      bnHijri: hijriStr ? `${bnDateStr}, ${hijriStr}` : bnDateStr
    };
  }

  function announce(msg) {
    if (liveAnnouncer) liveAnnouncer.textContent = msg;
  }

  function showToast(msg) {
    if (!toastBanner) return;
    toastBanner.textContent = msg;
    toastBanner.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBanner.classList.remove('show'), 2400);
  }

  function getOpenOverlay() {
    if (lightbox.classList.contains('open')) return lightbox;
    if (archiveBackdrop.classList.contains('open')) return archiveBackdrop;
    if (savedBackdrop.classList.contains('open')) return savedBackdrop;
    if (modalBackdrop.classList.contains('open')) return modalBackdrop;
    return null;
  }

  function syncBodyLock() {
    document.body.style.overflow = getOpenOverlay() ? 'hidden' : '';
  }

  /* =========================================================
     Picture Helper (WebP + 480w Mobile Variant + Shimmer Fade)
     ========================================================= */
  function resolveImageBase(base) {
    const mediaBase = editionData && editionData.meta && editionData.meta.mediaBaseUrl;
    if (mediaBase && typeof base === 'string' && base.startsWith('images/')) {
      return `${mediaBase.replace(/\/$/, '')}/${base.slice('images/'.length)}`;
    }
    return base;
  }

  function renderPicture(base, width, height, alt, opts) {
    const o = opts || {};
    const loadingAttr = o.eager ? '' : 'loading="lazy"';
    const prioAttr = o.highPriority ? 'fetchpriority="high"' : 'fetchpriority="low"';
    const sizes = o.sizes || '(max-width: 640px) 96vw, 800px';
    const resolvedBase = resolveImageBase(base);
    const iv = (editionData && editionData.meta && editionData.meta.imgVersion) ? `?v=${encodeURIComponent(editionData.meta.imgVersion)}` : '';
    return `
      <picture class="img-frame-shimmer">
        <source type="image/webp" srcset="${esc(resolvedBase)}-sm.webp${iv} 480w, ${esc(resolvedBase)}.webp${iv} ${width}w" sizes="${esc(sizes)}" />
        <img class="fade-img" src="${esc(resolvedBase)}.jpg${iv}" width="${width}" height="${height}" ${loadingAttr} ${prioAttr} decoding="async" alt="${esc(alt)}" ${o.title ? `title="${esc(o.title)}"` : ''} />
      </picture>
    `;
  }

  function wireImagesInNode(container) {
    if (!container) return;
    container.querySelectorAll('img.fade-img').forEach((img) => {
      const pic = img.closest('.img-frame-shimmer');
      const markDone = () => {
        img.classList.add('img-loaded');
        if (pic) pic.classList.add('loaded');
      };
      if (img.complete && img.naturalWidth > 0) {
        markDone();
      } else {
        img.addEventListener('load', markDone, { once: true });
        img.addEventListener('error', () => {
          if (img.src.endsWith('.webp')) {
            img.src = img.src.replace(/(-sm)?\.webp$/, '.jpg');
          }
          markDone();
        }, { once: true });
      }
    });
  }

  /* =========================================================
     Most Read (সর্বাধিক পঠিত) Live Ranking
     ========================================================= */
  function getArticleReads(id) {
    const seeds = (editionData && editionData.seedReads) || {};
    return (seeds[id] || 12) + (readCounts[id] || 0);
  }

  function recordRead(id) {
    if (!id || !articlesMap[id]) return;
    readCounts[id] = (readCounts[id] || 0) + 1;
    try { localStorage.setItem('robirekha_reads', JSON.stringify(readCounts)); } catch (_) {}
    renderMostReadBox();
  }

  function renderMostReadBox() {
    const listEl = document.getElementById('most-read-list');
    if (!listEl) return;
    const ranked = articleIds
      .map((id) => ({ id, art: articlesMap[id], views: getArticleReads(id) }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 4);

    const sig = ranked.map((r) => `${r.id}:${r.views}`).join('|');
    if (sig === lastMostReadSig && listEl.children.length === ranked.length) return;
    lastMostReadSig = sig;

    listEl.innerHTML = ranked.map((item, idx) => `
      <li class="most-read-item" data-article="${esc(item.id)}" tabindex="0" role="button">
        <span class="most-read-rank">${toBnNum(idx + 1)}</span>
        <div>
          <span class="most-read-title">${esc(item.art.headline)}</span>
          <span class="most-read-views">${esc(item.art.section)} • ${toBnNum(item.views)} বার পঠিত</span>
        </div>
      </li>
    `).join('');
  }

  /* =========================================================
     Top-Left 8-Hour Weather Widget (Google Weather Style SVG)
     ========================================================= */
  const DEFAULT_WEATHER = {
    city: 'Dhaka',
    slotName: 'Night',
    slotRange: '10 PM – 6 AM',
    tempC: 15,
    humidity: 82,
    precip: 0,
    wind: 4,
    code: 1,
    isDay: 0,
    condition: 'Mostly clear',
    hourly8h: [
      { time: '10 PM', tempC: 17, precip: 0, wind: 5 },
      { time: '11 PM', tempC: 16, precip: 0, wind: 5 },
      { time: '12 AM', tempC: 16, precip: 0, wind: 4 },
      { time: '1 AM', tempC: 15, precip: 0, wind: 4 },
      { time: '2 AM', tempC: 15, precip: 0, wind: 4 },
      { time: '3 AM', tempC: 15, precip: 0, wind: 4 },
      { time: '4 AM', tempC: 15, precip: 0, wind: 5 },
      { time: '5 AM', tempC: 14, precip: 0, wind: 4 },
      { time: '6 AM', tempC: 14, precip: 0, wind: 4 }
    ]
  };

  function getWeatherIconSvg(code, isDay) {
    if (code >= 51) {
      return '<svg class="weather-icon-svg" viewBox="0 0 40 40" aria-hidden="true"><path d="M12 25h17a6 6 0 0 0 1-11.9A8 8 0 0 0 14.5 11 5.5 5.5 0 0 0 12 25z" fill="#94a3b8" stroke="#64748b" stroke-width="1"/><g stroke="#22a8e8" stroke-width="2.2" stroke-linecap="round"><line x1="15" y1="29" x2="13" y2="34"/><line x1="21" y1="29" x2="19" y2="34"/><line x1="27" y1="29" x2="25" y2="34"/></g></svg>';
    }
    if (!isDay) {
      return '<svg class="weather-icon-svg" viewBox="0 0 40 40" aria-hidden="true"><path d="M21 6a10 10 0 1 0 10 13 8 8 0 0 1-10-13z" fill="#3b82f6"/><path d="M14 29h15a5.5 5.5 0 0 0 .8-10.9A7.2 7.2 0 0 0 15.8 16a5 5 0 0 0-1.8 13z" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/></svg>';
    }
    if (code === 0) {
      return '<svg class="weather-icon-svg" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="9" fill="#f59e0b"/><g stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round"><line x1="20" y1="4" x2="20" y2="8"/><line x1="20" y1="32" x2="20" y2="36"/><line x1="4" y1="20" x2="8" y2="20"/><line x1="32" y1="20" x2="36" y2="20"/><line x1="8.7" y1="8.7" x2="11.5" y2="11.5"/><line x1="28.5" y1="28.5" x2="31.3" y2="31.3"/><line x1="31.3" y1="8.7" x2="28.5" y2="11.5"/><line x1="11.5" y1="28.5" x2="8.7" y2="31.3"/></g></svg>';
    }
    return '<svg class="weather-icon-svg" viewBox="0 0 40 40" aria-hidden="true"><circle cx="15" cy="15" r="7.5" fill="#f59e0b"/><path d="M14 29h15a5.5 5.5 0 0 0 .8-10.9A7.2 7.2 0 0 0 15.8 16a5 5 0 0 0-1.8 13z" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/></svg>';
  }

  function formatTemp(c) {
    return weatherUnit === 'F' ? Math.round((c * 9) / 5 + 32) : Math.round(c);
  }

  function renderWeatherMarkup(ed) {
    const w = (ed && ed.weather) || DEFAULT_WEATHER;
    const pts = (w.hourly8h && w.hourly8h.length >= 5) ? w.hourly8h : DEFAULT_WEATHER.hourly8h;
    const stepIdx = pts.length >= 9 ? [0, 2, 4, 6, 8] : [0, 1, 2, 3, 4];
    const five = stepIdx.map((i) => pts[Math.min(i, pts.length - 1)]);

    const vals = five.map((p) => {
      if (weatherMetric === 'precip') return p.precip;
      if (weatherMetric === 'wind') return p.wind;
      return formatTemp(p.tempC);
    });

    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(maxV - minV, 4);
    const xs = [26, 88, 150, 212, 274];
    const ys = vals.map((v) => Number((44 - ((v - minV) / span) * 22).toFixed(1)));

    // Smooth cubic curve path across the 5 points (spanning 8 hours!)
    let dLine = `M ${xs[0]} ${ys[0]}`;
    for (let i = 0; i < xs.length - 1; i++) {
      const mx = ((xs[i] + xs[i + 1]) / 2).toFixed(1);
      dLine += ` C ${mx} ${ys[i]}, ${mx} ${ys[i + 1]}, ${xs[i + 1]} ${ys[i + 1]}`;
    }
    const dArea = `${dLine} L ${xs[xs.length - 1]} 55 L ${xs[0]} 55 Z`;
    const unitSuffix = weatherMetric === 'precip' ? '%' : (weatherMetric === 'wind' ? '' : '°');

    const labelsSvg = xs.map((x, i) =>
      `<text class="weather-chart-label" x="${x}" y="${(ys[i] - 7).toFixed(1)}" text-anchor="middle">${vals[i]}${unitSuffix}</text>`
    ).join('');

    const slotName = w.slotName || '8h';
    const slotRange = w.slotRange || (five[0] ? `${five[0].time} – ${five[4].time}` : '6 AM – 2 PM');

    return `
      <div class="weather-pill-wrap ${weatherOpen ? 'open' : ''}" id="weather-widget">
        <button type="button" class="weather-pill-btn" data-wtoggle aria-expanded="${weatherOpen ? 'true' : 'false'}" aria-controls="weather-popover" title="Tap for 8-hour Dhaka weather graph">
          <span class="weather-pill-top">
            ${getWeatherIconSvg(w.code, w.isDay)}
            <span class="weather-pill-temp">${formatTemp(w.tempC)}°${weatherUnit}</span>
            <span class="weather-pill-caret" aria-hidden="true">▾</span>
          </span>
          <span class="weather-pill-city">${esc(w.city || 'Dhaka')} • ${esc(slotName)}</span>
          <span class="weather-pill-slot">${esc(slotRange)}</span>
        </button>

        <div class="weather-popover ${weatherOpen ? 'open' : ''}" id="weather-popover" role="region" aria-label="Dhaka 8-Hour Weather Forecast">
          <div class="weather-top-row">
            <div class="weather-main-left">
              ${getWeatherIconSvg(w.code, w.isDay)}
              <div class="weather-temp-wrap">
                <span class="weather-temp-val">${formatTemp(w.tempC)}</span>
                <span class="weather-unit-toggle">
                  <button type="button" class="weather-unit-btn ${weatherUnit === 'C' ? 'active' : ''}" data-wunit="C">°C</button>|<button type="button" class="weather-unit-btn ${weatherUnit === 'F' ? 'active' : ''}" data-wunit="F">°F</button>
                </span>
              </div>
            </div>
            <div class="weather-meta-right">
              <div class="weather-pop-head-row">
                <span class="weather-city-title">${esc(w.city || 'Dhaka')} • ${esc(slotName)}</span>
                <button type="button" class="weather-pop-close" data-wclose aria-label="Close weather">✕</button>
              </div>
              <div class="weather-sub-line">${esc(w.condition || 'Partly cloudy')}</div>
              <div class="weather-sub-line">${esc(slotRange)} BST</div>
            </div>
          </div>

          <div class="weather-stats-row">
            <span>Precip: ${w.precip}%</span>
            <span>Humidity: ${w.humidity}%</span>
            <span>Wind: ${w.wind} km/h</span>
          </div>

          <div class="weather-tabs" role="tablist" aria-label="Weather metrics">
            <button type="button" class="weather-tab-btn ${weatherMetric === 'temp' ? 'active' : ''}" data-wtab="temp">Temperature</button>
            <button type="button" class="weather-tab-btn ${weatherMetric === 'precip' ? 'active' : ''}" data-wtab="precip">Precipitation</button>
            <button type="button" class="weather-tab-btn ${weatherMetric === 'wind' ? 'active' : ''}" data-wtab="wind">Wind</button>
          </div>

          <svg class="weather-chart-svg" data-metric="${weatherMetric}" viewBox="0 0 300 58" preserveAspectRatio="none" aria-hidden="true">
            <path class="weather-curve-area" d="${dArea}" />
            <path class="weather-curve-line" d="${dLine}" fill="none" stroke-width="2.2" stroke-linecap="round" />
            ${labelsSvg}
          </svg>

          <div class="weather-timeline-labels">
            ${five.map((p) => `<span>${esc(p.time)}</span>`).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function refreshWeatherWidgetDom() {
    const existing = document.getElementById('weather-widget');
    if (!existing) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = renderWeatherMarkup(editionData).trim();
    existing.replaceWith(tpl.content.firstElementChild);
  }

  /* =========================================================
     Lazy Per-Page Broadsheet Renderer (70% Less Initial DOM!)
     Only mounts Page 1 on boot; mounts Pages 2-4 on-demand.
     ========================================================= */
  function buildPageMarkup(pageNum, ed) {
    const a = ed.articles;
    const d = formatEditionDates(ed.meta.date);
    const meta = ed.meta;
    const sky = ed.skybox;
    const sourceTag = (art) => art && art.sourceName
      ? `<span class="source-verified-chip">✓ ${esc(art.sourceName)}</span>`
      : '';

    if (pageNum === 1) {
      const p1Lead = a['p1-lead-unity'];
      const p1Left1 = a['p1-border-diplomacy'];
      const p1Left2 = a['p1-parliament-bill'];
      const p1Sub1 = a['p1-parliament-watch'];
      const p1Sub2 = a['p1-election-mandate'];
      const p1Spec = a['p1-special-cse'];
      const skyboxCardsHtml = (sky.cards || []).map((c) => {
        const attrs = c.openArticle
          ? `data-open-article="${esc(c.openArticle)}"`
          : `data-go-page="${esc(c.goPage)}"`;
        return `
          <div class="skybox-card" ${attrs} tabindex="0" role="button">
            <p class="skybox-card-title">${esc(c.title)}</p>
            <div class="skybox-card-footer">
              <span class="pa-chev">»</span>
              <span>${esc(c.section)}</span>
              <span class="page-ref">${esc(c.pageRef)}</span>
            </div>
          </div>
        `;
      }).join('');

      return `
        <section class="newspaper-page" data-page="1" aria-label="প্রথম পাতা">
          <header class="p1-header-wrap">
            <div class="masthead-grid">
              ${renderWeatherMarkup(ed)}
              <div class="masthead-center">
                <svg class="masthead-sun-svg" viewBox="0 0 180 60" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <defs>
                    <linearGradient id="rr-ray-grad" x1="90" y1="56" x2="90" y2="2" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#ff5e00" stop-opacity="0.95" />
                      <stop offset="48%" stop-color="#ff9900" stop-opacity="0.88" />
                      <stop offset="100%" stop-color="#ffd166" stop-opacity="0.22" />
                    </linearGradient>
                    <radialGradient id="rr-core-grad" cx="90" cy="56" r="26" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#fff4b8" />
                      <stop offset="45%" stop-color="#ff9e1b" />
                      <stop offset="100%" stop-color="#f25c05" />
                    </radialGradient>
                    <radialGradient id="rr-halo-grad" cx="90" cy="56" r="56" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#ff9e1b" stop-opacity="0.42" />
                      <stop offset="65%" stop-color="#ff7a00" stop-opacity="0.12" />
                      <stop offset="100%" stop-color="#ff7a00" stop-opacity="0" />
                    </radialGradient>
                  </defs>
                  <path d="M32 56 A58 54 0 0 1 148 56 Z" fill="url(#rr-halo-grad)" />
                  <g fill="url(#rr-ray-grad)">
                    <polygon points="90,56 84,3 96,3" />
                    <polygon points="90,56 64,6 75,4" />
                    <polygon points="90,56 105,4 116,6" />
                    <polygon points="90,56 42,14 53,9" />
                    <polygon points="90,56 127,9 138,14" />
                    <polygon points="90,56 23,27 33,20" />
                    <polygon points="90,56 147,20 157,27" />
                    <polygon points="90,56 11,43 18,35" />
                    <polygon points="90,56 162,35 169,43" />
                  </g>
                  <path d="M68 56 A22 22 0 0 1 112 56 Z" fill="url(#rr-core-grad)" />
                </svg>
                <div class="masthead-title-row">
                  <span class="edition-tag">${esc(meta.editionTag)}</span>
                  <h1 class="masthead-title">${esc(meta.brand)}</h1>
                </div>
              </div>
              <div class="masthead-date-block">
                <div class="masthead-day">${esc(d.dayName)}</div>
                <div class="masthead-gregorian">${esc(d.gregorian)}</div>
                <div class="masthead-bengali-hijri">${esc(d.bnHijri)}</div>
              </div>
            </div>

            <div class="skybox-mobile-heading" aria-hidden="true">আজকের Top Highlights <span>Tap to read</span></div>
            <div class="skybox-strip" aria-label="আজকের প্রধান আকর্ষণ">
              <div class="skybox-photo-left">
                ${renderPicture(sky.leftPhoto.base, sky.leftPhoto.width, sky.leftPhoto.height, sky.leftPhoto.alt, { sizes: '(max-width: 640px) 120px, 145px', title: sky.leftPhoto.title })}
              </div>
              ${skyboxCardsHtml}
              <div class="skybox-photo-right">
                ${renderPicture(sky.rightPhoto.base, sky.rightPhoto.width, sky.rightPhoto.height, sky.rightPhoto.alt, { sizes: '(max-width: 640px) 120px, 155px', title: sky.rightPhoto.title })}
              </div>
            </div>

            <div class="pa-blue-bar">
              <span class="bar-url">${esc(meta.domain)}</span>
              <span>${esc(meta.lastUpdatedLabel ? `${meta.issueLabel} • ${meta.lastUpdatedLabel}` : meta.issueLabel)}</span>
            </div>
          </header>

          <div class="p1-main-grid">
            <div class="col-rule-right">
              <article class="article-clickable" data-article="p1-border-diplomacy" tabindex="0" role="button">
                <h2 class="hl-large hl-hover">${esc(p1Left1.headline)}</h2>
                <p class="sub-deck">${esc(p1Left1.deck)}</p>
                <div class="byline-line">${sourceTag(p1Left1)}</div>
                ${p1Left1.paragraphs.map((p, i) => `<p class="body-p ${i === 0 ? 'first-p' : ''}">${esc(p)}</p>`).join('')}
                <span class="read-more-chip">বিস্তারিত পড়তে ক্লিক করুন →</span>
              </article>
              <hr class="section-divider" />
              <article class="article-clickable" data-article="p1-parliament-bill" tabindex="0" role="button">
                <h3 class="hl-medium hl-hover">${esc(p1Left2.headline)}</h3>
                <div class="byline-line">${sourceTag(p1Left2)}</div>
                ${p1Left2.paragraphs.map((p, i) => `<p class="body-p ${i === 0 ? 'first-p' : ''}">${esc(p)}</p>`).join('')}
                <span class="read-more-chip">সম্পূর্ণ পড়ুন →</span>
              </article>
            </div>

            <div class="p1-center-col">
              <article class="article-clickable" data-article="p1-lead-unity" tabindex="0" role="button">
                <figure class="hero-figure lead-img">
                  <button type="button" class="photo-zoom-btn" data-zoom-src="${esc(p1Lead.imageBase)}.webp" data-zoom-caption="${esc(p1Lead.caption)}" aria-label="ছবি বড় করে দেখুন">⤢</button>
                  ${renderPicture(p1Lead.imageBase, p1Lead.imageWidth, p1Lead.imageHeight, p1Lead.imageAlt, { eager: true, highPriority: true, sizes: '(max-width: 640px) 96vw, 600px' })}
                  <figcaption class="photo-caption">
                    <span class="caption-drishyo">দৃশ্য</span>
                    ${esc(p1Lead.caption.replace(/^দৃশ্য:\s*/, ''))}
                  </figcaption>
                </figure>
                <h2 class="hl-mega hl-hover">${esc(p1Lead.headline)}</h2>
                <div class="lead-3col">
                  <div>
                    <span class="pa-red-badge">${esc(p1Lead.badge || 'Politics')}</span>
                    <p class="sub-deck">${esc(p1Lead.deck)}</p>
                    <div class="byline-line">${sourceTag(p1Lead)}</div>
                    <p class="body-p first-p">${esc(p1Lead.paragraphs[0])}</p>
                  </div>
                  <div>
                    <div class="pa-highlight-box">
                      <ul class="pa-bullet-list">
                        ${(p1Lead.highlights || []).slice(0, 3).map((h) => `<li>${esc(h)}</li>`).join('')}
                      </ul>
                    </div>
                    <p class="body-p first-p">${esc(p1Lead.paragraphs[1] || '')}</p>
                  </div>
                  <div>
                    <p class="body-p first-p">${esc(p1Lead.paragraphs[2] || '')}</p>
                    <span class="read-more-chip">পূর্ণাঙ্গ প্রতিবেদন পড়ুন →</span>
                  </div>
                </div>
              </article>
              <hr class="section-divider" />
              <div class="lead-2col">
                <article class="article-clickable col-rule-right" data-article="p1-parliament-watch" tabindex="0" role="button">
                  <h3 class="hl-small hl-hover">${esc(p1Sub1.headline)}</h3>
                  <div class="byline-line">${sourceTag(p1Sub1)}</div>
                  <p class="body-p first-p">${esc(p1Sub1.paragraphs[0])}</p>
                </article>
                <article class="article-clickable" data-article="p1-election-mandate" tabindex="0" role="button">
                  <h3 class="hl-small hl-hover">${esc(p1Sub2.headline)}</h3>
                  <div class="byline-line">${sourceTag(p1Sub2)}</div>
                  <p class="body-p first-p">${esc(p1Sub2.paragraphs[0])}</p>
                </article>
              </div>
            </div>

            <div class="right-col-stack">
              <aside class="interview-box article-clickable" data-article="p1-special-cse" id="p1-special-card" tabindex="0" role="button">
                <h2 class="interview-box-hl hl-hover">${esc(p1Spec.headline)}</h2>
                <div class="interview-inner-grid">
                  <div>
                    <div class="interview-kicker-box">
                      <span class="interview-kicker-label">বিশেষ প্রতিবেদন</span>
                      <span class="interview-person-name">${esc(p1Spec.personFull)}</span>
                    </div>
                    <p class="interview-intro-text">${esc(p1Spec.deck)}</p>
                    <div class="interview-credits">${sourceTag(p1Spec)}</div>
                  </div>
                  <div>
                    <figure class="interview-portrait">
                      <button type="button" class="photo-zoom-btn" data-zoom-src="${esc(p1Spec.imageBase)}.webp" data-zoom-caption="${esc(p1Spec.caption)}" aria-label="ছবি বড় করে দেখুন">⤢</button>
                      ${renderPicture(p1Spec.imageBase, p1Spec.imageWidth, p1Spec.imageHeight, p1Spec.imageAlt, { sizes: '(max-width: 640px) 92vw, 180px' })}
                      <figcaption>${esc(p1Spec.caption)}</figcaption>
                    </figure>
                    <p class="qa-block">${esc(p1Spec.paragraphs[0])}</p>
                    <button type="button" class="continue-link" data-jump-page="4" data-highlight="#p4-special-cont">এরপর পৃষ্ঠা ৪ »</button>
                  </div>
                </div>
              </aside>

              <aside class="most-read-box">
                <h4><span>🔥 Most Read (সর্বাধিক পঠিত)</span><span style="font-size:11px;color:var(--pa-muted);">All 4 Pages</span></h4>
                <ol class="most-read-list" id="most-read-list"></ol>
              </aside>

              <aside class="mini-info-box">
                <h4>${esc(ed.agendaBox.title)}</h4>
                <ul class="mini-info-list">
                  ${ed.agendaBox.items.map((it) => `<li><strong>${esc(it.label)}:</strong> ${esc(it.text)}</li>`).join('')}
                </ul>
              </aside>
            </div>
          </div>

          <footer class="page-footer">
            <span>${esc(meta.brand)} • প্রথম পাতা (রাজনীতি) • ${esc(d.fullDate)}</span>
            <div class="page-footer-nav">
              <button type="button" class="footer-flip-btn" data-jump-page="2">পরবর্তী পাতা: জাতীয় স্বার্থ ›</button>
            </div>
          </footer>
        </section>
      `;
    }

    if (pageNum === 2) {
      const p2Lead = a['p2-trillion-roadmap'];
      const p2Gas = a['p2-gas-wells'];
      const p2Waste = a['p2-waste-energy'];
      const p2Briefs = ['p2-brief-1', 'p2-brief-2', 'p2-brief-3'].filter((k) => a[k]);
      return `
        <section class="newspaper-page" data-page="2" aria-label="পৃষ্ঠা ২: জাতীয় স্বার্থ">
          <header class="inside-header">
            <div class="inside-header-left">
              <span class="page-folio-num">২</span>
              <h2 class="page-section-title">জাতীয় স্বার্থ</h2>
              <span class="section-sub-pill">Economy • Energy • Infra</span>
            </div>
            <div class="inside-header-right">
              <span class="inside-brand-mini">${esc(meta.brand)}</span>
              <span>${esc(d.fullDate)}</span>
            </div>
          </header>

          <div class="broadsheet-row-top">
            <article class="article-clickable col-rule-right" data-article="p2-trillion-roadmap" tabindex="0" role="button">
              <figure class="hero-figure lead-img">
                <button type="button" class="photo-zoom-btn" data-zoom-src="${esc(p2Lead.imageBase)}.webp" data-zoom-caption="${esc(p2Lead.caption)}" aria-label="ছবি বড় করে দেখুন">⤢</button>
                ${renderPicture(p2Lead.imageBase, p2Lead.imageWidth, p2Lead.imageHeight, p2Lead.imageAlt, { sizes: '(max-width: 640px) 96vw, 820px' })}
                <figcaption class="photo-caption"><span class="caption-drishyo">দৃশ্য</span> ${esc(p2Lead.caption.replace(/^দৃশ্য:\s*/, ''))}</figcaption>
              </figure>
              <h2 class="hl-mega hl-hover">${esc(p2Lead.headline)}</h2>
              <div class="lead-3col">
                <div>
                  <span class="pa-red-badge">${esc(p2Lead.badge || 'Economy')}</span>
                  <p class="sub-deck">${esc(p2Lead.deck)}</p>
                  <div class="byline-line">${sourceTag(p2Lead)}</div>
                  <p class="body-p first-p">${esc(p2Lead.paragraphs[0])}</p>
                </div>
                <div>
                  <div class="pa-highlight-box">
                    <h4>Key Targets</h4>
                    <ul class="pa-bullet-list">${(p2Lead.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
                  </div>
                </div>
                <div>
                  <p class="body-p first-p">${esc(p2Lead.paragraphs[1] || '')}</p>
                  <p class="body-p">${esc(p2Lead.paragraphs[2] || '')}</p>
                  <span class="read-more-chip">পূর্ণাঙ্গ প্রতিবেদন পড়ুন →</span>
                </div>
              </div>
            </article>

            <aside class="briefs-panel">
              <div class="briefs-panel-title"><span>National Briefs</span><span style="font-size:12px;color:var(--pa-muted);">দেশজুড়ে</span></div>
              ${p2Briefs.map((k) => `
                <div class="brief-item article-clickable" data-article="${esc(k)}" tabindex="0" role="button">
                  <h4 class="hl-hover">${esc(a[k].headline)}</h4>
                  <p>${esc(a[k].deck || a[k].paragraphs[0])}</p>
                  <span class="read-more-chip">বিস্তারিত →</span>
                </div>
              `).join('')}
              <div class="cse-tips-box" style="margin-top:14px;">
                <div style="font-family:var(--font-sans);font-size:13px;font-weight:800;color:var(--pa-blue-dark);margin-bottom:4px;">Quick Numbers</div>
                <div style="font-family:var(--font-sans);font-size:13px;line-height:1.5;color:var(--pa-body);">
                  ${(ed.p2Stats || []).map((s) => `• ${s}`).join('<br />')}
                </div>
              </div>
            </aside>
          </div>

          <div class="broadsheet-row-bottom">
            <article class="article-clickable col-rule-right" data-article="p2-gas-wells" tabindex="0" role="button">
              <span class="pa-blue-badge">${esc(p2Gas.badge || 'Energy')}</span>
              <h3 class="hl-large hl-hover">${esc(p2Gas.headline)}</h3>
              <div class="lead-2col" style="align-items:start;">
                <figure class="hero-figure mid-img">
                  <button type="button" class="photo-zoom-btn" data-zoom-src="${esc(p2Gas.imageBase)}.webp" data-zoom-caption="${esc(p2Gas.caption)}" aria-label="ছবি বড় করে দেখুন">⤢</button>
                  ${renderPicture(p2Gas.imageBase, p2Gas.imageWidth, p2Gas.imageHeight, p2Gas.imageAlt, { sizes: '(max-width: 640px) 94vw, 300px' })}
                  <figcaption class="photo-caption">${esc(p2Gas.caption.replace(/^দৃশ্য:\s*/, ''))}</figcaption>
                </figure>
                <div>
                  <div class="byline-line">${sourceTag(p2Gas)}</div>
                  <p class="body-p first-p">${esc(p2Gas.paragraphs[0])}</p>
                  <p class="body-p">${esc(p2Gas.paragraphs[1] || '')}</p>
                  <span class="read-more-chip">সম্পূর্ণ পড়ুন →</span>
                </div>
              </div>
            </article>

            <article class="article-clickable" data-article="p2-waste-energy" tabindex="0" role="button">
              <span class="pa-red-badge">${esc(p2Waste.badge || 'Power')}</span>
              <h3 class="hl-large hl-hover">${esc(p2Waste.headline)}</h3>
              <div class="byline-line">${sourceTag(p2Waste)}</div>
              <div class="lead-2col">
                <div><p class="body-p first-p">${esc(p2Waste.paragraphs[0])}</p></div>
                <div>
                  <p class="body-p first-p">${esc(p2Waste.paragraphs[1] || '')}</p>
                  <span class="read-more-chip">সম্পূর্ণ পড়ুন →</span>
                </div>
              </div>
            </article>
          </div>

          <footer class="page-footer">
            <span>${esc(meta.brand)} • পৃষ্ঠা ২: জাতীয় স্বার্থ • ${esc(d.fullDate)}</span>
            <div class="page-footer-nav">
              <button type="button" class="footer-flip-btn" data-jump-page="1">‹ প্রথম পাতা</button>
              <button type="button" class="footer-flip-btn" data-jump-page="3">পরবর্তী পাতা: আন্তর্জাতিক ›</button>
            </div>
          </footer>
        </section>
      `;
    }

    if (pageNum === 3) {
      const p3Lead = a['p3-russia-ukraine'];
      const p3Cuba = a['p3-cuba-us'];
      const p3Snow = a['p3-kashmir-snow'];
      const p3Trade = a['p3-us-auto-ban'];
      const p3Ny = a['p3-newyear-2027'];
      return `
        <section class="newspaper-page" data-page="3" aria-label="পৃষ্ঠা ৩: আন্তর্জাতিক">
          <header class="inside-header">
            <div class="inside-header-left">
              <span class="page-folio-num">৩</span>
              <h2 class="page-section-title">আন্তর্জাতিক</h2>
              <span class="section-sub-pill">World Politics • Europe • Americas • South Asia</span>
            </div>
            <div class="inside-header-right">
              <span class="inside-brand-mini">${esc(meta.brand)}</span>
              <span>${esc(d.fullDate)}</span>
            </div>
          </header>

          <div class="broadsheet-row-top">
            <article class="article-clickable col-rule-right" data-article="p3-russia-ukraine" tabindex="0" role="button">
              <figure class="hero-figure lead-img">
                <button type="button" class="photo-zoom-btn" data-zoom-src="${esc(p3Lead.imageBase)}.webp" data-zoom-caption="${esc(p3Lead.caption)}" aria-label="ছবি বড় করে দেখুন">⤢</button>
                ${renderPicture(p3Lead.imageBase, p3Lead.imageWidth, p3Lead.imageHeight, p3Lead.imageAlt, { sizes: '(max-width: 640px) 96vw, 820px' })}
                <figcaption class="photo-caption"><span class="caption-drishyo">দৃশ্য</span> ${esc(p3Lead.caption.replace(/^দৃশ্য:\s*/, ''))}</figcaption>
              </figure>
              <h2 class="hl-mega hl-hover">${esc(p3Lead.headline)}</h2>
              <div class="lead-3col">
                <div>
                  <span class="pa-red-badge">${esc(p3Lead.badge || 'Europe')}</span>
                  <p class="sub-deck">${esc(p3Lead.deck)}</p>
                  <div class="byline-line">${sourceTag(p3Lead)}</div>
                  <p class="body-p first-p">${esc(p3Lead.paragraphs[0])}</p>
                </div>
                <div>
                  <div class="pa-highlight-box">
                    <h4>Key Updates</h4>
                    <ul class="pa-bullet-list">${(p3Lead.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
                  </div>
                </div>
                <div>
                  <p class="body-p first-p">${esc(p3Lead.paragraphs[1] || '')}</p>
                  <span class="read-more-chip">পূর্ণাঙ্গ প্রতিবেদন পড়ুন →</span>
                </div>
              </div>
            </article>

            <div class="right-col-stack">
              <aside class="analysis-box article-clickable" data-article="p3-cuba-us" tabindex="0" role="button">
                <span class="pa-red-badge">${esc(p3Cuba.badge || 'Global Analysis')}</span>
                <h3 class="hl-large hl-hover">${esc(p3Cuba.headline)}</h3>
                <div class="byline-line">${sourceTag(p3Cuba)}</div>
                <p class="body-p first-p">${esc(p3Cuba.paragraphs[0])}</p>
                <p class="body-p">${esc(p3Cuba.paragraphs[1] || '')}</p>
                <div class="pa-highlight-box" style="margin-top:10px;">
                  <ul class="pa-bullet-list">${(p3Cuba.highlights || []).slice(1).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
                </div>
                <span class="read-more-chip">সম্পূর্ণ বিশ্লেষণ পড়ুন →</span>
              </aside>

              <aside class="mini-info-box">
                <h4>World Snapshot</h4>
                <ul class="mini-info-list">
                  ${(ed.p3WorldSnapshot || []).map((it) => `<li><strong>${esc(it.label)}:</strong> ${esc(it.text)}</li>`).join('')}
                </ul>
              </aside>
            </div>
          </div>

          <div class="broadsheet-row-bottom">
            <article class="article-clickable col-rule-right" data-article="p3-kashmir-snow" tabindex="0" role="button">
              <span class="pa-blue-badge">${esc(p3Snow.badge || 'South Asia')}</span>
              <h3 class="hl-large hl-hover">${esc(p3Snow.headline)}</h3>
              <div class="lead-2col" style="align-items:start;">
                <figure class="hero-figure mid-img">
                  <button type="button" class="photo-zoom-btn" data-zoom-src="${esc(p3Snow.imageBase)}.webp" data-zoom-caption="${esc(p3Snow.caption)}" aria-label="ছবি বড় করে দেখুন">⤢</button>
                  ${renderPicture(p3Snow.imageBase, p3Snow.imageWidth, p3Snow.imageHeight, p3Snow.imageAlt, { sizes: '(max-width: 640px) 94vw, 300px' })}
                  <figcaption class="photo-caption">${esc(p3Snow.caption.replace(/^দৃশ্য:\s*/, ''))}</figcaption>
                </figure>
                <div>
                  <div class="byline-line">${sourceTag(p3Snow)}</div>
                  <p class="body-p first-p">${esc(p3Snow.paragraphs[0])}</p>
                  <p class="body-p">${esc(p3Snow.paragraphs[1] || '')}</p>
                  <span class="read-more-chip">বিস্তারিত পড়ুন →</span>
                </div>
              </div>
            </article>

            <div>
              <article class="article-clickable" data-article="p3-us-auto-ban" tabindex="0" role="button">
                <span class="pa-red-badge">${esc(p3Trade.badge || 'Trade Policy')}</span>
                <h3 class="hl-medium hl-hover">${esc(p3Trade.headline)}</h3>
                <div class="byline-line">${sourceTag(p3Trade)}</div>
                <p class="body-p first-p">${esc(p3Trade.paragraphs[0])}</p>
                <span class="read-more-chip">সম্পূর্ণ পড়ুন →</span>
              </article>
              <hr class="section-divider" />
              <article class="article-clickable" data-article="p3-newyear-2027" tabindex="0" role="button">
                <span class="pa-blue-badge">${esc(p3Ny.badge || 'New Year 2027')}</span>
                <h3 class="hl-medium hl-hover">${esc(p3Ny.headline)}</h3>
                <div class="byline-line">${sourceTag(p3Ny)}</div>
                <p class="body-p first-p">${esc(p3Ny.paragraphs[0])}</p>
                <span class="read-more-chip">সম্পূর্ণ পড়ুন →</span>
              </article>
            </div>
          </div>

          <footer class="page-footer">
            <span>${esc(meta.brand)} • পৃষ্ঠা ৩: আন্তর্জাতিক • ${esc(d.fullDate)}</span>
            <div class="page-footer-nav">
              <button type="button" class="footer-flip-btn" data-jump-page="2">‹ জাতীয় স্বার্থ</button>
              <button type="button" class="footer-flip-btn" data-jump-page="4">পরবর্তী পাতা: সিএসই ও প্রযুক্তি ›</button>
            </div>
          </footer>
        </section>
      `;
    }

    const p4Lead = a['p4-agentic-quantum'];
    const p4Bd = a['p4-bd-cse-career'];
    const p4Cyber = a['p4-cyber-hardware'];
    const p1Spec = a['p1-special-cse'];
    return `
      <section class="newspaper-page" data-page="4" aria-label="পৃষ্ঠা ৪: সিএসই ও প্রযুক্তি">
        <header class="inside-header">
          <div class="inside-header-left">
            <span class="page-folio-num">৪</span>
            <h2 class="page-section-title">সিএসই ও প্রযুক্তি</h2>
            <span class="section-sub-pill">Agentic AI • BD Software • Semiconductors • Career</span>
          </div>
          <div class="inside-header-right">
            <span class="inside-brand-mini">${esc(meta.brand)}</span>
            <span>${esc(d.fullDate)}</span>
          </div>
        </header>

        <div class="broadsheet-row-top">
          <article class="article-clickable col-rule-right" data-article="p4-agentic-quantum" tabindex="0" role="button">
            <figure class="hero-figure lead-img">
              <button type="button" class="photo-zoom-btn" data-zoom-src="${esc(p4Lead.imageBase)}.webp" data-zoom-caption="${esc(p4Lead.caption)}" aria-label="ছবি বড় করে দেখুন">⤢</button>
              ${renderPicture(p4Lead.imageBase, p4Lead.imageWidth, p4Lead.imageHeight, p4Lead.imageAlt, { sizes: '(max-width: 640px) 96vw, 820px' })}
              <figcaption class="photo-caption"><span class="caption-drishyo">দৃশ্য</span> ${esc(p4Lead.caption.replace(/^দৃশ্য:\s*/, ''))}</figcaption>
            </figure>
            <h2 class="hl-mega hl-hover">${esc(p4Lead.headline)}</h2>
            <div class="lead-3col">
              <div>
                <span class="pa-red-badge">${esc(p4Lead.badge || 'AI & Hardware')}</span>
                <p class="sub-deck">${esc(p4Lead.deck)}</p>
                <div class="byline-line">${sourceTag(p4Lead)}</div>
                <p class="body-p first-p">${esc(p4Lead.paragraphs[0])}</p>
              </div>
              <div>
                <div class="pa-highlight-box">
                  <h4>Tech Highlights</h4>
                  <ul class="pa-bullet-list">${(p4Lead.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
                </div>
              </div>
              <div>
                <p class="body-p first-p">${esc(p4Lead.paragraphs[1] || '')}</p>
                <p class="body-p">${esc(p4Lead.paragraphs[2] || '')}</p>
                <span class="read-more-chip">পূর্ণাঙ্গ প্রতিবেদন পড়ুন →</span>
              </div>
            </div>
          </article>

          <div class="right-col-stack">
            <aside class="interview-box article-clickable" data-article="p1-special-cse" id="p4-special-cont" tabindex="0" role="button">
              <div class="interview-kicker-box" style="margin-bottom:8px;">
                <span class="interview-kicker-label">Continued from Page 1 • Special Report</span>
                <span class="interview-person-name">${esc(p1Spec.personFull)}</span>
              </div>
              <div class="byline-line">${sourceTag(p1Spec)}</div>
              ${p1Spec.paragraphs.slice(1, 4).map((p) => `<p class="qa-block">${esc(p)}</p>`).join('')}
              <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;flex-wrap:wrap;gap:6px;">
                <button type="button" class="continue-link" data-jump-page="1" data-highlight="#p1-special-card">« প্রথম পাতায় ফিরুন</button>
                <span class="read-more-chip" style="margin:0;">সম্পূর্ণ পড়ুন →</span>
              </div>
            </aside>

            <aside class="mini-info-box">
              <h4>CSE & Tech Index 2027</h4>
              <ul class="mini-info-list">
                ${(ed.p4TechSnapshot || []).map((it) => `<li><strong>${esc(it.label)}:</strong> ${esc(it.text)}</li>`).join('')}
              </ul>
            </aside>
          </div>
        </div>

        <div class="broadsheet-row-bottom">
          <article class="article-clickable col-rule-right" data-article="p4-bd-cse-career" tabindex="0" role="button">
            <span class="pa-blue-badge">${esc(p4Bd.badge || 'BD IT & Career')}</span>
            <h3 class="hl-large hl-hover">${esc(p4Bd.headline)}</h3>
            <div class="lead-2col" style="align-items:start;">
              <figure class="hero-figure mid-img">
                <button type="button" class="photo-zoom-btn" data-zoom-src="${esc(p4Bd.imageBase)}.webp" data-zoom-caption="${esc(p4Bd.caption)}" aria-label="ছবি বড় করে দেখুন">⤢</button>
                ${renderPicture(p4Bd.imageBase, p4Bd.imageWidth, p4Bd.imageHeight, p4Bd.imageAlt, { sizes: '(max-width: 640px) 94vw, 300px' })}
                <figcaption class="photo-caption">${esc(p4Bd.caption.replace(/^দৃশ্য:\s*/, ''))}</figcaption>
              </figure>
              <div>
                <div class="byline-line">${sourceTag(p4Bd)}</div>
                <p class="body-p first-p">${esc(p4Bd.paragraphs[0])}</p>
                <p class="body-p">${esc(p4Bd.paragraphs[1] || '')}</p>
                <span class="read-more-chip">সম্পূর্ণ পড়ুন →</span>
              </div>
            </div>
          </article>

          <div>
            <article class="article-clickable" data-article="p4-cyber-hardware" tabindex="0" role="button">
              <span class="pa-red-badge">${esc(p4Cyber.badge || 'Cyber & Hardware')}</span>
              <h3 class="hl-large hl-hover">${esc(p4Cyber.headline)}</h3>
              <div class="byline-line">${sourceTag(p4Cyber)}</div>
              <p class="body-p first-p">${esc(p4Cyber.paragraphs[0])}</p>
              <p class="body-p">${esc(p4Cyber.paragraphs[1] || '')}</p>
              <span class="read-more-chip">বিস্তারিত পড়ুন →</span>
            </article>
            <div class="cse-tips-box">
              <div style="font-family:var(--font-sans);font-size:13.5px;font-weight:800;color:var(--pa-blue-dark);margin-bottom:5px;">2027-এ CSE Students-দের Must-Have 4 Skills</div>
              <ul class="pa-bullet-list">
                ${(ed.p4CseSkills || []).map((sk) => `<li><strong>${esc(sk.label)}:</strong> ${esc(sk.text)}</li>`).join('')}
              </ul>
            </div>
          </div>
        </div>

        <footer class="page-footer">
          <span>${esc(meta.brand)} • পৃষ্ঠা ৪: সিএসই ও প্রযুক্তি • ${esc(d.fullDate)}</span>
          <div class="page-footer-nav">
            <button type="button" class="footer-flip-btn" data-jump-page="3">‹ আন্তর্জাতিক</button>
            <button type="button" class="footer-flip-btn" data-jump-page="1">প্রথম পাতায় ফিরুন ↺</button>
          </div>
        </footer>
      </section>
    `;
  }

  function ensurePageRendered(pageNum) {
    const p = Math.max(1, Math.min(TOTAL_PAGES, Number(pageNum) || 1));
    if (renderedPages.has(p) || !editionData) return pageNodeCache[p];
    const tpl = document.createElement('template');
    tpl.innerHTML = buildPageMarkup(p, editionData).trim();
    const node = tpl.content.firstElementChild;
    stage.appendChild(node);
    renderedPages.add(p);
    pageNodeCache[p] = node;
    wireImagesInNode(node);
    if (p === 1) renderMostReadBox();
    return node;
  }

  function renderEdition(ed) {
    if (!ed || !ed.articles) return;
    editionData = ed;
    articlesMap = ed.articles;
    articleIds = Object.keys(articlesMap);
    activeEditionDate = ed.meta.date;
    window.ROBIREKHA_ARTICLES = articlesMap;

    const d = formatEditionDates(ed.meta.date);
    const isArchive = editionsCatalog.latest && activeEditionDate !== editionsCatalog.latest;
    if (archiveNoticeBar) {
      archiveNoticeBar.hidden = !isArchive;
      if (isArchive && archiveNoticeText) {
        archiveNoticeText.textContent = `Archive Edition: ${d.fullDate} (${ed.meta.issueLabel})`;
      }
    }

    renderedPages.clear();
    pageNodeCache = {};
    stage.setAttribute('aria-busy', 'false');
    stage.innerHTML = '';

    ensurePageRendered(currentPage);
    goToPage(currentPage, { skipHash: true, instant: true, skipScroll: true });
  }

  /* =========================================================
     Edition Archive Loader (Race-Safe with AbortController)
     ========================================================= */
  async function loadEditionFile(filePath, targetDate) {
    const seq = ++editionLoadSeq;
    if (editionAbortCtrl) {
      try { editionAbortCtrl.abort(); } catch (_) {}
    }
    editionAbortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    try {
      const res = await fetch(`${filePath}?t=${Date.now()}`, editionAbortCtrl ? { signal: editionAbortCtrl.signal } : undefined);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (seq !== editionLoadSeq) return;
      lastMostReadSig = '';
      renderEdition(json);
      showToast(`${formatEditionDates(json.meta.date).fullDate}-এর সংখ্যা লোড হয়েছে`);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (seq !== editionLoadSeq) return;
      if (targetDate === (window.ROBIREKHA_EDITION && window.ROBIREKHA_EDITION.meta.date)) {
        renderEdition(window.ROBIREKHA_EDITION);
      } else {
        showToast('আর্কাইভ সংখ্যাটি অফলাইনে লোড করা যায়নি');
      }
    }
  }

  function renderArchiveList() {
    if (!archiveList) return;
    const list = (editionsCatalog && editionsCatalog.editions) || [];
    archiveList.innerHTML = '';
    if (!list.length) {
      archiveList.innerHTML = '<div class="utility-empty">কোনো সংরক্ষিত সংখ্যা পাওয়া যায়নি।</div>';
      return;
    }
    list.forEach((ed) => {
      const isCurrent = ed.date === activeEditionDate;
      const item = document.createElement('div');
      item.className = 'utility-result-item';
      item.setAttribute('tabindex', '0');
      item.setAttribute('role', 'button');
      item.innerHTML = `
        <div>
          <div class="utility-result-sec">${esc(ed.issue)}${ed.isLatest ? ' • সর্বশেষ' : ''}</div>
          <h4 class="utility-result-hl">${esc(ed.label)}</h4>
          <p class="utility-result-deck">${isCurrent ? 'বর্তমানে এই সংখ্যাটি পড়ছেন' : 'ট্যাপ করে এই সংখ্যাটি খুলুন'}</p>
        </div>
        ${isCurrent ? '<span class="edition-pill-badge">সক্রিয়</span>' : ''}
      `;
      item.addEventListener('click', () => {
        closeArchiveModal();
        if (!isCurrent) {
          currentPage = 1;
          loadEditionFile(ed.file, ed.date);
        }
      });
      archiveList.appendChild(item);
    });
  }

  function openArchiveModal() {
    renderArchiveList();
    archiveBackdrop.classList.add('open');
    archiveBackdrop.setAttribute('aria-hidden', 'false');
    syncBodyLock();
    clearTimeout(focusTimer);
    if (archiveCloseBtn) focusTimer = setTimeout(() => archiveCloseBtn.focus({ preventScroll: true }), 40);
  }

  function closeArchiveModal() {
    clearTimeout(focusTimer);
    archiveBackdrop.classList.remove('open');
    archiveBackdrop.setAttribute('aria-hidden', 'true');
    syncBodyLock();
  }

  if (archiveBtn) archiveBtn.addEventListener('click', openArchiveModal);
  if (archiveCloseBtn) archiveCloseBtn.addEventListener('click', closeArchiveModal);
  if (archiveBackdrop) archiveBackdrop.addEventListener('click', (e) => { if (e.target === archiveBackdrop) closeArchiveModal(); });
  if (returnLatestBtn) {
    returnLatestBtn.addEventListener('click', () => {
      currentPage = 1;
      loadEditionFile('data/latest.json', editionsCatalog.latest);
    });
  }

  /* =========================================================
     Theme, Print/PDF, E-Paper View & Font Size
     ========================================================= */
  function applyTheme(notify) {
    const t = THEMES[themeIdx] || THEMES[0];
    document.documentElement.setAttribute('data-theme', t.id);
    if (themeIcon) themeIcon.textContent = t.icon;
    if (themeLabel) themeLabel.textContent = t.label;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', t.color);
    try { localStorage.setItem('robirekha_theme', t.id); } catch (_) {}
    if (notify) showToast(t.toast);
  }

  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      themeIdx = (themeIdx + 1) % THEMES.length;
      applyTheme(true);
    });
  }

  if (epaperModeBtn) {
    epaperModeBtn.addEventListener('click', () => {
      const enabled = document.body.classList.toggle('epaper-print-mode');
      epaperModeBtn.classList.toggle('active-toggle', enabled);
      epaperModeBtn.textContent = enabled ? 'Mobile View' : 'E-Paper';
      epaperModeBtn.setAttribute('aria-label', enabled ? 'Switch to Mobile View' : 'Switch to E-Paper View');
      epaperModeBtn.setAttribute('title', enabled ? 'Switch to Mobile View' : 'Switch to E-Paper View');
      showToast(enabled ? 'E-Paper Print View চালু — বামে/ডানে scroll করুন' : 'Mobile Reader View-তে ফিরেছেন');
    });
  }

  function applyFontSize() {
    document.documentElement.style.setProperty('--reader-font-size', FONT_SIZES[fontIdx] + 'px');
    if (fontIndicator) fontIndicator.textContent = FONT_LABELS[fontIdx];
    try { localStorage.setItem('robirekha_font_idx', String(fontIdx)); } catch (_) {}
  }

  /* =========================================================
     Story Reactions (গুরুত্বপূর্ণ / উদ্বেগজনক / ভালো উদ্যোগ)
     ========================================================= */
  function updateReactionsUI() {
    if (!reactionsBar || !currentArticleId) return;
    const counts = reactionsState[currentArticleId] || { important: 7, concern: 3, positive: 5 };
    const picked = userReacted[currentArticleId] || {};
    reactionsBar.querySelectorAll('.reaction-btn').forEach((btn) => {
      const type = btn.dataset.reaction;
      const c = counts[type] || 0;
      const span = btn.querySelector('.reaction-count');
      if (span) span.textContent = toBnNum(c);
      btn.classList.toggle('reacted', Boolean(picked[type]));
    });
  }

  if (reactionsBar) {
    reactionsBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.reaction-btn');
      if (!btn || !currentArticleId) return;
      const type = btn.dataset.reaction;
      if (!reactionsState[currentArticleId]) {
        reactionsState[currentArticleId] = { important: 7, concern: 3, positive: 5 };
      }
      if (!userReacted[currentArticleId]) userReacted[currentArticleId] = {};

      if (userReacted[currentArticleId][type]) {
        userReacted[currentArticleId][type] = false;
        reactionsState[currentArticleId][type] = Math.max(0, (reactionsState[currentArticleId][type] || 1) - 1);
      } else {
        userReacted[currentArticleId][type] = true;
        reactionsState[currentArticleId][type] = (reactionsState[currentArticleId][type] || 0) + 1;
        showToast('আপনার প্রতিক্রিয়া যুক্ত হয়েছে!');
      }
      try {
        localStorage.setItem('robirekha_reactions', JSON.stringify(reactionsState));
        localStorage.setItem('robirekha_user_reacted', JSON.stringify(userReacted));
      } catch (_) {}
      updateReactionsUI();
    });
  }

  /* =========================================================
     Bookmarks / Saved Articles
     ========================================================= */
  function updateSavedUI() {
    savedIds = savedIds.filter((id) => articlesMap[id]);
    if (savedCountBadge) {
      savedCountBadge.textContent = toBnNum(savedIds.length);
      savedCountBadge.classList.toggle('has-items', savedIds.length > 0);
    }
    if (modalBookmarkBtn && currentArticleId) {
      const isSaved = savedIds.includes(currentArticleId);
      modalBookmarkBtn.classList.toggle('saved-active', isSaved);
      modalBookmarkBtn.textContent = isSaved ? '🔖 Saved' : '🔖 Save';
    }
    try { localStorage.setItem('robirekha_saved', JSON.stringify(savedIds)); } catch (_) {}
  }

  function toggleBookmark(id) {
    if (!id || !articlesMap[id]) return;
    const idx = savedIds.indexOf(id);
    if (idx === -1) {
      savedIds.unshift(id);
      showToast('সংবাদটি সংরক্ষণ করা হয়েছে');
    } else {
      savedIds.splice(idx, 1);
      showToast('সংরক্ষিত তালিকা থেকে সরানো হয়েছে');
    }
    updateSavedUI();
  }

  function renderSavedList() {
    if (!savedArticlesList) return;
    savedArticlesList.innerHTML = '';
    if (!savedIds.length) {
      savedArticlesList.innerHTML = '<div class="utility-empty">এখনো কোনো সংবাদ সংরক্ষণ করা হয়নি।<br/>যেকোনো সংবাদ খুলে <strong>🔖 সংরক্ষণ করুন</strong> বোতামে ট্যাপ করুন।</div>';
      return;
    }
    savedIds.forEach((id) => {
      const a = articlesMap[id];
      if (!a) return;
      const item = document.createElement('div');
      item.className = 'utility-result-item';
      item.setAttribute('tabindex', '0');
      item.setAttribute('role', 'button');
      item.innerHTML = `
        <div>
          <div class="utility-result-sec">${esc(a.section)}</div>
          <h4 class="utility-result-hl">${esc(a.headline)}</h4>
          <p class="utility-result-deck">${esc(a.deck || '')}</p>
        </div>
        <button type="button" class="font-btn" data-remove-saved="${esc(id)}" title="সরান" aria-label="সরান">✕</button>
      `;
      item.addEventListener('click', (e) => {
        const rem = e.target.closest('[data-remove-saved]');
        if (rem) {
          e.stopPropagation();
          toggleBookmark(rem.dataset.removeSaved);
          renderSavedList();
          return;
        }
        closeSavedModal();
        openArticleModal(id);
      });
      savedArticlesList.appendChild(item);
    });
  }

  function openSavedModal() {
    renderSavedList();
    savedBackdrop.classList.add('open');
    savedBackdrop.setAttribute('aria-hidden', 'false');
    syncBodyLock();
    clearTimeout(focusTimer);
    if (savedCloseBtn) focusTimer = setTimeout(() => savedCloseBtn.focus({ preventScroll: true }), 40);
  }

  function closeSavedModal() {
    clearTimeout(focusTimer);
    savedBackdrop.classList.remove('open');
    savedBackdrop.setAttribute('aria-hidden', 'true');
    syncBodyLock();
  }

  /* =========================================================
     Photo Lightbox & Web Speech Read-Aloud
     ========================================================= */
  function openPhotoLightbox(src, caption) {
    if (!src || !lightbox) return;
    lightboxImg.src = src;
    lightboxImg.alt = caption || '';
    lightboxImg.classList.remove('zoomed');
    if (lightboxZoomToggle) lightboxZoomToggle.textContent = '🔍 ২×';
    lightboxCaption.textContent = caption || '';
    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');
    syncBodyLock();
    clearTimeout(focusTimer);
    if (lightboxCloseBtn) focusTimer = setTimeout(() => lightboxCloseBtn.focus({ preventScroll: true }), 40);
  }

  function closePhotoLightbox() {
    if (!lightbox || !lightbox.classList.contains('open')) return;
    clearTimeout(focusTimer);
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
    lightboxImg.removeAttribute('src');
    syncBodyLock();
  }

  if (lightboxCloseBtn) lightboxCloseBtn.addEventListener('click', closePhotoLightbox);
  if (lightbox) lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closePhotoLightbox(); });
  function toggleLightboxZoom() {
    const z = lightboxImg.classList.toggle('zoomed');
    if (lightboxZoomToggle) lightboxZoomToggle.textContent = z ? '🔍 ১×' : '🔍 ২×';
  }
  if (lightboxZoomToggle) lightboxZoomToggle.addEventListener('click', toggleLightboxZoom);
  if (lightboxImg) lightboxImg.addEventListener('click', toggleLightboxZoom);

  const hasSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
  if (!hasSpeech && modalSpeakBtn) modalSpeakBtn.style.display = 'none';

  function stopSpeaking() {
    if (hasSpeech) { try { window.speechSynthesis.cancel(); } catch (_) {} }
    isSpeaking = false;
    if (modalSpeakBtn) modalSpeakBtn.textContent = '🔊 শুনুন';
  }

  if (modalSpeakBtn && hasSpeech) {
    modalSpeakBtn.addEventListener('click', () => {
      if (isSpeaking) { stopSpeaking(); return; }
      const a = articlesMap[currentArticleId];
      if (!a) return;
      const bodyText = a.isInterview && a.qa
        ? a.qa.map((x) => `${x.q} ${x.a}`).join(' ')
        : (a.paragraphs || []).join(' ');
      const utter = new SpeechSynthesisUtterance(`${a.headline}। ${a.deck || ''}। ${bodyText}`);
      utter.lang = 'bn-BD';
      utter.rate = 0.98;
      utter.onend = () => stopSpeaking();
      utter.onerror = () => stopSpeaking();
      stopSpeaking();
      isSpeaking = true;
      modalSpeakBtn.textContent = '⏹ থামান';
      window.speechSynthesis.speak(utter);
    });
  }

  /* =========================================================
     Page Navigation & Hash Sync
     ========================================================= */
  function updateHash(hashStr, replace) {
    try {
      if (window.location.hash === hashStr) return;
      if (replace && history.replaceState) history.replaceState(null, '', hashStr);
      else if (history.pushState) history.pushState(null, '', hashStr);
      else window.location.hash = hashStr;
    } catch (_) {}
  }

  function goToPage(pageNum, options) {
    const opts = options || {};
    const target = Math.max(1, Math.min(TOTAL_PAGES, Number(pageNum) || 1));
    const direction = target >= currentPage ? 'anim-next' : 'anim-prev';
    const changed = target !== currentPage;
    currentPage = target;

    ensurePageRendered(currentPage);

    Object.keys(pageNodeCache).forEach((k) => {
      const p = pageNodeCache[k];
      if (!p) return;
      p.classList.remove('active', 'anim-next', 'anim-prev');
      if (Number(k) === currentPage) {
        p.classList.add('active');
        if (changed && !opts.instant) {
          void p.offsetWidth;
          p.classList.add(direction);
        }
      }
    });

    tabs.forEach((t) => {
      const isActive = Number(t.dataset.targetPage) === currentPage;
      t.classList.toggle('active', isActive);
      t.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    if (prevBtn) prevBtn.disabled = currentPage === 1;
    if (nextBtn) nextBtn.disabled = currentPage === TOTAL_PAGES;

    if (!opts.skipHash) updateHash(`#page-${currentPage}`, Boolean(opts.replaceHash));
    announce(`পৃষ্ঠা ${toBnNum(currentPage)}: ${PAGE_NAMES[currentPage]}`);

    if (opts.highlightSelector) {
      setTimeout(() => {
        const el = document.querySelector(opts.highlightSelector);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.remove('jump-highlighted');
          void el.offsetWidth;
          el.classList.add('jump-highlighted');
        }
      }, 110);
    } else if (!opts.skipScroll) {
      window.scrollTo({ top: 0, behavior: opts.instant ? 'auto' : 'smooth' });
    }
  }

  /* =========================================================
     Reader Modal (Progress, Reactions, Per-Article OG Share)
     ========================================================= */
  let progRaf = 0;
  function updateReadingProgress() {
    if (progRaf) return;
    progRaf = requestAnimationFrame(() => {
      progRaf = 0;
      if (!modalBody || !progressFill) return;
      const maxScroll = modalBody.scrollHeight - modalBody.clientHeight;
      const pct = maxScroll > 0 ? Math.min(100, Math.round((modalBody.scrollTop / maxScroll) * 100)) : 100;
      progressFill.style.width = pct + '%';
    });
  }
  if (modalBody) modalBody.addEventListener('scroll', updateReadingProgress, { passive: true });

  function openArticleModal(articleId, options) {
    const opts = options || {};
    const data = articlesMap[articleId];
    if (!data) return;

    stopSpeaking();
    currentArticleId = articleId;
    if (opts.triggerEl) lastTriggerEl = opts.triggerEl;

    recordRead(articleId);

    modalSection.textContent = data.section || 'সংবাদ';
    modalReadTime.textContent = data.readTime ? `পাঠের সময়: ${data.readTime}` : '';
    modalHeadline.textContent = data.headline;
    modalDeck.textContent = data.deck || '';
    modalDeck.style.display = data.deck ? 'block' : 'none';
    modalByline.textContent = data.sourceName ? `✓ যাচাইকৃত সূত্র: ${data.sourceName}` : (data.byline || 'রবিরেখা ডেস্ক');
    modalDate.textContent = data.date || formatEditionDates(activeEditionDate).fullDate;

    if (modalSourceLink) {
      if (data.sourceUrl) {
        modalSourceLink.href = data.sourceUrl;
        modalSourceLink.style.display = 'inline-flex';
      } else {
        modalSourceLink.style.display = 'none';
      }
    }

    if (data.image) {
      const iv = (editionData && editionData.meta && editionData.meta.imgVersion) ? `?v=${encodeURIComponent(editionData.meta.imgVersion)}` : '';
      const isPhone = window.innerWidth <= 640;
      const imgPath = resolveImageBase(data.image);
      const smallWebp = imgPath.replace(/\.jpg$/i, '-sm.webp') + iv;
      const fullWebp = imgPath.replace(/\.jpg$/i, '.webp') + iv;
      const fallbackJpg = imgPath + iv;
      modalImg.onerror = () => {
        if (modalImg.src.includes('-sm.webp')) {
          modalImg.src = fullWebp;
        } else {
          modalImg.onerror = null;
          modalImg.src = fallbackJpg;
        }
      };
      modalImg.src = isPhone ? smallWebp : fullWebp;
      modalImg.alt = data.headline;
      modalCaption.textContent = data.caption || '';
      modalFigure.style.display = 'block';
    } else {
      modalImg.removeAttribute('src');
      modalFigure.style.display = 'none';
    }

    if (data.highlights && data.highlights.length) {
      modalHighlightsList.innerHTML = '';
      data.highlights.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        modalHighlightsList.appendChild(li);
      });
      modalHighlights.style.display = 'block';
    } else {
      modalHighlights.style.display = 'none';
    }

    modalContent.innerHTML = '';
    if (data.isInterview && Array.isArray(data.qa)) {
      data.qa.forEach((pair) => {
        const pq = document.createElement('p');
        pq.className = 'qa-q';
        pq.textContent = pair.q;
        modalContent.appendChild(pq);
        const pa = document.createElement('p');
        pa.textContent = pair.a;
        modalContent.appendChild(pa);
      });
    } else if (Array.isArray(data.paragraphs)) {
      data.paragraphs.forEach((text) => {
        const p = document.createElement('p');
        p.textContent = text;
        modalContent.appendChild(p);
      });
    }

    const idx = articleIds.indexOf(articleId);
    if (modalPrevStoryBtn) modalPrevStoryBtn.disabled = idx <= 0;
    if (modalNextStoryBtn) modalNextStoryBtn.disabled = idx === -1 || idx >= articleIds.length - 1;

    updateSavedUI();
    updateReactionsUI();

    const wasOpen = modalBackdrop.classList.contains('open');
    modalBackdrop.classList.add('open');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    if (modalSheet) modalSheet.style.transform = '';
    syncBodyLock();

    if (modalBody) {
      modalBody.scrollTop = 0;
      updateReadingProgress();
    }

    if (!opts.skipHash) updateHash(`#article/${articleId}`, wasOpen);
    clearTimeout(focusTimer);
    if (modalCloseBtn && !wasOpen) {
      focusTimer = setTimeout(() => modalCloseBtn.focus({ preventScroll: true }), 40);
    }
  }

  function closeArticleModal(options) {
    const opts = options || {};
    if (!modalBackdrop.classList.contains('open')) return;
    clearTimeout(focusTimer);
    stopSpeaking();
    modalBackdrop.classList.remove('open');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    if (modalSheet) {
      modalSheet.style.transition = '';
      modalSheet.style.transform = '';
    }
    currentArticleId = null;
    syncBodyLock();
    if (!opts.skipHash) updateHash(`#page-${currentPage}`, true);
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      lastTriggerEl.focus({ preventScroll: true });
      lastTriggerEl = null;
    }
  }

  if (modalImg) modalImg.addEventListener('click', () => { if (modalImg.src) openPhotoLightbox(modalImg.src, modalCaption.textContent); });
  if (modalBookmarkBtn) modalBookmarkBtn.addEventListener('click', () => toggleBookmark(currentArticleId));

  if (modalShareBtn) {
    modalShareBtn.addEventListener('click', async () => {
      const a = articlesMap[currentArticleId];
      if (!a) return;
      // Share dedicated per-article SEO page so WhatsApp/Facebook displays THIS story's headline & photo!
      const isLive = window.location.protocol === 'https:';
      const shareUrl = isLive
        ? `${SITE_URL}/articles/${currentArticleId}.html`
        : `${window.location.origin}${window.location.pathname}#article/${currentArticleId}`;
      const shareData = { title: `${a.headline} — রবিরেখা`, text: a.deck || a.headline, url: shareUrl };
      if (navigator.share) {
        try { await navigator.share(shareData); return; } catch (err) { if (err && err.name === 'AbortError') return; }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('সংবাদের শেয়ার লিঙ্ক কপি হয়েছে!');
      } catch (_) {
        showToast('লিঙ্ক: ' + shareUrl);
      }
    });
  }

  function syncFromHash() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#article/')) {
      const id = hash.slice('#article/'.length);
      const data = articlesMap[id];
      if (data) {
        if (data.page && data.page !== currentPage) {
          goToPage(data.page, { skipHash: true, instant: true, skipScroll: true });
        }
        openArticleModal(id, { skipHash: true });
        return;
      }
    }
    closeArticleModal({ skipHash: true });
    const match = hash.match(/^#page-([1-4])$/);
    if (match) goToPage(Number(match[1]), { skipHash: true });
    else goToPage(1, { skipHash: true, instant: true, skipScroll: true });
  }

  /* =========================================================
     Event Delegation, Strict Modal Focus Trap & Gestures
     ========================================================= */
  tabs.forEach((tab) => tab.addEventListener('click', () => goToPage(tab.dataset.targetPage)));
  if (prevBtn) prevBtn.addEventListener('click', () => { if (currentPage > 1) goToPage(currentPage - 1); });
  if (nextBtn) nextBtn.addEventListener('click', () => { if (currentPage < TOTAL_PAGES) goToPage(currentPage + 1); });
  if (openSavedBtn) openSavedBtn.addEventListener('click', openSavedModal);
  if (savedCloseBtn) savedCloseBtn.addEventListener('click', closeSavedModal);
  if (savedBackdrop) savedBackdrop.addEventListener('click', (e) => { if (e.target === savedBackdrop) closeSavedModal(); });

  document.addEventListener('click', (e) => {
    const wtoggle = e.target.closest('[data-wtoggle]');
    if (wtoggle) {
      e.stopPropagation();
      weatherOpen = !weatherOpen;
      refreshWeatherWidgetDom();
      return;
    }
    const wclose = e.target.closest('[data-wclose]');
    if (wclose) {
      e.stopPropagation();
      weatherOpen = false;
      refreshWeatherWidgetDom();
      return;
    }
    const wtab = e.target.closest('[data-wtab]');
    if (wtab) {
      e.stopPropagation();
      weatherMetric = wtab.dataset.wtab;
      refreshWeatherWidgetDom();
      return;
    }
    const wunit = e.target.closest('[data-wunit]');
    if (wunit) {
      e.stopPropagation();
      weatherUnit = wunit.dataset.wunit;
      refreshWeatherWidgetDom();
      return;
    }
    if (weatherOpen && !e.target.closest('#weather-widget, #btn-cycle-theme')) {
      weatherOpen = false;
      refreshWeatherWidgetDom();
    }
    const zoomBtn = e.target.closest('[data-zoom-src]');
    if (zoomBtn) {
      e.stopPropagation();
      openPhotoLightbox(zoomBtn.dataset.zoomSrc, zoomBtn.dataset.zoomCaption || '');
      return;
    }
    const jumpBtn = e.target.closest('[data-jump-page]');
    if (jumpBtn) {
      e.stopPropagation();
      goToPage(jumpBtn.dataset.jumpPage, { highlightSelector: jumpBtn.dataset.highlight || null });
      return;
    }
    const skyboxCard = e.target.closest('.skybox-card');
    if (skyboxCard) {
      if (skyboxCard.dataset.openArticle) openArticleModal(skyboxCard.dataset.openArticle, { triggerEl: skyboxCard });
      else if (skyboxCard.dataset.goPage) goToPage(skyboxCard.dataset.goPage);
      return;
    }
    const articleEl = e.target.closest('[data-article]');
    if (articleEl) openArticleModal(articleEl.dataset.article, { triggerEl: articleEl });
  });

  // Keyboard shortcuts + Strict Modal Focus Trap (Tab / Shift+Tab)
  document.addEventListener('keydown', (e) => {
    const overlay = getOpenOverlay();

    if (e.key === 'Tab' && overlay) {
      const focusables = Array.from(overlay.querySelectorAll('button:not([disabled]), [href], [tabindex="0"]'))
        .filter((el) => el.offsetParent !== null);
      if (focusables.length) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }

    if ((e.key === 'Enter' || e.key === ' ') && e.target) {
      if (e.target.matches('.skybox-card, [data-article], .utility-result-item') && !e.target.matches('button, a, input')) {
        e.preventDefault();
        e.target.click();
        return;
      }
    }

    if (e.key === 'Escape') {
      if (lightbox.classList.contains('open')) { closePhotoLightbox(); return; }
      if (archiveBackdrop.classList.contains('open')) { closeArchiveModal(); return; }
      if (savedBackdrop.classList.contains('open')) { closeSavedModal(); return; }
      if (modalBackdrop.classList.contains('open')) { closeArticleModal(); return; }
      if (weatherOpen) { weatherOpen = false; refreshWeatherWidgetDom(); return; }
      return;
    }

    if (archiveBackdrop.classList.contains('open') || savedBackdrop.classList.contains('open')) return;

    if (modalBackdrop.classList.contains('open')) {
      if (e.key === '+' || e.key === '=') { if (fontIdx < FONT_SIZES.length - 1) { fontIdx++; applyFontSize(); } }
      else if (e.key === '-') { if (fontIdx > 0) { fontIdx--; applyFontSize(); } }
      return;
    }

    if (e.key === 'ArrowRight' && currentPage < TOTAL_PAGES) goToPage(currentPage + 1);
    else if (e.key === 'ArrowLeft' && currentPage > 1) goToPage(currentPage - 1);
    else if (['1', '2', '3', '4'].includes(e.key)) goToPage(Number(e.key));
  });

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', () => closeArticleModal());
  if (modalBackdrop) modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeArticleModal(); });
  if (modalPrevStoryBtn) modalPrevStoryBtn.addEventListener('click', () => {
    const idx = articleIds.indexOf(currentArticleId);
    if (idx > 0) openArticleModal(articleIds[idx - 1]);
  });
  if (modalNextStoryBtn) modalNextStoryBtn.addEventListener('click', () => {
    const idx = articleIds.indexOf(currentArticleId);
    if (idx !== -1 && idx < articleIds.length - 1) openArticleModal(articleIds[idx + 1]);
  });
  if (fontDecBtn) fontDecBtn.addEventListener('click', () => { if (fontIdx > 0) { fontIdx--; applyFontSize(); } });
  if (fontResetBtn) fontResetBtn.addEventListener('click', () => { fontIdx = 2; applyFontSize(); });
  if (fontIncBtn) fontIncBtn.addEventListener('click', () => { if (fontIdx < FONT_SIZES.length - 1) { fontIdx++; applyFontSize(); } });

  // Horizontal Touch Swipe (Pages + Inside Reader Modal)
  function attachHorizontalSwipe(el, onLeft, onRight) {
    if (!el) return;
    let sx = 0, sy = 0, active = false;
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      active = true;
    }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (!active || !e.changedTouches.length) return;
      active = false;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        if (dx < 0) onLeft();
        else onRight();
      }
    }, { passive: true });
  }

  attachHorizontalSwipe(
    stage,
    () => { if (!getOpenOverlay() && !document.body.classList.contains('epaper-print-mode') && currentPage < TOTAL_PAGES) goToPage(currentPage + 1); },
    () => { if (!getOpenOverlay() && !document.body.classList.contains('epaper-print-mode') && currentPage > 1) goToPage(currentPage - 1); }
  );

  attachHorizontalSwipe(
    modalBody,
    () => { const idx = articleIds.indexOf(currentArticleId); if (idx !== -1 && idx < articleIds.length - 1) openArticleModal(articleIds[idx + 1]); },
    () => { const idx = articleIds.indexOf(currentArticleId); if (idx > 0) openArticleModal(articleIds[idx - 1]); }
  );

  // Swipe-Down to Dismiss Reader Modal on Phones
  if (modalSheet) {
    let startY = 0, deltaY = 0, dragging = false;
    const startDrag = (e) => {
      if (e.touches.length !== 1) return;
      const onHandle = e.target.closest('#modal-drag-handle, .reader-modal-bar');
      if (!onHandle && modalBody && modalBody.scrollTop > 0) return;
      startY = e.touches[0].clientY;
      deltaY = 0;
      dragging = true;
    };
    const moveDrag = (e) => {
      if (!dragging || !e.touches.length) return;
      deltaY = e.touches[0].clientY - startY;
      if (deltaY > 12) {
        modalSheet.style.transition = 'none';
        modalSheet.style.transform = `translateY(${Math.min(deltaY * 0.55, 160)}px)`;
      }
    };
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      modalSheet.style.transition = '';
      if (deltaY > 95) {
        closeArticleModal();
      } else {
        modalSheet.style.transform = '';
      }
    };
    const cancelDrag = () => {
      dragging = false;
      deltaY = 0;
      modalSheet.style.transition = '';
      modalSheet.style.transform = '';
    };
    modalSheet.addEventListener('touchstart', startDrag, { passive: true });
    modalSheet.addEventListener('touchmove', moveDrag, { passive: true });
    modalSheet.addEventListener('touchend', endDrag, { passive: true });
    modalSheet.addEventListener('touchcancel', cancelDrag, { passive: true });
  }

  window.addEventListener('pagehide', stopSpeaking);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isSpeaking) stopSpeaking();
  });

  let scrollRaf = 0;
  window.addEventListener('scroll', () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      if (backToTopBtn) backToTopBtn.classList.toggle('visible', window.scrollY > 380);
    });
  }, { passive: true });
  if (backToTopBtn) backToTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  // Ensure all 4 pages mount if the user prints from browser
  window.addEventListener('beforeprint', () => {
    [1, 2, 3, 4].forEach(ensurePageRendered);
  });

  window.addEventListener('hashchange', syncFromHash);

  // Register Offline PWA Service Worker
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }

  /* =========================================================
     Instant Boot from Bundled Edition + Idle Background Check
     (Zero competing boot-time fetch() calls!)
     ========================================================= */
  applyTheme(false);
  applyFontSize();
  if (editionData) {
    renderEdition(editionData);
    updateSavedUI();
  }
  if (window.location.hash) syncFromHash();
  else goToPage(1, { replaceHash: true, instant: true, skipScroll: true });

  // Defer background freshness check until browser is idle:
  // Fetches ONLY tiny editions.json (~450 bytes); skips 46 KB latest.json unless a newer edition exists!
  if (window.location.protocol.startsWith('http')) {
    const scheduleIdle = window.requestIdleCallback || ((fn) => setTimeout(fn, 2500));
    scheduleIdle(() => {
      fetch('data/editions.json', { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((edList) => {
          if (!edList) return;
          editionsCatalog = edList;
          const remoteUpdated = edList.updatedAt || '';
          const localUpdated = (editionData && editionData.meta && editionData.meta.updatedAt) || '';
          if (remoteUpdated && remoteUpdated !== localUpdated) {
            fetch(`data/latest.json?v=${encodeURIComponent(remoteUpdated)}`)
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
              .then((latestJson) => {
                if (latestJson && latestJson.meta && latestJson.meta.updatedAt !== localUpdated) {
                  renderEdition(latestJson);
                  updateSavedUI();
                }
              });
          }
        });
    });
  }
})();
