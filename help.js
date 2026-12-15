/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: help.js
 * Purpose: Help Center Controller for help.html. Provides instant offline
 *          documentation search, automatic accordion expansion on matches,
 *          Expand All / Collapse All controls, and TOC anchor auto-expand.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  function wireHelpCenter() {
    const searchInput = document.getElementById('help-search-input');
    const clearBtn = document.getElementById('btn-help-clear-search');
    const expandAllBtn = document.getElementById('btn-help-expand-all');
    const collapseAllBtn = document.getElementById('btn-help-collapse-all');
    const countEl = document.getElementById('help-search-count');
    const noResultsEl = document.getElementById('help-no-results');
    const sections = Array.from(document.querySelectorAll('.help-section'));
    const accordions = Array.from(document.querySelectorAll('.help-accordion'));

    const applySearchFilter = () => {
      const query = String(searchInput?.value || '').trim().toLowerCase();
      const terms = query.split(/\s+/).filter(Boolean);
      let visibleCount = 0;

      sections.forEach((sec) => {
        const keywords = (sec.getAttribute('data-help-topic') || '').toLowerCase();
        const bodyText = (sec.textContent || '').toLowerCase();
        const haystack = `${keywords} ${bodyText}`;
        const matches = terms.length === 0 || terms.every((t) => haystack.includes(t));

        sec.classList.toggle('hidden', !matches);
        if (matches) {
          visibleCount += 1;
          if (terms.length > 0) {
            const det = sec.querySelector('.help-accordion');
            if (det) det.open = true;
          }
        }
      });

      if (clearBtn) clearBtn.classList.toggle('hidden', terms.length === 0);
      if (noResultsEl) noResultsEl.classList.toggle('hidden', visibleCount > 0);
      if (countEl) {
        countEl.textContent = terms.length === 0
          ? `Showing all ${sections.length} documentation sections`
          : `Found ${visibleCount} matching documentation section(s) for "${query}"`;
      }
    };

    searchInput?.addEventListener('input', applySearchFilter);

    clearBtn?.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      applySearchFilter();
      searchInput?.focus();
    });

    expandAllBtn?.addEventListener('click', () => {
      accordions.forEach((d) => { d.open = true; });
    });

    collapseAllBtn?.addEventListener('click', () => {
      accordions.forEach((d) => { d.open = false; });
    });

    // Ensure clicking any TOC topic link reveals & opens its collapsible section
    document.querySelectorAll('#help-toc-nav .toc-link').forEach((link) => {
      link.addEventListener('click', () => {
        const targetId = link.getAttribute('href')?.replace('#', '');
        if (!targetId) return;
        const targetSec = document.getElementById(targetId);
        if (targetSec) {
          targetSec.classList.remove('hidden');
          const det = targetSec.querySelector('.help-accordion');
          if (det) det.open = true;
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await DB().initSharedShell();
      wireHelpCenter();
    } catch (err) {
      console.error('Help Center initialization error:', err);
      DB().showToast(`Help Center error: ${err.message}`, 'danger');
    }
  });
})(window);
