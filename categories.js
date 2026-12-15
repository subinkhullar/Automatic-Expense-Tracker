/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: categories.js
 * Purpose: Category Management (Add, Rename, Edit, Delete, Merge),
 *          Auto-Categorization Engine (Rule-Based, Merchant-Based, Keyword
 *          Recognition, and User-Correction Auto-Learning), and Tags Module.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  function notifyChange(reason = 'categories') {
    global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason } }));
  }

  function normalizeTag(raw) {
    const clean = String(raw || '').trim().replace(/\s+/g, '');
    if (!clean) return '';
    return clean.startsWith('#') ? clean.toLowerCase() : `#${clean.toLowerCase()}`;
  }

  /* --------------------------------------------------------------------------
     AUTO-CATEGORIZATION & AUTO-LEARNING ENGINE
     ----------------------------------------------------------------------- */

  /**
   * Predicts the best categoryId using learned user rules first, then default
   * merchant/keyword rules, then transaction type heuristics.
   */
  async function predictCategory(merchant = '', description = '', txType = 'expense') {
    const rules = await DB().getAll('rules');
    const haystack = `${merchant} ${description}`.toLowerCase().trim();

    if (!haystack) {
      return {
        categoryId: txType === 'income' ? 'cat_salary' : 'cat_misc',
        matchedRule: null,
        confidence: 'fallback'
      };
    }

    // Prioritize learned rules and longer, more specific keyword matches
    const sortedRules = [...rules].sort((a, b) => {
      const aScore = (a.source === 'learned' ? 1000 : a.source === 'user' ? 500 : 0) + (a.keyword?.length || 0);
      const bScore = (b.source === 'learned' ? 1000 : b.source === 'user' ? 500 : 0) + (b.keyword?.length || 0);
      return bScore - aScore;
    });

    for (const rule of sortedRules) {
      const kw = String(rule.keyword || '').toLowerCase().trim();
      if (kw && haystack.includes(kw)) {
        return {
          categoryId: rule.categoryId,
          matchedRule: rule,
          confidence: rule.source === 'learned' ? 'learned' : 'rule'
        };
      }
    }

    // Heuristic keyword fallback
    if (txType === 'income') {
      if (haystack.includes('refund') || haystack.includes('cashback')) {
        return { categoryId: 'cat_misc', matchedRule: null, confidence: 'heuristic' };
      }
      return { categoryId: 'cat_salary', matchedRule: null, confidence: 'heuristic' };
    }

    return { categoryId: 'cat_misc', matchedRule: null, confidence: 'fallback' };
  }

  /**
   * Auto-learns from user category corrections so future entries and SMS scans
   * for that merchant automatically map to the user's preferred category.
   */
  async function learnFromCorrection(merchant, categoryId) {
    const cleanMerchant = String(merchant || '').trim().toLowerCase();
    if (!cleanMerchant || cleanMerchant.length < 2 || !categoryId) return null;

    const rules = await DB().getAll('rules');
    const existing = rules.find((r) => r.keyword.toLowerCase() === cleanMerchant);

    if (existing) {
      if (existing.categoryId !== categoryId) {
        existing.categoryId = categoryId;
        existing.source = 'learned';
        existing.hitCount = (existing.hitCount || 0) + 1;
        await DB().put('rules', existing);
        return existing;
      }
      return existing;
    }

    const newRule = {
      id: DB().generateId('rule'),
      keyword: cleanMerchant,
      categoryId,
      source: 'learned',
      hitCount: 1
    };
    await DB().put('rules', newRule);
    return newRule;
  }

  /**
   * Re-runs auto-categorization across transactions tagged as Miscellaneous or
   * matching stronger learned rules.
   */
  async function rebuildCategories() {
    const txs = await DB().getAll('transactions');
    let updatedCount = 0;

    for (const tx of txs) {
      const prediction = await predictCategory(tx.merchant, tx.description, tx.type);
      if (prediction.matchedRule && prediction.categoryId && tx.categoryId === 'cat_misc' && prediction.categoryId !== 'cat_misc') {
        tx.categoryId = prediction.categoryId;
        tx.updatedAt = new Date().toISOString();
        await DB().put('transactions', tx);
        updatedCount += 1;
      }
    }

    if (updatedCount > 0) {
      notifyChange('rebuild-categories');
    }
    return updatedCount;
  }

  /* --------------------------------------------------------------------------
     CATEGORY CRUD & MERGE OPERATIONS
     ----------------------------------------------------------------------- */

  async function saveCategory(payload) {
    const id = payload.id || DB().generateId('cat');
    const existing = await DB().get('categories', id);
    const record = {
      id,
      name: String(payload.name || '').trim() || 'Untitled',
      icon: String(payload.icon || '🏷️').trim() || '🏷️',
      color: payload.color || '#2563eb',
      type: payload.type || 'expense',
      monthlyBudget: Number(payload.monthlyBudget) || 0,
      isDefault: existing ? Boolean(existing.isDefault) : false
    };
    await DB().put('categories', record);

    // Sync default monthly budget if a category budget already exists or is requested
    if (record.monthlyBudget > 0) {
      const budgets = await DB().getAll('budgets');
      const linked = budgets.find((b) => b.scope === 'category' && b.categoryId === record.id);
      if (linked) {
        linked.amount = record.monthlyBudget;
        await DB().put('budgets', linked);
      }
    }

    notifyChange('categories');
    return record;
  }

  async function deleteCategory(categoryId) {
    if (categoryId === 'cat_misc') {
      DB().showToast('Miscellaneous fallback category cannot be deleted.', 'warning');
      return false;
    }

    const txs = await DB().getAll('transactions');
    for (const tx of txs) {
      if (tx.categoryId === categoryId) {
        tx.categoryId = 'cat_misc';
        await DB().put('transactions', tx);
      }
    }

    const budgets = await DB().getAll('budgets');
    for (const b of budgets) {
      if (b.categoryId === categoryId) {
        await DB().remove('budgets', b.id);
      }
    }

    const rules = await DB().getAll('rules');
    for (const r of rules) {
      if (r.categoryId === categoryId) {
        r.categoryId = 'cat_misc';
        await DB().put('rules', r);
      }
    }

    await DB().remove('categories', categoryId);
    notifyChange('categories');
    return true;
  }

  async function mergeCategories(sourceId, targetId) {
    if (!sourceId || !targetId || sourceId === targetId) {
      throw new Error('Please choose two distinct categories to merge.');
    }

    const txs = await DB().getAll('transactions');
    for (const tx of txs) {
      if (tx.categoryId === sourceId) {
        tx.categoryId = targetId;
        await DB().put('transactions', tx);
      }
    }

    const subs = await DB().getAll('subscriptions');
    for (const sub of subs) {
      if (sub.categoryId === sourceId) {
        sub.categoryId = targetId;
        await DB().put('subscriptions', sub);
      }
    }

    const rules = await DB().getAll('rules');
    for (const r of rules) {
      if (r.categoryId === sourceId) {
        r.categoryId = targetId;
        await DB().put('rules', r);
      }
    }

    const budgets = await DB().getAll('budgets');
    for (const b of budgets) {
      if (b.categoryId === sourceId) {
        await DB().remove('budgets', b.id);
      }
    }

    await DB().remove('categories', sourceId);
    notifyChange('categories');
    return true;
  }

  /* --------------------------------------------------------------------------
     TAGS CRUD
     ----------------------------------------------------------------------- */

  async function ensureTagExists(rawTag) {
    const clean = normalizeTag(rawTag);
    if (!clean) return null;
    const existing = await DB().get('tags', clean);
    if (!existing) {
      await DB().put('tags', { name: clean, createdAt: new Date().toISOString() });
    }
    return clean;
  }

  async function syncTagsFromArray(tagList) {
    if (!Array.isArray(tagList)) return [];
    const normalized = [];
    for (const raw of tagList) {
      const clean = await ensureTagExists(raw);
      if (clean && !normalized.includes(clean)) normalized.push(clean);
    }
    return normalized;
  }

  async function deleteTag(tagName) {
    const clean = normalizeTag(tagName);
    const txs = await DB().getAll('transactions');
    for (const tx of txs) {
      if (Array.isArray(tx.tags) && tx.tags.includes(clean)) {
        tx.tags = tx.tags.filter((t) => t !== clean);
        await DB().put('transactions', tx);
      }
    }
    await DB().remove('tags', clean);
    notifyChange('tags');
  }

  /* --------------------------------------------------------------------------
     UI RENDERING & MODAL BINDINGS
     ----------------------------------------------------------------------- */

  async function populateCategoryDropdowns() {
    const categories = await DB().getAll('categories');
    categories.sort((a, b) => a.name.localeCompare(b.name));

    const selectIds = [
      'tx-category',
      'tx-filter-category',
      'budget-category',
      'report-filter-category',
      'rule-category',
      'merge-cat-source',
      'merge-cat-target'
    ];

    selectIds.forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = sel.value;
      const includeAll = id.includes('filter');
      sel.innerHTML = includeAll ? '<option value="all">All Categories</option>' : '';
      categories.forEach((cat) => {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = `${cat.icon} ${cat.name}`;
        sel.appendChild(opt);
      });
      if (prev && Array.from(sel.options).some((o) => o.value === prev)) {
        sel.value = prev;
      }
    });

    // Tag filter dropdowns
    const tags = await DB().getAll('tags');
    tags.sort((a, b) => a.name.localeCompare(b.name));
    ['tx-filter-tag', 'analytics-tag-filter'].forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML = '<option value="all">All Tags</option>';
      tags.forEach((t) => {
        const opt = document.createElement('option');
        opt.value = t.name;
        opt.textContent = t.name;
        sel.appendChild(opt);
      });
      if (prev && Array.from(sel.options).some((o) => o.value === prev)) {
        sel.value = prev;
      }
    });
  }

  async function renderCategoriesView() {
    const [categories, txs, tags, settings] = await Promise.all([
      DB().getAll('categories'),
      DB().getAll('transactions'),
      DB().getAll('tags'),
      DB().getAllSettingsMap()
    ]);

    const currency = settings.currency || 'INR';
    const monthKey = DB().getCurrentMonthKey();

    // Compute counts and monthly spend per category
    const stats = {};
    categories.forEach((c) => {
      stats[c.id] = { count: 0, monthSpend: 0 };
    });
    txs.forEach((tx) => {
      if (!stats[tx.categoryId]) stats[tx.categoryId] = { count: 0, monthSpend: 0 };
      stats[tx.categoryId].count += 1;
      if (tx.type === 'expense' && String(tx.date || '').startsWith(monthKey)) {
        stats[tx.categoryId].monthSpend += Number(tx.amount) || 0;
      }
    });

    const grid = document.getElementById('categories-grid');
    if (grid) {
      categories.sort((a, b) => a.name.localeCompare(b.name));
      grid.innerHTML = categories.map((cat) => {
        const s = stats[cat.id] || { count: 0, monthSpend: 0 };
        const budgetText = cat.monthlyBudget > 0
          ? `Budget: ${DB().formatCurrency(cat.monthlyBudget, currency)}`
          : 'No fixed budget';
        return `
          <article class="card glass-card">
            <div class="card-header">
              <div class="list-row-left">
                <span class="kpi-icon" style="background:${DB().escapeHtml(cat.color)}22;color:${DB().escapeHtml(cat.color)};">${DB().escapeHtml(cat.icon)}</span>
                <div>
                  <h3>${DB().escapeHtml(cat.name)}</h3>
                  <span class="text-xs text-muted">${DB().escapeHtml(cat.type.toUpperCase())} • ${s.count} txns</span>
                </div>
              </div>
              <span class="badge badge-neutral" style="border-color:${DB().escapeHtml(cat.color)}">${DB().formatCurrency(s.monthSpend, currency)}</span>
            </div>
            <p class="text-xs text-muted">${budgetText}</p>
            <div class="toolbar-actions mt-sm">
              <button type="button" class="btn btn-outline btn-sm" data-edit-cat="${DB().escapeHtml(cat.id)}">Edit</button>
              ${cat.id !== 'cat_misc' ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-delete-cat="${DB().escapeHtml(cat.id)}">Delete</button>` : ''}
            </div>
          </article>
        `;
      }).join('');

      grid.querySelectorAll('[data-edit-cat]').forEach((btn) => {
        btn.addEventListener('click', () => openCategoryModal(btn.getAttribute('data-edit-cat')));
      });

      grid.querySelectorAll('[data-delete-cat]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-delete-cat');
          if (confirm('Delete this category? Existing transactions will safely move to Miscellaneous.')) {
            await deleteCategory(id);
            DB().showToast('Category deleted.', 'info');
          }
        });
      });
    }

    // Render Tags Manager
    const tagsContainer = document.getElementById('tags-manager-container');
    if (tagsContainer) {
      const tagUsage = {};
      txs.forEach((tx) => {
        (tx.tags || []).forEach((t) => {
          tagUsage[t] = (tagUsage[t] || 0) + 1;
        });
      });

      tags.sort((a, b) => a.name.localeCompare(b.name));
      tagsContainer.innerHTML = tags.length
        ? tags.map((t) => `
            <span class="tag-chip">
              <button type="button" class="btn-link" data-filter-by-tag="${DB().escapeHtml(t.name)}">${DB().escapeHtml(t.name)} (${tagUsage[t.name] || 0})</button>
              <button type="button" class="btn-link text-danger" data-delete-tag="${DB().escapeHtml(t.name)}" aria-label="Delete tag ${DB().escapeHtml(t.name)}">✕</button>
            </span>
          `).join('')
        : '<p class="text-muted text-sm">No tags yet. Add tags like #family or #vacation above.</p>';

      tagsContainer.querySelectorAll('[data-filter-by-tag]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tag = btn.getAttribute('data-filter-by-tag');
          const filterSel = document.getElementById('tx-filter-tag');
          if (filterSel) filterSel.value = tag;
          if (global.ExpenseApp) global.ExpenseApp.navigateTo('transactions');
        });
      });

      tagsContainer.querySelectorAll('[data-delete-tag]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const tag = btn.getAttribute('data-delete-tag');
          await deleteTag(tag);
          DB().showToast(`Tag ${tag} removed.`, 'info');
        });
      });
    }

    await populateCategoryDropdowns();
  }

  async function renderRulesTable() {
    const container = document.getElementById('categorization-rules-list');
    if (!container) return;

    const [rules, categories] = await Promise.all([
      DB().getAll('rules'),
      DB().getAll('categories')
    ]);
    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));

    rules.sort((a, b) => (a.source === 'learned' ? -1 : 1) || a.keyword.localeCompare(b.keyword));

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Keyword / Merchant</th>
            <th>Assigned Category</th>
            <th>Source</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${rules.map((r) => {
            const c = catMap[r.categoryId] || { icon: '📦', name: 'Miscellaneous' };
            return `
              <tr>
                <td><strong>${DB().escapeHtml(r.keyword)}</strong></td>
                <td>${DB().escapeHtml(c.icon)} ${DB().escapeHtml(c.name)}</td>
                <td><span class="badge ${r.source === 'learned' ? 'badge-primary-soft' : 'badge-neutral'}">${DB().escapeHtml(r.source)}</span></td>
                <td><button type="button" class="btn btn-ghost btn-sm text-danger" data-delete-rule="${DB().escapeHtml(r.id)}">Remove</button></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;

    container.querySelectorAll('[data-delete-rule]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await DB().remove('rules', btn.getAttribute('data-delete-rule'));
        DB().showToast('Categorization rule removed.', 'info');
        renderRulesTable();
      });
    });
  }

  async function openCategoryModal(categoryId = null) {
    const modal = document.getElementById('modal-category');
    if (!modal) return;

    const title = document.getElementById('modal-cat-title');
    const idEl = document.getElementById('cat-id');
    const nameEl = document.getElementById('cat-name');
    const iconEl = document.getElementById('cat-icon');
    const colorEl = document.getElementById('cat-color');
    const typeEl = document.getElementById('cat-type');
    const budgetEl = document.getElementById('cat-budget');

    if (categoryId) {
      const cat = await DB().get('categories', categoryId);
      if (!cat) return;
      title.textContent = 'Edit Category';
      idEl.value = cat.id;
      nameEl.value = cat.name;
      iconEl.value = cat.icon;
      colorEl.value = cat.color || '#2563eb';
      typeEl.value = cat.type || 'expense';
      budgetEl.value = cat.monthlyBudget || 0;
    } else {
      title.textContent = 'Add Category';
      idEl.value = '';
      nameEl.value = '';
      iconEl.value = '🏷️';
      colorEl.value = '#2563eb';
      typeEl.value = 'expense';
      budgetEl.value = 0;
    }

    modal.classList.remove('hidden');
  }

  function init() {
    const addBtn = document.getElementById('btn-category-add');
    if (addBtn) addBtn.addEventListener('click', () => openCategoryModal(null));

    const mergeBtn = document.getElementById('btn-category-merge');
    if (mergeBtn) {
      mergeBtn.addEventListener('click', async () => {
        await populateCategoryDropdowns();
        document.getElementById('modal-merge-categories')?.classList.remove('hidden');
      });
    }

    const catForm = document.getElementById('form-category');
    if (catForm) {
      catForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        await saveCategory({
          id: document.getElementById('cat-id').value || null,
          name: document.getElementById('cat-name').value,
          icon: document.getElementById('cat-icon').value,
          color: document.getElementById('cat-color').value,
          type: document.getElementById('cat-type').value,
          monthlyBudget: document.getElementById('cat-budget').value
        });
        document.getElementById('modal-category')?.classList.add('hidden');
        DB().showToast('Category saved.', 'success');
      });
    }

    const mergeForm = document.getElementById('form-merge-categories');
    if (mergeForm) {
      mergeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const src = document.getElementById('merge-cat-source').value;
        const tgt = document.getElementById('merge-cat-target').value;
        try {
          await mergeCategories(src, tgt);
          document.getElementById('modal-merge-categories')?.classList.add('hidden');
          DB().showToast('Categories merged successfully.', 'success');
        } catch (err) {
          DB().showToast(err.message, 'warning');
        }
      });
    }

    const tagAddBtn = document.getElementById('btn-tag-add');
    if (tagAddBtn) {
      tagAddBtn.addEventListener('click', async () => {
        const input = document.getElementById('new-tag-input');
        const created = await ensureTagExists(input?.value);
        if (created) {
          if (input) input.value = '';
          DB().showToast(`Tag ${created} added.`, 'success');
          notifyChange('tags');
        }
      });
    }

    const ruleAddBtn = document.getElementById('btn-rule-add');
    if (ruleAddBtn) {
      ruleAddBtn.addEventListener('click', async () => {
        await populateCategoryDropdowns();
        document.getElementById('rule-keyword').value = '';
        document.getElementById('modal-rule')?.classList.remove('hidden');
      });
    }

    const ruleForm = document.getElementById('form-rule');
    if (ruleForm) {
      ruleForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const kw = document.getElementById('rule-keyword').value.trim().toLowerCase();
        const catId = document.getElementById('rule-category').value;
        if (!kw || !catId) return;
        await DB().put('rules', {
          id: DB().generateId('rule'),
          keyword: kw,
          categoryId: catId,
          source: 'user',
          hitCount: 0
        });
        document.getElementById('modal-rule')?.classList.add('hidden');
        DB().showToast('Auto-categorization rule added.', 'success');
        renderRulesTable();
      });
    }
  }

  global.ExpenseCategories = {
    init,
    renderCategoriesView,
    renderRulesTable,
    populateCategoryDropdowns,
    predictCategory,
    learnFromCorrection,
    rebuildCategories,
    saveCategory,
    deleteCategory,
    mergeCategories,
    ensureTagExists,
    syncTagsFromArray,
    normalizeTag
  };
})(window);
