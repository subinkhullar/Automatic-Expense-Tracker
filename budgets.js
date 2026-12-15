/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: budgets.js
 * Purpose: Budget Management Engine supporting Monthly Overall Budgets,
 *          Category Budgets, Custom Date-Range Budgets, Real-Time Utilization
 *          Percentages, Overspending Detection, and Green/Amber/Red Alerts.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  function notifyChange(reason = 'budgets') {
    global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason } }));
  }

  /**
   * Computes spent, remaining, utilization percentage, and Green/Amber/Red
   * status for all configured budgets for a given YYYY-MM month key.
   */
  async function evaluateBudgets(monthKey = null) {
    const activeMonth = monthKey || DB().getCurrentMonthKey();
    const [budgets, txs, categories] = await Promise.all([
      DB().getAll('budgets'),
      DB().getAll('transactions'),
      DB().getAll('categories')
    ]);

    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    const expenses = txs.filter((t) => t.type === 'expense');

    const evaluated = budgets.map((b) => {
      let matchingExpenses = [];
      let label = 'Monthly Overall Budget';
      let icon = '🎯';
      let color = '#2563eb';

      if (b.scope === 'monthly-overall') {
        matchingExpenses = expenses.filter((t) => String(t.date || '').startsWith(activeMonth));
      } else if (b.scope === 'category') {
        const cat = catMap[b.categoryId];
        label = cat ? `${cat.name} Budget` : 'Category Budget';
        icon = cat ? cat.icon : '🏷️';
        color = cat ? cat.color : '#2563eb';
        matchingExpenses = expenses.filter(
          (t) => t.categoryId === b.categoryId && String(t.date || '').startsWith(activeMonth)
        );
      } else if (b.scope === 'custom') {
        const cat = b.categoryId ? catMap[b.categoryId] : null;
        label = cat ? `${cat.name} (Custom)` : 'Custom Period Budget';
        icon = cat ? cat.icon : '📅';
        matchingExpenses = expenses.filter((t) => {
          if (b.categoryId && t.categoryId !== b.categoryId) return false;
          if (b.startDate && t.date < b.startDate) return false;
          if (b.endDate && t.date > b.endDate) return false;
          return true;
        });
      }

      const spent = matchingExpenses.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      const limit = Math.max(1, Number(b.amount) || 1);
      const pct = (spent / limit) * 100;
      const alertThreshold = Number(b.alertPct) || 80;

      let status = 'green';
      let statusLabel = 'On Track';
      if (pct > 100) {
        status = 'red';
        statusLabel = 'Overspent';
      } else if (pct >= alertThreshold) {
        status = 'amber';
        statusLabel = 'Near Limit';
      }

      return {
        ...b,
        label,
        icon,
        color,
        spent,
        limit,
        remaining: limit - spent,
        pct,
        status,
        statusLabel
      };
    });

    const alerts = evaluated.filter((e) => e.status === 'red' || e.status === 'amber');
    return {
      monthKey: activeMonth,
      items: evaluated,
      alerts
    };
  }

  async function saveBudget(payload) {
    const id = payload.id || DB().generateId('bdg');
    const record = {
      id,
      scope: payload.scope || 'category',
      categoryId: payload.scope === 'monthly-overall' ? '' : (payload.categoryId || ''),
      amount: Math.max(1, Number(payload.amount) || 0),
      alertPct: Math.min(100, Math.max(10, Number(payload.alertPct) || 80)),
      startDate: payload.scope === 'custom' ? (payload.startDate || '') : '',
      endDate: payload.scope === 'custom' ? (payload.endDate || '') : '',
      createdAt: new Date().toISOString()
    };

    await DB().put('budgets', record);
    notifyChange('budgets');
    return record;
  }

  async function deleteBudget(id) {
    await DB().remove('budgets', id);
    notifyChange('budgets');
  }

  async function renderBudgetsView() {
    const picker = document.getElementById('budget-month-picker');
    if (picker && !picker.value) {
      picker.value = DB().getCurrentMonthKey();
    }
    const monthKey = picker?.value || DB().getCurrentMonthKey();

    const [{ items, alerts }, currency] = await Promise.all([
      evaluateBudgets(monthKey),
      DB().getSetting('currency', 'INR')
    ]);

    // Render Alerts Banner
    const alertsEl = document.getElementById('budgets-alerts-banner');
    if (alertsEl) {
      alertsEl.innerHTML = alerts.map((a) => {
        const cls = a.status === 'red' ? 'alert-danger' : 'alert-warning';
        const msg = a.status === 'red'
          ? `Overspending Detected: ${a.label} is at ${a.pct.toFixed(0)}% (${DB().formatCurrency(Math.abs(a.remaining), currency)} over limit).`
          : `Budget Alert: ${a.label} has reached ${a.pct.toFixed(0)}% of your limit.`;
        return `<div class="alert ${cls}">${DB().escapeHtml(msg)}</div>`;
      }).join('');
    }

    // Separate Overall Monthly Budget from Category/Custom Budgets
    const overall = items.find((i) => i.scope === 'monthly-overall');
    const others = items.filter((i) => i.scope !== 'monthly-overall');

    const overallEl = document.getElementById('overall-budget-container');
    if (overallEl) {
      if (overall) {
        const badgeCls = overall.status === 'red' ? 'badge-danger-soft' : overall.status === 'amber' ? 'badge-warning-soft' : 'badge-success-soft';
        overallEl.innerHTML = `
          <div class="card-header">
            <div>
              <h3>🎯 ${DB().escapeHtml(overall.label)} (${DB().escapeHtml(monthKey)})</h3>
              <p class="card-subtitle">
                Spent ${DB().formatCurrency(overall.spent, currency)} of ${DB().formatCurrency(overall.limit, currency)}
                • ${overall.remaining >= 0 ? `${DB().formatCurrency(overall.remaining, currency)} remaining` : `${DB().formatCurrency(Math.abs(overall.remaining), currency)} over`}
              </p>
            </div>
            <div class="toolbar-actions">
              <span class="badge ${badgeCls}">${overall.pct.toFixed(1)}% • ${overall.statusLabel}</span>
              <button type="button" class="btn btn-outline btn-sm" data-edit-budget="${DB().escapeHtml(overall.id)}">Edit</button>
              <button type="button" class="btn btn-ghost btn-sm text-danger" data-delete-budget="${DB().escapeHtml(overall.id)}">Delete</button>
            </div>
          </div>
          <div class="progress-track">
            <div class="progress-fill status-${overall.status}" style="width:${Math.min(100, overall.pct)}%;"></div>
          </div>
        `;
      } else {
        overallEl.innerHTML = `
          <div class="toolbar-row">
            <div>
              <h3>No Overall Monthly Budget Configured</h3>
              <p class="text-sm text-muted">Set an overall monthly spending cap to track your total monthly discipline.</p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-create-overall-quick">+ Set Monthly Budget</button>
          </div>
        `;
        overallEl.querySelector('#btn-create-overall-quick')?.addEventListener('click', () => openBudgetModal(null, 'monthly-overall'));
      }
      bindBudgetRowActions(overallEl);
    }

    const grid = document.getElementById('budgets-grid');
    if (grid) {
      if (!others.length) {
        grid.innerHTML = '<div class="card glass-card"><p class="text-muted text-sm">No category or custom budgets created yet. Click "+ Create Budget" to add one.</p></div>';
      } else {
        grid.innerHTML = others.map((b) => {
          const badgeCls = b.status === 'red' ? 'badge-danger-soft' : b.status === 'amber' ? 'badge-warning-soft' : 'badge-success-soft';
          return `
            <article class="card glass-card">
              <div class="card-header">
                <div class="list-row-left">
                  <span class="kpi-icon" style="background:${DB().escapeHtml(b.color)}22;">${DB().escapeHtml(b.icon)}</span>
                  <div>
                    <h3>${DB().escapeHtml(b.label)}</h3>
                    <span class="text-xs text-muted">${b.scope === 'custom' ? `${b.startDate || 'Start'} → ${b.endDate || 'End'}` : `Alert at ${b.alertPct}%`}</span>
                  </div>
                </div>
                <span class="badge ${badgeCls}">${b.pct.toFixed(0)}%</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill status-${b.status}" style="width:${Math.min(100, b.pct)}%;"></div>
              </div>
              <div class="toolbar-row mt-sm text-sm">
                <span>Spent: <strong>${DB().formatCurrency(b.spent, currency)}</strong></span>
                <span class="text-muted">Limit: ${DB().formatCurrency(b.limit, currency)}</span>
              </div>
              <div class="toolbar-actions mt-sm">
                <button type="button" class="btn btn-outline btn-sm" data-edit-budget="${DB().escapeHtml(b.id)}">Edit</button>
                <button type="button" class="btn btn-ghost btn-sm text-danger" data-delete-budget="${DB().escapeHtml(b.id)}">Delete</button>
              </div>
            </article>
          `;
        }).join('');
        bindBudgetRowActions(grid);
      }
    }
  }

  function bindBudgetRowActions(root) {
    root.querySelectorAll('[data-edit-budget]').forEach((btn) => {
      btn.addEventListener('click', () => openBudgetModal(btn.getAttribute('data-edit-budget')));
    });
    root.querySelectorAll('[data-delete-budget]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (confirm('Delete this budget?')) {
          await deleteBudget(btn.getAttribute('data-delete-budget'));
          DB().showToast('Budget deleted.', 'info');
        }
      });
    });
  }

  function toggleBudgetScopeFields() {
    const scope = document.getElementById('budget-scope')?.value || 'category';
    document.getElementById('budget-category-group')?.classList.toggle('hidden', scope === 'monthly-overall');
    document.getElementById('budget-custom-dates')?.classList.toggle('hidden', scope !== 'custom');
  }

  async function openBudgetModal(budgetId = null, defaultScope = 'category') {
    const modal = document.getElementById('modal-budget');
    if (!modal) return;
    await global.ExpenseCategories.populateCategoryDropdowns();

    const title = document.getElementById('modal-budget-title');
    if (budgetId) {
      const b = await DB().get('budgets', budgetId);
      if (!b) return;
      title.textContent = 'Edit Budget';
      document.getElementById('budget-id').value = b.id;
      document.getElementById('budget-scope').value = b.scope;
      document.getElementById('budget-category').value = b.categoryId || '';
      document.getElementById('budget-amount').value = b.amount;
      document.getElementById('budget-alert-pct').value = b.alertPct || 80;
      document.getElementById('budget-start-date').value = b.startDate || '';
      document.getElementById('budget-end-date').value = b.endDate || '';
    } else {
      title.textContent = 'Create Budget';
      document.getElementById('budget-id').value = '';
      document.getElementById('budget-scope').value = defaultScope;
      document.getElementById('budget-amount').value = '';
      document.getElementById('budget-alert-pct').value = 80;
      document.getElementById('budget-start-date').value = DB().toIsoDate(new Date());
      document.getElementById('budget-end-date').value = '';
    }
    toggleBudgetScopeFields();
    modal.classList.remove('hidden');
  }

  function init() {
    document.getElementById('btn-budget-add')?.addEventListener('click', () => openBudgetModal(null));
    document.getElementById('budget-month-picker')?.addEventListener('change', renderBudgetsView);
    document.getElementById('budget-scope')?.addEventListener('change', toggleBudgetScopeFields);

    document.getElementById('form-budget')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveBudget({
        id: document.getElementById('budget-id').value || null,
        scope: document.getElementById('budget-scope').value,
        categoryId: document.getElementById('budget-category').value,
        amount: document.getElementById('budget-amount').value,
        alertPct: document.getElementById('budget-alert-pct').value,
        startDate: document.getElementById('budget-start-date').value,
        endDate: document.getElementById('budget-end-date').value
      });
      document.getElementById('modal-budget')?.classList.add('hidden');
      DB().showToast('Budget saved.', 'success');
    });
  }

  global.ExpenseBudgets = {
    init,
    evaluateBudgets,
    renderBudgetsView,
    saveBudget,
    deleteBudget
  };
})(window);
