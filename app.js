/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: app.js
 * Purpose: Master Application Orchestrator for index.html. Manages SPA View
 *          Routing, Global Search, Accessible Modals, PWA Install Prompt,
 *          Offline Status Indicators, Real-Time Cross-Module Sync, Privacy-First
 *          SMS Consent Flow, and the 9-Step Live SMS Tracking Workflow across
 *          Browser, PWA, Android WebView, Capacitor, Cordova, and TWA Modes.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  const VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: 'Your offline personal finance command center' },
    transactions: { title: 'Transactions', subtitle: 'Search, filter, categorize, and audit every entry' },
    accounts: { title: 'Accounts', subtitle: 'Multi-account balances, credit limits & running timelines' },
    budgets: { title: 'Budgets', subtitle: 'Monthly, category & custom caps with Green/Amber/Red alerts' },
    categories: { title: 'Categories & Tags', subtitle: 'Custom icons, colors, category merges & #tags' },
    subscriptions: { title: 'Subscriptions', subtitle: 'Recurring renewals, monthly/annual cost & due alerts' },
    goals: { title: 'Financial Goals', subtitle: 'Track savings targets & completion forecasts' },
    networth: { title: 'Net Worth', subtitle: 'Assets minus liabilities & month-wise wealth growth' },
    analytics: { title: 'Analytics & Heatmaps', subtitle: 'Comparisons, merchants, forecasting & 365-day heatmap' },
    calendar: { title: 'Financial Calendar', subtitle: 'Day, Week & Month view of cashflows and renewals' },
    reports: { title: 'Reports & PDF Export', subtitle: 'Daily to Yearly statements with local jsPDF export' },
    'live-sms': { title: 'Live SMS & Import', subtitle: 'On-device SMS extraction, statements & CSV/JSON/XML import' },
    settings: { title: 'Settings & Backup', subtitle: 'Preferences, PIN security, rules & full IndexedDB backup' }
  };

  let _currentView = 'dashboard';
  let _deferredInstallPrompt = null;
  let _closeSidebarFn = null;

  /* --------------------------------------------------------------------------
     VIEW NAVIGATION & DYNAMIC RENDERING
     ----------------------------------------------------------------------- */

  async function renderView(viewId) {
    if (viewId === 'dashboard') await global.ExpenseDashboard?.renderDashboardView();
    else if (viewId === 'transactions') {
      await Promise.all([
        global.ExpenseCategories?.populateCategoryDropdowns(),
        global.ExpenseAccounts?.populateAccountDropdowns()
      ]);
      await global.ExpenseTransactions?.renderTransactionsView();
    } else if (viewId === 'accounts') await global.ExpenseAccounts?.renderAccountsView();
    else if (viewId === 'budgets') await global.ExpenseBudgets?.renderBudgetsView();
    else if (viewId === 'categories') await global.ExpenseCategories?.renderCategoriesView();
    else if (viewId === 'subscriptions') await global.ExpenseSubscriptions?.renderSubscriptionsView();
    else if (viewId === 'goals') await global.ExpenseGoals?.renderGoalsView();
    else if (viewId === 'networth') await global.ExpenseNetWorth?.renderNetWorthView();
    else if (viewId === 'analytics') {
      await global.ExpenseCategories?.populateCategoryDropdowns();
      await global.ExpenseAnalytics?.renderAnalyticsView();
    } else if (viewId === 'calendar') await global.ExpenseAnalytics?.renderCalendarView();
    else if (viewId === 'reports') {
      await Promise.all([
        global.ExpenseCategories?.populateCategoryDropdowns(),
        global.ExpenseAccounts?.populateAccountDropdowns()
      ]);
      await global.ExpenseReports?.renderReportsView();
    } else if (viewId === 'live-sms') {
      await global.ExpenseTransactions?.renderSmsExtractionLog();
      await syncSmsConsentButtons();
    } else if (viewId === 'settings') {
      await global.ExpenseSettings?.renderSettingsView();
    }
  }

  async function navigateTo(viewId) {
    const target = VIEW_META[viewId] ? viewId : 'dashboard';
    _currentView = target;

    document.querySelectorAll('.app-view').forEach((sec) => {
      sec.classList.toggle('hidden', sec.id !== `view-${target}`);
      sec.classList.toggle('active', sec.id === `view-${target}`);
    });

    document.querySelectorAll('[data-view]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-view') === target;
      btn.classList.toggle('active', isMatch);
      if (isMatch) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    const titleEl = document.getElementById('current-view-title');
    const subEl = document.getElementById('current-view-subtitle');
    if (titleEl) titleEl.textContent = VIEW_META[target].title;
    if (subEl) subEl.textContent = VIEW_META[target].subtitle;

    if (global.location.hash !== `#${target}`) {
      history.replaceState(null, '', `#${target}`);
    }

    if (typeof _closeSidebarFn === 'function') _closeSidebarFn();
    await renderView(target);
  }

  /* --------------------------------------------------------------------------
     LIVE SMS TRACKING 9-STEP WORKFLOW & CONTAINER BRIDGE
     ----------------------------------------------------------------------- */

  async function syncSmsConsentButtons() {
    const consent = await DB().getSetting('smsConsent', 'pending');
    const revokeBtn = document.getElementById('btn-sms-revoke-consent');
    if (revokeBtn) {
      revokeBtn.classList.toggle('hidden', consent !== 'granted');
    }
    await global.ExpenseDashboard?.updateLiveSmsMetricsUI();
  }

  function updateStepperUI(activeStep, completed = false) {
    const steps = document.querySelectorAll('#sms-workflow-steps li');
    steps.forEach((li) => {
      const num = Number(li.getAttribute('data-step'));
      li.classList.remove('done', 'running');
      if (completed || num < activeStep) li.classList.add('done');
      else if (num === activeStep) li.classList.add('running');
    });
  }

  /**
   * Queries native Android SMS inbox when running inside Capacitor, Cordova,
   * or Android WebView containers with explicit permission. Returns [] gracefully
   * in Standard Browser / PWA mode.
   */
  async function readNativeContainerSmsMessages() {
    const env = DB().detectRuntimeEnvironment();
    if (!env.supportsNativeSms) return [];

    try {
      if (global.AndroidSmsBridge && typeof global.AndroidSmsBridge.readFinancialSms === 'function') {
        const jsonStr = await global.AndroidSmsBridge.readFinancialSms();
        const arr = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
        return Array.isArray(arr) ? arr : [];
      }
      if (global.Capacitor?.Plugins?.SmsInbox?.getMessages) {
        const res = await global.Capacitor.Plugins.SmsInbox.getMessages({ limit: 150 });
        return Array.isArray(res?.messages) ? res.messages : [];
      }
      if (global.SMS && typeof global.SMS.listSMS === 'function') {
        return await new Promise((resolve) => {
          global.SMS.listSMS({ maxCount: 150 }, (data) => resolve(Array.isArray(data) ? data : []), () => resolve([]));
        });
      }
    } catch (err) {
      console.warn('Native SMS bridge fallback:', err.message);
    }
    return [];
  }

  /**
   * Executes the full 9-Step Live SMS "Track Now" Workflow locally:
   * 1. Obtain permission status
   * 2. Scan available transaction messages
   * 3. Extract financial transactions
   * 4. Categorize transactions
   * 5. Update budgets
   * 6. Update account balances
   * 7. Update reports
   * 8. Refresh all analytics
   * 9. Generate financial insights
   */
  async function runTrackNowWorkflow(forceRescan = false) {
    // Step 1: Obtain permission status
    updateStepperUI(1);
    const consent = await DB().getSetting('smsConsent', 'pending');
    if (consent !== 'granted') {
      document.getElementById('modal-sms-consent')?.classList.remove('hidden');
      return;
    }

    const env = DB().detectRuntimeEnvironment();

    // Step 2: Scan available transaction messages
    updateStepperUI(2);
    let rawMessages = await readNativeContainerSmsMessages();

    // Also include any pasted messages in the Live SMS textarea if present
    const pasteBox = document.getElementById('sms-manual-paste');
    const pastedLines = String(pasteBox?.value || '').split('\n').map((l) => l.trim()).filter(Boolean);
    if (pastedLines.length > 0) {
      rawMessages = [...rawMessages, ...pastedLines];
    }

    // Step 3 & 4: Extract financial transactions & categorize
    updateStepperUI(3);
    let batchResult = { processed: 0, extracted: 0, duplicates: 0, balancesUpdated: 0 };
    if (rawMessages.length > 0) {
      updateStepperUI(4);
      batchResult = await global.ExpenseTransactions.processSmsBatch(rawMessages, 'sms');
    } else {
      updateStepperUI(4);
      await DB().setSetting('lastSmsScan', new Date().toISOString());
    }

    // Step 5: Update budgets
    updateStepperUI(5);
    const budgetEval = await global.ExpenseBudgets.evaluateBudgets();
    await DB().setSetting('budgetsUpdatedCount', budgetEval.items.length);

    // Step 6: Update account balances
    updateStepperUI(6);
    const accounts = await global.ExpenseAccounts.recalculateAllBalances();
    await DB().setSetting('accountsUpdatedCount', accounts.length);

    // Step 7: Update reports
    updateStepperUI(7);
    await global.ExpenseReports.buildReportData();

    // Step 8: Refresh all analytics
    updateStepperUI(8);
    await renderView(_currentView);

    // Step 9: Generate financial insights
    updateStepperUI(9);
    const insights = await global.ExpenseForecast.generateLocalInsights();
    await DB().setSetting('insightsGeneratedCount', insights.length);

    updateStepperUI(9, true);
    await global.ExpenseDashboard?.updateLiveSmsMetricsUI();

    if (!env.supportsNativeSms && rawMessages.length === 0) {
      DB().showToast(
        `${forceRescan ? 'Rescan' : 'Sync'} complete in Browser Limited Mode. Budgets, balances, analytics & ${insights.length} insights refreshed.`,
        'info'
      );
    } else {
      DB().showToast(
        `Track Now complete: ${batchResult.extracted} new txns extracted, ${accounts.length} balances & ${insights.length} insights updated.`,
        'success'
      );
    }
  }

  function wireLiveSmsControls() {
    const openConsent = () => document.getElementById('modal-sms-consent')?.classList.remove('hidden');

    document.getElementById('btn-sms-enable')?.addEventListener('click', openConsent);
    document.getElementById('top-sms-status-pill')?.addEventListener('click', () => navigateTo('live-sms'));

    document.getElementById('btn-consent-accept')?.addEventListener('click', async () => {
      await DB().setSetting('smsConsent', 'granted');
      await DB().setSetting('smsTrackingEnabled', true);
      document.getElementById('modal-sms-consent')?.classList.add('hidden');
      await syncSmsConsentButtons();
      DB().showToast('Local SMS processing consent saved on-device.', 'success');
    });

    document.getElementById('btn-consent-decline')?.addEventListener('click', async () => {
      await DB().setSetting('smsConsent', 'denied');
      await DB().setSetting('smsTrackingEnabled', false);
      document.getElementById('modal-sms-consent')?.classList.add('hidden');
      await syncSmsConsentButtons();
      DB().showToast('SMS tracking remains disabled. Manual & CSV/JSON tracking active.', 'info');
    });

    document.getElementById('btn-sms-revoke-consent')?.addEventListener('click', async () => {
      await DB().setSetting('smsConsent', 'denied');
      await DB().setSetting('smsTrackingEnabled', false);
      await syncSmsConsentButtons();
      DB().showToast('SMS consent revoked locally.', 'info');
    });

    document.getElementById('btn-sms-track-now')?.addEventListener('click', () => runTrackNowWorkflow(false));
    document.getElementById('btn-sms-rescan')?.addEventListener('click', () => runTrackNowWorkflow(true));

    document.getElementById('btn-sms-refresh-balances')?.addEventListener('click', async () => {
      const accs = await global.ExpenseAccounts.recalculateAllBalances();
      await DB().setSetting('accountsUpdatedCount', accs.length);
      await renderView(_currentView);
      DB().showToast(`Refreshed running balances across ${accs.length} accounts.`, 'success');
    });

    document.getElementById('btn-sms-refresh-analytics')?.addEventListener('click', async () => {
      const insights = await global.ExpenseForecast.generateLocalInsights();
      await renderView(_currentView);
      DB().showToast(`Analytics & ${insights.length} local insights refreshed.`, 'success');
    });

    document.getElementById('btn-sms-rebuild-categories')?.addEventListener('click', async () => {
      const updated = await global.ExpenseCategories.rebuildCategories();
      await renderView(_currentView);
      DB().showToast(`Categories rebuilt (${updated} transactions recategorized).`, 'success');
    });
  }

  /* --------------------------------------------------------------------------
     PWA INSTALL, CONNECTIVITY, GLOBAL SEARCH & MODAL ACCESSIBILITY
     ----------------------------------------------------------------------- */

  function wireModalsAndShortcuts() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-close-modal');
        document.getElementById(id)?.classList.add('hidden');
      });
    });

    document.querySelectorAll('.modal').forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.add('hidden');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal:not(.hidden)').forEach((m) => m.classList.add('hidden'));
      }
    });
  }

  function wirePwaAndConnectivity() {
    const offlineBadge = document.getElementById('offline-indicator-badge');
    const syncNetworkBadge = () => {
      if (!offlineBadge) return;
      if (navigator.onLine) {
        offlineBadge.textContent = '● Offline-First Ready';
        offlineBadge.className = 'badge badge-success-soft';
      } else {
        offlineBadge.textContent = '● Running 100% Offline';
        offlineBadge.className = 'badge badge-primary-soft';
      }
    };
    syncNetworkBadge();
    global.addEventListener('online', syncNetworkBadge);
    global.addEventListener('offline', syncNetworkBadge);

    const installBtn = document.getElementById('btn-install-pwa');
    global.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      _deferredInstallPrompt = e;
      if (installBtn) installBtn.classList.remove('hidden');
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!_deferredInstallPrompt) return;
        _deferredInstallPrompt.prompt();
        const choice = await _deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          DB().showToast('App installed for offline access!', 'success');
          installBtn.classList.add('hidden');
        }
        _deferredInstallPrompt = null;
      });
    }
  }

  function wireNavigationAndSearch() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.getAttribute('data-view')));
    });

    document.querySelectorAll('[data-jump-view]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.getAttribute('data-jump-view')));
    });

    const globalSearch = document.getElementById('global-search-input');
    if (globalSearch) {
      globalSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const txSearch = document.getElementById('tx-filter-search');
          if (txSearch) txSearch.value = globalSearch.value;
          navigateTo('transactions');
        }
      });
    }

    global.addEventListener('hashchange', () => {
      const hashView = global.location.hash.replace('#', '');
      if (hashView && VIEW_META[hashView] && hashView !== _currentView) {
        navigateTo(hashView);
      }
    });
  }

  /* --------------------------------------------------------------------------
     APPLICATION BOOTSTRAP
     ----------------------------------------------------------------------- */

  async function bootstrap() {
    try {
      const shell = await DB().initSharedShell();
      _closeSidebarFn = shell.closeSidebar;

      // Initialize all feature modules
      global.ExpenseCategories?.init();
      global.ExpenseAccounts?.init();
      global.ExpenseTransactions?.init();
      global.ExpenseBudgets?.init();
      global.ExpenseSubscriptions?.init();
      global.ExpenseGoals?.init();
      global.ExpenseNetWorth?.init();
      global.ExpenseAnalytics?.init();
      global.ExpenseReports?.init();
      global.ExpenseDashboard?.init();
      global.ExpenseSettings?.init();

      wireModalsAndShortcuts();
      wirePwaAndConnectivity();
      wireNavigationAndSearch();
      wireLiveSmsControls();

      // Real-time re-render whenever IndexedDB state changes or theme switches
      global.addEventListener('aet:data-changed', async () => {
        await global.ExpenseDashboard?.updateLiveSmsMetricsUI();
        await renderView(_currentView);
      });

      global.addEventListener('aet:theme-changed', () => {
        renderView(_currentView);
      });

      const initialHash = global.location.hash.replace('#', '');
      const initialView = VIEW_META[initialHash] ? initialHash : 'dashboard';
      await navigateTo(initialView);
    } catch (err) {
      console.error('Initialization failed:', err);
      DB().showToast(`Vault error: ${err.message}`, 'danger', 5000);
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);

  global.ExpenseApp = {
    navigateTo,
    renderView,
    runTrackNowWorkflow
  };
})(window);
