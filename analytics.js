/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: analytics.js
 * Purpose: Comprehensive Analytics Engine including Month Comparison Engine
 *          (MoM, YoY, vs Average), Multi-Chart Trends, Merchant Analytics,
 *          GitHub-Style Daily Spending & Frequency Heatmap, and Day/Week/Month
 *          Financial Calendar.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  let _calMode = 'month';
  let _calCursor = new Date();
  let _calSelectedIso = null;

  /* --------------------------------------------------------------------------
     MONTH COMPARISON ENGINE (MoM, YoY, vs Monthly Average)
     ----------------------------------------------------------------------- */

  async function computeMonthComparisons(baseMonthKey = null, tagFilter = 'all') {
    const activeMonth = baseMonthKey || DB().getCurrentMonthKey();
    const [yStr, mStr] = activeMonth.split('-');
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;

    const prevDate = new Date(year, monthIdx - 1, 1);
    const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const lastYearKey = `${year - 1}-${mStr}`;

    let txs = await DB().getAll('transactions');
    if (tagFilter && tagFilter !== 'all') {
      txs = txs.filter((t) => (t.tags || []).includes(tagFilter));
    }

    const sumMonth = (key) => {
      let inc = 0;
      let exp = 0;
      txs.filter((t) => String(t.date || '').startsWith(key)).forEach((t) => {
        if (t.type === 'income') inc += Number(t.amount) || 0;
        else if (t.type === 'expense') exp += Number(t.amount) || 0;
      });
      return { income: inc, expense: exp, savings: inc - exp };
    };

    const current = sumMonth(activeMonth);
    const previous = sumMonth(prevMonthKey);
    const sameLastYear = sumMonth(lastYearKey);

    // Compute historical monthly average across all other months with activity
    const otherMonthBuckets = {};
    txs.forEach((t) => {
      const k = String(t.date || '').slice(0, 7);
      if (!k || k === activeMonth) return;
      if (!otherMonthBuckets[k]) otherMonthBuckets[k] = { income: 0, expense: 0 };
      if (t.type === 'income') otherMonthBuckets[k].income += Number(t.amount) || 0;
      else if (t.type === 'expense') otherMonthBuckets[k].expense += Number(t.amount) || 0;
    });
    const otherKeys = Object.keys(otherMonthBuckets);
    const avgIncome = otherKeys.length
      ? otherKeys.reduce((s, k) => s + otherMonthBuckets[k].income, 0) / otherKeys.length
      : 0;
    const avgExpense = otherKeys.length
      ? otherKeys.reduce((s, k) => s + otherMonthBuckets[k].expense, 0) / otherKeys.length
      : 0;

    const calcDelta = (curVal, baseVal) => {
      const diff = curVal - baseVal;
      const pct = baseVal > 0 ? (diff / baseVal) * 100 : (curVal > 0 ? 100 : 0);
      return { curVal, baseVal, diff, pct };
    };

    return {
      activeMonth,
      prevMonthKey,
      lastYearKey,
      current,
      vsPrevious: calcDelta(current.expense, previous.expense),
      vsLastYear: calcDelta(current.expense, sameLastYear.expense),
      vsAverage: calcDelta(current.expense, avgExpense),
      incomeVsPrevious: calcDelta(current.income, previous.income),
      avgIncome,
      avgExpense
    };
  }

  function renderComparisonCards(containerId, comp, currency) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const makeCard = (title, subtitle, deltaObj) => {
      const isUp = deltaObj.diff > 0;
      const isFlat = Math.abs(deltaObj.diff) < 0.01;
      const badgeCls = isFlat ? 'badge-neutral' : isUp ? 'badge-danger-soft' : 'badge-success-soft';
      const arrow = isFlat ? '—' : isUp ? '▲ Increase' : '▼ Decrease';
      const sign = deltaObj.diff > 0 ? '+' : '';
      return `
        <div class="sub-panel">
          <div class="toolbar-row">
            <strong>${DB().escapeHtml(title)}</strong>
            <span class="badge ${badgeCls}">${arrow}</span>
          </div>
          <span class="text-xs text-muted">${DB().escapeHtml(subtitle)}</span>
          <div class="kpi-value" style="font-size:1.25rem;">
            ${sign}${DB().formatCurrency(deltaObj.diff, currency)}
          </div>
          <div class="text-xs text-muted">
            Current: ${DB().formatCurrency(deltaObj.curVal, currency)} vs Baseline: ${DB().formatCurrency(deltaObj.baseVal, currency)}
            (${sign}${deltaObj.pct.toFixed(1)}%)
          </div>
        </div>
      `;
    };

    container.innerHTML = [
      makeCard('Current vs Previous Month', `${comp.activeMonth} vs ${comp.prevMonthKey}`, comp.vsPrevious),
      makeCard('Current vs Same Month Last Year', `${comp.activeMonth} vs ${comp.lastYearKey}`, comp.vsLastYear),
      makeCard('Current vs Monthly Average', `${comp.activeMonth} vs Historical Avg`, comp.vsAverage),
      makeCard('Monthly Income vs Previous', `${comp.activeMonth} vs ${comp.prevMonthKey}`, {
        ...comp.incomeVsPrevious
      })
    ].join('');
  }

  /* --------------------------------------------------------------------------
     MERCHANT ANALYTICS
     ----------------------------------------------------------------------- */

  function renderMerchantAnalytics(containerId, expenses, currency) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const byMerchant = {};
    expenses.forEach((t) => {
      const name = String(t.merchant || 'General').trim();
      if (!byMerchant[name]) byMerchant[name] = { name, total: 0, count: 0, lastDate: t.date };
      byMerchant[name].total += Number(t.amount) || 0;
      byMerchant[name].count += 1;
      if (t.date > byMerchant[name].lastDate) byMerchant[name].lastDate = t.date;
    });

    const list = Object.values(byMerchant);
    const topSpend = [...list].sort((a, b) => b.total - a.total).slice(0, 7);
    const mostFrequent = [...list].sort((a, b) => b.count - a.count || b.total - a.total).slice(0, 7);

    container.innerHTML = `
      <div>
        <h4 class="mb-sm">Highest Spending Merchants</h4>
        <div class="chart-container" style="height:260px;">
          <canvas id="chart-merchant-trends" aria-label="Highest Spending Merchants Chart"></canvas>
        </div>
      </div>
      <div>
        <h4 class="mb-sm">Most Frequent Merchants &amp; Ticket Average</h4>
        ${mostFrequent.length ? `
          <table class="data-table">
            <thead>
              <tr><th>Merchant</th><th>Visits</th><th>Avg Spend</th><th>Total</th></tr>
            </thead>
            <tbody>
              ${mostFrequent.map((m) => `
                <tr>
                  <td><strong>${DB().escapeHtml(m.name)}</strong></td>
                  <td><span class="badge badge-primary-soft">${m.count}x</span></td>
                  <td>${DB().formatCurrency(m.total / m.count, currency)}</td>
                  <td><strong>${DB().formatCurrency(m.total, currency)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<p class="text-muted text-sm">No merchant expense data available for this selection.</p>'}
      </div>
    `;

    global.ExpenseCharts?.renderHorizontalBarChart(
      'chart-merchant-trends',
      topSpend.map((m) => m.name),
      topSpend.map((m) => m.total),
      'Total Spend',
      currency
    );
  }

  /* --------------------------------------------------------------------------
     GITHUB-STYLE DAILY SPENDING & FREQUENCY HEATMAP
     ----------------------------------------------------------------------- */

  function renderHeatmap(txs, currency) {
    const yearSel = document.getElementById('heatmap-year-select');
    const metricSel = document.getElementById('heatmap-metric-select');
    const container = document.getElementById('heatmap-container');
    if (!container) return;

    const currentYear = new Date().getFullYear();
    const years = Array.from(new Set([currentYear, ...txs.map((t) => Number(String(t.date || '').slice(0, 4))).filter(Boolean)]))
      .sort((a, b) => b - a);

    if (yearSel && yearSel.options.length !== years.length) {
      const prev = yearSel.value;
      yearSel.innerHTML = years.map((y) => `<option value="${y}">${y}</option>`).join('');
      yearSel.value = prev && years.includes(Number(prev)) ? prev : String(currentYear);
    }

    const selectedYear = Number(yearSel?.value || currentYear);
    const metric = metricSel?.value || 'amount';

    const dailyMap = {};
    txs.forEach((t) => {
      if (!String(t.date || '').startsWith(String(selectedYear))) return;
      if (!dailyMap[t.date]) dailyMap[t.date] = { amount: 0, count: 0 };
      if (t.type === 'expense') dailyMap[t.date].amount += Number(t.amount) || 0;
      dailyMap[t.date].count += 1;
    });

    const values = Object.values(dailyMap).map((d) => d[metric]).filter((v) => v > 0);
    const maxVal = values.length ? Math.max(...values) : 1;

    const start = new Date(selectedYear, 0, 1);
    const end = new Date(selectedYear, 11, 31);
    const cellsHtml = [];

    // Align start to Sunday so rows represent Sun–Sat like GitHub
    const padDays = start.getDay();
    for (let p = 0; p < padDays; p += 1) {
      cellsHtml.push('<div class="heatmap-cell" style="opacity:0;pointer-events:none;"></div>');
    }

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const iso = DB().toIsoDate(d);
      const entry = dailyMap[iso] || { amount: 0, count: 0 };
      const val = entry[metric];
      let level = 0;
      if (val > 0) {
        const ratio = val / maxVal;
        if (ratio > 0.75) level = 4;
        else if (ratio > 0.5) level = 3;
        else if (ratio > 0.25) level = 2;
        else level = 1;
      }
      const title = `${iso}: ${DB().formatCurrency(entry.amount, currency)} (${entry.count} txns)`;
      cellsHtml.push(`<div class="heatmap-cell" data-level="${level}" title="${DB().escapeHtml(title)}"></div>`);
    }

    container.innerHTML = `
      <div class="heatmap-grid" role="img" aria-label="Spending activity heatmap for ${selectedYear}">
        ${cellsHtml.join('')}
      </div>
      <div class="heatmap-legend">
        <span>Less</span>
        <span class="heatmap-cell" data-level="0"></span>
        <span class="heatmap-cell" data-level="1"></span>
        <span class="heatmap-cell" data-level="2"></span>
        <span class="heatmap-cell" data-level="3"></span>
        <span class="heatmap-cell" data-level="4"></span>
        <span>More (${metric === 'amount' ? 'Daily Spend' : 'Tx Count'} in ${selectedYear})</span>
      </div>
    `;
  }

  /* --------------------------------------------------------------------------
     MAIN ANALYTICS VIEW RENDERER
     ----------------------------------------------------------------------- */

  async function renderAnalyticsView() {
    const period = document.getElementById('analytics-period-filter')?.value || '12m';
    const tagFilter = document.getElementById('analytics-tag-filter')?.value || 'all';

    const [allTxs, categories, settings, comp, health, forecast] = await Promise.all([
      DB().getAll('transactions'),
      DB().getAll('categories'),
      DB().getAllSettingsMap(),
      computeMonthComparisons(null, tagFilter),
      global.ExpenseFinancialHealth.computeHealthScore(),
      global.ExpenseForecast.computeForecast()
    ]);

    const currency = settings.currency || 'INR';
    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));

    let txs = tagFilter === 'all'
      ? allTxs
      : allTxs.filter((t) => (t.tags || []).includes(tagFilter));

    const now = new Date();
    let cutoffIso = '';
    if (period === '6m') {
      cutoffIso = DB().toIsoDate(new Date(now.getFullYear(), now.getMonth() - 5, 1));
    } else if (period === '12m') {
      cutoffIso = DB().toIsoDate(new Date(now.getFullYear(), now.getMonth() - 11, 1));
    } else if (period === 'ytd') {
      cutoffIso = `${now.getFullYear()}-01-01`;
    }
    if (cutoffIso) txs = txs.filter((t) => t.date >= cutoffIso);

    // 1. Month Comparison & Financial Health Factors
    renderComparisonCards('month-comparison-container', comp, currency);
    global.ExpenseFinancialHealth.renderFactorsBreakdown('health-factors-breakdown', health);

    // 2. Monthly Income, Expense & Savings Chart
    const monthlyMap = {};
    txs.forEach((t) => {
      const k = String(t.date || '').slice(0, 7);
      if (!k) return;
      if (!monthlyMap[k]) monthlyMap[k] = { income: 0, expense: 0 };
      if (t.type === 'income') monthlyMap[k].income += Number(t.amount) || 0;
      else if (t.type === 'expense') monthlyMap[k].expense += Number(t.amount) || 0;
    });
    const sortedMonthKeys = Object.keys(monthlyMap).sort();
    const mLabels = sortedMonthKeys.map((k) => {
      const [yy, mm] = k.split('-');
      return new Date(Number(yy), Number(mm) - 1, 1).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
    });
    const mInc = sortedMonthKeys.map((k) => monthlyMap[k].income);
    const mExp = sortedMonthKeys.map((k) => monthlyMap[k].expense);
    const mSav = sortedMonthKeys.map((k) => monthlyMap[k].income - monthlyMap[k].expense);

    global.ExpenseCharts?.renderIncomeExpenseSavingsChart(
      'chart-analytics-income-expense',
      mLabels,
      mInc,
      mExp,
      mSav,
      currency
    );

    // 3. Category Breakdown Pie & Stacked Category Trends
    const expenses = txs.filter((t) => t.type === 'expense');
    const catTotals = {};
    expenses.forEach((t) => {
      catTotals[t.categoryId] = (catTotals[t.categoryId] || 0) + (Number(t.amount) || 0);
    });
    const sortedCats = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);

    global.ExpenseCharts?.renderCategoryChart(
      'chart-analytics-pie',
      sortedCats.map(([cid]) => catMap[cid]?.name || 'Misc'),
      sortedCats.map(([, val]) => val),
      sortedCats.map(([cid]) => catMap[cid]?.color || '#64748b'),
      'pie',
      currency
    );

    const top5CatIds = sortedCats.slice(0, 5).map(([cid]) => cid);
    const stackedDatasets = top5CatIds.map((cid) => {
      const cat = catMap[cid] || { name: 'Misc', color: '#64748b' };
      return {
        label: cat.name,
        backgroundColor: cat.color,
        borderRadius: 4,
        data: sortedMonthKeys.map((mKey) =>
          expenses
            .filter((t) => t.categoryId === cid && String(t.date || '').startsWith(mKey))
            .reduce((s, t) => s + (Number(t.amount) || 0), 0)
        )
      };
    });
    global.ExpenseCharts?.renderStackedCategoryTrends(
      'chart-analytics-category-trends',
      mLabels,
      stackedDatasets,
      currency
    );

    // 4. Cash Flow Forecast Chart
    global.ExpenseCharts?.renderForecastChart(
      'chart-analytics-forecast',
      forecast.chart.labels,
      forecast.chart.actualSeries,
      forecast.chart.projectedSeries,
      currency
    );

    // 5. Merchant Analytics & GitHub-Style Heatmap
    renderMerchantAnalytics('merchant-analytics-container', expenses, currency);
    renderHeatmap(allTxs, currency);
  }

  /* --------------------------------------------------------------------------
     FINANCIAL CALENDAR VIEW (DAY / WEEK / MONTH)
     ----------------------------------------------------------------------- */

  async function renderCalendarView() {
    const [txs, subs, categories, settings] = await Promise.all([
      DB().getAll('transactions'),
      DB().getAll('subscriptions'),
      DB().getAll('categories'),
      DB().getAllSettingsMap()
    ]);

    const currency = settings.currency || 'INR';
    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    const container = document.getElementById('calendar-container');
    const labelEl = document.getElementById('calendar-period-label');
    if (!container) return;

    const todayIso = DB().toIsoDate(new Date());
    if (!_calSelectedIso) _calSelectedIso = todayIso;

    // Group events by ISO date
    const eventsByDate = {};
    const ensureDay = (iso) => {
      if (!eventsByDate[iso]) eventsByDate[iso] = { txs: [], subs: [], income: 0, expense: 0 };
      return eventsByDate[iso];
    };

    txs.forEach((t) => {
      const d = ensureDay(t.date);
      d.txs.push(t);
      if (t.type === 'income') d.income += Number(t.amount) || 0;
      else if (t.type === 'expense') d.expense += Number(t.amount) || 0;
    });

    subs.filter((s) => s.active !== false).forEach((s) => {
      if (s.nextRenewalDate) ensureDay(s.nextRenewalDate).subs.push(s);
    });

    if (_calMode === 'month') {
      const y = _calCursor.getFullYear();
      const m = _calCursor.getMonth();
      if (labelEl) {
        labelEl.textContent = _calCursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      }
      const firstDay = new Date(y, m, 1).getDay();
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

      let html = '<div class="calendar-grid">';
      weekdays.forEach((w) => {
        html += `<div class="calendar-weekday">${w}</div>`;
      });
      for (let i = 0; i < firstDay; i += 1) {
        html += '<div></div>';
      }
      for (let day = 1; day <= daysInMonth; day += 1) {
        const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const ev = eventsByDate[iso];
        const isToday = iso === todayIso;
        const isSelected = iso === _calSelectedIso;
        html += `
          <div class="calendar-day ${isToday ? 'calendar-day-today' : ''} ${isSelected ? 'calendar-day-selected' : ''}" data-cal-date="${iso}" tabindex="0">
            <div class="toolbar-row">
              <strong>${day}</strong>
              <div>
                ${ev?.expense > 0 ? '<span class="dot dot-expense"></span>' : ''}
                ${ev?.income > 0 ? '<span class="dot dot-income"></span>' : ''}
                ${ev?.subs?.length ? '<span class="dot dot-sub"></span>' : ''}
              </div>
            </div>
            <div class="text-xs">
              ${ev?.expense > 0 ? `<div class="text-danger">-${DB().formatCurrency(ev.expense, currency)}</div>` : ''}
              ${ev?.income > 0 ? `<div class="text-success">+${DB().formatCurrency(ev.income, currency)}</div>` : ''}
              ${ev?.subs?.length ? `<div class="text-primary">${ev.subs.length} bill(s)</div>` : ''}
            </div>
          </div>
        `;
      }
      html += '</div>';
      container.innerHTML = html;
    } else if (_calMode === 'week') {
      const start = new Date(_calCursor);
      start.setDate(start.getDate() - start.getDay());
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      if (labelEl) {
        labelEl.textContent = `${DB().toIsoDate(start)} → ${DB().toIsoDate(end)}`;
      }
      const rows = [];
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const iso = DB().toIsoDate(d);
        const ev = eventsByDate[iso];
        rows.push(`
          <div class="list-row ${iso === _calSelectedIso ? 'calendar-day-selected' : ''}" data-cal-date="${iso}" style="cursor:pointer;">
            <div>
              <strong>${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</strong>
              <div class="text-xs text-muted">${ev ? `${ev.txs.length} txns • ${ev.subs.length} renewals` : 'No scheduled items'}</div>
            </div>
            <div>
              ${ev?.income ? `<span class="text-success">+${DB().formatCurrency(ev.income, currency)}</span> ` : ''}
              ${ev?.expense ? `<span class="text-danger">-${DB().formatCurrency(ev.expense, currency)}</span>` : ''}
            </div>
          </div>
        `);
      }
      container.innerHTML = `<div class="list-stack">${rows.join('')}</div>`;
    } else {
      // Day view
      const iso = DB().toIsoDate(_calCursor);
      _calSelectedIso = iso;
      if (labelEl) {
        labelEl.textContent = _calCursor.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      }
      const ev = eventsByDate[iso] || { txs: [], subs: [], income: 0, expense: 0 };
      container.innerHTML = `
        <div class="list-stack">
          <div class="toolbar-row">
            <h4>Activity for ${iso}</h4>
            <div>
              <span class="badge badge-success-soft">In: ${DB().formatCurrency(ev.income, currency)}</span>
              <span class="badge badge-danger-soft">Out: ${DB().formatCurrency(ev.expense, currency)}</span>
            </div>
          </div>
          ${ev.txs.map((t) => {
            const c = catMap[t.categoryId] || { icon: '📦', name: 'Misc' };
            return `
              <div class="list-row">
                <span>${DB().escapeHtml(c.icon)} <strong>${DB().escapeHtml(t.merchant)}</strong> (${DB().escapeHtml(c.name)})</span>
                <strong class="${t.type === 'income' ? 'text-success' : 'text-danger'}">${DB().formatCurrency(t.amount, currency)}</strong>
              </div>
            `;
          }).join('') || '<p class="text-muted text-sm">No transactions on this day.</p>'}
        </div>
      `;
    }

    container.querySelectorAll('[data-cal-date]').forEach((el) => {
      el.addEventListener('click', () => {
        _calSelectedIso = el.getAttribute('data-cal-date');
        renderCalendarDayDetails(_calSelectedIso, eventsByDate[_calSelectedIso], catMap, currency);
        container.querySelectorAll('[data-cal-date]').forEach((n) => n.classList.toggle('calendar-day-selected', n === el));
      });
    });

    renderCalendarDayDetails(_calSelectedIso, eventsByDate[_calSelectedIso], catMap, currency);
  }

  function renderCalendarDayDetails(iso, ev, catMap, currency) {
    const panel = document.getElementById('calendar-day-details');
    if (!panel) return;

    const data = ev || { txs: [], subs: [], income: 0, expense: 0 };
    panel.innerHTML = `
      <h3>${DB().escapeHtml(iso)}</h3>
      <div class="toolbar-row mt-sm">
        <span class="text-success text-sm">In: +${DB().formatCurrency(data.income, currency)}</span>
        <span class="text-danger text-sm">Out: -${DB().formatCurrency(data.expense, currency)}</span>
      </div>
      <hr class="divider" />
      <h4 class="text-sm">Transactions (${data.txs.length})</h4>
      <div class="list-stack mt-sm">
        ${data.txs.map((t) => {
          const c = catMap[t.categoryId] || { icon: '📦', name: 'Misc' };
          return `
            <div class="list-row">
              <div>
                <strong>${DB().escapeHtml(c.icon)} ${DB().escapeHtml(t.merchant)}</strong>
                <div class="text-xs text-muted">${DB().escapeHtml(c.name)}</div>
              </div>
              <strong class="${t.type === 'income' ? 'text-success' : 'text-danger'}">${DB().formatCurrency(t.amount, currency)}</strong>
            </div>
          `;
        }).join('') || '<p class="text-muted text-xs">No transactions logged.</p>'}
      </div>
      ${data.subs.length ? `
        <h4 class="text-sm mt-md">Scheduled Subscriptions / Bills</h4>
        <div class="list-stack mt-sm">
          ${data.subs.map((s) => `
            <div class="list-row">
              <strong>🔄 ${DB().escapeHtml(s.name)}</strong>
              <span>${DB().formatCurrency(s.amount, currency)}</span>
            </div>
          `).join('')}
        </div>
      ` : ''}
    `;
  }

  function init() {
    document.getElementById('analytics-period-filter')?.addEventListener('change', renderAnalyticsView);
    document.getElementById('analytics-tag-filter')?.addEventListener('change', renderAnalyticsView);
    document.getElementById('heatmap-year-select')?.addEventListener('change', renderAnalyticsView);
    document.getElementById('heatmap-metric-select')?.addEventListener('change', renderAnalyticsView);

    // Calendar Controls
    document.querySelectorAll('[data-cal-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        _calMode = btn.getAttribute('data-cal-mode');
        document.querySelectorAll('[data-cal-mode]').forEach((b) => b.classList.toggle('active', b === btn));
        renderCalendarView();
      });
    });

    document.getElementById('btn-cal-prev')?.addEventListener('click', () => {
      if (_calMode === 'month') _calCursor.setMonth(_calCursor.getMonth() - 1);
      else if (_calMode === 'week') _calCursor.setDate(_calCursor.getDate() - 7);
      else _calCursor.setDate(_calCursor.getDate() - 1);
      renderCalendarView();
    });

    document.getElementById('btn-cal-next')?.addEventListener('click', () => {
      if (_calMode === 'month') _calCursor.setMonth(_calCursor.getMonth() + 1);
      else if (_calMode === 'week') _calCursor.setDate(_calCursor.getDate() + 7);
      else _calCursor.setDate(_calCursor.getDate() + 1);
      renderCalendarView();
    });

    document.getElementById('btn-cal-today')?.addEventListener('click', () => {
      _calCursor = new Date();
      _calSelectedIso = DB().toIsoDate(_calCursor);
      renderCalendarView();
    });
  }

  global.ExpenseAnalytics = {
    init,
    computeMonthComparisons,
    renderAnalyticsView,
    renderCalendarView
  };
})(window);
