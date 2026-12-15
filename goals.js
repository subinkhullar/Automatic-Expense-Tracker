/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: goals.js
 * Purpose: Financial Goals Module (Emergency Fund, Vacation Fund, Home Purchase,
 *          Vehicle Purchase, etc.) with Target Progress Bars, Monthly
 *          Contribution Tracking, Quick Contributions, and Completion Forecast.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  function notifyChange(reason = 'goals') {
    global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason } }));
  }

  /**
   * Computes percentage completion, remaining amount, months needed,
   * and projected completion date based on monthly contribution.
   */
  function analyzeGoal(goal) {
    const target = Math.max(1, Number(goal.targetAmount) || 1);
    const current = Math.max(0, Number(goal.currentAmount) || 0);
    const monthly = Math.max(0, Number(goal.monthlyContribution) || 0);
    const remaining = Math.max(0, target - current);
    const pct = Math.min(100, (current / target) * 100);

    let forecastText = 'Goal Reached!';
    let monthsNeeded = 0;

    if (remaining > 0) {
      if (monthly > 0) {
        monthsNeeded = Math.ceil(remaining / monthly);
        const projDate = new Date();
        projDate.setMonth(projDate.getMonth() + monthsNeeded);
        forecastText = `${projDate.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })} (${monthsNeeded} mo)`;
      } else {
        forecastText = 'Set monthly contribution for forecast';
      }
    }

    return {
      ...goal,
      target,
      current,
      monthly,
      remaining,
      pct,
      monthsNeeded,
      forecastText,
      completed: remaining === 0
    };
  }

  async function saveGoal(payload) {
    const id = payload.id || DB().generateId('goal');
    const existing = await DB().get('goals', id);
    const record = {
      id,
      name: String(payload.name || '').trim() || 'Financial Goal',
      icon: String(payload.icon || '🎯').trim() || '🎯',
      targetAmount: Math.max(1, Number(payload.targetAmount) || 1),
      currentAmount: Math.max(0, Number(payload.currentAmount) || 0),
      monthlyContribution: Math.max(0, Number(payload.monthlyContribution) || 0),
      targetDate: payload.targetDate || '',
      createdAt: existing ? existing.createdAt : new Date().toISOString()
    };
    await DB().put('goals', record);
    notifyChange('goals');
    return record;
  }

  async function contributeToGoal(goalId, addAmount) {
    const goal = await DB().get('goals', goalId);
    if (!goal) return;
    const amt = Number(addAmount) || 0;
    if (amt <= 0) return;
    goal.currentAmount = Number(goal.currentAmount || 0) + amt;
    await DB().put('goals', goal);
    notifyChange('goals');
  }

  async function deleteGoal(goalId) {
    await DB().remove('goals', goalId);
    notifyChange('goals');
  }

  async function renderGoalsView() {
    const [goals, settings] = await Promise.all([
      DB().getAll('goals'),
      DB().getAllSettingsMap()
    ]);

    const currency = settings.currency || 'INR';
    const dateFmt = settings.dateFormat || 'DD/MM/YYYY';
    const grid = document.getElementById('goals-grid');
    if (!grid) return;

    if (!goals.length) {
      grid.innerHTML = `
        <div class="card glass-card">
          <p class="text-muted text-sm">No financial goals created yet. Start an Emergency Fund, Vacation Fund, or Home Purchase target.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = goals.map((raw) => {
      const g = analyzeGoal(raw);
      const fillStatus = g.completed ? 'status-green' : g.pct >= 50 ? 'status-green' : 'status-amber';
      return `
        <article class="card glass-card">
          <div class="card-header">
            <div class="list-row-left">
              <span class="kpi-icon kpi-purple">${DB().escapeHtml(g.icon)}</span>
              <div>
                <h3>${DB().escapeHtml(g.name)}</h3>
                <span class="text-xs text-muted">${g.targetDate ? `Target: ${DB().formatDateDisplay(g.targetDate, dateFmt)}` : 'Flexible Timeline'}</span>
              </div>
            </div>
            <span class="badge ${g.completed ? 'badge-success-soft' : 'badge-primary-soft'}">${g.pct.toFixed(1)}%</span>
          </div>

          <div class="progress-track">
            <div class="progress-fill ${fillStatus}" style="width:${g.pct}%;"></div>
          </div>

          <div class="list-stack mt-sm">
            <div class="list-row">
              <span class="text-xs text-muted">Saved / Target</span>
              <strong class="text-sm">${DB().formatCurrency(g.current, currency)} / ${DB().formatCurrency(g.target, currency)}</strong>
            </div>
            <div class="list-row">
              <span class="text-xs text-muted">Monthly Contribution</span>
              <span class="text-sm">${DB().formatCurrency(g.monthly, currency)}/mo</span>
            </div>
            <div class="list-row">
              <span class="text-xs text-muted">Completion Forecast</span>
              <strong class="text-xs text-primary">${DB().escapeHtml(g.forecastText)}</strong>
            </div>
          </div>

          <div class="toolbar-actions mt-sm">
            ${!g.completed ? `<button type="button" class="btn btn-primary btn-sm" data-contrib-goal="${DB().escapeHtml(g.id)}">+ Contribute</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-edit-goal="${DB().escapeHtml(g.id)}">Edit</button>
            <button type="button" class="btn btn-ghost btn-sm text-danger" data-del-goal="${DB().escapeHtml(g.id)}">Delete</button>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-contrib-goal]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-contrib-goal');
        const g = await DB().get('goals', id);
        const suggested = g?.monthlyContribution > 0 ? g.monthlyContribution : 5000;
        const input = prompt(`Add contribution to "${g?.name}" (${currency}):`, String(suggested));
        if (input === null) return;
        const amt = parseFloat(input);
        if (Number.isNaN(amt) || amt <= 0) {
          DB().showToast('Please enter a valid positive amount.', 'warning');
          return;
        }
        await contributeToGoal(id, amt);
        DB().showToast('Goal progress updated!', 'success');
      });
    });

    grid.querySelectorAll('[data-edit-goal]').forEach((b) => {
      b.addEventListener('click', () => openGoalModal(b.getAttribute('data-edit-goal')));
    });

    grid.querySelectorAll('[data-del-goal]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (confirm('Delete this financial goal?')) {
          await deleteGoal(b.getAttribute('data-del-goal'));
          DB().showToast('Goal removed.', 'info');
        }
      });
    });
  }

  async function openGoalModal(goalId = null) {
    const modal = document.getElementById('modal-goal');
    if (!modal) return;

    const title = document.getElementById('modal-goal-title');
    if (goalId) {
      const g = await DB().get('goals', goalId);
      if (!g) return;
      title.textContent = 'Edit Financial Goal';
      document.getElementById('goal-id').value = g.id;
      document.getElementById('goal-name').value = g.name;
      document.getElementById('goal-icon').value = g.icon || '🎯';
      document.getElementById('goal-target').value = g.targetAmount;
      document.getElementById('goal-current').value = g.currentAmount || 0;
      document.getElementById('goal-monthly').value = g.monthlyContribution || 0;
      document.getElementById('goal-target-date').value = g.targetDate || '';
    } else {
      title.textContent = 'Add Financial Goal';
      document.getElementById('goal-id').value = '';
      document.getElementById('goal-name').value = '';
      document.getElementById('goal-icon').value = '🎯';
      document.getElementById('goal-target').value = '';
      document.getElementById('goal-current').value = 0;
      document.getElementById('goal-monthly').value = 5000;
      document.getElementById('goal-target-date').value = '';
    }
    modal.classList.remove('hidden');
  }

  function init() {
    document.getElementById('btn-goal-add')?.addEventListener('click', () => openGoalModal(null));
    document.getElementById('form-goal')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveGoal({
        id: document.getElementById('goal-id').value || null,
        name: document.getElementById('goal-name').value,
        icon: document.getElementById('goal-icon').value,
        targetAmount: document.getElementById('goal-target').value,
        currentAmount: document.getElementById('goal-current').value,
        monthlyContribution: document.getElementById('goal-monthly').value,
        targetDate: document.getElementById('goal-target-date').value
      });
      document.getElementById('modal-goal')?.classList.add('hidden');
      DB().showToast('Financial goal saved.', 'success');
    });
  }

  global.ExpenseGoals = {
    init,
    analyzeGoal,
    renderGoalsView,
    saveGoal,
    contributeToGoal,
    deleteGoal
  };
})(window);
