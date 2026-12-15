/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: profile.js
 * Purpose: User Profile Controller for profile.html. Handles Profile Photo
 *          Upload, Client-Side Canvas Resizing, Local IndexedDB Photo Storage,
 *          Editable Profile Preferences (Full Name, Optional Email, Currency,
 *          Country, Financial Year Start Month, Theme), and Live Dashboard
 *          Greeting Preview.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  function getTimeGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
  }

  /**
   * Resizes an uploaded image strictly on-device via HTML5 Canvas so the
   * stored Data URL remains lightweight inside IndexedDB and fast in PDF exports.
   */
  function resizeImageLocally(file, maxDim = 256) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        };
        img.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Failed to read image file from device.'));
      reader.readAsDataURL(file);
    });
  }

  function updateAvatarDisplays(src) {
    ['profile-photo-preview', 'profile-hero-avatar', 'sidebar-user-avatar'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.src = src;
    });
  }

  function updateGreetingPreview(fullName, tagline) {
    const firstName = String(fullName || 'Subin').trim().split(/\s+/)[0] || 'Subin';
    const titleEl = document.getElementById('profile-greeting-title');
    const subEl = document.getElementById('profile-greeting-subtitle');
    if (titleEl) titleEl.textContent = `${getTimeGreeting()}, ${firstName}`;
    if (subEl) subEl.textContent = tagline || 'Welcome back. Your finances are looking healthy today.';
  }

  async function hydrateProfilePage() {
    const [profile, txList] = await Promise.all([
      DB().getProfile(),
      DB().getAll('transactions')
    ]);

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined && val !== null) el.value = val;
    };

    setVal('profile-full-name', profile.fullName || 'Subin Khullar');
    setVal('profile-email', profile.email || '');
    setVal('profile-currency', profile.currency || 'INR');
    setVal('profile-country', profile.country || 'India');
    setVal('profile-fy-start', String(profile.fyStartMonth || 4));
    setVal('profile-theme', profile.theme || 'system');
    setVal('profile-custom-tagline', profile.customTagline || 'Welcome back. Your finances are looking healthy today.');

    const avatarSrc = profile.photoDataUrl || DB().buildMonogramAvatar(profile.fullName);
    updateAvatarDisplays(avatarSrc);
    updateGreetingPreview(profile.fullName, profile.customTagline);

    const sideName = document.getElementById('sidebar-user-name');
    if (sideName) sideName.textContent = profile.fullName || 'Subin Khullar';

    const curEl = document.getElementById('stat-profile-currency');
    const fyEl = document.getElementById('stat-profile-fy');
    const countryEl = document.getElementById('stat-profile-country');
    const txEl = document.getElementById('stat-profile-txcount');

    if (curEl) curEl.textContent = profile.currency || 'INR';
    if (fyEl) fyEl.textContent = MONTH_NAMES[(Number(profile.fyStartMonth) || 4) - 1] || 'April';
    if (countryEl) countryEl.textContent = profile.country || 'India';
    if (txEl) txEl.textContent = String(txList.length);
  }

  function wireProfileEvents() {
    const nameInput = document.getElementById('profile-full-name');
    const taglineInput = document.getElementById('profile-custom-tagline');
    const photoInput = document.getElementById('profile-photo-input');
    const removePhotoBtn = document.getElementById('btn-remove-photo');
    const form = document.getElementById('profile-form');

    const syncLiveGreeting = () => {
      updateGreetingPreview(nameInput?.value, taglineInput?.value);
    };
    nameInput?.addEventListener('input', syncLiveGreeting);
    taglineInput?.addEventListener('input', syncLiveGreeting);

    photoInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await resizeImageLocally(file, 256);
        await DB().saveProfile({ photoDataUrl: dataUrl });
        updateAvatarDisplays(dataUrl);
        DB().showToast('Profile photo saved locally in IndexedDB.', 'success');
      } catch (err) {
        DB().showToast(err.message, 'danger');
      } finally {
        photoInput.value = '';
      }
    });

    removePhotoBtn?.addEventListener('click', async () => {
      const fullName = nameInput?.value || 'Subin Khullar';
      await DB().saveProfile({ photoDataUrl: '' });
      updateAvatarDisplays(DB().buildMonogramAvatar(fullName));
      DB().showToast('Profile photo reset to initials avatar.', 'info');
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const updated = await DB().saveProfile({
        fullName: document.getElementById('profile-full-name')?.value.trim() || 'Subin Khullar',
        email: document.getElementById('profile-email')?.value.trim() || '',
        currency: document.getElementById('profile-currency')?.value || 'INR',
        country: document.getElementById('profile-country')?.value.trim() || 'India',
        fyStartMonth: Number(document.getElementById('profile-fy-start')?.value) || 4,
        theme: document.getElementById('profile-theme')?.value || 'system',
        customTagline: document.getElementById('profile-custom-tagline')?.value.trim() || 'Welcome back. Your finances are looking healthy today.'
      });

      if (!updated.photoDataUrl) {
        updateAvatarDisplays(DB().buildMonogramAvatar(updated.fullName));
      }
      await hydrateProfilePage();
      DB().showToast('User profile saved locally in IndexedDB.', 'success');
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await DB().initSharedShell();
      await hydrateProfilePage();
      wireProfileEvents();
    } catch (err) {
      console.error('Profile initialization error:', err);
      DB().showToast(`Profile error: ${err.message}`, 'danger');
    }
  });
})(window);
