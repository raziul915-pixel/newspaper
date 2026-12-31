/* =========================================================
   রবিরেখা (Robirekha) — Full Interactive & PWA App Logic
   ========================================================= */

(function () {
  const TOTAL_PAGES = 4;
  const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const PAGE_NAMES = {
    1: 'প্রথম পাতা (রাজনীতি)',
    2: 'জাতীয় স্বার্থ',
    3: 'আন্তর্জাতিক',
    4: 'সিএসই ও প্রযুক্তি'
  };

  const THEMES = [
    { id: 'light', icon: '☀', label: 'সাদা', toast: 'সাদা মোড চালু হয়েছে', color: '#141a21' },
    { id: 'sepia', icon: '📜', label: 'কাগজ', toast: 'উষ্ণ কাগজ মোড চালু হয়েছে', color: '#2b221a' },
    { id: 'dark', icon: '🌙', label: 'রাত', toast: 'রাতের ডার্ক মোড চালু হয়েছে', color: '#0d1117' }
  ];

  const FONT_SIZES = [15, 17, 19, 21, 24];
  const FONT_LABELS = ['ছোট', 'মাঝারি', 'স্বাভাবিক', 'বড়', 'অতি বড়'];

  let currentPage = 1;
  let currentArticleId = null;
  let lastTriggerEl = null;
  let fontIdx = 2;
  let themeIdx = 0;
  let savedIds = [];
  let toastTimer = null;
  let isSpeaking = false;

  // Restore saved preferences safely
  try {
    const f = localStorage.getItem('robirekha_font_idx');
    if (f !== null && FONT_SIZES[Number(f)]) fontIdx = Number(f);

    const t = localStorage.getItem('robirekha_theme');
    const ti = THEMES.findIndex((x) => x.id === t);
    if (ti !== -1) themeIdx = ti;

    const s = JSON.parse(localStorage.getItem('robirekha_saved') || '[]');
    if (Array.isArray(s)) savedIds = s.filter((id) => window.ROBIREKHA_ARTICLES && window.ROBIREKHA_ARTICLES[id]);
  } catch (_) {}

  // DOM References
  const toolbar = document.getElementById('epaper-toolbar');
  const pages = Array.from(document.querySelectorAll('.newspaper-page'));
  const tabs = Array.from(document.querySelectorAll('.page-tab'));
  const prevBtn = document.getElementById('btn-prev-page');
  const nextBtn = document.getElementById('btn-next-page');
  const liveAnnouncer = document.getElementById('epaper-live-region');
  const stage = document.querySelector('.broadsheet-stage');
  const backToTopBtn = document.getElementById('btn-back-to-top');
  const toastBanner = document.getElementById('toast-banner');

  const themeBtn = document.getElementById('btn-cycle-theme');
  const themeIcon = document.getElementById('theme-icon');
  const themeLabel = document.getElementById('theme-label');
  const epaperModeBtn = document.getElementById('btn-epaper-mode');

  // Reader Modal
  const modalBackdrop = document.getElementById('reader-modal-backdrop');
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

  // Search & Saved Modals
  const openSearchBtn = document.getElementById('btn-open-search');
  const searchBackdrop = document.getElementById('search-modal-backdrop');
  const searchCloseBtn = document.getElementById('search-close-btn');
  const searchInput = document.getElementById('search-input');
  const searchResultsList = document.getElementById('search-results-list');

  const openSavedBtn = document.getElementById('btn-open-saved');
  const savedCountBadge = document.getElementById('saved-count-badge');
  const savedBackdrop = document.getElementById('saved-modal-backdrop');
  const savedCloseBtn = document.getElementById('saved-close-btn');
  const savedArticlesList = document.getElementById('saved-articles-list');

  // Photo Lightbox
  const lightbox = document.getElementById('photo-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxCloseBtn = document.getElementById('lightbox-close-btn');
  const lightboxZoomToggle = document.getElementById('lightbox-zoom-toggle');

  const articlesMap = window.ROBIREKHA_ARTICLES || {};
  const articleIds = Object.keys(articlesMap);

  function toBnNum(n) {
    return String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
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

  function anyOverlayOpen() {
    return (
      modalBackdrop.classList.contains('open') ||
      searchBackdrop.classList.contains('open') ||
      savedBackdrop.classList.contains('open') ||
      lightbox.classList.contains('open')
    );
  }

  function syncBodyLock() {
    document.body.style.overflow = anyOverlayOpen() ? 'hidden' : '';
  }

  /* =========================================================
     Theme Switcher (Light / Sepia / Dark)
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

  /* =========================================================
     Mobile Dual View Mode Toggle (Mobile Reader <-> E-Paper)
     ========================================================= */
  if (epaperModeBtn) {
    epaperModeBtn.addEventListener('click', () => {
      const enabled = document.body.classList.toggle('epaper-print-mode');
      epaperModeBtn.classList.toggle('active-toggle', enabled);
      const nextLabel = enabled ? 'মোবাইল ভিউ' : 'ই-পেপার';
      epaperModeBtn.textContent = nextLabel;
      epaperModeBtn.setAttribute('aria-label', enabled ? 'মোবাইল ভিউতে ফিরুন' : 'ই-পেপার প্রিন্ট ভিউ');
      epaperModeBtn.setAttribute('title', enabled ? 'মোবাইল ভিউতে ফিরুন' : 'ই-পেপার প্রিন্ট ভিউ');
      showToast(enabled ? 'প্রিন্ট ই-পেপার ভিউ চালু — বামে/ডানে স্ক্রল করুন' : 'মোবাইল রিডার ভিউতে ফিরেছেন');
    });
  }

  /* =========================================================
     Font Size Persistence
     ========================================================= */
  function applyFontSize() {
    document.documentElement.style.setProperty('--reader-font-size', FONT_SIZES[fontIdx] + 'px');
    if (fontIndicator) fontIndicator.textContent = FONT_LABELS[fontIdx];
    try { localStorage.setItem('robirekha_font_idx', String(fontIdx)); } catch (_) {}
  }

  /* =========================================================
     Bookmarks / Saved Articles
     ========================================================= */
  function updateSavedUI() {
    if (savedCountBadge) {
      savedCountBadge.textContent = toBnNum(savedIds.length);
      savedCountBadge.classList.toggle('has-items', savedIds.length > 0);
    }
    if (modalBookmarkBtn && currentArticleId) {
      const isSaved = savedIds.includes(currentArticleId);
      modalBookmarkBtn.classList.toggle('saved-active', isSaved);
      modalBookmarkBtn.textContent = isSaved ? '🔖 সংরক্ষিত' : '🔖 সংরক্ষণ করুন';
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
      item.innerHTML = `
        <div>
          <div class="utility-result-sec">${a.section}</div>
          <h4 class="utility-result-hl">${a.headline}</h4>
          <p class="utility-result-deck">${a.deck || ''}</p>
        </div>
        <button type="button" class="font-btn" data-remove-saved="${id}" title="সরান" aria-label="সরান">✕</button>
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
  }

  function closeSavedModal() {
    savedBackdrop.classList.remove('open');
    savedBackdrop.setAttribute('aria-hidden', 'true');
    syncBodyLock();
  }

  /* =========================================================
     Live Search Across All 4 Pages
     ========================================================= */
  function renderSearchResults(query) {
    if (!searchResultsList) return;
    const q = (query || '').trim().toLowerCase();
    searchResultsList.innerHTML = '';

    const matches = articleIds.filter((id) => {
      const a = articlesMap[id];
      if (!q) return true;
      const haystack = [
        a.headline,
        a.deck,
        a.section,
        ...(a.highlights || []),
        ...(a.paragraphs || []),
        ...((a.qa || []).map((p) => p.q + ' ' + p.a))
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });

    if (!matches.length) {
      searchResultsList.innerHTML = `<div class="utility-empty">“${query}” দিয়ে কোনো সংবাদ পাওয়া যায়নি।</div>`;
      return;
    }

    matches.forEach((id) => {
      const a = articlesMap[id];
      const item = document.createElement('div');
      item.className = 'utility-result-item';
      item.innerHTML = `
        <div>
          <div class="utility-result-sec">${a.section} • পৃষ্ঠা ${toBnNum(a.page || 1)}</div>
          <h4 class="utility-result-hl">${a.headline}</h4>
          <p class="utility-result-deck">${a.deck || ''}</p>
        </div>
      `;
      item.addEventListener('click', () => {
        closeSearchModal();
        if (a.page && a.page !== currentPage) {
          goToPage(a.page, { skipHash: true, instant: true, skipScroll: true });
        }
        openArticleModal(id);
      });
      searchResultsList.appendChild(item);
    });
  }

  function openSearchModal() {
    searchBackdrop.classList.add('open');
    searchBackdrop.setAttribute('aria-hidden', 'false');
    syncBodyLock();
    renderSearchResults(searchInput ? searchInput.value : '');
    if (searchInput) setTimeout(() => searchInput.focus(), 40);
  }

  function closeSearchModal() {
    searchBackdrop.classList.remove('open');
    searchBackdrop.setAttribute('aria-hidden', 'true');
    syncBodyLock();
  }

  /* =========================================================
     Photo Zoom Lightbox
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
  }

  function closePhotoLightbox() {
    if (!lightbox || !lightbox.classList.contains('open')) return;
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
    lightboxImg.removeAttribute('src');
    syncBodyLock();
  }

  if (lightboxCloseBtn) lightboxCloseBtn.addEventListener('click', closePhotoLightbox);
  if (lightbox) {
    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) closePhotoLightbox();
    });
  }
  function toggleLightboxZoom() {
    const z = lightboxImg.classList.toggle('zoomed');
    if (lightboxZoomToggle) lightboxZoomToggle.textContent = z ? '🔍 ১×' : '🔍 ২×';
  }
  if (lightboxZoomToggle) lightboxZoomToggle.addEventListener('click', toggleLightboxZoom);
  if (lightboxImg) lightboxImg.addEventListener('click', toggleLightboxZoom);

  /* =========================================================
     Audio Read-Aloud (Web Speech API)
     ========================================================= */
  const hasSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
  if (!hasSpeech && modalSpeakBtn) modalSpeakBtn.style.display = 'none';

  function stopSpeaking() {
    if (hasSpeech) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    isSpeaking = false;
    if (modalSpeakBtn) modalSpeakBtn.textContent = '🔊 শুনুন';
  }

  if (modalSpeakBtn && hasSpeech) {
    modalSpeakBtn.addEventListener('click', () => {
      if (isSpeaking) {
        stopSpeaking();
        return;
      }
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
     Page Navigation & URL Hash Routing (Deduplicated hashchange)
     ========================================================= */
  function updateHash(hashStr, replace) {
    try {
      if (window.location.hash === hashStr) return;
      if (replace && history.replaceState) {
        history.replaceState(null, '', hashStr);
      } else if (history.pushState) {
        history.pushState(null, '', hashStr);
      } else {
        window.location.hash = hashStr;
      }
    } catch (_) {}
  }

  function goToPage(pageNum, options) {
    const opts = options || {};
    const target = Math.max(1, Math.min(TOTAL_PAGES, Number(pageNum) || 1));
    const direction = target >= currentPage ? 'anim-next' : 'anim-prev';
    const changed = target !== currentPage;
    currentPage = target;

    pages.forEach((p) => {
      p.classList.remove('active', 'anim-next', 'anim-prev');
      if (Number(p.dataset.page) === currentPage) {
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
    if (toolbar) toolbar.classList.remove('toolbar-hidden');

    if (!opts.skipHash) {
      updateHash(`#page-${currentPage}`, Boolean(opts.replaceHash));
    }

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
     Reader Modal Open / Close / Scroll Progress / Share
     ========================================================= */
  function updateReadingProgress() {
    if (!modalBody || !progressFill) return;
    const maxScroll = modalBody.scrollHeight - modalBody.clientHeight;
    const pct = maxScroll > 0 ? Math.min(100, Math.round((modalBody.scrollTop / maxScroll) * 100)) : 100;
    progressFill.style.width = pct + '%';
  }

  if (modalBody) {
    modalBody.addEventListener('scroll', updateReadingProgress, { passive: true });
  }

  function openArticleModal(articleId, options) {
    const opts = options || {};
    const data = articlesMap[articleId];
    if (!data) return;

    stopSpeaking();
    currentArticleId = articleId;
    if (opts.triggerEl) lastTriggerEl = opts.triggerEl;

    modalSection.textContent = data.section || 'সংবাদ';
    modalReadTime.textContent = data.readTime ? `পাঠের সময়: ${data.readTime}` : '';
    modalHeadline.textContent = data.headline;
    modalDeck.textContent = data.deck || '';
    modalDeck.style.display = data.deck ? 'block' : 'none';
    modalByline.textContent = data.byline || 'রবিরেখা ডেস্ক';
    modalDate.textContent = data.date || 'শুক্রবার, ১ জানুয়ারি ২০২৭';

    if (data.image) {
      const webpSrc = data.image.replace(/\.jpg$/i, '.webp');
      modalImg.src = webpSrc;
      modalImg.onerror = () => { modalImg.onerror = null; modalImg.src = data.image; };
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

    const wasOpen = modalBackdrop.classList.contains('open');
    modalBackdrop.classList.add('open');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    syncBodyLock();

    if (modalBody) {
      modalBody.scrollTop = 0;
      updateReadingProgress();
    }

    if (!opts.skipHash) {
      updateHash(`#article/${articleId}`, wasOpen);
    }

    if (modalCloseBtn && !wasOpen) {
      setTimeout(() => modalCloseBtn.focus({ preventScroll: true }), 40);
    }
  }

  function closeArticleModal(options) {
    const opts = options || {};
    if (!modalBackdrop.classList.contains('open')) return;

    stopSpeaking();
    modalBackdrop.classList.remove('open');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    currentArticleId = null;
    syncBodyLock();

    if (!opts.skipHash) {
      updateHash(`#page-${currentPage}`, true);
    }

    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      lastTriggerEl.focus({ preventScroll: true });
      lastTriggerEl = null;
    }
  }

  if (modalImg) {
    modalImg.addEventListener('click', () => {
      if (modalImg.src) openPhotoLightbox(modalImg.src, modalCaption.textContent);
    });
  }

  if (modalBookmarkBtn) {
    modalBookmarkBtn.addEventListener('click', () => toggleBookmark(currentArticleId));
  }

  if (modalShareBtn) {
    modalShareBtn.addEventListener('click', async () => {
      const a = articlesMap[currentArticleId];
      if (!a) return;
      const shareUrl = `${window.location.origin}${window.location.pathname}#article/${currentArticleId}`;
      const shareData = {
        title: `${a.headline} — রবিরেখা`,
        text: a.deck || a.headline,
        url: shareUrl
      };
      if (navigator.share) {
        try {
          await navigator.share(shareData);
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('সংবাদের লিঙ্ক কপি হয়েছে!');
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
    if (match) {
      goToPage(Number(match[1]), { skipHash: true });
    } else {
      goToPage(1, { skipHash: true, instant: true, skipScroll: true });
    }
  }

  /* =========================================================
     Event Bindings & Keyboard Accessibility
     ========================================================= */
  document.querySelectorAll('[data-article], .skybox-card').forEach((el) => {
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
  });

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => goToPage(tab.dataset.targetPage));
  });

  if (prevBtn) prevBtn.addEventListener('click', () => { if (currentPage > 1) goToPage(currentPage - 1); });
  if (nextBtn) nextBtn.addEventListener('click', () => { if (currentPage < TOTAL_PAGES) goToPage(currentPage + 1); });

  if (openSearchBtn) openSearchBtn.addEventListener('click', openSearchModal);
  if (searchCloseBtn) searchCloseBtn.addEventListener('click', closeSearchModal);
  if (searchBackdrop) searchBackdrop.addEventListener('click', (e) => { if (e.target === searchBackdrop) closeSearchModal(); });
  if (searchInput) searchInput.addEventListener('input', (e) => renderSearchResults(e.target.value));

  if (openSavedBtn) openSavedBtn.addEventListener('click', openSavedModal);
  if (savedCloseBtn) savedCloseBtn.addEventListener('click', closeSavedModal);
  if (savedBackdrop) savedBackdrop.addEventListener('click', (e) => { if (e.target === savedBackdrop) closeSavedModal(); });

  document.addEventListener('click', (e) => {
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
      if (skyboxCard.dataset.openArticle) {
        openArticleModal(skyboxCard.dataset.openArticle, { triggerEl: skyboxCard });
      } else if (skyboxCard.dataset.goPage) {
        goToPage(skyboxCard.dataset.goPage);
      }
      return;
    }

    const articleEl = e.target.closest('[data-article]');
    if (articleEl) {
      openArticleModal(articleEl.dataset.article, { triggerEl: articleEl });
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target) {
      if (e.target.matches('.skybox-card, [data-article]') && !e.target.matches('button, a, input')) {
        e.preventDefault();
        e.target.click();
        return;
      }
    }

    if (e.key === 'Escape') {
      if (lightbox.classList.contains('open')) { closePhotoLightbox(); return; }
      if (searchBackdrop.classList.contains('open')) { closeSearchModal(); return; }
      if (savedBackdrop.classList.contains('open')) { closeSavedModal(); return; }
      if (modalBackdrop.classList.contains('open')) { closeArticleModal(); return; }
      return;
    }

    if (searchBackdrop.classList.contains('open') || savedBackdrop.classList.contains('open')) return;

    if (modalBackdrop.classList.contains('open')) {
      if (e.key === '+' || e.key === '=') {
        if (fontIdx < FONT_SIZES.length - 1) { fontIdx++; applyFontSize(); }
      } else if (e.key === '-') {
        if (fontIdx > 0) { fontIdx--; applyFontSize(); }
      }
      return;
    }

    if (e.key === '/' && !e.target.matches('input, textarea')) {
      e.preventDefault();
      openSearchModal();
      return;
    }

    if (e.key === 'ArrowRight') {
      if (currentPage < TOTAL_PAGES) goToPage(currentPage + 1);
    } else if (e.key === 'ArrowLeft') {
      if (currentPage > 1) goToPage(currentPage - 1);
    } else if (['1', '2', '3', '4'].includes(e.key)) {
      goToPage(Number(e.key));
    }
  });

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', () => closeArticleModal());
  if (modalBackdrop) modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeArticleModal(); });

  if (modalPrevStoryBtn) {
    modalPrevStoryBtn.addEventListener('click', () => {
      const idx = articleIds.indexOf(currentArticleId);
      if (idx > 0) openArticleModal(articleIds[idx - 1]);
    });
  }
  if (modalNextStoryBtn) {
    modalNextStoryBtn.addEventListener('click', () => {
      const idx = articleIds.indexOf(currentArticleId);
      if (idx !== -1 && idx < articleIds.length - 1) openArticleModal(articleIds[idx + 1]);
    });
  }

  if (fontDecBtn) fontDecBtn.addEventListener('click', () => { if (fontIdx > 0) { fontIdx--; applyFontSize(); } });
  if (fontResetBtn) fontResetBtn.addEventListener('click', () => { fontIdx = 2; applyFontSize(); });
  if (fontIncBtn) fontIncBtn.addEventListener('click', () => { if (fontIdx < FONT_SIZES.length - 1) { fontIdx++; applyFontSize(); } });

  /* =========================================================
     Touch Swipe: Main Broadsheet Pages + Inside Reader Modal
     ========================================================= */
  function attachHorizontalSwipe(el, onLeft, onRight, ignoreSelector) {
    if (!el) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;

    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      if (ignoreSelector && e.target.closest(ignoreSelector)) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });

    el.addEventListener('touchend', (e) => {
      if (!tracking || !e.changedTouches.length) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        if (dx < 0) onLeft();
        else onRight();
      }
    }, { passive: true });
  }

  // Swipe across broadsheet pages (ignoring horizontal skybox carousel & epaper print mode)
  attachHorizontalSwipe(
    stage,
    () => { if (!anyOverlayOpen() && !document.body.classList.contains('epaper-print-mode') && currentPage < TOTAL_PAGES) goToPage(currentPage + 1); },
    () => { if (!anyOverlayOpen() && !document.body.classList.contains('epaper-print-mode') && currentPage > 1) goToPage(currentPage - 1); },
    '.skybox-strip'
  );

  // Swipe left/right inside Reader Modal to browse stories!
  attachHorizontalSwipe(
    modalBody,
    () => {
      const idx = articleIds.indexOf(currentArticleId);
      if (idx !== -1 && idx < articleIds.length - 1) openArticleModal(articleIds[idx + 1]);
    },
    () => {
      const idx = articleIds.indexOf(currentArticleId);
      if (idx > 0) openArticleModal(articleIds[idx - 1]);
    }
  );

  /* =========================================================
     Auto-Hide Mobile Top Bar on Scroll Down + Back-to-Top Btn
     ========================================================= */
  let lastScrollY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (backToTopBtn) backToTopBtn.classList.toggle('visible', y > 380);

    if (toolbar && window.innerWidth <= 640 && !anyOverlayOpen()) {
      if (y > 90 && y > lastScrollY + 8) {
        toolbar.classList.add('toolbar-hidden');
      } else if (y < lastScrollY - 8 || y <= 40) {
        toolbar.classList.remove('toolbar-hidden');
      }
    } else if (toolbar) {
      toolbar.classList.remove('toolbar-hidden');
    }
    lastScrollY = y;
  }, { passive: true });

  if (backToTopBtn) {
    backToTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  // Single deduplicated hashchange listener for browser Back/Forward
  window.addEventListener('hashchange', syncFromHash);

  // Register Offline PWA Service Worker (http/https only)
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // Initialize App
  applyTheme(false);
  applyFontSize();
  updateSavedUI();
  if (window.location.hash) {
    syncFromHash();
  } else {
    goToPage(1, { replaceHash: true, instant: true, skipScroll: true });
  }
})();
