/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: privacy.js
 * Purpose: Privacy Center, Permissions Dashboard, and Transparency Center
 *          Controller for privacy.html. Displays real-time IndexedDB storage
 *          usage, record counts, permission statuses (SMS, Notifications,
 *          Storage, Files, Camera), SMS consent management & revocation,
 *          and full Export / Backup / Restore / Delete All Data actions.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  function setStatusBadge(elId, statusText) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.textContent = statusText;
    const lower = statusText.toLowerCase();
    if (lower === 'granted') el.className = 'badge badge-success-soft';
    else if (lower === 'denied') el.className = 'badge badge-danger-soft';
    else if (lower === 'pending') el.className = 'badge badge-warning-soft';
    else el.className = 'badge badge-neutral';
  }

  async function refreshPrivacyAndTransparencyMetrics() {
    const [storage, txs, accs, cats, settings] = await Promise.all([
      DB().estimateStorageUsed(),
      DB().getAll('transactions'),
      DB().getAll('accounts'),
      DB().getAll('categories'),
      DB().getAllSettingsMap()
    ]);

    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };

    // Privacy Center KPIs
    setText('priv-storage-used', storage.formatted);
    setText('priv-storage-kpi', storage.formatted);
    setText('priv-storage-quota', `Local Quota: ${storage.quotaFormatted}`);
    setText('priv-tx-count', txs.length);
    setText('priv-acc-count', accs.length);
    setText('priv-cat-count', cats.length);
    setText('priv-last-backup', DB().formatDateTimeDisplay(settings.lastBackup));

    // Transparency Center Metrics
    setText('trans-sms-processed', settings.smsProcessedCount || 0);
    setText('trans-tx-extracted', settings.txExtractedCount || 0);
    setText('trans-cats-assigned', settings.catsAssignedCount || 0);
    setText('trans-accounts-detected', settings.accountsDetectedCount || accs.length);
    setText('trans-last-sms-scan', DB().formatDateTimeDisplay(settings.lastSmsScan));
    setText('trans-last-import', DB().formatDateTimeDisplay(settings.lastImport));
    setText('trans-last-backup', DB().formatDateTimeDisplay(settings.lastBackup));
    setText('trans-storage-used', storage.formatted);
  }

  async function refreshPermissionsDashboard() {
    const settings = await DB().getAllSettingsMap();
    const env = DB().detectRuntimeEnvironment();

    // 1. SMS Access Status
    const consent = settings.smsConsent || 'pending';
    let smsStatus = 'Pending';
    if (!env.supportsNativeSms && consent === 'pending') {
      smsStatus = 'Not Available';
    } else if (consent === 'granted') {
      smsStatus = 'Granted';
    } else if (consent === 'denied') {
      smsStatus = 'Denied';
    }
    setStatusBadge('perm-status-sms', smsStatus);
    document.getElementById('btn-perm-sms-revoke')?.classList.toggle('hidden', consent !== 'granted');

    // 2. Notification Access Status
    if (!('Notification' in global)) {
      setStatusBadge('perm-status-notifications', 'Not Available');
    } else {
      const perm = global.Notification.permission;
      setStatusBadge(
        'perm-status-notifications',
        perm === 'granted' ? 'Granted' : perm === 'denied' ? 'Denied' : 'Pending'
      );
    }

    // 3. Storage Access Status
    if (!('indexedDB' in global)) {
      setStatusBadge('perm-status-storage', 'Not Available');
    } else if (navigator.storage && navigator.storage.persisted) {
      try {
        const persisted = await navigator.storage.persisted();
        setStatusBadge('perm-status-storage', persisted ? 'Granted' : 'Granted');
        const btn = document.getElementById('btn-perm-storage');
        if (btn && persisted) btn.textContent = '✓ Persistent Storage Active';
      } catch (_) {
        setStatusBadge('perm-status-storage', 'Granted');
      }
    } else {
      setStatusBadge('perm-status-storage', 'Granted');
    }

    // 4. File Access Status
    const supportsFileApi = Boolean(global.File && global.FileReader && global.Blob);
    setStatusBadge('perm-status-files', supportsFileApi ? 'Granted' : 'Not Available');

    // 5. Camera Access Status
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatusBadge('perm-status-camera', 'Not Available');
    } else if (navigator.permissions && navigator.permissions.query) {
      try {
        const res = await navigator.permissions.query({ name: 'camera' });
        const mapped = res.state === 'granted' ? 'Granted' : res.state === 'denied' ? 'Denied' : 'Pending';
        setStatusBadge('perm-status-camera', mapped);
      } catch (_) {
        setStatusBadge('perm-status-camera', 'Pending');
      }
    } else {
      setStatusBadge('perm-status-camera', 'Pending');
    }
  }

  function wirePrivacyActions() {
    // Export Data (JSON)
    document.getElementById('btn-priv-export-json')?.addEventListener('click', async () => {
      const backup = await DB().createFullBackupObject();
      DB().downloadFile(JSON.stringify(backup.data, null, 2), `ExpenseTracker_DataExport_${DB().toIsoDate(new Date())}.json`);
      DB().showToast('Complete local data exported as JSON.', 'success');
      await refreshPrivacyAndTransparencyMetrics();
    });

    // Backup Data (Full Validated Snapshot)
    document.getElementById('btn-priv-backup')?.addEventListener('click', async () => {
      const backup = await DB().createFullBackupObject();
      DB().downloadFile(JSON.stringify(backup, null, 2), `ExpenseTracker_Backup_${DB().toIsoDate(new Date())}.json`);
      DB().showToast('Validated local backup downloaded.', 'success');
      await refreshPrivacyAndTransparencyMetrics();
    });

    // Restore Data
    document.getElementById('btn-priv-restore')?.addEventListener('click', async () => {
      const input = document.getElementById('priv-restore-file');
      const file = input?.files?.[0];
      if (!file) {
        DB().showToast('Please select a JSON backup file first.', 'warning');
        return;
      }
      try {
        const parsed = JSON.parse(await file.text());
        const counts = await DB().restoreFromBackupObject(parsed);
        const total = Object.values(counts).reduce((a, b) => a + (Number(b) || 0), 0);
        if (input) input.value = '';
        await refreshPrivacyAndTransparencyMetrics();
        await refreshPermissionsDashboard();
        DB().showToast(`Restored ${total} records from backup!`, 'success');
      } catch (err) {
        DB().showToast(`Restore failed: ${err.message}`, 'danger');
      }
    });

    // Delete All Data
    document.getElementById('btn-priv-delete-all')?.addEventListener('click', async () => {
      const ok = confirm('Permanently erase ALL transactions, accounts, budgets, goals, and profile data from this device?');
      if (!ok) return;
      const phrase = prompt('Type DELETE to permanently wipe your local vault:');
      if (phrase !== 'DELETE') {
        DB().showToast('Deletion cancelled.', 'info');
        return;
      }
      await DB().clearAllStores();
      await DB().ensureSeeded();
      await refreshPrivacyAndTransparencyMetrics();
      await refreshPermissionsDashboard();
      DB().showToast('All local financial data erased.', 'info');
    });

    // Permissions Controls
    document.getElementById('btn-refresh-permissions')?.addEventListener('click', async () => {
      await refreshPermissionsDashboard();
      DB().showToast('Permission statuses refreshed.', 'info');
    });

    document.getElementById('btn-perm-sms-grant')?.addEventListener('click', () => {
      document.getElementById('modal-sms-consent')?.classList.remove('hidden');
    });

    document.getElementById('btn-perm-sms-revoke')?.addEventListener('click', async () => {
      await DB().setSetting('smsConsent', 'denied');
      await DB().setSetting('smsTrackingEnabled', false);
      await refreshPermissionsDashboard();
      DB().showToast('SMS local processing consent revoked.', 'info');
    });

    document.getElementById('btn-consent-accept')?.addEventListener('click', async () => {
      await DB().setSetting('smsConsent', 'granted');
      await DB().setSetting('smsTrackingEnabled', true);
      document.getElementById('modal-sms-consent')?.classList.add('hidden');
      await refreshPermissionsDashboard();
      DB().showToast('SMS consent accepted locally.', 'success');
    });

    document.getElementById('btn-consent-decline')?.addEventListener('click', async () => {
      await DB().setSetting('smsConsent', 'denied');
      await DB().setSetting('smsTrackingEnabled', false);
      document.getElementById('modal-sms-consent')?.classList.add('hidden');
      await refreshPermissionsDashboard();
      DB().showToast('SMS consent declined.', 'info');
    });

    document.querySelectorAll('[data-close-modal="modal-sms-consent"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('modal-sms-consent')?.classList.add('hidden');
      });
    });

    document.getElementById('btn-perm-notifications')?.addEventListener('click', async () => {
      if (!('Notification' in global)) {
        DB().showToast('Notifications API is not available in this browser.', 'warning');
        return;
      }
      const res = await global.Notification.requestPermission();
      await refreshPermissionsDashboard();
      DB().showToast(`Notification permission: ${res}`, 'info');
    });

    document.getElementById('btn-perm-storage')?.addEventListener('click', async () => {
      if (navigator.storage && navigator.storage.persist) {
        const granted = await navigator.storage.persist();
        await refreshPermissionsDashboard();
        DB().showToast(granted ? 'Persistent storage enabled.' : 'Browser manages storage automatically.', 'info');
      } else {
        DB().showToast('Local IndexedDB storage is active.', 'success');
      }
    });

    document.getElementById('btn-perm-camera')?.addEventListener('click', async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        DB().showToast('Camera API is unavailable in this environment.', 'warning');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((t) => t.stop()); // Immediately release camera
        await refreshPermissionsDashboard();
        DB().showToast('Camera access verified and immediately released.', 'success');
      } catch (err) {
        await refreshPermissionsDashboard();
        DB().showToast(`Camera status: ${err.message}`, 'warning');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await DB().initSharedShell();
      await refreshPrivacyAndTransparencyMetrics();
      await refreshPermissionsDashboard();
      wirePrivacyActions();
    } catch (err) {
      console.error('Privacy Center error:', err);
      DB().showToast(`Privacy Center error: ${err.message}`, 'danger');
    }
  });
})(window);
