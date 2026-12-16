/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: app.js
 * Purpose: Master Application Orchestrator for index.html. Manages SPA View
 *          Routing, Global Search, Accessible Modals, PWA Install Prompt,
 *          Web Share Target SMS Ingestion, Offline Status Indicators, Real-Time
 *          Cross-Module Sync, Privacy-First SMS Consent Flow, Web-Based PWA
 *          SMS Scanner (Clipboard + Multi-line Paste + Direct XML/CSV/JSON
 *          Scan), and Native Android Bridge (WebView / Capacitor / Cordova).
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
  let _pendingConsentAction = null;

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
     LIVE SMS TRACKING 9-STEP WORKFLOW, WEB PWA SCANNER & NATIVE BRIDGES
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

  function normalizeBridgePayload(payload) {
    if (!payload) return [];
    let data = payload;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch (_) {
        return global.ExpenseTransactions?.splitSmsMessages(data) || [data];
      }
    }
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.messages)) return data.messages;
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.sms)) return data.sms;
    return [];
  }

  async function requestAndroidSmsRuntimePermission() {
    // Cordova android-permissions plugin support
    const cordovaPerms = global.cordova?.plugins?.permissions;
    if (cordovaPerms && cordovaPerms.READ_SMS) {
      await new Promise((resolve) => {
        cordovaPerms.checkPermission(
          cordovaPerms.READ_SMS,
          (status) => {
            if (status?.hasPermission) resolve(true);
            else {
              cordovaPerms.requestPermission(
                cordovaPerms.READ_SMS,
                () => resolve(true),
                () => resolve(false)
              );
            }
          },
          () => resolve(false)
        );
      });
    }

    // Capacitor SMS plugin permission request
    const capPlugin = global.Capacitor?.Plugins?.SmsInbox || global.Capacitor?.Plugins?.SmsReader || global.SmsInbox;
    if (capPlugin && typeof capPlugin.requestPermissions === 'function') {
      try {
        await capPlugin.requestPermissions();
      } catch (_) {
        // Proceed gracefully
      }
    }

    // Custom Android WebView bridge permission request
    const bridge = global.AndroidSmsBridge || global.AndroidInterface;
    if (bridge && typeof bridge.requestSmsPermission === 'function') {
      try {
        await bridge.requestSmsPermission();
      } catch (_) {
        // Proceed gracefully
      }
    }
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
      await requestAndroidSmsRuntimePermission();

      // 1. Android WebView @JavascriptInterface bridges
      const bridge = global.AndroidSmsBridge || global.AndroidInterface;
      if (bridge) {
        const methodNames = ['readFinancialSms', 'getSmsMessages', 'getAllSms', 'readInbox', 'readSms'];
        for (const fn of methodNames) {
          if (typeof bridge[fn] === 'function') {
            const raw = await bridge[fn]();
            const list = normalizeBridgePayload(raw);
            if (list.length) return list;
          }
        }
      }

      // 2. Capacitor Plugins
      const capPlugin = global.Capacitor?.Plugins?.SmsInbox || global.Capacitor?.Plugins?.SmsReader || global.SmsInbox;
      if (capPlugin) {
        const capMethods = ['getMessages', 'getSmsList', 'list', 'readSMS'];
        for (const fn of capMethods) {
          if (typeof capPlugin[fn] === 'function') {
            const res = await capPlugin[fn]({ limit: 250, box: 'inbox' });
            const list = normalizeBridgePayload(res);
            if (list.length) return list;
          }
        }
      }

      // 3. Cordova SMS Plugins
      const cordovaSms = global.SMS || global.cordova?.plugins?.sms;
      if (cordovaSms && typeof cordovaSms.listSMS === 'function') {
        return await new Promise((resolve) => {
          cordovaSms.listSMS(
            { box: 'inbox', maxCount: 250 },
            (data) => resolve(normalizeBridgePayload(data)),
            () => resolve([])
          );
        });
      }
    } catch (err) {
      console.warn('Native SMS bridge fallback:', err.message);
    }
    return [];
  }

  /**
   * Parses an SMS Backup file (.xml, .csv, .json, .txt) directly selected inside
   * the Web PWA SMS Scanner into normalized message objects for immediate extraction.
   */
  async function extractMessagesFromBackupFile(file) {
    const text = await file.text();
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.xml')) {
      const doc = new DOMParser().parseFromString(text, 'text/xml');
      return Array.from(doc.querySelectorAll('sms')).map((node) => ({
        body: node.getAttribute('body') || '',
        address: node.getAttribute('address') || '',
        date: Number(node.getAttribute('date')) ? new Date(Number(node.getAttribute('date'))) : null
      }));
    }

    if (lowerName.endsWith('.json')) {
      const json = JSON.parse(text);
      return normalizeBridgePayload(json);
    }

    if (lowerName.endsWith('.csv')) {
      const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim());
      if (lines.length < 2) return [];
      const splitCsvLine = (line) => {
        const out = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i += 1) {
          const ch = line[i];
          if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
              cur += '"';
              i += 1;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (ch === ',' && !inQuotes) {
            out.push(cur.trim());
            cur = '';
          } else {
            cur += ch;
          }
        }
        out.push(cur.trim());
        return out.map((v) => v.replace(/^"|"$/g, ''));
      };
      const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
      const bodyIdx = headers.findIndex((h) => ['body', 'message', 'text', 'sms'].includes(h));
      const senderIdx = headers.findIndex((h) => ['address', 'sender', 'from'].includes(h));
      const dateIdx = headers.findIndex((h) => ['date', 'timestamp', 'time'].includes(h));
      return lines.slice(1).map((line) => {
        const cols = splitCsvLine(line);
        if (bodyIdx >= 0) {
          return {
            body: cols[bodyIdx] || '',
            address: senderIdx >= 0 ? (cols[senderIdx] || '') : '',
            date: dateIdx >= 0 ? (cols[dateIdx] || '') : null
          };
        }
        return line;
      });
    }

    return global.ExpenseTransactions?.splitSmsMessages(text) || [];
  }

  /**
   * Updates the live detection preview inside the Web PWA SMS Scanner modal
   * so users immediately see what transactions are recognized before saving.
   */
  function updatePwaScannerPreview(rawText) {
    const previewEl = document.getElementById('pwa-sms-live-preview');
    if (!previewEl) return;

    const msgs = global.ExpenseTransactions?.splitSmsMessages(rawText) || [];
    if (!msgs.length) {
      previewEl.innerHTML = '<span class="text-xs text-muted">Paste or scan SMS above to see instant local extraction preview.</span>';
      return;
    }

    const parsedList = msgs
      .map((m) => global.ExpenseTransactions?.parseSmsMessage(m))
      .filter(Boolean);

    if (!parsedList.length) {
      previewEl.innerHTML = `<span class="text-xs text-warning">Read ${msgs.length} message(s), waiting for a recognizable amount &amp; bank/UPI pattern.</span>`;
      return;
    }

    previewEl.innerHTML = `
      <div class="text-xs text-success" style="font-weight:700;margin-bottom:6px;">
        ✓ Ready to extract ${parsedList.length} transaction(s) from ${msgs.length} SMS:
      </div>
      <div class="list-stack">
        ${parsedList.slice(0, 4).map((p) => `
          <div class="list-row" style="padding:6px 10px;">
            <span class="text-xs"><strong>${DB().escapeHtml(p.merchant)}</strong> (${DB().escapeHtml(p.subType)}${p.accountNumber ? ` • ${DB().escapeHtml(p.accountNumber)}` : ''})</span>
            <strong class="text-xs ${p.type === 'income' ? 'text-success' : 'text-danger'}">${p.type === 'income' ? '+' : '-'}${p.amount}</strong>
          </div>
        `).join('')}
      </div>
    `;
  }

  function openPwaSmsScannerModal() {
    const modal = document.getElementById('modal-pwa-sms-scanner');
    if (modal) {
      const box = document.getElementById('pwa-sms-input');
      if (box) updatePwaScannerPreview(box.value);
      modal.classList.remove('hidden');
      box?.focus();
    } else {
      navigateTo('live-sms');
      document.getElementById('sms-manual-paste')?.focus();
    }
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
  async function runTrackNowWorkflow(forceRescan = false, explicitMessages = null) {
    // Step 1: Obtain permission status
    updateStepperUI(1);
    const consent = await DB().getSetting('smsConsent', 'pending');
    if (consent !== 'granted') {
      _pendingConsentAction = () => runTrackNowWorkflow(forceRescan, explicitMessages);
      document.getElementById('modal-sms-consent')?.classList.remove('hidden');
      return;
    }

    const env = DB().detectRuntimeEnvironment();

    // Step 2: Scan available transaction messages
    updateStepperUI(2);
    let rawMessages = Array.isArray(explicitMessages) ? [...explicitMessages] : [];

    if (!rawMessages.length) {
      rawMessages = await readNativeContainerSmsMessages();

      const pasteVal = document.getElementById('sms-manual-paste')?.value || '';
      const pwaVal = document.getElementById('pwa-sms-input')?.value || '';
      const combinedPaste = [pasteVal, pwaVal].filter((v) => v.trim()).join('\n\n');
      if (combinedPaste) {
        const split = global.ExpenseTransactions?.splitSmsMessages(combinedPaste) || [];
        rawMessages = [...rawMessages, ...split];
      }
    }

    // In Web/PWA mode when no native SMS API is available and no SMS text was supplied yet,
    // immediately open the interactive Web PWA SMS Scanner so mobile users can 1-tap scan
    // from Clipboard, paste SMS, or select an Android SMS Backup XML/CSV/JSON file.
    if (!env.supportsNativeSms && rawMessages.length === 0) {
      openPwaSmsScannerModal();
      return;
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

    document.getElementById('modal-pwa-sms-scanner')?.classList.add('hidden');

    if (batchResult.extracted > 0) {
      DB().showToast(
        `Scanned ${batchResult.processed} SMS: Extracted ${batchResult.extracted} transaction(s), updated ${accounts.length} account(s) & ${insights.length} insights!`,
        'success'
      );
    } else if (batchResult.duplicates > 0) {
      DB().showToast(
        `Scanned ${batchResult.processed} SMS: ${batchResult.duplicates} already recorded (duplicates skipped). All analytics refreshed.`,
        'info'
      );
    } else {
      DB().showToast(
        `${forceRescan ? 'Rescan' : 'Scan'} finished (${batchResult.processed} checked). No new financial SMS patterns found.`,
        'warning'
      );
    }
  }

  /**
   * Handles Android / PWA Web Share Target incoming SMS text (`?text=...`)
   * when a user shares a bank SMS straight from Messages to the installed PWA.
   */
  async function checkSharedSmsQueryParams() {
    const params = new URLSearchParams(global.location.search);
    const sharedText = [params.get('title'), params.get('text')].filter(Boolean).join(' ').trim();
    if (!sharedText) return;

    const msgs = global.ExpenseTransactions?.splitSmsMessages(sharedText) || [sharedText];
    if (msgs.length) {
      const consent = await DB().getSetting('smsConsent', 'pending');
      if (consent === 'granted') {
        await runTrackNowWorkflow(false, msgs);
      } else {
        const box = document.getElementById('pwa-sms-input');
        if (box) box.value = sharedText;
        openPwaSmsScannerModal();
      }
      history.replaceState(null, '', global.location.pathname + global.location.hash);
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
      if (typeof _pendingConsentAction === 'function') {
        const nextFn = _pendingConsentAction;
        _pendingConsentAction = null;
        await nextFn();
      }
    });

    document.getElementById('btn-consent-decline')?.addEventListener('click', async () => {
      _pendingConsentAction = null;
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
    document.getElementById('btn-sms-open-scanner')?.addEventListener('click', openPwaSmsScannerModal);

    // Web PWA SMS Scanner Modal Events
    const pwaInput = document.getElementById('pwa-sms-input');
    pwaInput?.addEventListener('input', () => updatePwaScannerPreview(pwaInput.value));

    document.getElementById('btn-pwa-sms-extract')?.addEventListener('click', async () => {
      const msgs = global.ExpenseTransactions?.splitSmsMessages(pwaInput?.value || '') || [];
      if (!msgs.length) {
        DB().showToast('Paste SMS text, scan clipboard, or select an SMS backup file first.', 'warning');
        return;
      }
      await runTrackNowWorkflow(false, msgs);
      if (pwaInput) pwaInput.value = '';
    });

    document.getElementById('btn-pwa-sms-clipboard')?.addEventListener('click', async () => {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        DB().showToast('Clipboard read blocked by browser. Long-press and Paste into the text box below.', 'warning');
        return;
      }
      try {
        const clip = await navigator.clipboard.readText();
        if (!clip || !clip.trim()) {
          DB().showToast('Clipboard is empty. Copy a bank or UPI SMS first.', 'warning');
          return;
        }
        if (pwaInput) {
          pwaInput.value = clip;
          updatePwaScannerPreview(clip);
        }
        const msgs = global.ExpenseTransactions?.splitSmsMessages(clip) || [];
        if (msgs.length) {
          await runTrackNowWorkflow(false, msgs);
          if (pwaInput) pwaInput.value = '';
        }
      } catch (_) {
        DB().showToast('Tap Paste inside the box below to insert your copied SMS.', 'info');
      }
    });

    document.getElementById('btn-pwa-sms-samples')?.addEventListener('click', () => {
      if (!pwaInput) return;
      pwaInput.value = [
        'Amt Sent Rs.450.00\nFrom HDFC Bank A/C *4321\nOn 15-12-26\nTo ZOMATO\nRef 634912345678',
        '',
        'Dear UPI user A/C X4321 debited by 1200.0 on date 15Dec26 trf to Amazon Refno 435123456789',
        '',
        'Your account XXXX1234 credited with salary of Rs.85,000. Avl Bal Rs.1,95,000.'
      ].join('\n');
      updatePwaScannerPreview(pwaInput.value);
    });

    document.getElementById('pwa-sms-backup-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const msgs = await extractMessagesFromBackupFile(file);
        if (!msgs.length) {
          DB().showToast('No SMS messages found in the selected file.', 'warning');
          return;
        }
        await runTrackNowWorkflow(false, msgs);
      } catch (err) {
        DB().showToast(`Could not read SMS backup: ${err.message}`, 'danger');
      } finally {
        e.target.value = '';
      }
    });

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
      await checkSharedSmsQueryParams();
    } catch (err) {
      console.error('Initialization failed:', err);
      DB().showToast(`Vault error: ${err.message}`, 'danger', 5000);
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);

  global.ExpenseApp = {
    navigateTo,
    renderView,
    runTrackNowWorkflow,
    openPwaSmsScannerModal
  };
})(window);
