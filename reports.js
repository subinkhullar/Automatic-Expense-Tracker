/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: reports.js
 * Purpose: Financial Reports Engine (Daily, Weekly, Monthly, Quarterly, Yearly,
 *          Custom Range, Full Database) and 100% Local Professional PDF Export
 *          using jsPDF (including Application Branding, User Name, Profile
 *          Photo, Financial Summary, Embedded Charts, Category Breakdown,
 *          Budget Analysis, Top Merchants, Net Worth, Health Score, Insights,
 *          and Copyright Footer) plus CSV & JSON Report Exports.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;
  let _lastReportData = null;

  /**
   * Computes start & end ISO dates for Daily, Weekly, Monthly, Quarterly,
   * Yearly, or Custom report selections.
   */
  function resolvePeriodDates(periodType) {
    const now = new Date();
    const todayIso = DB().toIsoDate(now);

    if (periodType === 'daily') {
      return { from: todayIso, to: todayIso, label: `Daily (${todayIso})` };
    }
    if (periodType === 'weekly') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      return { from: DB().toIsoDate(start), to: todayIso, label: `Weekly (${DB().toIsoDate(start)} to ${todayIso})` };
    }
    if (periodType === 'monthly') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { from: DB().toIsoDate(start), to: DB().toIsoDate(end), label: `Monthly (${now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })})` };
    }
    if (periodType === 'quarterly') {
      const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
      const start = new Date(now.getFullYear(), qStartMonth, 1);
      const end = new Date(now.getFullYear(), qStartMonth + 3, 0);
      return { from: DB().toIsoDate(start), to: DB().toIsoDate(end), label: `Q${Math.floor(now.getMonth() / 3) + 1} ${now.getFullYear()}` };
    }
    if (periodType === 'yearly') {
      const start = new Date(now.getFullYear(), 0, 1);
      const end = new Date(now.getFullYear(), 11, 31);
      return { from: DB().toIsoDate(start), to: DB().toIsoDate(end), label: `Yearly (${now.getFullYear()})` };
    }

    const from = document.getElementById('report-date-from')?.value || todayIso;
    const to = document.getElementById('report-date-to')?.value || todayIso;
    return { from, to, label: `Custom (${from} to ${to})` };
  }

  /**
   * Builds the full structured financial report payload locally from IndexedDB.
   */
  async function buildReportData() {
    const periodType = document.getElementById('report-period-type')?.value || 'monthly';
    const scope = document.getElementById('report-scope')?.value || 'filtered';
    const catFilter = document.getElementById('report-filter-category')?.value || 'all';
    const accFilter = document.getElementById('report-filter-account')?.value || 'all';

    const resolved = resolvePeriodDates(periodType);
    const fromInput = document.getElementById('report-date-from');
    const toInput = document.getElementById('report-date-to');
    if (periodType !== 'custom') {
      if (fromInput) fromInput.value = resolved.from;
      if (toInput) toInput.value = resolved.to;
    }

    const from = scope === 'all' ? '1900-01-01' : (fromInput?.value || resolved.from);
    const to = scope === 'all' ? '2999-12-31' : (toInput?.value || resolved.to);

    const [profile, settings, allTxs, categories, accounts, budgetEval, netWorth, health, insights] = await Promise.all([
      DB().getProfile(),
      DB().getAllSettingsMap(),
      DB().getAll('transactions'),
      DB().getAll('categories'),
      DB().getAll('accounts'),
      global.ExpenseBudgets.evaluateBudgets(from.slice(0, 7)),
      global.ExpenseNetWorth.computeNetWorthSummary(),
      global.ExpenseFinancialHealth.computeHealthScore(from.slice(0, 7)),
      global.ExpenseForecast.generateLocalInsights(from.slice(0, 7))
    ]);

    const currency = settings.currency || 'INR';
    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    const accMap = Object.fromEntries(accounts.map((a) => [a.id, a]));

    const txs = allTxs.filter((t) => {
      if (scope !== 'all') {
        if (t.date < from || t.date > to) return false;
      }
      if (catFilter !== 'all' && t.categoryId !== catFilter) return false;
      if (accFilter !== 'all' && t.accountId !== accFilter && t.toAccountId !== accFilter) return false;
      return true;
    });

    let totalIncome = 0;
    let totalExpense = 0;
    const catTotals = {};
    const merchTotals = {};
    const dailyBuckets = {};

    txs.forEach((t) => {
      const amt = Number(t.amount) || 0;
      if (!dailyBuckets[t.date]) dailyBuckets[t.date] = { income: 0, expense: 0 };
      if (t.type === 'income') {
        totalIncome += amt;
        dailyBuckets[t.date].income += amt;
      } else if (t.type === 'expense') {
        totalExpense += amt;
        dailyBuckets[t.date].expense += amt;
        catTotals[t.categoryId] = (catTotals[t.categoryId] || 0) + amt;
        const m = String(t.merchant || 'General').trim();
        merchTotals[m] = (merchTotals[m] || 0) + amt;
      }
    });

    const netSavings = totalIncome - totalExpense;
    const savingsRate = totalIncome > 0 ? (netSavings / totalIncome) * 100 : 0;

    const categoryBreakdown = Object.entries(catTotals)
      .map(([cid, amt]) => ({
        id: cid,
        name: catMap[cid]?.name || 'Miscellaneous',
        icon: catMap[cid]?.icon || '📦',
        color: catMap[cid]?.color || '#64748b',
        amount: amt,
        sharePct: totalExpense > 0 ? (amt / totalExpense) * 100 : 0
      }))
      .sort((a, b) => b.amount - a.amount);

    const topMerchants = Object.entries(merchTotals)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);

    const sortedDates = Object.keys(dailyBuckets).sort();

    _lastReportData = {
      generatedAt: new Date().toISOString(),
      periodLabel: scope === 'all' ? 'Complete Vault History' : resolved.label,
      from,
      to,
      profile,
      currency,
      txs,
      catMap,
      accMap,
      summary: {
        totalIncome,
        totalExpense,
        netSavings,
        savingsRate,
        txCount: txs.length
      },
      dailySeries: {
        labels: sortedDates,
        income: sortedDates.map((d) => dailyBuckets[d].income),
        expense: sortedDates.map((d) => dailyBuckets[d].expense)
      },
      categoryBreakdown,
      topMerchants,
      budgetItems: budgetEval.items,
      netWorth,
      health,
      insights
    };

    return _lastReportData;
  }

  async function renderReportsView() {
    const r = await buildReportData();
    const container = document.getElementById('report-preview-container');
    if (!container) return;

    const c = r.currency;
    const avatarSrc = r.profile.photoDataUrl || DB().buildMonogramAvatar(r.profile.fullName);

    container.innerHTML = `
      <div class="toolbar-row">
        <div class="profile-hero-flex">
          <img src="${avatarSrc}" class="avatar-sm" alt="User avatar" />
          <div>
            <h2>AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR</h2>
            <p class="text-sm text-muted">
              Prepared for <strong>${DB().escapeHtml(r.profile.fullName)}</strong> • Period: <strong>${DB().escapeHtml(r.periodLabel)}</strong> (${r.summary.txCount} transactions)
            </p>
          </div>
        </div>
        <span class="badge badge-primary-soft">Health Score: ${r.health.score}/100 (${r.health.rating})</span>
      </div>

      <div class="kpi-grid kpi-grid-4">
        <div class="sub-panel">
          <span class="kpi-label">Income Summary</span>
          <strong class="kpi-value text-success">${DB().formatCurrency(r.summary.totalIncome, c)}</strong>
        </div>
        <div class="sub-panel">
          <span class="kpi-label">Expense Summary</span>
          <strong class="kpi-value text-danger">${DB().formatCurrency(r.summary.totalExpense, c)}</strong>
        </div>
        <div class="sub-panel">
          <span class="kpi-label">Savings Overview</span>
          <strong class="kpi-value">${DB().formatCurrency(r.summary.netSavings, c)}</strong>
          <span class="text-xs text-muted">Savings Rate: ${r.summary.savingsRate.toFixed(1)}%</span>
        </div>
        <div class="sub-panel">
          <span class="kpi-label">Net Worth Snapshot</span>
          <strong class="kpi-value text-primary">${DB().formatCurrency(r.netWorth.netWorth, c)}</strong>
          <span class="text-xs text-muted">Assets ${DB().formatCurrency(r.netWorth.totalAssets, c)}</span>
        </div>
      </div>

      <div class="charts-grid-2">
        <div class="sub-panel">
          <h4>Income vs Expense Trend</h4>
          <div class="chart-container" style="height:240px;">
            <canvas id="chart-report-income-expense"></canvas>
          </div>
        </div>
        <div class="sub-panel">
          <h4>Category Breakdown</h4>
          ${r.categoryBreakdown.length ? `
            <table class="data-table">
              <thead><tr><th>Category</th><th>Amount</th><th>Share</th></tr></thead>
              <tbody>
                ${r.categoryBreakdown.slice(0, 8).map((cat) => `
                  <tr>
                    <td>${DB().escapeHtml(cat.icon)} ${DB().escapeHtml(cat.name)}</td>
                    <td><strong>${DB().formatCurrency(cat.amount, c)}</strong></td>
                    <td>${cat.sharePct.toFixed(1)}%</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          ` : '<p class="text-muted text-sm">No expenses recorded in this period.</p>'}
        </div>
      </div>

      <div class="charts-grid-2">
        <div class="sub-panel">
          <h4>Budget Performance</h4>
          ${r.budgetItems.length ? r.budgetItems.map((b) => `
            <div class="list-row">
              <span>${DB().escapeHtml(b.icon)} ${DB().escapeHtml(b.label)}</span>
              <span><strong>${DB().formatCurrency(b.spent, c)}</strong> / ${DB().formatCurrency(b.limit, c)} (${b.pct.toFixed(0)}%)</span>
            </div>
          `).join('') : '<p class="text-muted text-sm">No budgets configured.</p>'}
        </div>

        <div class="sub-panel">
          <h4>Top Merchants</h4>
          ${r.topMerchants.length ? r.topMerchants.slice(0, 6).map((m) => `
            <div class="list-row">
              <strong>${DB().escapeHtml(m.name)}</strong>
              <span>${DB().formatCurrency(m.amount, c)}</span>
            </div>
          `).join('') : '<p class="text-muted text-sm">No merchant activity.</p>'}
        </div>
      </div>

      <div class="sub-panel">
        <h4>Local Financial Insights</h4>
        <ul>
          ${r.insights.map((ins) => `<li>${DB().escapeHtml(ins.icon)} ${DB().escapeHtml(ins.text)}</li>`).join('')}
        </ul>
      </div>

      <div class="text-xs text-muted text-center" style="border-top:1px solid var(--border-color);padding-top:12px;">
        (C) Copyright 2026 Subin Khullar. All rights reserved. • Generated 100% locally on your device.
      </div>
    `;

    global.ExpenseCharts?.renderTrendChart(
      'chart-report-income-expense',
      r.dailySeries.labels,
      r.dailySeries.income,
      r.dailySeries.expense,
      'area',
      c
    );
  }

  /**
   * Converts any profile avatar (JPEG, PNG, WebP, SVG data URI) into a crisp
   * PNG Data URL via Canvas so jsPDF can always embed it cleanly offline.
   */
  function rasterizeImageToPng(src, size = 120) {
    return new Promise((resolve) => {
      if (!src) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.beginPath();
          ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(img, 0, 0, size, size);
          resolve(canvas.toDataURL('image/png'));
        } catch (_) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  /**
   * Formats currency using ASCII-safe prefix for jsPDF Helvetica font
   * (since standard PDF Type1 Helvetica lacks the Unicode ₹ glyph).
   */
  function pdfCurrency(amount, currencyCode) {
    const num = Number(amount) || 0;
    const formatted = num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${currencyCode} ${formatted}`;
  }

  /**
   * Exports a multi-section branded PDF locally using jsPDF.
   */
  async function exportPdfReport() {
    const r = _lastReportData || await buildReportData();

    if (!global.jspdf || !global.jspdf.jsPDF) {
      DB().showToast('jsPDF not cached offline yet — opening system Print/Save as PDF.', 'warning');
      global.print();
      return;
    }

    const { jsPDF } = global.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    let y = 18;

    const addFooterAllPages = () => {
      const totalPages = doc.internal.getNumberOfPages();
      for (let p = 1; p <= totalPages; p += 1) {
        doc.setPage(p);
        doc.setDrawColor(210, 218, 230);
        doc.line(14, pageH - 14, pageW - 14, pageH - 14);
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        doc.text('(C) Copyright 2026 Subin Khullar. All rights reserved.', 14, pageH - 8);
        doc.text(`Page ${p} of ${totalPages}`, pageW - 14, pageH - 8, { align: 'right' });
      }
    };

    const ensureSpace = (neededMm = 20) => {
      if (y + neededMm > pageH - 22) {
        doc.addPage();
        y = 18;
      }
    };

    // Header Banner
    doc.setFillColor(37, 99, 235);
    doc.rect(0, 0, pageW, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR', 14, 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Financial Statement • ${r.periodLabel}`, 14, 21);
    doc.text(`User: ${r.profile.fullName} | Generated: ${new Date().toLocaleDateString()}`, 14, 28);

    // Embed User Profile Photo
    const avatarPng = await rasterizeImageToPng(
      r.profile.photoDataUrl || DB().buildMonogramAvatar(r.profile.fullName),
      128
    );
    if (avatarPng) {
      doc.addImage(avatarPng, 'PNG', pageW - 34, 6, 22, 22);
    }

    y = 44;
    doc.setTextColor(15, 23, 42);

    // 1. Financial Summary Box
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('1. Financial Summary & Health Score', 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Total Income: ${pdfCurrency(r.summary.totalIncome, r.currency)}`, 14, y);
    doc.text(`Total Expenses: ${pdfCurrency(r.summary.totalExpense, r.currency)}`, 110, y);
    y += 6;
    doc.text(`Net Savings: ${pdfCurrency(r.summary.netSavings, r.currency)} (${r.summary.savingsRate.toFixed(1)}%)`, 14, y);
    doc.text(`Financial Health Score: ${r.health.score}/100 (${r.health.rating})`, 110, y);
    y += 6;
    doc.text(`Net Worth: ${pdfCurrency(r.netWorth.netWorth, r.currency)} (Assets: ${pdfCurrency(r.netWorth.totalAssets, r.currency)} | Liabilities: ${pdfCurrency(r.netWorth.totalLiabilities, r.currency)})`, 14, y);
    y += 10;

    // 2. Embedded Income vs Expense Chart
    const chartImg = global.ExpenseCharts?.getChartImage('chart-report-income-expense');
    if (chartImg) {
      ensureSpace(64);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text('2. Income vs Expense Trend', 14, y);
      y += 4;
      doc.addImage(chartImg, 'PNG', 14, y, pageW - 28, 52);
      y += 58;
    }

    // 3. Category Breakdown
    ensureSpace(30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('3. Category Breakdown', 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    if (!r.categoryBreakdown.length) {
      doc.text('No expenses recorded in this period.', 14, y);
      y += 6;
    } else {
      r.categoryBreakdown.slice(0, 12).forEach((cat) => {
        ensureSpace(7);
        doc.text(`${cat.name}`, 16, y);
        doc.text(`${pdfCurrency(cat.amount, r.currency)} (${cat.sharePct.toFixed(1)}%)`, pageW - 16, y, { align: 'right' });
        y += 5.5;
      });
    }
    y += 4;

    // 4. Budget Analysis
    ensureSpace(26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('4. Budget Performance', 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    if (!r.budgetItems.length) {
      doc.text('No budgets configured.', 14, y);
      y += 6;
    } else {
      r.budgetItems.forEach((b) => {
        ensureSpace(7);
        doc.text(`${b.label} [${b.statusLabel}]`, 16, y);
        doc.text(`${pdfCurrency(b.spent, r.currency)} / ${pdfCurrency(b.limit, r.currency)} (${b.pct.toFixed(0)}%)`, pageW - 16, y, { align: 'right' });
        y += 5.5;
      });
    }
    y += 4;

    // 5. Top Merchants
    ensureSpace(26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('5. Top Merchants', 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    if (!r.topMerchants.length) {
      doc.text('No merchant data for this period.', 14, y);
      y += 6;
    } else {
      r.topMerchants.forEach((m) => {
        ensureSpace(7);
        doc.text(`${m.name}`, 16, y);
        doc.text(pdfCurrency(m.amount, r.currency), pageW - 16, y, { align: 'right' });
        y += 5.5;
      });
    }
    y += 4;

    // 6. Smart Local Insights
    ensureSpace(26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('6. On-Device Financial Insights', 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    r.insights.forEach((ins) => {
      ensureSpace(10);
      const wrapped = doc.splitTextToSize(`• ${ins.text}`, pageW - 32);
      doc.text(wrapped, 16, y);
      y += wrapped.length * 5;
    });

    addFooterAllPages();
    doc.save(`Financial_Report_${DB().toIsoDate(new Date())}.pdf`);
    DB().showToast('PDF financial report generated locally!', 'success');
  }

  function init() {
    document.getElementById('btn-report-generate')?.addEventListener('click', renderReportsView);
    document.getElementById('report-period-type')?.addEventListener('change', renderReportsView);
    document.getElementById('report-scope')?.addEventListener('change', renderReportsView);
    document.getElementById('report-filter-category')?.addEventListener('change', renderReportsView);
    document.getElementById('report-filter-account')?.addEventListener('change', renderReportsView);

    document.getElementById('btn-report-pdf')?.addEventListener('click', exportPdfReport);
    document.getElementById('btn-report-csv')?.addEventListener('click', async () => {
      const r = _lastReportData || await buildReportData();
      global.ExpenseTransactions.exportTransactionsCsv(r.txs);
    });
    document.getElementById('btn-report-json')?.addEventListener('click', async () => {
      const r = _lastReportData || await buildReportData();
      DB().downloadFile(JSON.stringify(r, null, 2), `financial_report_${DB().toIsoDate(new Date())}.json`);
      DB().showToast('Report JSON exported locally.', 'success');
    });
  }

  global.ExpenseReports = {
    init,
    buildReportData,
    renderReportsView,
    exportPdfReport
  };
})(window);
