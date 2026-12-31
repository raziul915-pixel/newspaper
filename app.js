/* =========================================================
   প্রভাতী আলো — Interactive E-Paper Navigation & Reader Modal
   ========================================================= */

(function () {
  const TOTAL_PAGES = 4;
  let currentPage = 1;

  const FONT_SIZES = [15, 17, 19, 21, 24];
  const FONT_LABELS = ['ছোট', 'মাঝারি', 'স্বাভাবিক', 'বড়', 'অতি বড়'];
  let fontIdx = 2; // default 19px

  // Restore saved reader font preference
  try {
    const saved = localStorage.getItem('probhati_font_idx');
    if (saved !== null && FONT_SIZES[Number(saved)]) {
      fontIdx = Number(saved);
    }
  } catch (_) {}

  const pages = Array.from(document.querySelectorAll('.newspaper-page'));
  const tabs = Array.from(document.querySelectorAll('.page-tab'));
  const prevBtn = document.getElementById('btn-prev-page');
  const nextBtn = document.getElementById('btn-next-page');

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

  function applyFontSize() {
    document.documentElement.style.setProperty('--reader-font-size', FONT_SIZES[fontIdx] + 'px');
    if (fontIndicator) {
      fontIndicator.textContent = FONT_LABELS[fontIdx];
    }
    try {
      localStorage.setItem('probhati_font_idx', String(fontIdx));
    } catch (_) {}
  }

  function goToPage(pageNum, highlightSelector) {
    const target = Math.max(1, Math.min(TOTAL_PAGES, Number(pageNum)));
    const direction = target >= currentPage ? 'anim-next' : 'anim-prev';
    const changed = target !== currentPage;
    currentPage = target;

    pages.forEach((p) => {
      p.classList.remove('active', 'anim-next', 'anim-prev');
      if (Number(p.dataset.page) === currentPage) {
        p.classList.add('active');
        if (changed) {
          // force reflow for crisp flip animation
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

    if (highlightSelector) {
      setTimeout(() => {
        const el = document.querySelector(highlightSelector);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.remove('jump-highlighted');
          void el.offsetWidth;
          el.classList.add('jump-highlighted');
        }
      }, 120);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function openArticleModal(articleId) {
    const data = window.PROBHATI_ARTICLES && window.PROBHATI_ARTICLES[articleId];
    if (!data) return;

    modalSection.textContent = data.section || 'সংবাদ';
    modalReadTime.textContent = data.readTime ? `পাঠের সময়: ${data.readTime}` : '';
    modalHeadline.textContent = data.headline;
    modalDeck.textContent = data.deck || '';
    modalDeck.style.display = data.deck ? 'block' : 'none';
    modalByline.textContent = data.byline || 'প্রভাতী আলো ডেস্ক';
    modalDate.textContent = data.date || 'শুক্রবার, ১ জানুয়ারি ২০২৭';

    if (data.image) {
      modalImg.src = data.image;
      modalImg.alt = data.headline;
      modalCaption.textContent = data.caption || '';
      modalFigure.style.display = 'block';
    } else {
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

    modalBackdrop.classList.add('open');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    const scrollArea = modalBackdrop.querySelector('.reader-modal-body');
    if (scrollArea) scrollArea.scrollTop = 0;
  }

  function closeArticleModal() {
    modalBackdrop.classList.remove('open');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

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

  // Footer flip buttons & cross-page jump buttons
  document.addEventListener('click', (e) => {
    const jumpBtn = e.target.closest('[data-jump-page]');
    if (jumpBtn) {
      e.stopPropagation();
      const targetPage = jumpBtn.dataset.jumpPage;
      const highlightSel = jumpBtn.dataset.highlight || null;
      goToPage(targetPage, highlightSel);
      return;
    }

    const skyboxCard = e.target.closest('.skybox-card');
    if (skyboxCard) {
      if (skyboxCard.dataset.openArticle) {
        openArticleModal(skyboxCard.dataset.openArticle);
      } else if (skyboxCard.dataset.goPage) {
        goToPage(skyboxCard.dataset.goPage);
      }
      return;
    }

    const articleEl = e.target.closest('[data-article]');
    if (articleEl) {
      openArticleModal(articleEl.dataset.article);
    }
  });

  // Modal controls
  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeArticleModal);
  if (modalBackdrop) {
    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) closeArticleModal();
    });
  }

  if (fontDecBtn) {
    fontDecBtn.addEventListener('click', () => {
      if (fontIdx > 0) {
        fontIdx -= 1;
        applyFontSize();
      }
    });
  }
  if (fontResetBtn) {
    fontResetBtn.addEventListener('click', () => {
      fontIdx = 2;
      applyFontSize();
    });
  }
  if (fontIncBtn) {
    fontIncBtn.addEventListener('click', () => {
      if (fontIdx < FONT_SIZES.length - 1) {
        fontIdx += 1;
        applyFontSize();
      }
    });
  }

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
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

  // Initialize state
  applyFontSize();
  goToPage(1);
})();
