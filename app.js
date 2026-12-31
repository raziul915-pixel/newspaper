/* =========================================================
   রবিরেখা (Robirekha) — Interactive Navigation, Touch & Reader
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

  let currentPage = 1;
  let currentArticleId = null;
  let lastTriggerEl = null;

  const FONT_SIZES = [15, 17, 19, 21, 24];
  const FONT_LABELS = ['ছোট', 'মাঝারি', 'স্বাভাবিক', 'বড়', 'অতি বড়'];
  let fontIdx = 2;

  try {
    const saved = localStorage.getItem('robirekha_font_idx');
    if (saved !== null && FONT_SIZES[Number(saved)]) {
      fontIdx = Number(saved);
    }
  } catch (_) {}

  const pages = Array.from(document.querySelectorAll('.newspaper-page'));
  const tabs = Array.from(document.querySelectorAll('.page-tab'));
  const prevBtn = document.getElementById('btn-prev-page');
  const nextBtn = document.getElementById('btn-next-page');
  const mobileCounter = document.getElementById('mobile-page-counter');
  const liveAnnouncer = document.getElementById('epaper-live-region');
  const stage = document.querySelector('.broadsheet-stage');

  // Reader modal elements
  const modalBackdrop = document.getElementById('reader-modal-backdrop');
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

  const articleIds = Object.keys(window.ROBIREKHA_ARTICLES || {});

  function toBnNum(n) {
    return String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
  }

  function announce(msg) {
    if (liveAnnouncer) liveAnnouncer.textContent = msg;
  }

  function applyFontSize() {
    document.documentElement.style.setProperty('--reader-font-size', FONT_SIZES[fontIdx] + 'px');
    if (fontIndicator) {
      fontIndicator.textContent = FONT_LABELS[fontIdx];
    }
    try {
      localStorage.setItem('robirekha_font_idx', String(fontIdx));
    } catch (_) {}
  }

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
      if (isActive && typeof t.scrollIntoView === 'function') {
        t.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    });

    if (prevBtn) prevBtn.disabled = currentPage === 1;
    if (nextBtn) nextBtn.disabled = currentPage === TOTAL_PAGES;
    if (mobileCounter) mobileCounter.textContent = `${toBnNum(currentPage)}/${toBnNum(TOTAL_PAGES)}`;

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

  function openArticleModal(articleId, options) {
    const opts = options || {};
    const data = window.ROBIREKHA_ARTICLES && window.ROBIREKHA_ARTICLES[articleId];
    if (!data) return;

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
      modalImg.src = data.image;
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

    // Update Prev/Next Story buttons inside modal
    const idx = articleIds.indexOf(articleId);
    if (modalPrevStoryBtn) modalPrevStoryBtn.disabled = idx <= 0;
    if (modalNextStoryBtn) modalNextStoryBtn.disabled = idx === -1 || idx >= articleIds.length - 1;

    const wasOpen = modalBackdrop.classList.contains('open');
    modalBackdrop.classList.add('open');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const scrollArea = modalBackdrop.querySelector('.reader-modal-body');
    if (scrollArea) scrollArea.scrollTop = 0;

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

    modalBackdrop.classList.remove('open');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    currentArticleId = null;

    if (!opts.skipHash) {
      updateHash(`#page-${currentPage}`, true);
    }

    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      lastTriggerEl.focus({ preventScroll: true });
      lastTriggerEl = null;
    }
  }

  function syncFromHash() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#article/')) {
      const id = hash.slice('#article/'.length);
      const data = window.ROBIREKHA_ARTICLES && window.ROBIREKHA_ARTICLES[id];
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

  // Enhance all clickable articles & promo cards with keyboard accessibility
  document.querySelectorAll('[data-article], .skybox-card').forEach((el) => {
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
  });

  // Tab & Prev/Next buttons
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => goToPage(tab.dataset.targetPage));
  });

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (currentPage > 1) goToPage(currentPage - 1);
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (currentPage < TOTAL_PAGES) goToPage(currentPage + 1);
    });
  }

  // Delegated click handler
  document.addEventListener('click', (e) => {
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

  // Keyboard activation for clickable cards (Enter / Space)
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target) {
      if (e.target.matches('.skybox-card, [data-article]') && !e.target.matches('button, a')) {
        e.preventDefault();
        e.target.click();
        return;
      }
    }

    const modalOpen = modalBackdrop.classList.contains('open');

    if (e.key === 'Escape' && modalOpen) {
      closeArticleModal();
      return;
    }

    if (modalOpen) {
      if (e.key === '+' || e.key === '=') {
        if (fontIdx < FONT_SIZES.length - 1) { fontIdx++; applyFontSize(); }
      } else if (e.key === '-') {
        if (fontIdx > 0) { fontIdx--; applyFontSize(); }
      }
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

  // Modal controls
  if (modalCloseBtn) modalCloseBtn.addEventListener('click', () => closeArticleModal());
  if (modalBackdrop) {
    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) closeArticleModal();
    });
  }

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

  if (fontDecBtn) {
    fontDecBtn.addEventListener('click', () => {
      if (fontIdx > 0) { fontIdx -= 1; applyFontSize(); }
    });
  }
  if (fontResetBtn) {
    fontResetBtn.addEventListener('click', () => {
      fontIdx = 2; applyFontSize();
    });
  }
  if (fontIncBtn) {
    fontIncBtn.addEventListener('click', () => {
      if (fontIdx < FONT_SIZES.length - 1) { fontIdx += 1; applyFontSize(); }
    });
  }

  // Calibrated Mobile Touch Swipe Page Turning (with vertical scroll protection)
  if (stage) {
    let startX = 0;
    let startY = 0;
    let tracking = false;

    stage.addEventListener('touchstart', (e) => {
      if (modalBackdrop.classList.contains('open') || e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });

    stage.addEventListener('touchend', (e) => {
      if (!tracking || !e.changedTouches.length) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        if (dx < 0 && currentPage < TOTAL_PAGES) {
          goToPage(currentPage + 1);
        } else if (dx > 0 && currentPage > 1) {
          goToPage(currentPage - 1);
        }
      }
    }, { passive: true });
  }

  window.addEventListener('hashchange', syncFromHash);
  window.addEventListener('popstate', syncFromHash);

  // Initialize cleanly from URL hash or Page 1
  applyFontSize();
  if (window.location.hash) {
    syncFromHash();
  } else {
    goToPage(1, { replaceHash: true, instant: true, skipScroll: true });
  }
})();
