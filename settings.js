/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: settings.js
 * Purpose: Settings Controller (Currency, Language, Date/Number Format, Theme),
 *          Local PIN Lock Management, Complete Database Backup & Restore with
 *          Version Validation & ZIP-Ready Bundle Export, and Vault Reset.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  function notifyChange(reason = 'settings') {
    global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason } }));
  }

  async function renderSettingsView() {
    const [settings, profile, txCount, accCount, catCount] = await Promise.all([
      DB().getAllSettingsMap(),
      DB().getProfile(),
      DB().getAll('transactions').then((r) => r.length),
      DB().getAll('accounts').then((r) => r.length),
      DB().getAll('categories').then((r) => r.length)
    ]);

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined && val !== null) el.value = val;
    };

    setVal('setting-currency', settings.currency || profile.currency || 'INR');
    setVal('setting-language', settings.language || 'en-IN');
    setVal('setting-date-format', settings.dateFormat || 'DD/MM/YYYY');
    setVal('setting-number-format', settings.numberFormat || 'en-IN');
    setVal('setting-theme', settings.theme || profile.theme || 'system');

    const metaEl = document.getElementById('backup-last-meta');
    if (metaEl) {
      const lastBackupText = DB().formatDateTimeDisplay(settings.lastBackup);
      metaEl.innerHTML = `
        <span><strong>Last Backup:</strong> ${DB().escapeHtml(lastBackupText)}</span>
        <span><strong>Schema:</strong> v${DB().BACKUP_SCHEMA_VERSION} • ${txCount} txns, ${accCount} accts, ${catCount} cats</span>
      `;
    }

    await global.ExpenseCategories?.renderRulesTable();
  }

  async function handleSaveGeneralSettings(e) {
    e.preventDefault();
    const currency = document.getElementById('setting-currency')?.value || 'INR';
    const language = document.getElementById('setting-language')?.value || 'en-IN';
    const dateFormat = document.getElementById('setting-date-format')?.value || 'DD/MM/YYYY';
    const numberFormat = document.getElementById('setting-number-format')?.value || 'en-IN';
    const theme = document.getElementById('setting-theme')?.value || 'system';

    await Promise.all([
      DB().setSetting('currency', currency),
      DB().setSetting('language', language),
      DB().setSetting('dateFormat', dateFormat),
      DB().setSetting('numberFormat', numberFormat),
      DB().setSetting('theme', theme),
      DB().saveProfile({ currency, theme })
    ]);

    DB().applyTheme(theme);
    DB().showToast('Settings saved locally.', 'success');
    notifyChange('settings');
  }

  async function handleExportFullBackupJson() {
    const backup = await DB().createFullBackupObject();
    const filename = `ExpenseTracker_Backup_${DB().toIsoDate(new Date())}.json`;
    DB().downloadFile(JSON.stringify(backup, null, 2), filename, 'application/json');
    DB().showToast('Complete IndexedDB backup downloaded.', 'success');
    renderSettingsView();
  }

  /**
   * Builds a ZIP-ready multi-file archive structure containing a manifest.json
   * metadata file plus clean store-by-store JSON payloads for portability.
   */
  async function handleExportMultiFileBundle() {
    const backup = await DB().createFullBackupObject();
    const bundle = {
      archiveType: 'ZIP-READY-STRUCTURED-BUNDLE',
      manifest: {
        app: backup.app,
        schemaVersion: backup.schemaVersion,
        createdAt: backup.createdAt,
        recordCounts: backup.recordCounts
      },
      files: {
        'metadata.json': {
          app: backup.app,
          schemaVersion: backup.schemaVersion,
          createdAt: backup.createdAt,
          recordCounts: backup.recordCounts
        },
        'transactions.json': backup.data.transactions || [],
        'accounts.json': backup.data.accounts || [],
        'categories.json': backup.data.categories || [],
        'budgets.json': backup.data.budgets || [],
        'subscriptions.json': backup.data.subscriptions || [],
        'goals.json': backup.data.goals || [],
        'networth.json': backup.data.networthItems || [],
        'profile.json': backup.data.profile || [],
        'settings.json': backup.data.settings || []
      }
    };
    const filename = `ExpenseTracker_Bundle_${DB().toIsoDate(new Date())}.json`;
    DB().downloadFile(JSON.stringify(bundle, null, 2), filename, 'application/json');
    DB().showToast('ZIP-ready structured bundle exported locally.', 'success');
    renderSettingsView();
  }

  async function handleRestoreBackupFile(fileInputId = 'backup-restore-file') {
    const input = document.getElementById(fileInputId);
    const file = input?.files?.[0];
    if (!file) {
      DB().showToast('Please select a backup .json file first.', 'warning');
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const counts = await DB().restoreFromBackupObject(parsed);
      const total = Object.values(counts).reduce((a, b) => a + (Number(b) || 0), 0);
      DB().showToast(`Backup restored! (${total} records verified)`, 'success');
      if (input) input.value = '';
      notifyChange('restore');
    } catch (err) {
      DB().showToast(`Restore failed: ${err.message}`, 'danger');
    }
  }

  function init() {
    document.getElementById('settings-general-form')?.addEventListener('submit', handleSaveGeneralSettings);

    // PIN Lock Controls
    document.getElementById('btn-setting-save-pin')?.addEventListener('click', async () => {
      const pinInput = document.getElementById('setting-pin-input');
      const pin = String(pinInput?.value || '').trim();
      if (!/^\d{4,8}$/.test(pin)) {
        DB().showToast('Please enter a 4 to 8 digit numeric PIN.', 'warning');
        return;
      }
      const hash = await DB().hashPin(pin);
      await DB().setSetting('pinHash', hash);
      await DB().setSetting('pinEnabled', true);
      sessionStorage.setItem('aet_pin_unlocked', hash);
      if (pinInput) pinInput.value = '';
      DB().showToast('Local PIN Lock enabled.', 'success');
    });

    document.getElementById('btn-setting-disable-pin')?.addEventListener('click', async () => {
      await DB().setSetting('pinEnabled', false);
      await DB().setSetting('pinHash', '');
      sessionStorage.removeItem('aet_pin_unlocked');
      DB().showToast('Local PIN Lock disabled.', 'info');
    });

    document.getElementById('btn-lock-app-now')?.addEventListener('click', async () => {
      const enabled = await DB().getSetting('pinEnabled', false);
      if (!enabled) {
        DB().showToast('Set and enable a PIN first.', 'warning');
        return;
      }
      DB().lockAppNow();
    });

    // Backup & Restore Controls
    document.getElementById('btn-backup-export-json')?.addEventListener('click', handleExportFullBackupJson);
    document.getElementById('btn-backup-export-bundle')?.addEventListener('click', handleExportMultiFileBundle);
    document.getElementById('btn-backup-restore')?.addEventListener('click', () => handleRestoreBackupFile('backup-restore-file'));

    // Reset Database
    document.getElementById('btn-reset-database')?.addEventListener('click', async () => {
      const ok = confirm('WARNING: This will permanently delete ALL local transactions, accounts, budgets, goals, and profile data from this device. Continue?');
      if (!ok) return;
      const confirmPhrase = prompt('Type RESET to confirm complete local vault erasure:');
      if (confirmPhrase !== 'RESET') {
        DB().showToast('Reset cancelled.', 'info');
        return;
      }
      await DB().clearAllStores();
      await DB().ensureSeeded();
      DB().showToast('Local database reset to clean defaults.', 'info');
      notifyChange('reset');
    });
  }

  global.ExpenseSettings = {
    init,
    renderSettingsView,
    handleExportFullBackupJson,
    handleRestoreBackupFile
  };
})(window);
