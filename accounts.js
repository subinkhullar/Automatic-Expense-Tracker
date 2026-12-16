```javascript
/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: accounts.js
 * Purpose: Multi-Account Management, Smart Account Balance Tracking Engine,
 *          Automatic Bank Account Recognition (HDFC/ICICI/SBI/Axis/etc.),
 *          Running Balance & Available Credit Limit Calculations, Account
 *          Merging, and Historical Balance Timeline Visualization.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  const ACCOUNT_TYPE_META = {
    savings: { label: 'Savings Account', icon: '🏦', isLiability: false },
    current: { label: 'Current Account', icon: '🏢', isLiability: false },
    cash: { label: 'Cash', icon: '💵', isLiability: false },
    wallet: { label: 'Wallet', icon: '📱', isLiability: false },
    credit_card: { label: 'Credit Card', icon: '💳', isLiability: true },
    loan: { label: 'Loan', icon: '📄', isLiability: true },
    investment: { label: 'Investment Account', icon: '📈', isLiability: false }
  };

  function notifyChange(reason = 'accounts') {
    global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason } }));
  }

  function extractLast4(str) {
    const m = String(str || '').match(/(\d{4})\b/);
    return m ? m[1] : '';
  }

  /* --------------------------------------------------------------------------
     ACCOUNT BALANCE TRACKING ENGINE
     ----------------------------------------------------------------------- */

  /**
   * Recomputes every account's currentBalance, monthly credits, monthly debits,
   * available credit limit, and daily balance points from openingBalance + all
   * IndexedDB transactions.
   */
  async function recalculateAllBalances() {
    const [accounts, txs] = await Promise.all([
      DB().getAll('accounts'),
      DB().getAll('transactions')
    ]);

    const monthKey = DB().getCurrentMonthKey();
    const sortedTxs = [...txs].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const statsByAcc = {};

    accounts.forEach((acc) => {
      statsByAcc[acc.id] = {
        openingBalance: Number(acc.openingBalance) || 0,
        runningBalance: Number(acc.openingBalance) || 0,
        totalCredits: 0,
        totalDebits: 0,
        monthCredits: 0,
        monthDebits: 0,
        points: [Number(acc.openingBalance) || 0]
      };
    });

    for (const tx of sortedTxs) {
      const amt = Number(tx.amount) || 0;
      const inCurrentMonth = String(tx.date || '').startsWith(monthKey);

      if (tx.type === 'income' && statsByAcc[tx.accountId]) {
        const s = statsByAcc[tx.accountId];
        s.runningBalance += amt;
        s.totalCredits += amt;
        if (inCurrentMonth) s.monthCredits += amt;
        s.points.push(s.runningBalance);
      } else if (tx.type === 'expense' && statsByAcc[tx.accountId]) {
        const s = statsByAcc[tx.accountId];
        s.runningBalance -= amt;
        s.totalDebits += amt;
        if (inCurrentMonth) s.monthDebits += amt;
        s.points.push(s.runningBalance);
      } else if (tx.type === 'transfer') {
        if (statsByAcc[tx.accountId]) {
          const src = statsByAcc[tx.accountId];
          src.runningBalance -= amt;
          src.totalDebits += amt;
          if (inCurrentMonth) src.monthDebits += amt;
          src.points.push(src.runningBalance);
        }
        if (tx.toAccountId && statsByAcc[tx.toAccountId]) {
          const dst = statsByAcc[tx.toAccountId];
          dst.runningBalance += amt;
          dst.totalCredits += amt;
          if (inCurrentMonth) dst.monthCredits += amt;
          dst.points.push(dst.runningBalance);
        }
      }
    }

    const updatedAccounts = [];
    for (const acc of accounts) {
      const s = statsByAcc[acc.id];
      const nextBalance = Number(s.runningBalance.toFixed(2));
      if (Number(acc.currentBalance) !== nextBalance) {
        acc.currentBalance = nextBalance;
        acc.updatedAt = new Date().toISOString();
        await DB().put('accounts', acc);
      }
      updatedAccounts.push({
        ...acc,
        _stats: s
      });
    }

    return updatedAccounts;
  }

  /**
   * Aligns an account's openingBalance so that after applying all recorded
   * transactions, its currentBalance matches an explicit bank SMS/statement balance.
   */
  async function alignAccountWithSnapshot(accountId, reportedBalance, snapshotDate = null) {
    if (reportedBalance === null || reportedBalance === undefined || Number.isNaN(Number(reportedBalance))) {
      return;
    }
    const acc = await DB().get('accounts', accountId);
    if (!acc) return;

    const allWithStats = await recalculateAllBalances();
    const target = allWithStats.find((a) => a.id === accountId);
    if (!target) return;

    let effectiveBalance = Number(reportedBalance);
    if (acc.type === 'credit_card') {
      const limit = Number(acc.creditLimit) || 0;
      if (effectiveBalance > 0) {
        if (limit > 0 && effectiveBalance <= limit) {
          // On a credit card SMS, positive Avl Bal / Avl Limit is remaining credit, so outstanding is negative
          effectiveBalance = -(limit - effectiveBalance);
        } else {
          // Positive available limit without known total credit limit cannot be treated as a cash asset
          return;
        }
      }
    }

    let netTxDeltaUpToSnap = target._stats.totalCredits - target._stats.totalDebits;
    if (snapshotDate) {
      const allTxs = await DB().getAll('transactions');
      netTxDeltaUpToSnap = 0;
      for (const tx of allTxs) {
        if (String(tx.date || '') > String(snapshotDate)) continue;
        const amt = Number(tx.amount) || 0;
        if (tx.type === 'income' && tx.accountId === accountId) netTxDeltaUpToSnap += amt;
        else if (tx.type === 'expense' && tx.accountId === accountId) netTxDeltaUpToSnap -= amt;
        else if (tx.type === 'transfer') {
          if (tx.accountId === accountId) netTxDeltaUpToSnap -= amt;
          if (tx.toAccountId === accountId) netTxDeltaUpToSnap += amt;
        }
      }
    }
    acc.openingBalance = Number((effectiveBalance - netTxDeltaUpToSnap).toFixed(2));
    acc.currentBalance = effectiveBalance;
    acc.updatedAt = new Date().toISOString();
    await DB().put('accounts', acc);
  }

  /* --------------------------------------------------------------------------
     AUTOMATIC BANK ACCOUNT RECOGNITION ENGINE
     ----------------------------------------------------------------------- */

  /**
   * Matches or automatically creates an account record when bank/account info
   * is detected in SMS messages or imported statements (e.g., HDFC XXXX4321).
   */
  async function recognizeOrCreateAccount({
    bankName = '',
    accountNumber = '',
    typeHint = 'savings',
    balanceSnapshot = null,
    creditLimitSnapshot = null
  }) {
    const accounts = await DB().getAll('accounts');
    const cleanBank = String(bankName || '').trim();
    const cleanNum = String(accountNumber || '').trim().toUpperCase();
    const last4 = extractLast4(cleanNum);

    // 1. Match by exact last 4 digits
    let matched = null;
    if (last4) {
      matched = accounts.find((a) => {
        const aLast4 = extractLast4(a.accountNumber) || extractLast4(a.name);
        if (aLast4 !== last4) return false;
        if (cleanBank && a.bankName) {
          const b1 = cleanBank.toLowerCase();
          const b2 = a.bankName.toLowerCase();
          return b1.includes(b2) || b2.includes(b1);
        }
        return true;
      });
    }

    // 2. Match by bank name + type when no masked number is provided
    if (!matched && cleanBank) {
      matched = accounts.find(
        (a) =>
          a.bankName?.toLowerCase() === cleanBank.toLowerCase() &&
          (!typeHint || a.type === typeHint)
      );
    }

    if (matched) {
      return { account: matched, created: false };
    }

    // 3. Fallback to default savings/cash if completely generic SMS without bank or number
    if (!cleanBank && !last4) {
      const fallback = accounts.find((a) => a.type === typeHint) || accounts[0];
      return { account: fallback, created: false };
    }

    // 4. Create newly recognized bank/card/wallet account automatically
    const masked = last4 ? `XXXX${last4}` : cleanNum || 'AUTO';
    const typeLabel = typeHint === 'credit_card' ? 'Card' : typeHint === 'wallet' ? 'Wallet' : 'Account';
    const displayName = cleanBank ? `${cleanBank} ${typeLabel} ${masked}` : `Bank ${typeLabel} ${masked}`;
    const now = new Date().toISOString();

    let initBal = 0;
    const initLimit = Number(creditLimitSnapshot) || 0;
    if (balanceSnapshot !== null && !Number.isNaN(Number(balanceSnapshot))) {
      const snapNum = Number(balanceSnapshot);
      if (typeHint === 'credit_card') {
        if (snapNum < 0) initBal = snapNum;
        else if (initLimit > 0 && snapNum <= initLimit) initBal = -(initLimit - snapNum);
      } else {
        initBal = snapNum;
      }
    }

    const createdAcc = {
      id: DB().generateId('acc'),
      name: displayName.trim(),
      type: typeHint || 'savings',
      bankName: cleanBank || 'Detected Bank',
      accountNumber: masked,
      openingBalance: initBal,
      currentBalance: initBal,
      creditLimit: initLimit,
      createdAt: now,
      updatedAt: now
    };

    await DB().put('accounts', createdAcc);
    return { account: createdAcc, created: true };
  }

  /* --------------------------------------------------------------------------
     ACCOUNT CRUD & MERGE
     ----------------------------------------------------------------------- */

  async function saveAccount(payload) {
    const id = payload.id || DB().generateId('acc');
    const existing = await DB().get('accounts', id);
    const now = new Date().toISOString();

    const record = {
      id,
      name: String(payload.name || '').trim() || 'Untitled Account',
      type: payload.type || 'savings',
      bankName: String(payload.bankName || '').trim(),
      accountNumber: String(payload.accountNumber || '').trim().toUpperCase(),
      openingBalance: Number(payload.openingBalance) || 0,
      currentBalance: existing ? existing.currentBalance : Number(payload.openingBalance) || 0,
      creditLimit: Number(payload.creditLimit) || 0,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    await DB().put('accounts', record);
    await recalculateAllBalances();
    notifyChange('accounts');
    return record;
  }

  async function deleteAccount(accountId) {
    const accounts = await DB().getAll('accounts');
    if (accounts.length <= 1) {
      DB().showToast('At least one active account must remain in your vault.', 'warning');
      return false;
    }

    const fallback = accounts.find((a) => a.id !== accountId);
    const txs = await DB().getAll('transactions');
    for (const tx of txs) {
      let modified = false;
      if (tx.accountId === accountId) {
        tx.accountId = fallback.id;
        modified = true;
      }
      if (tx.toAccountId === accountId) {
        tx.toAccountId = fallback.id;
        modified = true;
      }
      if (modified) await DB().put('transactions', tx);
    }

    const subs = await DB().getAll('subscriptions');
    for (const sub of subs) {
      if (sub.accountId === accountId) {
        sub.accountId = fallback.id;
        await DB().put('subscriptions', sub);
      }
    }

    await DB().remove('accounts', accountId);
    await recalculateAllBalances();
    notifyChange('accounts');
    return true;
  }

  async function mergeAccounts(sourceId, targetId) {
    if (!sourceId || !targetId || sourceId === targetId) {
      throw new Error('Please select two different accounts to merge.');
    }

    const txs = await DB().getAll('transactions');
    for (const tx of txs) {
      let changed = false;
      if (tx.accountId === sourceId) {
        tx.accountId = targetId;
        changed = true;
      }
      if (tx.toAccountId === sourceId) {
        tx.toAccountId = targetId;
        changed = true;
      }
      if (changed) await DB().put('transactions', tx);
    }

    const subs = await DB().getAll('subscriptions');
    for (const sub of subs) {
      if (sub.accountId === sourceId) {
        sub.accountId = targetId;
        await DB().put('subscriptions', sub);
      }
    }

    const srcAcc = await DB().get('accounts', sourceId);
    const tgtAcc = await DB().get('accounts', targetId);
    if (srcAcc && tgtAcc) {
      tgtAcc.openingBalance = Number(tgtAcc.openingBalance || 0) + Number(srcAcc.openingBalance || 0);
      await DB().put('accounts', tgtAcc);
    }

    await DB().remove('accounts', sourceId);
    await recalculateAllBalances();
    notifyChange('accounts');
    return true;
  }

  /* --------------------------------------------------------------------------
     UI RENDERING, DROPDOWNS & HISTORICAL BALANCE TIMELINE
     ----------------------------------------------------------------------- */

  async function populateAccountDropdowns() {
    const accounts = await DB().getAll('accounts');
    accounts.sort((a, b) => a.name.localeCompare(b.name));

    const ids = [
      'tx-account',
      'tx-to-account',
      'tx-filter-account',
      'sub-account',
      'report-filter-account',
      'merge-acc-source',
      'merge-acc-target'
    ];

    ids.forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = sel.value;
      const includeAll = id.includes('filter');
      sel.innerHTML = includeAll ? '<option value="all">All Accounts</option>' : '';
      accounts.forEach((acc) => {
        const meta = ACCOUNT_TYPE_META[acc.type] || ACCOUNT_TYPE_META.savings;
        const opt = document.createElement('option');
        opt.value = acc.id;
        opt.textContent = `${meta.icon} ${acc.name}`;
        sel.appendChild(opt);
      });
      if (prev && Array.from(sel.options).some((o) => o.value === prev)) {
        sel.value = prev;
      }
    });
  }

  async function renderAccountsView() {
    const [accountsWithStats, txs, settings] = await Promise.all([
      recalculateAllBalances(),
      DB().getAll('transactions'),
      DB().getAllSettingsMap()
    ]);

    const currency = settings.currency || 'INR';

    let liquidAssets = 0;
    let cardAndLoanLiabilities = 0;
    accountsWithStats.forEach((acc) => {
      const bal = Number(acc.currentBalance) || 0;
      if (acc.type === 'credit_card' || acc.type === 'loan' || bal < 0) {
        if (bal < 0) cardAndLoanLiabilities += Math.abs(bal);
        else if (acc.type === 'loan') cardAndLoanLiabilities += bal;
        else liquidAssets += bal;
      } else {
        liquidAssets += bal;
      }
    });

    const summaryEl = document.getElementById('accounts-summary-kpis');
    if (summaryEl) {
      summaryEl.innerHTML = `
        <article class="kpi-card glass-card">
          <span class="kpi-label">Total Account Assets</span>
          <div class="kpi-value text-success">${DB().formatCurrency(liquidAssets, currency)}</div>
          <span class="kpi-meta">${accountsWithStats.length} active accounts</span>
        </article>
        <article class="kpi-card glass-card">
          <span class="kpi-label">Credit Card &amp; Loan Balances</span>
          <div class="kpi-value text-danger">${DB().formatCurrency(cardAndLoanLiabilities, currency)}</div>
          <span class="kpi-meta">Outstanding obligations</span>
        </article>
        <article class="kpi-card glass-card">
          <span class="kpi-label">Net Account Position</span>
          <div class="kpi-value">${DB().formatCurrency(liquidAssets - cardAndLoanLiabilities, currency)}</div>
          <span class="kpi-meta">Real-time running balance</span>
        </article>
      `;
    }

    const grid = document.getElementById('accounts-grid');
    if (grid) {
      grid.innerHTML = accountsWithStats.map((acc) => {
        const meta = ACCOUNT_TYPE_META[acc.type] || ACCOUNT_TYPE_META.savings;
        const bal = Number(acc.currentBalance) || 0;
        const s = acc._stats;
        const creditAvail = acc.type === 'credit_card' && acc.creditLimit > 0
          ? Math.max(0, Number(acc.creditLimit) - Math.max(0, -bal))
          : null;

        return `
          <article class="card glass-card">
            <div class="card-header">
              <div class="list-row-left">
                <span class="kpi-icon kpi-blue">${meta.icon}</span>
                <div>
                  <h3>${DB().escapeHtml(acc.name)}</h3>
                  <span class="text-xs text-muted">${meta.label} ${acc.accountNumber ? `• ${DB().escapeHtml(acc.accountNumber)}` : ''}</span>
                </div>
              </div>
              <span class="badge ${bal >= 0 ? 'badge-success-soft' : 'badge-danger-soft'}">
                ${DB().formatCurrency(bal, currency)}
              </span>
            </div>

            <div class="list-stack">
              <div class="list-row">
                <span class="text-xs text-muted">Monthly Inflow / Credits</span>
                <strong class="text-success text-sm">+${DB().formatCurrency(s.monthCredits, currency)}</strong>
              </div>
              <div class="list-row">
                <span class="text-xs text-muted">Monthly Outflow / Debits</span>
                <strong class="text-danger text-sm">-${DB().formatCurrency(s.monthDebits, currency)}</strong>
              </div>
              ${creditAvail !== null ? `
                <div class="list-row">
                  <span class="text-xs text-muted">Available Credit Limit</span>
                  <strong class="text-sm">${DB().formatCurrency(creditAvail, currency)} / ${DB().formatCurrency(acc.creditLimit, currency)}</strong>
                </div>
              ` : ''}
            </div>

            <div class="mt-sm">
              <canvas class="account-sparkline" data-acc-spark="${DB().escapeHtml(acc.id)}" width="240" height="44" aria-label="Balance trend for ${DB().escapeHtml(acc.name)}"></canvas>
            </div>

            <div class="toolbar-actions mt-sm">
              <button type="button" class="btn btn-outline btn-sm" data-edit-acc="${DB().escapeHtml(acc.id)}">Edit / Rename</button>
              <button type="button" class="btn btn-ghost btn-sm text-danger" data-delete-acc="${DB().escapeHtml(acc.id)}">Delete</button>
            </div>
          </article>
        `;
      }).join('');

      // Render sparklines & wire actions
      accountsWithStats.forEach((acc) => {
        const canvas = grid.querySelector(`[data-acc-spark="${acc.id}"]`);
        const color = acc.currentBalance >= 0 ? '#2563eb' : '#ef4444';
        global.ExpenseCharts?.renderMiniSparkline(canvas, acc._stats.points, color);
      });

      grid.querySelectorAll('[data-edit-acc]').forEach((btn) => {
        btn.addEventListener('click', () => openAccountModal(btn.getAttribute('data-edit-acc')));
      });

      grid.querySelectorAll('[data-delete-acc]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-delete-acc');
          if (confirm('Delete this account? Transactions linked to it will move to another account.')) {
            await deleteAccount(id);
            DB().showToast('Account deleted and balances recalculated.', 'info');
          }
        });
      });
    }

    // Historical Account Balance Timeline Chart
    renderHistoricalTimelineChart(accountsWithStats, txs, currency);
    await populateAccountDropdowns();
  }

  function renderHistoricalTimelineChart(accounts, txs, currency) {
    if (!global.ExpenseCharts) return;
    const sortedTxs = [...txs].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const uniqueDates = Array.from(new Set(sortedTxs.map((t) => t.date))).slice(-30);
    if (!uniqueDates.length) {
      global.ExpenseCharts.renderAccountTimelineChart('chart-account-balance-trend', [], [], currency);
      return;
    }

    const pal = global.ExpenseCharts.getThemePalette().palette;
    const datasets = accounts.slice(0, 6).map((acc, idx) => {
      let running = Number(acc.openingBalance) || 0;
      const dateBalances = {};
      sortedTxs.forEach((tx) => {
        const amt = Number(tx.amount) || 0;
        if (tx.type === 'income' && tx.accountId === acc.id) running += amt;
        else if (tx.type === 'expense' && tx.accountId === acc.id) running -= amt;
        else if (tx.type === 'transfer') {
          if (tx.accountId === acc.id) running -= amt;
          if (tx.toAccountId === acc.id) running += amt;
        }
        dateBalances[tx.date] = running;
      });

      let lastVal = Number(acc.openingBalance) || 0;
      const data = uniqueDates.map((d) => {
        if (dateBalances[d] !== undefined) lastVal = dateBalances[d];
        return lastVal;
      });

      return {
        label: acc.name,
        data,
        borderColor: pal[idx % pal.length],
        tension: 0.3,
        fill: false,
        borderWidth: 2
      };
    });

    global.ExpenseCharts.renderAccountTimelineChart('chart-account-balance-trend', uniqueDates, datasets, currency);
  }

  async function openAccountModal(accountId = null) {
    const modal = document.getElementById('modal-account');
    if (!modal) return;

    const title = document.getElementById('modal-account-title');
    if (accountId) {
      const acc = await DB().get('accounts', accountId);
      if (!acc) return;
      title.textContent = 'Edit Account';
      document.getElementById('acc-id').value = acc.id;
      document.getElementById('acc-name').value = acc.name;
      document.getElementById('acc-type').value = acc.type;
      document.getElementById('acc-bank').value = acc.bankName || '';
      document.getElementById('acc-number').value = acc.accountNumber || '';
      document.getElementById('acc-opening-balance').value = acc.openingBalance || 0;
      document.getElementById('acc-credit-limit').value = acc.creditLimit || 0;
    } else {
      title.textContent = 'Add Account';
      document.getElementById('acc-id').value = '';
      document.getElementById('acc-name').value = '';
      document.getElementById('acc-type').value = 'savings';
      document.getElementById('acc-bank').value = '';
      document.getElementById('acc-number').value = '';
      document.getElementById('acc-opening-balance').value = 0;
      document.getElementById('acc-credit-limit').value = 0;
    }

    modal.classList.remove('hidden');
  }

  function init() {
    const addBtn = document.getElementById('btn-account-add');
    if (addBtn) addBtn.addEventListener('click', () => openAccountModal(null));

    const mergeBtn = document.getElementById('btn-account-merge');
    if (mergeBtn) {
      mergeBtn.addEventListener('click', async () => {
        await populateAccountDropdowns();
        document.getElementById('modal-merge-accounts')?.classList.remove('hidden');
      });
    }

    const accForm = document.getElementById('form-account');
    if (accForm) {
      accForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        await saveAccount({
          id: document.getElementById('acc-id').value || null,
          name: document.getElementById('acc-name').value,
          type: document.getElementById('acc-type').value,
          bankName: document.getElementById('acc-bank').value,
          accountNumber: document.getElementById('acc-number').value,
          openingBalance: document.getElementById('acc-opening-balance').value,
          creditLimit: document.getElementById('acc-credit-limit').value
        });
        document.getElementById('modal-account')?.classList.add('hidden');
        DB().showToast('Account saved and balances updated.', 'success');
      });
    }

    const mergeForm = document.getElementById('form-merge-accounts');
    if (mergeForm) {
      mergeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const src = document.getElementById('merge-acc-source').value;
        const tgt = document.getElementById('merge-acc-target').value;
        try {
          await mergeAccounts(src, tgt);
          document.getElementById('modal-merge-accounts')?.classList.add('hidden');
          DB().showToast('Accounts merged successfully.', 'success');
        } catch (err) {
          DB().showToast(err.message, 'warning');
        }
      });
    }
  }

  global.ExpenseAccounts = {
    ACCOUNT_TYPE_META,
    init,
    renderAccountsView,
    populateAccountDropdowns,
    recalculateAllBalances,
    alignAccountWithSnapshot,
    recognizeOrCreateAccount,
    saveAccount,
    deleteAccount,
    mergeAccounts
  };
})(window);
```
