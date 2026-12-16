/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: dashboard.js
 * Purpose: Real-Time Financial Dashboard Controller. Renders Personalized
 *          Greeting, Live SMS Tracking Card & Metrics, 6 Primary KPI Cards,
 *          Financial Health Gauge, Line/Area & Doughnut Charts, Monthly
 *          Snapshot, Budget Status, Upcoming Bills, Top Categories/Merchants,
 *          Smart Insights, Month-End Forecast, and Recent Transactions.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;
  let _trendChartMode = 'area';

  function getTimeGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
  }

  /**
   * Computes and displays the Live SMS Tracking status across the Dashboard
   * card, Top Bar pill, and Sidebar badge.
   */
  async function updateLiveSmsMetricsUI() {
    const settings = await DB().getAllSettingsMap();
    const env = DB().detectRuntimeEnvironment();
    const consent = settings.smsConsent || 'pending';
    const enabled = Boolean(settings.smsTrackingEnabled);

    let statusLabel = 'Inactive';
    let badgeClass = 'badge-neutral';
    let dotClass = '';

    if (!env.supportsNativeSms && consent !== 'granted') {
      statusLabel = 'Browser Limited Mode';
      badgeClass = 'badge-warning-soft';
      dotClass = 'warning';
    } else if (consent === 'pending' || consent === 'denied') {
      statusLabel = 'Permission Required';
      badgeClass = 'badge-warning-soft';
      dotClass = 'warning';
    } else if (enabled && env.supportsNativeSms) {
      statusLabel = 'Active';
      badgeClass = 'badge-success-soft';
      dotClass = 'active';
    } else if (enabled && !env.supportsNativeSms) {
      statusLabel = 'Browser Limited Mode';
      badgeClass = 'badge-primary-soft';
      dotClass = 'online';
    }

    const cardBadge = document.getElementById('live-sms-status-badge');
    if (cardBadge) {
      cardBadge.textContent = statusLabel;
      cardBadge.className = `badge ${badgeClass}`;
    }

    const envBadge = document.getElementById('sms-env-badge');
    if (envBadge) {
      envBadge.textContent = env.mode;
    }

    const topPillText = document.getElementById('top-sms-status-text');
    const topPillDot = document.querySelector('#top-sms-status-pill .status-dot');
    if (topPillText) topPillText.textContent = `SMS: ${statusLabel === 'Active' ? 'Active' : statusLabel === 'Browser Limited Mode' ? 'Browser' : 'Off'}`;
    if (topPillDot) topPillDot.className = `status-dot ${dotClass}`;

    const sideBadge = document.getElementById('sidebar-sms-badge');
    if (sideBadge) sideBadge.textContent = enabled ? 'ON' : 'OFF';

    // Populate 7 Live SMS Metrics
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };

    const budgetEval = await global.ExpenseBudgets.evaluateBudgets();
    setVal('sms-metric-last-scan', DB().formatDateTimeDisplay(settings.lastSmsScan));
    setVal('sms-metric-processed', settings.smsProcessedCount || 0);
    setVal('sms-metric-extracted', settings.txExtractedCount || 0);
    setVal('sms-metric-categorized', settings.catsAssignedCount || 0);
    setVal('sms-metric-balances', settings.accountsUpdatedCount || settings.accountsDetectedCount || 0);
    setVal('sms-metric-insights', settings.insightsGeneratedCount || 0);
    setVal('sms-metric-budgets', settings.budgetsUpdatedCount || budgetEval.items.length || 0);
  }

  /**
   * Renders the complete Dashboard View without requiring any page reload.
   */
  async function renderDashboardView() {
    const monthPicker = document.getElementById('dashboard-month-select');
    if (monthPicker && !monthPicker.value) {
      monthPicker.value = DB().getCurrentMonthKey();
    }
    const activeMonth = monthPicker?.value || DB().getCurrentMonthKey();

    const [
      profile,
      settings,
      accounts,
      txs,
      categories,
      budgetEval,
      subSummary,
      netWorth,
      health,
      forecast,
      insights,
      comp
    ] = await Promise.all([
      DB().getProfile(),
      DB().getAllSettingsMap(),
      global.ExpenseAccounts?.recalculateAllBalances ? global.ExpenseAccounts.recalculateAllBalances() : Promise.resolve([]),
      DB().getAll('transactions'),
      DB().getAll('categories'),
      global.ExpenseBudgets.evaluateBudgets(activeMonth),
      global.ExpenseSubscriptions.getSubscriptionSummary(),
      global.ExpenseNetWorth.computeNetWorthSummary(),
      global.ExpenseFinancialHealth.computeHealthScore(activeMonth),
      global.ExpenseForecast.computeForecast(activeMonth),
      global.ExpenseForecast.generateLocalInsights(activeMonth),
      global.ExpenseAnalytics.computeMonthComparisons(activeMonth)
    ]);

    const currency = settings.currency || profile.currency || 'INR';
    const dateFmt = settings.dateFormat || 'DD/MM/YYYY';
    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    const accMap = Object.fromEntries(accounts.map((a) => [a.id, a]));

    // 1. Personalized Greeting
    const firstName = String(profile.fullName || 'Subin').trim().split(/\s+/)[0];
    const greetTitle = document.getElementById('dashboard-greeting-title');
    const greetSub = document.getElementById('dashboard-greeting-subtitle');
    if (greetTitle) greetTitle.textContent = `${getTimeGreeting()}, ${firstName}`;
    if (greetSub) greetSub.textContent = profile.customTagline || 'Welcome back. Your finances are looking healthy today.';

    const recBadge = document.getElementById('dashboard-total-records');
    if (recBadge) recBadge.textContent = `${txs.length} transactions`;

    // 2. Live SMS Card Metrics
    await updateLiveSmsMetricsUI();

    // 3. KPI Metrics
    const liquidBalance = accounts
      .filter((a) => ['cash', 'savings', 'current', 'wallet'].includes(a.type))
      .reduce((s, a) => s + (Number(a.currentBalance) || 0), 0);

    const monthTxs = txs.filter((t) => String(t.date || '').startsWith(activeMonth));
    let monthIncome = 0;
    let monthExpense = 0;
    monthTxs.forEach((t) => {
      if (t.type === 'income') monthIncome += Number(t.amount) || 0;
      else if (t.type === 'expense') monthExpense += Number(t.amount) || 0;
    });
    const monthSavings = monthIncome - monthExpense;
    const savingsRate = monthIncome > 0 ? (monthSavings / monthIncome) * 100 : 0;

    const setHtml = (id, html) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    };

    setHtml('kpi-total-balance', DB().formatCurrency(liquidBalance, currency));
    setHtml('kpi-total-balance-meta', `${accounts.length} active accounts`);

    setHtml('kpi-monthly-income', DB().formatCurrency(monthIncome, currency));
    const incSign = comp.incomeVsPrevious.pct > 0 ? '+' : '';
    setHtml('kpi-income-delta', `${incSign}${comp.incomeVsPrevious.pct.toFixed(1)}% vs previous month`);

    setHtml('kpi-monthly-expenses', DB().formatCurrency(monthExpense, currency));
    const expSign = comp.vsPrevious.pct > 0 ? '+' : '';
    setHtml('kpi-expense-delta', `${expSign}${comp.vsPrevious.pct.toFixed(1)}% vs previous month`);

    setHtml('kpi-monthly-savings', DB().formatCurrency(monthSavings, currency));
    setHtml('kpi-savings-rate', `Savings Rate: ${savingsRate.toFixed(1)}%`);

    setHtml('kpi-net-worth', DB().formatCurrency(netWorth.netWorth, currency));
    setHtml('kpi-networth-meta', `Assets ${DB().formatCurrency(netWorth.totalAssets, currency)}`);

    setHtml('kpi-health-score', `${health.score}<span class="text-sm text-muted">/100</span>`);
    const ratingBadge = document.getElementById('kpi-health-rating');
    if (ratingBadge) {
      ratingBadge.textContent = health.rating;
      ratingBadge.className = `badge ${health.badgeClass}`;
    }
    global.ExpenseCharts?.renderHealthGauge('chart-health-gauge', health.score);

    // 4. Primary Charts (Daily Spending & Income Trend + Categories Doughnut)
    const [yStr, mStr] = activeMonth.split('-');
    const daysInMonth = new Date(Number(yStr), Number(mStr), 0).getDate();
    const dayLabels = [];
    const dayIncome = [];
    const dayExpense = [];

    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${activeMonth}-${String(d).padStart(2, '0')}`;
      dayLabels.push(String(d));
      const dayTxs = monthTxs.filter((t) => t.date === iso);
      dayIncome.push(dayTxs.filter((t) => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0));
      dayExpense.push(dayTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0));
    }

    global.ExpenseCharts?.renderTrendChart(
      'chart-dashboard-trend',
      dayLabels,
      dayIncome,
      dayExpense,
      _trendChartMode,
      currency
    );

    const catSpend = {};
    const merchSpend = {};
    monthTxs.filter((t) => t.type === 'expense').forEach((t) => {
      catSpend[t.categoryId] = (catSpend[t.categoryId] || 0) + (Number(t.amount) || 0);
      const m = String(t.merchant || 'General').trim();
      if (!merchSpend[m]) merchSpend[m] = { name: m, amount: 0, count: 0 };
      merchSpend[m].amount += Number(t.amount) || 0;
      merchSpend[m].count += 1;
    });

    const sortedCats = Object.entries(catSpend).sort((a, b) => b[1] - a[1]);
    global.ExpenseCharts?.renderCategoryChart(
      'chart-dashboard-categories',
      sortedCats.map(([cid]) => catMap[cid]?.name || 'Misc'),
      sortedCats.map(([, val]) => val),
      sortedCats.map(([cid]) => catMap[cid]?.color || '#64748b'),
      'doughnut',
      currency
    );

    // 5. Dashboard Widgets
    // Monthly Snapshot
    const avgDailySpend = monthExpense / Math.max(1, new Date().getDate());
    setHtml('widget-monthly-snapshot', `
      <div class="list-row"><span class="text-sm text-muted">Transactions Logged</span><strong>${monthTxs.length}</strong></div>
      <div class="list-row"><span class="text-sm text-muted">Avg Daily Expense</span><strong>${DB().formatCurrency(avgDailySpend, currency)}</strong></div>
      <div class="list-row"><span class="text-sm text-muted">Net Cash Flow</span><strong class="${monthSavings >= 0 ? 'text-success' : 'text-danger'}">${DB().formatCurrency(monthSavings, currency)}</strong></div>
      <div class="list-row"><span class="text-sm text-muted">Active Subscriptions</span><strong>${DB().formatCurrency(subSummary.monthlyTotal, currency)}/mo</strong></div>
    `);

    // Budget Status Widget
    const budgetSlice = budgetEval.items.slice(0, 4);
    setHtml('widget-budget-status', budgetSlice.length ? budgetSlice.map((b) => `
      <div>
        <div class="toolbar-row text-xs">
          <span>${DB().escapeHtml(b.icon)} <strong>${DB().escapeHtml(b.label)}</strong></span>
          <span>${b.pct.toFixed(0)}% (${DB().formatCurrency(b.spent, currency)})</span>
        </div>
        <div class="progress-track mt-sm" style="margin-top:4px;">
          <div class="progress-fill status-${b.status}" style="width:${Math.min(100, b.pct)}%;"></div>
        </div>
      </div>
    `).join('') : '<p class="text-muted text-sm">No budgets set for this month.</p>');

    // Upcoming Bills & Subscriptions
    const upcomingSlice = subSummary.items.slice(0, 4);
    setHtml('widget-upcoming-bills', upcomingSlice.length ? upcomingSlice.map((s) => `
      <div class="list-row">
        <div>
          <strong>🔄 ${DB().escapeHtml(s.name)}</strong>
          <div class="text-xs text-muted">${DB().formatDateDisplay(s.nextRenewalDate, dateFmt)}</div>
        </div>
        <span class="badge ${s.dueSoon ? 'badge-warning-soft' : 'badge-neutral'}">${DB().formatCurrency(s.amount, currency)}</span>
      </div>
    `).join('') : '<p class="text-muted text-sm">No upcoming subscription renewals.</p>');

    // Top Categories Widget
    setHtml('widget-top-categories', sortedCats.slice(0, 4).map(([cid, amt]) => {
      const cat = catMap[cid] || { icon: '📦', name: 'Misc' };
      const share = monthExpense > 0 ? (amt / monthExpense) * 100 : 0;
      return `
        <div class="list-row">
          <span>${DB().escapeHtml(cat.icon)} <strong>${DB().escapeHtml(cat.name)}</strong></span>
          <span><strong>${DB().formatCurrency(amt, currency)}</strong> <span class="text-xs text-muted">(${share.toFixed(0)}%)</span></span>
        </div>
      `;
    }).join('') || '<p class="text-muted text-sm">No category expenses this month.</p>');

    // Top Merchants Widget
    const sortedMerch = Object.values(merchSpend).sort((a, b) => b.amount - a.amount).slice(0, 4);
    setHtml('widget-top-merchants', sortedMerch.map((m) => `
      <div class="list-row">
        <div>
          <strong>${DB().escapeHtml(m.name)}</strong>
          <div class="text-xs text-muted">${m.count} transaction(s)</div>
        </div>
        <strong>${DB().formatCurrency(m.amount, currency)}</strong>
      </div>
    `).join('') || '<p class="text-muted text-sm">No merchant spending this month.</p>');

    // Smart Insights Widget
    setHtml('widget-insights', insights.slice(0, 4).map((ins) => `
      <div class="list-row">
        <span class="text-sm">${DB().escapeHtml(ins.icon)} ${DB().escapeHtml(ins.text)}</span>
      </div>
    `).join(''));

    // Forecast Summary Widget
    setHtml('widget-forecast-summary', `
      <div class="list-row"><span class="text-sm text-muted">Projected Month-End Balance</span><strong class="text-primary">${DB().formatCurrency(forecast.projectedMonthEndBalance, currency)}</strong></div>
      <div class="list-row"><span class="text-sm text-muted">Projected Monthly Savings</span><strong class="${forecast.projectedMonthSavings >= 0 ? 'text-success' : 'text-danger'}">${DB().formatCurrency(forecast.projectedMonthSavings, currency)}</strong></div>
      <div class="list-row"><span class="text-sm text-muted">Daily Variable Burn Rate</span><strong>${DB().formatCurrency(forecast.dailyBurnRate, currency)}/day</strong></div>
    `);

    // Recent Transactions Widget
    const recent = [...txs].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 7);
    setHtml('widget-recent-transactions', recent.length ? `
      <div class="table-responsive">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Merchant</th><th>Category</th><th>Account</th><th>Amount</th></tr></thead>
          <tbody>
            ${recent.map((t) => {
              const c = catMap[t.categoryId] || { icon: '📦', name: 'Misc' };
              const a = accMap[t.accountId] || { name: 'Account' };
              const cls = t.type === 'income' ? 'text-success' : t.type === 'expense' ? 'text-danger' : 'text-primary';
              const pfx = t.type === 'income' ? '+' : t.type === 'expense' ? '-' : '⇄ ';
              return `
                <tr>
                  <td>${DB().formatDateDisplay(t.date, dateFmt)}</td>
                  <td><strong>${DB().escapeHtml(t.merchant)}</strong></td>
                  <td>${DB().escapeHtml(c.icon)} ${DB().escapeHtml(c.name)}</td>
                  <td>${DB().escapeHtml(a.name)}</td>
                  <td class="${cls}"><strong>${pfx}${DB().formatCurrency(t.amount, currency)}</strong></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    ` : '<p class="text-muted text-sm">No transactions yet. Click "+ Record Transaction" or "Load Sample FinTech Data" above.</p>');
  }

  function init() {
    document.getElementById('dashboard-month-select')?.addEventListener('change', renderDashboardView);

    document.querySelectorAll('[data-trend-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        _trendChartMode = btn.getAttribute('data-trend-type');
        document.querySelectorAll('[data-trend-type]').forEach((b) => b.classList.toggle('active', b === btn));
        renderDashboardView();
      });
    });

    document.getElementById('btn-hero-demo-data')?.addEventListener('click', async () => {
      await DB().loadDemoData();
      DB().showToast('Sample FinTech financial data loaded locally!', 'success');
      global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason: 'demo-data' } }));
    });

    document.getElementById('btn-hero-import')?.addEventListener('click', () => {
      global.ExpenseApp?.navigateTo('live-sms');
    });
  }

  global.ExpenseDashboard = {
    init,
    renderDashboardView,
    updateLiveSmsMetricsUI
  };
})(window);
