/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: financial-health.js
 * Purpose: Local Financial Health Score Engine (0–100) evaluating 5 weighted
 *          pillars: Savings Rate, Debt Ratio, Budget Discipline, Emergency
 *          Fund Status, and Subscription Burden. Assigns Poor / Fair / Good /
 *          Excellent rating and renders factor breakdown cards.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  /**
   * Computes a deterministic 0–100 Financial Health Score from on-device data.
   */
  async function computeHealthScore(monthKey = null) {
    const activeMonth = monthKey || DB().getCurrentMonthKey();

    const [txs, netWorth, budgetEval, subSummary, goals] = await Promise.all([
      DB().getAll('transactions'),
      global.ExpenseNetWorth.computeNetWorthSummary(),
      global.ExpenseBudgets.evaluateBudgets(activeMonth),
      global.ExpenseSubscriptions.getSubscriptionSummary(),
      DB().getAll('goals')
    ]);

    const monthTxs = txs.filter((t) => String(t.date || '').startsWith(activeMonth));
    let monthIncome = 0;
    let monthExpense = 0;

    monthTxs.forEach((t) => {
      if (t.type === 'income') monthIncome += Number(t.amount) || 0;
      else if (t.type === 'expense') monthExpense += Number(t.amount) || 0;
    });

    // If current month has zero data yet, fall back to latest active month for meaningful baseline
    if (monthIncome === 0 && monthExpense === 0 && txs.length > 0) {
      const latestDate = [...txs].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]?.date;
      const fallbackMonth = latestDate ? latestDate.slice(0, 7) : activeMonth;
      txs.filter((t) => String(t.date || '').startsWith(fallbackMonth)).forEach((t) => {
        if (t.type === 'income') monthIncome += Number(t.amount) || 0;
        else if (t.type === 'expense') monthExpense += Number(t.amount) || 0;
      });
    }

    // Factor 1: Savings Rate (Max 30 points)
    let savingsRatePct = 0;
    let savingsPts = 12;
    if (monthIncome > 0) {
      savingsRatePct = ((monthIncome - monthExpense) / monthIncome) * 100;
      if (savingsRatePct >= 30) savingsPts = 30;
      else if (savingsRatePct >= 20) savingsPts = 25;
      else if (savingsRatePct >= 10) savingsPts = 18;
      else if (savingsRatePct > 0) savingsPts = 12;
      else savingsPts = 3;
    } else if (txs.length === 0) {
      savingsPts = 15;
    }

    // Factor 2: Debt-to-Asset Ratio (Max 20 points)
    const assets = Math.max(1, netWorth.totalAssets);
    const debtRatioPct = netWorth.totalAssets > 0
      ? (netWorth.totalLiabilities / assets) * 100
      : (netWorth.totalLiabilities > 0 ? 100 : 0);
    let debtPts = 20;
    if (debtRatioPct <= 15) debtPts = 20;
    else if (debtRatioPct <= 35) debtPts = 16;
    else if (debtRatioPct <= 60) debtPts = 11;
    else if (debtRatioPct <= 90) debtPts = 6;
    else debtPts = 2;

    // Factor 3: Budget Discipline (Max 20 points)
    let budgetPts = 14;
    let budgetDetail = 'No budgets set';
    if (budgetEval.items.length > 0) {
      const greenCount = budgetEval.items.filter((b) => b.status === 'green').length;
      const amberCount = budgetEval.items.filter((b) => b.status === 'amber').length;
      const ratio = (greenCount + amberCount * 0.5) / budgetEval.items.length;
      budgetPts = Math.round(ratio * 20);
      budgetDetail = `${greenCount}/${budgetEval.items.length} budgets within target`;
    }

    // Factor 4: Emergency Fund Status (Max 20 points)
    const emergencyGoalSaved = goals
      .filter((g) => /emergency/i.test(g.name))
      .reduce((s, g) => s + (Number(g.currentAmount) || 0), 0);
    const emergencyReserve = Math.max(netWorth.liquidCashAndSavings, emergencyGoalSaved);
    const monthlyBaselineSpend = Math.max(1, monthExpense || 25000);
    const runwayMonths = emergencyReserve / monthlyBaselineSpend;
    let emergencyPts = 6;
    if (runwayMonths >= 6) emergencyPts = 20;
    else if (runwayMonths >= 3) emergencyPts = 15;
    else if (runwayMonths >= 1.5) emergencyPts = 10;
    else if (runwayMonths >= 0.5) emergencyPts = 6;
    else emergencyPts = 2;

    // Factor 5: Subscription Burden (Max 10 points)
    const subRatioPct = monthIncome > 0
      ? (subSummary.monthlyTotal / monthIncome) * 100
      : (subSummary.monthlyTotal > 0 ? 8 : 0);
    let subPts = 10;
    if (subRatioPct <= 3) subPts = 10;
    else if (subRatioPct <= 6) subPts = 8;
    else if (subRatioPct <= 10) subPts = 5;
    else subPts = 2;

    const totalScore = Math.max(0, Math.min(100, Math.round(savingsPts + debtPts + budgetPts + emergencyPts + subPts)));

    let rating = 'Fair';
    let badgeClass = 'badge-warning-soft';
    if (totalScore >= 80) {
      rating = 'Excellent';
      badgeClass = 'badge-success-soft';
    } else if (totalScore >= 60) {
      rating = 'Good';
      badgeClass = 'badge-primary-soft';
    } else if (totalScore < 40) {
      rating = 'Poor';
      badgeClass = 'badge-danger-soft';
    }

    const factors = [
      {
        name: 'Savings Rate',
        score: savingsPts,
        max: 30,
        metric: `${savingsRatePct.toFixed(1)}% of monthly income`,
        status: savingsPts >= 20 ? 'green' : savingsPts >= 12 ? 'amber' : 'red'
      },
      {
        name: 'Debt Ratio',
        score: debtPts,
        max: 20,
        metric: `${debtRatioPct.toFixed(1)}% liabilities-to-assets`,
        status: debtPts >= 15 ? 'green' : debtPts >= 10 ? 'amber' : 'red'
      },
      {
        name: 'Budget Discipline',
        score: budgetPts,
        max: 20,
        metric: budgetDetail,
        status: budgetPts >= 15 ? 'green' : budgetPts >= 10 ? 'amber' : 'red'
      },
      {
        name: 'Emergency Fund Status',
        score: emergencyPts,
        max: 20,
        metric: `${runwayMonths.toFixed(1)} months expense runway`,
        status: emergencyPts >= 15 ? 'green' : emergencyPts >= 10 ? 'amber' : 'red'
      },
      {
        name: 'Subscription Burden',
        score: subPts,
        max: 10,
        metric: `${subRatioPct.toFixed(1)}% of income`,
        status: subPts >= 8 ? 'green' : subPts >= 5 ? 'amber' : 'red'
      }
    ];

    return {
      score: totalScore,
      rating,
      badgeClass,
      factors
    };
  }

  function renderFactorsBreakdown(containerId, healthResult) {
    const container = document.getElementById(containerId);
    if (!container || !healthResult) return;

    container.innerHTML = healthResult.factors.map((f) => {
      const pct = (f.score / f.max) * 100;
      return `
        <div class="sub-panel">
          <div class="toolbar-row">
            <strong>${DB().escapeHtml(f.name)}</strong>
            <span class="badge badge-neutral">${f.score} / ${f.max}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill status-${f.status}" style="width:${pct}%;"></div>
          </div>
          <span class="text-xs text-muted">${DB().escapeHtml(f.metric)}</span>
        </div>
      `;
    }).join('');
  }

  global.ExpenseFinancialHealth = {
    computeHealthScore,
    renderFactorsBreakdown
  };
})(window);
