/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: forecast.js
 * Purpose: 100% On-Device Financial Forecasting & Local Insights Engine.
 *          Generates Cash Flow Forecast, Savings Forecast, Balance Forecast,
 *          Projected Month-End Balance, and Human-Friendly Financial Insights.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  /**
   * Generates Cash Flow Forecast, Savings Forecast, Balance Forecast, and
   * Projected Month-End Balance from local transaction history & subscriptions.
   */
  async function computeForecast(monthKey = null) {
    const activeMonth = monthKey || DB().getCurrentMonthKey();
    const [yearStr, monthStr] = activeMonth.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr); // 1..12

    const [txs, accounts, subSummary] = await Promise.all([
      DB().getAll('transactions'),
      global.ExpenseAccounts?.recalculateAllBalances ? global.ExpenseAccounts.recalculateAllBalances() : Promise.resolve([]),
      global.ExpenseSubscriptions.getSubscriptionSummary()
    ]);

    // Current liquid balance across non-loan/non-investment operational accounts
    const currentLiquidBalance = accounts
      .filter((a) => ['cash', 'savings', 'current', 'wallet', 'credit_card'].includes(a.type))
      .reduce((s, a) => s + (Number(a.currentBalance) || 0), 0);

    // Month-to-date totals
    const monthTxs = txs.filter((t) => String(t.date || '').startsWith(activeMonth));
    let mtdIncome = 0;
    let mtdExpense = 0;
    monthTxs.forEach((t) => {
      if (t.type === 'income') mtdIncome += Number(t.amount) || 0;
      else if (t.type === 'expense') mtdExpense += Number(t.amount) || 0;
    });

    const daysInMonth = new Date(year, month, 0).getDate();
    const now = new Date();
    const isCurrentMonth = activeMonth === DB().getCurrentMonthKey();
    const elapsedDays = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth;
    const remainingDays = Math.max(0, daysInMonth - elapsedDays);

    // Daily variable spend burn rate (excluding large fixed Rent/EMI spikes if possible)
    const variableSpend = monthTxs
      .filter((t) => t.type === 'expense' && t.categoryId !== 'cat_rent' && t.categoryId !== 'cat_emi')
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const dailyBurnRate = variableSpend / elapsedDays;

    // Pending subscription renewals due before month-end
    const monthEndIso = `${activeMonth}-${String(daysInMonth).padStart(2, '0')}`;
    const todayIso = DB().toIsoDate(now);
    const pendingSubsThisMonth = isCurrentMonth
      ? subSummary.items
          .filter((s) => s.nextRenewalDate >= todayIso && s.nextRenewalDate <= monthEndIso)
          .reduce((sum, s) => sum + (Number(s.amount) || 0), 0)
      : 0;

    const projectedRemainingExpense = (dailyBurnRate * remainingDays) + pendingSubsThisMonth;
    const projectedMonthExpense = mtdExpense + projectedRemainingExpense;
    const projectedMonthSavings = mtdIncome - projectedMonthExpense;
    const projectedMonthEndBalance = currentLiquidBalance - projectedRemainingExpense;

    // Build 6-month historical + 3-month future balance & cash flow series
    const monthBuckets = {};
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets[k] = { income: 0, expense: 0, label: d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }) };
    }

    txs.forEach((t) => {
      const k = String(t.date || '').slice(0, 7);
      if (monthBuckets[k]) {
        if (t.type === 'income') monthBuckets[k].income += Number(t.amount) || 0;
        else if (t.type === 'expense') monthBuckets[k].expense += Number(t.amount) || 0;
      }
    });

    const histKeys = Object.keys(monthBuckets);
    const activeHist = histKeys.filter((k) => monthBuckets[k].income > 0 || monthBuckets[k].expense > 0);
    const avgMonthlyIncome = activeHist.length
      ? activeHist.reduce((s, k) => s + monthBuckets[k].income, 0) / activeHist.length
      : mtdIncome;
    const avgMonthlyExpense = activeHist.length
      ? activeHist.reduce((s, k) => s + monthBuckets[k].expense, 0) / activeHist.length
      : projectedMonthExpense;
    const avgMonthlySavings = avgMonthlyIncome - avgMonthlyExpense;

    // Reconstruct historical balance backwards from currentLiquidBalance
    const histBalances = new Array(histKeys.length).fill(0);
    let walkBal = currentLiquidBalance;
    for (let i = histKeys.length - 1; i >= 0; i -= 1) {
      histBalances[i] = Math.round(walkBal);
      const delta = monthBuckets[histKeys[i]].income - monthBuckets[histKeys[i]].expense;
      walkBal -= delta;
    }

    // 3-month forward projection
    const futureLabels = [];
    const futureBalances = [];
    let projBal = projectedMonthEndBalance;
    for (let f = 1; f <= 3; f += 1) {
      const d = new Date(now.getFullYear(), now.getMonth() + f, 1);
      futureLabels.push(d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }));
      projBal += avgMonthlySavings;
      futureBalances.push(Math.round(projBal));
    }

    const labels = [...histKeys.map((k) => monthBuckets[k].label), ...futureLabels];
    const actualSeries = [...histBalances, ...new Array(futureLabels.length).fill(null)];
    const projectedSeries = [
      ...new Array(Math.max(0, histBalances.length - 1)).fill(null),
      histBalances[histBalances.length - 1],
      ...futureBalances
    ];

    return {
      monthKey: activeMonth,
      currentLiquidBalance,
      mtdIncome,
      mtdExpense,
      dailyBurnRate,
      pendingSubsThisMonth,
      projectedMonthExpense,
      projectedMonthSavings,
      projectedMonthEndBalance,
      avgMonthlyIncome,
      avgMonthlyExpense,
      avgMonthlySavings,
      chart: {
        labels,
        actualSeries,
        projectedSeries
      }
    };
  }

  /**
   * Generates human-friendly financial insights locally from IndexedDB data.
   */
  async function generateLocalInsights(monthKey = null) {
    const activeMonth = monthKey || DB().getCurrentMonthKey();
    const [yearStr, monthStr] = activeMonth.split('-');
    const prevDate = new Date(Number(yearStr), Number(monthStr) - 2, 1);
    const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

    const [txs, categories, budgetEval, forecast, subSummary, currency] = await Promise.all([
      DB().getAll('transactions'),
      DB().getAll('categories'),
      global.ExpenseBudgets.evaluateBudgets(activeMonth),
      computeForecast(activeMonth),
      global.ExpenseSubscriptions.getSubscriptionSummary(),
      DB().getSetting('currency', 'INR')
    ]);

    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    const curExpenses = txs.filter((t) => t.type === 'expense' && String(t.date || '').startsWith(activeMonth));
    const prevExpenses = txs.filter((t) => t.type === 'expense' && String(t.date || '').startsWith(prevMonth));

    const insights = [];

    // 1. Category MoM percentage change insights (increases and decreases)
    const curByCat = {};
    const prevByCat = {};
    curExpenses.forEach((t) => { curByCat[t.categoryId] = (curByCat[t.categoryId] || 0) + (Number(t.amount) || 0); });
    prevExpenses.forEach((t) => { prevByCat[t.categoryId] = (prevByCat[t.categoryId] || 0) + (Number(t.amount) || 0); });

    const changes = [];
    Object.keys({ ...curByCat, ...prevByCat }).forEach((catId) => {
      const cAmt = curByCat[catId] || 0;
      const pAmt = prevByCat[catId] || 0;
      if (pAmt > 0 && cAmt > 0) {
        const pct = ((cAmt - pAmt) / pAmt) * 100;
        changes.push({ catId, name: catMap[catId]?.name || 'Other', pct, diff: cAmt - pAmt });
      }
    });

    changes.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    changes.slice(0, 2).forEach((ch) => {
      if (ch.pct >= 5) {
        insights.push({
          type: 'warning',
          icon: '📈',
          text: `You spent ${Math.round(ch.pct)}% more on ${ch.name} this month compared to last month.`
        });
      } else if (ch.pct <= -5) {
        insights.push({
          type: 'success',
          icon: '📉',
          text: `${ch.name} spending decreased by ${Math.abs(Math.round(ch.pct))}% compared to last month.`
        });
      }
    });

    // 2. Highest Spending Merchant
    const merchantTotals = {};
    curExpenses.forEach((t) => {
      const m = (t.merchant || 'General').trim();
      merchantTotals[m] = (merchantTotals[m] || 0) + (Number(t.amount) || 0);
    });
    const topMerchant = Object.entries(merchantTotals).sort((a, b) => b[1] - a[1])[0];
    if (topMerchant) {
      insights.push({
        type: 'info',
        icon: '🏪',
        text: `${topMerchant[0]} was your highest spending merchant this month (${DB().formatCurrency(topMerchant[1], currency)}).`
      });
    }

    // 3. Projected Monthly Savings Insight
    if (forecast.mtdIncome > 0 || forecast.mtdExpense > 0) {
      if (forecast.projectedMonthSavings >= 0) {
        insights.push({
          type: 'success',
          icon: '💰',
          text: `You are projected to save ${DB().formatCurrency(forecast.projectedMonthSavings, currency)} this month.`
        });
      } else {
        insights.push({
          type: 'danger',
          icon: '⚠️',
          text: `At your current spend rate, monthly expenses may exceed income by ${DB().formatCurrency(Math.abs(forecast.projectedMonthSavings), currency)}.`
        });
      }
    }

    // 4. Budget & Subscription Insights
    const overspent = budgetEval.items.find((b) => b.status === 'red');
    if (overspent) {
      insights.push({
        type: 'danger',
        icon: '🚨',
        text: `${overspent.label} has exceeded its limit (${overspent.pct.toFixed(0)}% utilized).`
      });
    }

    if (subSummary.dueSoonList.length > 0) {
      const nextSub = subSummary.dueSoonList[0];
      insights.push({
        type: 'warning',
        icon: '🔄',
        text: `${nextSub.name} (${DB().formatCurrency(nextSub.amount, currency)}) is due soon on ${nextSub.nextRenewalDate}.`
      });
    }

    if (!insights.length) {
      insights.push({
        type: 'info',
        icon: '✨',
        text: 'Add transactions or load sample FinTech data to generate personalized on-device insights.'
      });
    }

    await DB().setSetting('insightsGeneratedCount', insights.length);
    return insights;
  }

  global.ExpenseForecast = {
    computeForecast,
    generateLocalInsights
  };
})(window);
