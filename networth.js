/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: networth.js
 * Purpose: Net Worth Tracker consolidating Live Account Balances (Cash,
 *          Savings, Investments, Credit Cards, Loans) and Manual Assets /
 *          Liabilities (Fixed Deposits, Property, EMIs) with Month-Wise Net
 *          Worth Growth Analytics.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  function notifyChange(reason = 'networth') {
    global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason } }));
  }

  /**
   * Computes consolidated Assets, Liabilities, Liquid Reserves, Net Worth,
   * and a 6-month historical Net Worth growth series.
   */
  async function computeNetWorthSummary() {
    const [accounts, manualItems, txs] = await Promise.all([
      global.ExpenseAccounts?.recalculateAllBalances ? global.ExpenseAccounts.recalculateAllBalances() : Promise.resolve([]),
      DB().getAll('networthItems'),
      DB().getAll('transactions')
    ]);

    const assets = [];
    const liabilities = [];
    let liquidCashAndSavings = 0;

    accounts.forEach((acc) => {
      const bal = Number(acc.currentBalance) || 0;
      if (acc.type === 'credit_card' || acc.type === 'loan' || bal < 0) {
        const liabAmt = bal < 0 ? Math.abs(bal) : (acc.type === 'loan' ? bal : 0);
        if (liabAmt > 0) {
          liabilities.push({
            id: acc.id,
            source: 'account',
            name: acc.name,
            category: acc.type === 'credit_card' ? 'Credit Card' : 'Loan',
            amount: liabAmt
          });
        } else if (bal > 0) {
          assets.push({
            id: acc.id,
            source: 'account',
            name: acc.name,
            category: acc.type,
            amount: bal
          });
        }
      } else {
        assets.push({
          id: acc.id,
          source: 'account',
          name: acc.name,
          category: acc.type === 'investment' ? 'Investments' : 'Cash & Savings',
          amount: bal
        });
        if (['cash', 'savings', 'current', 'wallet'].includes(acc.type)) {
          liquidCashAndSavings += bal;
        }
      }
    });

    manualItems.forEach((item) => {
      const entry = {
        id: item.id,
        source: 'manual',
        name: item.name,
        category: item.category || (item.kind === 'asset' ? 'Fixed Deposit' : 'Loan'),
        amount: Math.max(0, Number(item.amount) || 0)
      };
      if (item.kind === 'liability') liabilities.push(entry);
      else assets.push(entry);
    });

    const totalAssets = assets.reduce((s, a) => s + a.amount, 0);
    const totalLiabilities = liabilities.reduce((s, l) => s + l.amount, 0);
    const netWorth = totalAssets - totalLiabilities;

    // Build month-wise Net Worth trend for the last 6 months by reconstructing
    // cumulative monthly net cash flow backwards from current Net Worth.
    const now = new Date();
    const monthKeys = [];
    const monthLabels = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthKeys.push(key);
      monthLabels.push(d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }));
    }

    const monthlyDelta = {};
    monthKeys.forEach((k) => { monthlyDelta[k] = 0; });
    txs.forEach((tx) => {
      const k = String(tx.date || '').slice(0, 7);
      if (monthlyDelta[k] !== undefined) {
        if (tx.type === 'income') monthlyDelta[k] += Number(tx.amount) || 0;
        else if (tx.type === 'expense') monthlyDelta[k] -= Number(tx.amount) || 0;
      }
    });

    const netWorthSeries = new Array(monthKeys.length).fill(0);
    const assetsSeries = new Array(monthKeys.length).fill(0);
    const liabilitiesSeries = new Array(monthKeys.length).fill(0);

    let runningNW = netWorth;
    for (let i = monthKeys.length - 1; i >= 0; i -= 1) {
      netWorthSeries[i] = Math.round(runningNW);
      assetsSeries[i] = Math.max(0, Math.round(runningNW + totalLiabilities));
      liabilitiesSeries[i] = Math.round(totalLiabilities);
      runningNW -= monthlyDelta[monthKeys[i]] || 0;
    }

    const prevMonthNW = netWorthSeries[netWorthSeries.length - 2] ?? netWorth;
    const growthDelta = netWorth - prevMonthNW;
    const growthPct = prevMonthNW !== 0 ? (growthDelta / Math.abs(prevMonthNW)) * 100 : 0;

    return {
      assets,
      liabilities,
      totalAssets,
      totalLiabilities,
      liquidCashAndSavings,
      netWorth,
      growthDelta,
      growthPct,
      trend: {
        labels: monthLabels,
        assetsSeries,
        liabilitiesSeries,
        netWorthSeries
      }
    };
  }

  async function saveNetWorthItem(payload) {
    const id = payload.id || DB().generateId('nw');
    const record = {
      id,
      kind: payload.kind === 'liability' ? 'liability' : 'asset',
      name: String(payload.name || '').trim() || 'Item',
      category: payload.category || 'Fixed Deposit',
      amount: Math.max(0, Number(payload.amount) || 0),
      updatedAt: new Date().toISOString()
    };
    await DB().put('networthItems', record);
    notifyChange('networth');
    return record;
  }

  async function deleteNetWorthItem(id) {
    await DB().remove('networthItems', id);
    notifyChange('networth');
  }

  async function renderNetWorthView() {
    const [summary, currency] = await Promise.all([
      computeNetWorthSummary(),
      DB().getSetting('currency', 'INR')
    ]);

    const kpisEl = document.getElementById('networth-summary-kpis');
    if (kpisEl) {
      const sign = summary.growthDelta >= 0 ? '+' : '';
      kpisEl.innerHTML = `
        <article class="kpi-card glass-card">
          <span class="kpi-label">Total Assets</span>
          <div class="kpi-value text-success">${DB().formatCurrency(summary.totalAssets, currency)}</div>
          <span class="kpi-meta">${summary.assets.length} asset sources</span>
        </article>
        <article class="kpi-card glass-card">
          <span class="kpi-label">Total Liabilities</span>
          <div class="kpi-value text-danger">${DB().formatCurrency(summary.totalLiabilities, currency)}</div>
          <span class="kpi-meta">${summary.liabilities.length} debt / card items</span>
        </article>
        <article class="kpi-card glass-card">
          <span class="kpi-label">Total Net Worth</span>
          <div class="kpi-value ${summary.netWorth >= 0 ? 'text-primary' : 'text-danger'}">${DB().formatCurrency(summary.netWorth, currency)}</div>
          <span class="kpi-meta">MoM Change: ${sign}${DB().formatCurrency(summary.growthDelta, currency)} (${sign}${summary.growthPct.toFixed(1)}%)</span>
        </article>
      `;
    }

    global.ExpenseCharts?.renderNetWorthChart(
      'chart-networth-trend',
      summary.trend.labels,
      summary.trend.assetsSeries,
      summary.trend.liabilitiesSeries,
      summary.trend.netWorthSeries,
      currency
    );

    renderBreakdownList('networth-assets-list', summary.assets, currency, 'text-success');
    renderBreakdownList('networth-liabilities-list', summary.liabilities, currency, 'text-danger');
  }

  function renderBreakdownList(containerId, items, currency, amtClass) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!items.length) {
      container.innerHTML = '<p class="text-muted text-sm">No items recorded yet.</p>';
      return;
    }

    container.innerHTML = `
      <div class="list-stack">
        ${items.map((item) => `
          <div class="list-row">
            <div>
              <strong>${DB().escapeHtml(item.name)}</strong>
              <div class="text-xs text-muted">${DB().escapeHtml(item.category)} • ${item.source === 'account' ? 'Synced Account' : 'Manual Entry'}</div>
            </div>
            <div class="toolbar-actions">
              <strong class="${amtClass}">${DB().formatCurrency(item.amount, currency)}</strong>
              ${item.source === 'manual' ? `
                <button type="button" class="btn btn-ghost btn-sm" data-edit-nw="${DB().escapeHtml(item.id)}" title="Edit">✏️</button>
                <button type="button" class="btn btn-ghost btn-sm text-danger" data-del-nw="${DB().escapeHtml(item.id)}" title="Delete">✕</button>
              ` : ''}
            </div>
          </div>
        `).join('')}
      </div>
    `;

    container.querySelectorAll('[data-edit-nw]').forEach((b) => {
      b.addEventListener('click', () => openNetWorthModal(null, b.getAttribute('data-edit-nw')));
    });
    container.querySelectorAll('[data-del-nw]').forEach((b) => {
      b.addEventListener('click', async () => {
        await deleteNetWorthItem(b.getAttribute('data-del-nw'));
        DB().showToast('Item removed from Net Worth.', 'info');
      });
    });
  }

  async function openNetWorthModal(kind = 'asset', itemId = null) {
    const modal = document.getElementById('modal-networth-item');
    if (!modal) return;
    const title = document.getElementById('modal-nw-title');

    if (itemId) {
      const item = await DB().get('networthItems', itemId);
      if (!item) return;
      title.textContent = item.kind === 'liability' ? 'Edit Liability' : 'Edit Asset';
      document.getElementById('nw-id').value = item.id;
      document.getElementById('nw-kind').value = item.kind;
      document.getElementById('nw-name').value = item.name;
      document.getElementById('nw-category').value = item.category;
      document.getElementById('nw-amount').value = item.amount;
    } else {
      title.textContent = kind === 'liability' ? 'Add Liability' : 'Add Asset';
      document.getElementById('nw-id').value = '';
      document.getElementById('nw-kind').value = kind;
      document.getElementById('nw-name').value = '';
      document.getElementById('nw-category').value = kind === 'liability' ? 'Loan' : 'Fixed Deposit';
      document.getElementById('nw-amount').value = '';
    }
    modal.classList.remove('hidden');
  }

  function init() {
    document.getElementById('btn-networth-add-asset')?.addEventListener('click', () => openNetWorthModal('asset'));
    document.getElementById('btn-networth-add-liability')?.addEventListener('click', () => openNetWorthModal('liability'));
    document.getElementById('form-networth-item')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveNetWorthItem({
        id: document.getElementById('nw-id').value || null,
        kind: document.getElementById('nw-kind').value,
        name: document.getElementById('nw-name').value,
        category: document.getElementById('nw-category').value,
        amount: document.getElementById('nw-amount').value
      });
      document.getElementById('modal-networth-item')?.classList.add('hidden');
      DB().showToast('Net Worth item saved.', 'success');
    });
  }

  global.ExpenseNetWorth = {
    init,
    computeNetWorthSummary,
    renderNetWorthView,
    saveNetWorthItem,
    deleteNetWorthItem
  };
})(window);
