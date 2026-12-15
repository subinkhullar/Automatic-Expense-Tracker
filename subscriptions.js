/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: subscriptions.js
 * Purpose: Recurring Subscription Tracker (Netflix, Spotify, Prime Video,
 *          YouTube Premium, etc.) with Normalized Monthly & Annual Costs,
 *          Renewal Countdown, "Subscription Due Soon" Alerts, and One-Click
 *          Renewal Transaction Logging.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  function notifyChange(reason = 'subscriptions') {
    global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason } }));
  }

  function computeMonthlyEquivalent(amount, cycle) {
    const val = Number(amount) || 0;
    if (cycle === 'yearly') return val / 12;
    if (cycle === 'quarterly') return val / 3;
    if (cycle === 'weekly') return (val * 52) / 12;
    return val;
  }

  function computeAnnualEquivalent(amount, cycle) {
    const val = Number(amount) || 0;
    if (cycle === 'yearly') return val;
    if (cycle === 'quarterly') return val * 4;
    if (cycle === 'weekly') return val * 52;
    return val * 12;
  }

  function advanceRenewalDate(isoDate, cycle) {
    const d = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return DB().toIsoDate(new Date());
    if (cycle === 'yearly') d.setFullYear(d.getFullYear() + 1);
    else if (cycle === 'quarterly') d.setMonth(d.getMonth() + 3);
    else if (cycle === 'weekly') d.setDate(d.getDate() + 7);
    else d.setMonth(d.getMonth() + 1);
    return DB().toIsoDate(d);
  }

  function daysUntil(isoDate) {
    if (!isoDate) return 999;
    const today = new Date(DB().toIsoDate(new Date()) + 'T00:00:00');
    const target = new Date(`${isoDate}T00:00:00`);
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
  }

  async function getSubscriptionSummary() {
    const subs = await DB().getAll('subscriptions');
    const active = subs.filter((s) => s.active !== false);

    let monthlyTotal = 0;
    let annualTotal = 0;

    const enriched = active.map((s) => {
      const monthlyCost = computeMonthlyEquivalent(s.amount, s.cycle);
      const annualCost = computeAnnualEquivalent(s.amount, s.cycle);
      monthlyTotal += monthlyCost;
      annualTotal += annualCost;
      const daysLeft = daysUntil(s.nextRenewalDate);
      return {
        ...s,
        monthlyCost,
        annualCost,
        daysLeft,
        dueSoon: daysLeft <= 7
      };
    });

    enriched.sort((a, b) => a.daysLeft - b.daysLeft);

    return {
      items: enriched,
      activeCount: active.length,
      monthlyTotal,
      annualTotal,
      dueSoonList: enriched.filter((s) => s.dueSoon)
    };
  }

  async function saveSubscription(payload) {
    const id = payload.id || DB().generateId('sub');
    const record = {
      id,
      name: String(payload.name || '').trim() || 'Subscription',
      amount: Math.max(0.01, Number(payload.amount) || 0),
      cycle: payload.cycle || 'monthly',
      nextRenewalDate: payload.nextRenewalDate || DB().toIsoDate(new Date()),
      accountId: payload.accountId || '',
      categoryId: 'cat_subscription',
      active: true
    };
    await DB().put('subscriptions', record);
    notifyChange('subscriptions');
    return record;
  }

  async function logRenewalPayment(subId) {
    const sub = await DB().get('subscriptions', subId);
    if (!sub) return;

    await global.ExpenseTransactions.saveTransaction({
      type: 'expense',
      date: DB().toIsoDate(new Date()),
      amount: sub.amount,
      merchant: sub.name,
      description: `${sub.name} (${sub.cycle} renewal)`,
      categoryId: sub.categoryId || 'cat_subscription',
      accountId: sub.accountId || 'acc_cash_default',
      tags: [],
      notes: 'Logged from Subscription Tracker',
      source: 'subscription'
    });

    sub.nextRenewalDate = advanceRenewalDate(sub.nextRenewalDate, sub.cycle);
    await DB().put('subscriptions', sub);
    notifyChange('subscriptions');
  }

  async function deleteSubscription(subId) {
    await DB().remove('subscriptions', subId);
    notifyChange('subscriptions');
  }

  async function renderSubscriptionsView() {
    const [summary, accounts, settings] = await Promise.all([
      getSubscriptionSummary(),
      DB().getAll('accounts'),
      DB().getAllSettingsMap()
    ]);

    const accMap = Object.fromEntries(accounts.map((a) => [a.id, a.name]));
    const currency = settings.currency || 'INR';
    const dateFmt = settings.dateFormat || 'DD/MM/YYYY';

    const kpiEl = document.getElementById('subscriptions-summary-kpis');
    if (kpiEl) {
      kpiEl.innerHTML = `
        <article class="kpi-card glass-card">
          <span class="kpi-label">Monthly Subscription Cost</span>
          <div class="kpi-value">${DB().formatCurrency(summary.monthlyTotal, currency)}</div>
          <span class="kpi-meta">${summary.activeCount} active recurring plans</span>
        </article>
        <article class="kpi-card glass-card">
          <span class="kpi-label">Annualized Cost</span>
          <div class="kpi-value text-danger">${DB().formatCurrency(summary.annualTotal, currency)}</div>
          <span class="kpi-meta">Projected 12-month commitment</span>
        </article>
        <article class="kpi-card glass-card">
          <span class="kpi-label">Due Within 7 Days</span>
          <div class="kpi-value text-warning">${summary.dueSoonList.length}</div>
          <span class="kpi-meta">Upcoming renewals</span>
        </article>
      `;
    }

    const alertsEl = document.getElementById('subscription-alerts');
    if (alertsEl) {
      alertsEl.innerHTML = summary.dueSoonList.map((s) => {
        const dueText = s.daysLeft < 0
          ? `Overdue by ${Math.abs(s.daysLeft)} day(s)`
          : s.daysLeft === 0
            ? 'Due Today'
            : `Due in ${s.daysLeft} day(s)`;
        return `
          <div class="alert alert-warning">
            🔔 Subscription Due Soon: <strong>${DB().escapeHtml(s.name)}</strong> — ${DB().formatCurrency(s.amount, currency)} (${dueText}, ${DB().formatDateDisplay(s.nextRenewalDate, dateFmt)})
          </div>
        `;
      }).join('');
    }

    const grid = document.getElementById('subscriptions-grid');
    if (!grid) return;

    if (!summary.items.length) {
      grid.innerHTML = '<div class="card glass-card"><p class="text-muted text-sm">No subscriptions tracked yet. Add Netflix, Spotify, Prime Video, or recurring bills.</p></div>';
      return;
    }

    grid.innerHTML = summary.items.map((s) => {
      const badgeCls = s.daysLeft <= 3 ? 'badge-danger-soft' : s.daysLeft <= 7 ? 'badge-warning-soft' : 'badge-neutral';
      const dueLabel = s.daysLeft < 0 ? 'Overdue' : s.daysLeft === 0 ? 'Due Today' : `In ${s.daysLeft}d`;
      return `
        <article class="card glass-card">
          <div class="card-header">
            <div>
              <h3>🔄 ${DB().escapeHtml(s.name)}</h3>
              <span class="text-xs text-muted">${DB().escapeHtml(s.cycle.toUpperCase())} • ${DB().escapeHtml(accMap[s.accountId] || 'Default Account')}</span>
            </div>
            <span class="badge ${badgeCls}">${dueLabel}</span>
          </div>
          <div class="list-stack">
            <div class="list-row">
              <span class="text-xs text-muted">Billing Amount</span>
              <strong>${DB().formatCurrency(s.amount, currency)}</strong>
            </div>
            <div class="list-row">
              <span class="text-xs text-muted">Next Renewal</span>
              <strong>${DB().formatDateDisplay(s.nextRenewalDate, dateFmt)}</strong>
            </div>
            <div class="list-row">
              <span class="text-xs text-muted">Annual Equivalent</span>
              <span class="text-sm">${DB().formatCurrency(s.annualCost, currency)} / yr</span>
            </div>
          </div>
          <div class="toolbar-actions mt-sm">
            <button type="button" class="btn btn-primary btn-sm" data-pay-sub="${DB().escapeHtml(s.id)}">✓ Log Renewal</button>
            <button type="button" class="btn btn-outline btn-sm" data-edit-sub="${DB().escapeHtml(s.id)}">Edit</button>
            <button type="button" class="btn btn-ghost btn-sm text-danger" data-del-sub="${DB().escapeHtml(s.id)}">Delete</button>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-pay-sub]').forEach((b) => {
      b.addEventListener('click', async () => {
        await logRenewalPayment(b.getAttribute('data-pay-sub'));
        DB().showToast('Renewal logged and next date updated.', 'success');
      });
    });
    grid.querySelectorAll('[data-edit-sub]').forEach((b) => {
      b.addEventListener('click', () => openSubscriptionModal(b.getAttribute('data-edit-sub')));
    });
    grid.querySelectorAll('[data-del-sub]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (confirm('Remove this subscription?')) {
          await deleteSubscription(b.getAttribute('data-del-sub'));
          DB().showToast('Subscription removed.', 'info');
        }
      });
    });
  }

  async function openSubscriptionModal(subId = null) {
    const modal = document.getElementById('modal-subscription');
    if (!modal) return;
    await global.ExpenseAccounts.populateAccountDropdowns();

    const title = document.getElementById('modal-sub-title');
    if (subId) {
      const sub = await DB().get('subscriptions', subId);
      if (!sub) return;
      title.textContent = 'Edit Subscription';
      document.getElementById('sub-id').value = sub.id;
      document.getElementById('sub-name').value = sub.name;
      document.getElementById('sub-amount').value = sub.amount;
      document.getElementById('sub-cycle').value = sub.cycle;
      document.getElementById('sub-next-date').value = sub.nextRenewalDate;
      document.getElementById('sub-account').value = sub.accountId || '';
    } else {
      title.textContent = 'Add Subscription';
      document.getElementById('sub-id').value = '';
      document.getElementById('sub-name').value = '';
      document.getElementById('sub-amount').value = '';
      document.getElementById('sub-cycle').value = 'monthly';
      document.getElementById('sub-next-date').value = DB().toIsoDate(new Date());
    }
    modal.classList.remove('hidden');
  }

  function init() {
    document.getElementById('btn-subscription-add')?.addEventListener('click', () => openSubscriptionModal(null));
    document.getElementById('form-subscription')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveSubscription({
        id: document.getElementById('sub-id').value || null,
        name: document.getElementById('sub-name').value,
        amount: document.getElementById('sub-amount').value,
        cycle: document.getElementById('sub-cycle').value,
        nextRenewalDate: document.getElementById('sub-next-date').value,
        accountId: document.getElementById('sub-account').value
      });
      document.getElementById('modal-subscription')?.classList.add('hidden');
      DB().showToast('Subscription saved.', 'success');
    });
  }

  global.ExpenseSubscriptions = {
    init,
    getSubscriptionSummary,
    renderSubscriptionsView,
    saveSubscription,
    logRenewalPayment,
    deleteSubscription
  };
})(window);
