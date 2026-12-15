/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: db.js
 * Purpose: 100% Offline-First IndexedDB Persistence Layer, Schema Migrations,
 *          Default & Demo Seeders, Backup/Restore Engine with Version
 *          Validation, Shared Formatters, Theme Engine, PIN Security Helper,
 *          and Multi-Container Runtime Detector (Browser / PWA / WebView /
 *          Capacitor / Cordova / TWA).
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB_NAME = 'AutomaticExpenseTracker_SubinKhullar_Vault';
  const DB_VERSION = 1;
  const BACKUP_SCHEMA_VERSION = '1.0.0';
  const APP_SIGNATURE = 'AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR';

  const STORE_NAMES = [
    'profile',
    'settings',
    'transactions',
    'categories',
    'accounts',
    'budgets',
    'subscriptions',
    'goals',
    'networthItems',
    'rules',
    'tags',
    'smsLogs'
  ];

  const CURRENCY_LOCALES = {
    INR: { symbol: '₹', locale: 'en-IN' },
    USD: { symbol: '$', locale: 'en-US' },
    EUR: { symbol: '€', locale: 'en-IE' },
    GBP: { symbol: '£', locale: 'en-GB' },
    AED: { symbol: 'د.إ', locale: 'en-AE' },
    SGD: { symbol: 'S$', locale: 'en-SG' },
    CAD: { symbol: 'C$', locale: 'en-CA' },
    AUD: { symbol: 'A$', locale: 'en-AU' }
  };

  /**
   * Default 15 categories covering comprehensive personal finance tracking.
   */
  const DEFAULT_CATEGORIES = [
    { id: 'cat_food', name: 'Food', icon: '🍔', color: '#f97316', type: 'expense', monthlyBudget: 12000, isDefault: true },
    { id: 'cat_shopping', name: 'Shopping', icon: '🛍️', color: '#ec4899', type: 'expense', monthlyBudget: 8000, isDefault: true },
    { id: 'cat_travel', name: 'Travel', icon: '✈️', color: '#0ea5e9', type: 'expense', monthlyBudget: 10000, isDefault: true },
    { id: 'cat_transport', name: 'Transportation', icon: '🚕', color: '#eab308', type: 'expense', monthlyBudget: 5000, isDefault: true },
    { id: 'cat_emi', name: 'EMI', icon: '🏦', color: '#ef4444', type: 'expense', monthlyBudget: 15000, isDefault: true },
    { id: 'cat_rent', name: 'Rent', icon: '🏠', color: '#8b5cf6', type: 'expense', monthlyBudget: 25000, isDefault: true },
    { id: 'cat_bills', name: 'Bills', icon: '🧾', color: '#6366f1', type: 'expense', monthlyBudget: 6000, isDefault: true },
    { id: 'cat_utilities', name: 'Utilities', icon: '💡', color: '#14b8a6', type: 'expense', monthlyBudget: 4000, isDefault: true },
    { id: 'cat_medical', name: 'Medical', icon: '🩺', color: '#dc2626', type: 'expense', monthlyBudget: 5000, isDefault: true },
    { id: 'cat_education', name: 'Education', icon: '🎓', color: '#2563eb', type: 'expense', monthlyBudget: 5000, isDefault: true },
    { id: 'cat_entertainment', name: 'Entertainment', icon: '🎬', color: '#a855f7', type: 'expense', monthlyBudget: 4000, isDefault: true },
    { id: 'cat_subscription', name: 'Subscription', icon: '🔄', color: '#06b6d4', type: 'expense', monthlyBudget: 3000, isDefault: true },
    { id: 'cat_salary', name: 'Salary', icon: '💼', color: '#10b981', type: 'income', monthlyBudget: 0, isDefault: true },
    { id: 'cat_investment', name: 'Investment', icon: '📈', color: '#059669', type: 'both', monthlyBudget: 20000, isDefault: true },
    { id: 'cat_misc', name: 'Miscellaneous', icon: '📦', color: '#64748b', type: 'both', monthlyBudget: 4000, isDefault: true }
  ];

  /**
   * Default rule-based & merchant-based auto-categorization mappings.
   */
  const DEFAULT_RULES = [
    { id: 'rule_amazon', keyword: 'amazon', categoryId: 'cat_shopping', source: 'default', hitCount: 0 },
    { id: 'rule_flipkart', keyword: 'flipkart', categoryId: 'cat_shopping', source: 'default', hitCount: 0 },
    { id: 'rule_myntra', keyword: 'myntra', categoryId: 'cat_shopping', source: 'default', hitCount: 0 },
    { id: 'rule_zomato', keyword: 'zomato', categoryId: 'cat_food', source: 'default', hitCount: 0 },
    { id: 'rule_swiggy', keyword: 'swiggy', categoryId: 'cat_food', source: 'default', hitCount: 0 },
    { id: 'rule_starbucks', keyword: 'starbucks', categoryId: 'cat_food', source: 'default', hitCount: 0 },
    { id: 'rule_blinkit', keyword: 'blinkit', categoryId: 'cat_food', source: 'default', hitCount: 0 },
    { id: 'rule_uber', keyword: 'uber', categoryId: 'cat_transport', source: 'default', hitCount: 0 },
    { id: 'rule_ola', keyword: 'ola', categoryId: 'cat_transport', source: 'default', hitCount: 0 },
    { id: 'rule_metro', keyword: 'metro', categoryId: 'cat_transport', source: 'default', hitCount: 0 },
    { id: 'rule_fuel', keyword: 'petrol', categoryId: 'cat_transport', source: 'default', hitCount: 0 },
    { id: 'rule_netflix', keyword: 'netflix', categoryId: 'cat_subscription', source: 'default', hitCount: 0 },
    { id: 'rule_spotify', keyword: 'spotify', categoryId: 'cat_subscription', source: 'default', hitCount: 0 },
    { id: 'rule_prime', keyword: 'prime video', categoryId: 'cat_subscription', source: 'default', hitCount: 0 },
    { id: 'rule_youtube', keyword: 'youtube', categoryId: 'cat_subscription', source: 'default', hitCount: 0 },
    { id: 'rule_indigo', keyword: 'indigo', categoryId: 'cat_travel', source: 'default', hitCount: 0 },
    { id: 'rule_irctc', keyword: 'irctc', categoryId: 'cat_travel', source: 'default', hitCount: 0 },
    { id: 'rule_makemytrip', keyword: 'makemytrip', categoryId: 'cat_travel', source: 'default', hitCount: 0 },
    { id: 'rule_airtel', keyword: 'airtel', categoryId: 'cat_bills', source: 'default', hitCount: 0 },
    { id: 'rule_jio', keyword: 'jio', categoryId: 'cat_bills', source: 'default', hitCount: 0 },
    { id: 'rule_electricity', keyword: 'electricity', categoryId: 'cat_utilities', source: 'default', hitCount: 0 },
    { id: 'rule_water', keyword: 'water bill', categoryId: 'cat_utilities', source: 'default', hitCount: 0 },
    { id: 'rule_apollo', keyword: 'apollo', categoryId: 'cat_medical', source: 'default', hitCount: 0 },
    { id: 'rule_pharmeasy', keyword: 'pharmeasy', categoryId: 'cat_medical', source: 'default', hitCount: 0 },
    { id: 'rule_emi', keyword: 'emi', categoryId: 'cat_emi', source: 'default', hitCount: 0 },
    { id: 'rule_rent', keyword: 'rent', categoryId: 'cat_rent', source: 'default', hitCount: 0 },
    { id: 'rule_salary', keyword: 'salary', categoryId: 'cat_salary', source: 'default', hitCount: 0 },
    { id: 'rule_employer', keyword: 'employer', categoryId: 'cat_salary', source: 'default', hitCount: 0 },
    { id: 'rule_zerodha', keyword: 'zerodha', categoryId: 'cat_investment', source: 'default', hitCount: 0 },
    { id: 'rule_sip', keyword: 'mutual fund', categoryId: 'cat_investment', source: 'default', hitCount: 0 },
    { id: 'rule_udemy', keyword: 'udemy', categoryId: 'cat_education', source: 'default', hitCount: 0 },
    { id: 'rule_pvr', keyword: 'bookmyshow', categoryId: 'cat_entertainment', source: 'default', hitCount: 0 }
  ];

  const DEFAULT_TAGS = ['#family', '#business', '#vacation', '#medical', '#education'];

  let _dbInstance = null;
  let _openPromise = null;

  /**
   * Opens or returns the singleton IndexedDB connection.
   */
  function open() {
    if (_dbInstance) return Promise.resolve(_dbInstance);
    if (_openPromise) return _openPromise;

    _openPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in global)) {
        reject(new Error('IndexedDB is not supported in this browser environment.'));
        return;
      }

      const request = global.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains('profile')) {
          db.createObjectStore('profile', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('transactions')) {
          const txStore = db.createObjectStore('transactions', { keyPath: 'id' });
          txStore.createIndex('date', 'date', { unique: false });
          txStore.createIndex('type', 'type', { unique: false });
          txStore.createIndex('categoryId', 'categoryId', { unique: false });
          txStore.createIndex('accountId', 'accountId', { unique: false });
          txStore.createIndex('merchant', 'merchant', { unique: false });
        }
        if (!db.objectStoreNames.contains('categories')) {
          const catStore = db.createObjectStore('categories', { keyPath: 'id' });
          catStore.createIndex('name', 'name', { unique: false });
        }
        if (!db.objectStoreNames.contains('accounts')) {
          const accStore = db.createObjectStore('accounts', { keyPath: 'id' });
          accStore.createIndex('type', 'type', { unique: false });
        }
        if (!db.objectStoreNames.contains('budgets')) {
          const bStore = db.createObjectStore('budgets', { keyPath: 'id' });
          bStore.createIndex('scope', 'scope', { unique: false });
        }
        if (!db.objectStoreNames.contains('subscriptions')) {
          const sStore = db.createObjectStore('subscriptions', { keyPath: 'id' });
          sStore.createIndex('nextRenewalDate', 'nextRenewalDate', { unique: false });
        }
        if (!db.objectStoreNames.contains('goals')) {
          db.createObjectStore('goals', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('networthItems')) {
          const nwStore = db.createObjectStore('networthItems', { keyPath: 'id' });
          nwStore.createIndex('kind', 'kind', { unique: false });
        }
        if (!db.objectStoreNames.contains('rules')) {
          const rStore = db.createObjectStore('rules', { keyPath: 'id' });
          rStore.createIndex('keyword', 'keyword', { unique: false });
        }
        if (!db.objectStoreNames.contains('tags')) {
          db.createObjectStore('tags', { keyPath: 'name' });
        }
        if (!db.objectStoreNames.contains('smsLogs')) {
          const logStore = db.createObjectStore('smsLogs', { keyPath: 'id' });
          logStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        _dbInstance = event.target.result;
        _dbInstance.onversionchange = () => {
          _dbInstance.close();
          _dbInstance = null;
          _openPromise = null;
        };
        resolve(_dbInstance);
      };

      request.onerror = () => {
        _openPromise = null;
        reject(request.error || new Error('Failed to open local IndexedDB vault.'));
      };
    });

    return _openPromise;
  }

  /**
   * Executes a single IndexedDB store operation cleanly.
   */
  async function runTx(storeName, mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = operation(store);

      let result;
      if (req) {
        req.onsuccess = () => {
          result = req.result;
        };
        req.onerror = () => reject(req.error);
      }

      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
    });
  }

  function getAll(storeName) {
    return runTx(storeName, 'readonly', (store) => store.getAll()).then((res) => res || []);
  }

  function get(storeName, key) {
    return runTx(storeName, 'readonly', (store) => store.get(key));
  }

  function put(storeName, value) {
    return runTx(storeName, 'readwrite', (store) => store.put(value));
  }

  function remove(storeName, key) {
    return runTx(storeName, 'readwrite', (store) => store.delete(key));
  }

  function clearStore(storeName) {
    return runTx(storeName, 'readwrite', (store) => store.clear());
  }

  async function bulkPut(storeName, items) {
    if (!Array.isArray(items) || items.length === 0) return;
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      items.forEach((item) => store.put(item));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAllStores() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAMES, 'readwrite');
      STORE_NAMES.forEach((name) => tx.objectStore(name).clear());
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* --------------------------------------------------------------------------
     SETTINGS & PROFILE CONVENIENCE API
     ----------------------------------------------------------------------- */

  async function getSetting(key, fallback = null) {
    const row = await get('settings', key);
    return row ? row.value : fallback;
  }

  async function setSetting(key, value) {
    await put('settings', { key, value, updatedAt: new Date().toISOString() });
    return value;
  }

  async function getAllSettingsMap() {
    const rows = await getAll('settings');
    const map = {};
    rows.forEach((r) => {
      map[r.key] = r.value;
    });
    return map;
  }

  async function getProfile() {
    const existing = await get('profile', 'default');
    if (existing) return existing;
    const defaultProfile = {
      id: 'default',
      fullName: 'Subin Khullar',
      email: '',
      photoDataUrl: '',
      currency: 'INR',
      country: 'India',
      fyStartMonth: 4,
      theme: 'system',
      customTagline: 'Welcome back. Your finances are looking healthy today.',
      updatedAt: new Date().toISOString()
    };
    await put('profile', defaultProfile);
    return defaultProfile;
  }

  async function saveProfile(updates) {
    const current = await getProfile();
    const merged = {
      ...current,
      ...updates,
      id: 'default',
      updatedAt: new Date().toISOString()
    };
    await put('profile', merged);
    if (updates.currency) await setSetting('currency', updates.currency);
    if (updates.theme) {
      await setSetting('theme', updates.theme);
      applyTheme(updates.theme);
    }
    return merged;
  }

  /* --------------------------------------------------------------------------
     INITIAL SEEDING & SAMPLE FINTECH DATA GENERATOR
     ----------------------------------------------------------------------- */

  async function ensureSeeded() {
    await open();
    await getProfile();

    const cats = await getAll('categories');
    if (cats.length === 0) {
      await bulkPut('categories', DEFAULT_CATEGORIES);
    }

    const rules = await getAll('rules');
    if (rules.length === 0) {
      await bulkPut('rules', DEFAULT_RULES);
    }

    const tags = await getAll('tags');
    if (tags.length === 0) {
      await bulkPut(
        'tags',
        DEFAULT_TAGS.map((name) => ({ name, createdAt: new Date().toISOString() }))
      );
    }

    const accounts = await getAll('accounts');
    if (accounts.length === 0) {
      const now = new Date().toISOString();
      await bulkPut('accounts', [
        {
          id: 'acc_cash_default',
          name: 'Cash Wallet',
          type: 'cash',
          bankName: 'Cash',
          accountNumber: 'CASH',
          openingBalance: 0,
          currentBalance: 0,
          creditLimit: 0,
          createdAt: now,
          updatedAt: now
        },
        {
          id: 'acc_savings_default',
          name: 'Primary Savings',
          type: 'savings',
          bankName: 'Primary Bank',
          accountNumber: 'XXXX1001',
          openingBalance: 0,
          currentBalance: 0,
          creditLimit: 0,
          createdAt: now,
          updatedAt: now
        }
      ]);
    }

    const existingTheme = await getSetting('theme', null);
    if (!existingTheme) {
      await setSetting('theme', 'system');
      await setSetting('currency', 'INR');
      await setSetting('language', 'en-IN');
      await setSetting('dateFormat', 'DD/MM/YYYY');
      await setSetting('numberFormat', 'en-IN');
      await setSetting('smsConsent', 'pending');
      await setSetting('smsTrackingEnabled', false);
    }
  }

  /**
   * Loads a rich, realistic personal finance dataset strictly offline
   * so users can immediately explore all charts, heatmaps, forecasts,
   * budgets, subscriptions, goals, and PDF reports.
   */
  async function loadDemoData() {
    await ensureSeeded();
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();

    const fmt = (year, monthIdx, day) => {
      const d = new Date(year, monthIdx, day);
      return toIsoDate(d);
    };

    const demoAccounts = [
      {
        id: 'acc_hdfc_4321',
        name: 'HDFC Savings XXXX4321',
        type: 'savings',
        bankName: 'HDFC Bank',
        accountNumber: 'XXXX4321',
        openingBalance: 95000,
        currentBalance: 142850,
        creditLimit: 0,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      },
      {
        id: 'acc_icici_9876',
        name: 'ICICI Coral Card XXXX9876',
        type: 'credit_card',
        bankName: 'ICICI Bank',
        accountNumber: 'XXXX9876',
        openingBalance: -6400,
        currentBalance: -14850,
        creditLimit: 150000,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      },
      {
        id: 'acc_sbi_8765',
        name: 'SBI Wealth XXXX8765',
        type: 'investment',
        bankName: 'SBI',
        accountNumber: 'XXXX8765',
        openingBalance: 210000,
        currentBalance: 245000,
        creditLimit: 0,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      },
      {
        id: 'acc_upi_wallet',
        name: 'UPI Lite Wallet',
        type: 'wallet',
        bankName: 'UPI Wallet',
        accountNumber: 'WALLET01',
        openingBalance: 5000,
        currentBalance: 3820,
        creditLimit: 0,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      },
      {
        id: 'acc_cash_default',
        name: 'Cash Wallet',
        type: 'cash',
        bankName: 'Cash',
        accountNumber: 'CASH',
        openingBalance: 4500,
        currentBalance: 3200,
        creditLimit: 0,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      }
    ];

    const sampleTxs = [
      // Current Month
      { id: generateId('tx'), type: 'income', date: fmt(y, m, 1), amount: 95000, merchant: 'Employer Tech Corp', description: 'Monthly Salary Credit', categoryId: 'cat_salary', accountId: 'acc_hdfc_4321', tags: ['#business'], notes: 'Direct NEFT salary', source: 'sms', reference: 'NEFT990123' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 2), amount: 22000, merchant: 'Apex Apartments', description: 'Monthly House Rent', categoryId: 'cat_rent', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: 'UPI Autopay', source: 'manual', reference: 'UPI442100' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 3), amount: 12450, merchant: 'HDFC Home Loan', description: 'Monthly EMI Debit', categoryId: 'cat_emi', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: 'Scheduled EMI', source: 'sms', reference: 'EMI77821' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 4), amount: 649, merchant: 'Netflix', description: 'Netflix Premium Plan', categoryId: 'cat_subscription', accountId: 'acc_icici_9876', tags: ['#family'], notes: 'Auto-renewal', source: 'sms', reference: 'NFLX8821' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 5), amount: 540, merchant: 'Zomato', description: 'Dinner Order', categoryId: 'cat_food', accountId: 'acc_upi_wallet', tags: [], notes: 'Weekend meal', source: 'sms', reference: 'UPI551920' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 6), amount: 3890, merchant: 'Amazon', description: 'Workspace Accessories', categoryId: 'cat_shopping', accountId: 'acc_icici_9876', tags: ['#business'], notes: 'USB-C Hub & Stand', source: 'sms', reference: 'AMZ23910' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 7), amount: 420, merchant: 'Uber', description: 'Airport Cab Ride', categoryId: 'cat_transport', accountId: 'acc_upi_wallet', tags: ['#business'], notes: 'Client visit', source: 'manual', reference: 'UBR112' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 8), amount: 2150, merchant: 'Tata Power', description: 'Monthly Electricity Bill', categoryId: 'cat_utilities', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: 'BBPS instant pay', source: 'sms', reference: 'BBPS4412' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 9), amount: 890, merchant: 'Swiggy', description: 'Lunch & Groceries', categoryId: 'cat_food', accountId: 'acc_icici_9876', tags: [], notes: '', source: 'sms', reference: 'SWG9021' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 10), amount: 1450, merchant: 'Apollo Pharmacy', description: 'Health Checkup & Meds', categoryId: 'cat_medical', accountId: 'acc_hdfc_4321', tags: ['#medical', '#family'], notes: 'Quarterly vitamins', source: 'manual', reference: 'APL882' },
      { id: generateId('tx'), type: 'transfer', date: fmt(y, m, 11), amount: 15000, merchant: 'SBI SIP Transfer', description: 'Index Fund Monthly SIP', categoryId: 'cat_investment', accountId: 'acc_hdfc_4321', toAccountId: 'acc_sbi_8765', tags: [], notes: 'Wealth builder', source: 'manual', reference: 'SIP1002' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 12), amount: 799, merchant: 'Airtel', description: 'Fiber Broadband Bill', categoryId: 'cat_bills', accountId: 'acc_hdfc_4321', tags: ['#business'], notes: '', source: 'sms', reference: 'AIR5512' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 13), amount: 119, merchant: 'Spotify', description: 'Spotify Premium Duo', categoryId: 'cat_subscription', accountId: 'acc_icici_9876', tags: [], notes: '', source: 'subscription', reference: 'SPT9001' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 14), amount: 2650, merchant: 'BookMyShow & Dining', description: 'Weekend Outing', categoryId: 'cat_entertainment', accountId: 'acc_icici_9876', tags: ['#family'], notes: 'IMAX tickets', source: 'manual', reference: 'BMS321' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m, 15), amount: 1650, merchant: 'Udemy', description: 'System Architecture Course', categoryId: 'cat_education', accountId: 'acc_icici_9876', tags: ['#education'], notes: 'Upskilling', source: 'manual', reference: 'UDM902' },

      // Previous Month (m - 1)
      { id: generateId('tx'), type: 'income', date: fmt(y, m - 1, 1), amount: 95000, merchant: 'Employer Tech Corp', description: 'Monthly Salary Credit', categoryId: 'cat_salary', accountId: 'acc_hdfc_4321', tags: ['#business'], notes: '', source: 'sms', reference: 'NEFT880100' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 1, 2), amount: 22000, merchant: 'Apex Apartments', description: 'Monthly House Rent', categoryId: 'cat_rent', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: '', source: 'manual', reference: 'UPI331000' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 1, 4), amount: 12450, merchant: 'HDFC Home Loan', description: 'Monthly EMI Debit', categoryId: 'cat_emi', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: '', source: 'sms', reference: 'EMI66510' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 1, 7), amount: 3100, merchant: 'Zomato', description: 'Team & Family Dinners', categoryId: 'cat_food', accountId: 'acc_icici_9876', tags: ['#family'], notes: '', source: 'sms', reference: 'ZMT1102' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 1, 11), amount: 6490, merchant: 'Amazon', description: 'Home Appliances', categoryId: 'cat_shopping', accountId: 'acc_icici_9876', tags: ['#family'], notes: '', source: 'sms', reference: 'AMZ19201' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 1, 16), amount: 5800, merchant: 'IndiGo Airlines', description: 'Weekend Trip Flight', categoryId: 'cat_travel', accountId: 'acc_icici_9876', tags: ['#vacation'], notes: 'Goa getaway', source: 'sms', reference: '6E8821' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 1, 20), amount: 1920, merchant: 'Tata Power', description: 'Electricity Bill', categoryId: 'cat_utilities', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: '', source: 'sms', reference: 'BBPS3301' },

      // Two Months Ago (m - 2)
      { id: generateId('tx'), type: 'income', date: fmt(y, m - 2, 1), amount: 92000, merchant: 'Employer Tech Corp', description: 'Monthly Salary Credit', categoryId: 'cat_salary', accountId: 'acc_hdfc_4321', tags: ['#business'], notes: '', source: 'sms', reference: 'NEFT770100' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 2, 2), amount: 22000, merchant: 'Apex Apartments', description: 'Monthly House Rent', categoryId: 'cat_rent', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: '', source: 'manual', reference: 'UPI221000' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 2, 5), amount: 12450, merchant: 'HDFC Home Loan', description: 'Monthly EMI Debit', categoryId: 'cat_emi', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: '', source: 'sms', reference: 'EMI55410' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 2, 12), amount: 4200, merchant: 'Swiggy', description: 'Food & Groceries', categoryId: 'cat_food', accountId: 'acc_upi_wallet', tags: [], notes: '', source: 'sms', reference: 'SWG4421' },
      { id: generateId('tx'), type: 'expense', date: fmt(y, m - 2, 18), amount: 2450, merchant: 'Uber', description: 'City Commute', categoryId: 'cat_transport', accountId: 'acc_upi_wallet', tags: [], notes: '', source: 'manual', reference: 'UBR882' },

      // Same Month Last Year (y - 1)
      { id: generateId('tx'), type: 'income', date: fmt(y - 1, m, 1), amount: 82000, merchant: 'Employer Tech Corp', description: 'Monthly Salary Credit', categoryId: 'cat_salary', accountId: 'acc_hdfc_4321', tags: ['#business'], notes: '', source: 'import', reference: 'LY9901' },
      { id: generateId('tx'), type: 'expense', date: fmt(y - 1, m, 4), amount: 41200, merchant: 'Annual Living Expenses', description: 'Rent, Food, Bills Summary', categoryId: 'cat_misc', accountId: 'acc_hdfc_4321', tags: ['#family'], notes: '', source: 'import', reference: 'LY9902' }
    ];

    const demoBudgets = [
      { id: 'bdg_overall', scope: 'monthly-overall', categoryId: '', amount: 65000, alertPct: 80, startDate: '', endDate: '', createdAt: now.toISOString() },
      { id: 'bdg_food', scope: 'category', categoryId: 'cat_food', amount: 8000, alertPct: 80, startDate: '', endDate: '', createdAt: now.toISOString() },
      { id: 'bdg_shopping', scope: 'category', categoryId: 'cat_shopping', amount: 6000, alertPct: 75, startDate: '', endDate: '', createdAt: now.toISOString() },
      { id: 'bdg_transport', scope: 'category', categoryId: 'cat_transport', amount: 4000, alertPct: 80, startDate: '', endDate: '', createdAt: now.toISOString() },
      { id: 'bdg_entertainment', scope: 'category', categoryId: 'cat_entertainment', amount: 3000, alertPct: 85, startDate: '', endDate: '', createdAt: now.toISOString() }
    ];

    const inThreeDays = toIsoDate(new Date(y, m, now.getDate() + 3));
    const inTwelveDays = toIsoDate(new Date(y, m, now.getDate() + 12));
    const inEighteenDays = toIsoDate(new Date(y, m, now.getDate() + 18));
    const nextMonthDate = toIsoDate(new Date(y, m + 1, 5));

    const demoSubscriptions = [
      { id: 'sub_netflix', name: 'Netflix Premium', amount: 649, cycle: 'monthly', nextRenewalDate: inThreeDays, accountId: 'acc_icici_9876', categoryId: 'cat_subscription', active: true },
      { id: 'sub_spotify', name: 'Spotify Duo', amount: 119, cycle: 'monthly', nextRenewalDate: inTwelveDays, accountId: 'acc_icici_9876', categoryId: 'cat_subscription', active: true },
      { id: 'sub_prime', name: 'Amazon Prime Video', amount: 1499, cycle: 'yearly', nextRenewalDate: inEighteenDays, accountId: 'acc_hdfc_4321', categoryId: 'cat_subscription', active: true },
      { id: 'sub_youtube', name: 'YouTube Premium', amount: 189, cycle: 'monthly', nextRenewalDate: nextMonthDate, accountId: 'acc_upi_wallet', categoryId: 'cat_subscription', active: true }
    ];

    const demoGoals = [
      { id: 'goal_emergency', name: 'Emergency Fund (6 Months)', icon: '🛡️', targetAmount: 350000, currentAmount: 215000, monthlyContribution: 15000, targetDate: fmt(y + 1, 6, 1), createdAt: now.toISOString() },
      { id: 'goal_vacation', name: 'Europe Summer Vacation', icon: '✈️', targetAmount: 200000, currentAmount: 85000, monthlyContribution: 12000, targetDate: fmt(y + 1, 4, 15), createdAt: now.toISOString() },
      { id: 'goal_home', name: 'Home Down Payment', icon: '🏡', targetAmount: 1500000, currentAmount: 620000, monthlyContribution: 25000, targetDate: fmt(y + 3, 0, 1), createdAt: now.toISOString() },
      { id: 'goal_vehicle', name: 'EV Upgrade Fund', icon: '🚗', targetAmount: 450000, currentAmount: 120000, monthlyContribution: 10000, targetDate: fmt(y + 2, 8, 1), createdAt: now.toISOString() }
    ];

    const demoNetWorth = [
      { id: 'nw_fd_1', kind: 'asset', name: 'HDFC Fixed Deposit 7.4%', category: 'Fixed Deposit', amount: 320000, updatedAt: now.toISOString() },
      { id: 'nw_mf_1', kind: 'asset', name: 'Nifty 50 Index Portfolio', category: 'Investments', amount: 410000, updatedAt: now.toISOString() },
      { id: 'nw_loan_1', kind: 'liability', name: 'HDFC Home Loan Principal', category: 'Loan', amount: 420000, updatedAt: now.toISOString() }
    ];

    await clearStore('accounts');
    await clearStore('transactions');
    await clearStore('budgets');
    await clearStore('subscriptions');
    await clearStore('goals');
    await clearStore('networthItems');

    await bulkPut('accounts', demoAccounts);
    await bulkPut('transactions', sampleTxs);
    await bulkPut('budgets', demoBudgets);
    await bulkPut('subscriptions', demoSubscriptions);
    await bulkPut('goals', demoGoals);
    await bulkPut('networthItems', demoNetWorth);

    await setSetting('lastImport', now.toISOString());
    return true;
  }

  /* --------------------------------------------------------------------------
     BACKUP & RESTORE ENGINE (WITH SCHEMA & VERSION VALIDATION)
     ----------------------------------------------------------------------- */

  async function createFullBackupObject() {
    const data = {};
    const recordCounts = {};

    for (const storeName of STORE_NAMES) {
      const records = await getAll(storeName);
      data[storeName] = records;
      recordCounts[storeName] = records.length;
    }

    const nowIso = new Date().toISOString();
    await setSetting('lastBackup', nowIso);

    return {
      app: APP_SIGNATURE,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      dbVersion: DB_VERSION,
      createdAt: nowIso,
      recordCounts,
      data
    };
  }

  async function restoreFromBackupObject(backupObj) {
    if (!backupObj || typeof backupObj !== 'object') {
      throw new Error('Invalid backup file format.');
    }
    if (backupObj.app !== APP_SIGNATURE) {
      throw new Error('Backup signature mismatch. Please choose a valid backup from AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR.');
    }
    if (!backupObj.schemaVersion || !backupObj.data || typeof backupObj.data !== 'object') {
      throw new Error('Backup metadata or schemaVersion is missing.');
    }
    const major = String(backupObj.schemaVersion).split('.')[0];
    if (major !== '1') {
      throw new Error(`Unsupported backup schema version: ${backupObj.schemaVersion}`);
    }

    await clearAllStores();

    for (const storeName of STORE_NAMES) {
      const items = backupObj.data[storeName];
      if (Array.isArray(items) && items.length > 0) {
        await bulkPut(storeName, items);
      }
    }

    await ensureSeeded();
    const profile = await getProfile();
    applyTheme(profile.theme || 'system');
    return backupObj.recordCounts || {};
  }

  /* --------------------------------------------------------------------------
     SHARED UTILITIES, FORMATTERS, THEME, PIN SECURITY & RUNTIME DETECTION
     ----------------------------------------------------------------------- */

  function generateId(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function toIsoDate(dateInput) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function getCurrentMonthKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  function formatCurrency(amount, currencyCode = 'INR', numberLocale = null) {
    const cfg = CURRENCY_LOCALES[currencyCode] || CURRENCY_LOCALES.INR;
    const loc = numberLocale || cfg.locale;
    const num = Number(amount) || 0;
    try {
      return new Intl.NumberFormat(loc, {
        style: 'currency',
        currency: currencyCode,
        maximumFractionDigits: 2
      }).format(num);
    } catch (_) {
      return `${cfg.symbol}${num.toFixed(2)}`;
    }
  }

  function formatDateDisplay(isoDate, format = 'DD/MM/YYYY') {
    if (!isoDate) return '—';
    const d = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
    if (Number.isNaN(d.getTime())) return String(isoDate);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    if (format === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
    if (format === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
    return `${dd}/${mm}/${yyyy}`;
  }

  function formatDateTimeDisplay(isoTs) {
    if (!isoTs) return 'Never';
    const d = new Date(isoTs);
    if (Number.isNaN(d.getTime())) return 'Never';
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function applyTheme(themePref = 'system') {
    const root = document.documentElement;
    root.setAttribute('data-theme', themePref || 'system');
  }

  function showToast(message, variant = 'info', durationMs = 3400) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${variant}`;
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      setTimeout(() => toast.remove(), 220);
    }, durationMs);
  }

  function downloadFile(content, filename, mimeType = 'application/json') {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 300);
  }

  /**
   * Generates a deterministic SVG monogram avatar when user has no uploaded photo.
   */
  function buildMonogramAvatar(fullName = 'Subin Khullar') {
    const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
    const initials = parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : (parts[0]?.slice(0, 2).toUpperCase() || 'SK');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#2563eb"/><text x="32" y="40" text-anchor="middle" font-family="system-ui,sans-serif" font-size="24" font-weight="700" fill="#ffffff">${initials}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  /**
   * Computes a lightweight SHA-256 (or deterministic fallback) hash for local PIN lock.
   */
  async function hashPin(pin) {
    const input = `AET_SK_2026_${String(pin)}`;
    if (global.crypto && global.crypto.subtle) {
      const bytes = new TextEncoder().encode(input);
      const digest = await global.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    let h = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fnv_${(h >>> 0).toString(16)}`;
  }

  /**
   * Estimates local storage footprint via Navigator Storage API or JSON byte measurement.
   */
  async function estimateStorageUsed() {
    let bytes = 0;
    let quotaBytes = 0;

    if (navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        bytes = est.usage || 0;
        quotaBytes = est.quota || 0;
      } catch (_) {
        // Fallback below
      }
    }

    if (!bytes) {
      let totalChars = 0;
      for (const storeName of STORE_NAMES) {
        const rows = await getAll(storeName);
        totalChars += JSON.stringify(rows).length;
      }
      bytes = totalChars * 2;
    }

    const formatBytes = (b) => {
      if (b < 1024) return `${b} B`;
      if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
      return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    };

    return {
      bytes,
      quotaBytes,
      formatted: formatBytes(bytes),
      quotaFormatted: quotaBytes ? formatBytes(quotaBytes) : 'Device Local'
    };
  }

  /**
   * Detects execution environment across Browser, PWA, Android WebView,
   * Capacitor, Cordova, and Trusted Web Activity (TWA).
   */
  function detectRuntimeEnvironment() {
    const hasCapacitor = Boolean(global.Capacitor && (global.Capacitor.isNativePlatform ? global.Capacitor.isNativePlatform() : true));
    const hasCordova = Boolean(global.cordova);
    const hasAndroidBridge = Boolean(global.AndroidSmsBridge || global.AndroidInterface);
    const isStandalonePwa = Boolean(
      (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) ||
      global.navigator.standalone === true
    );
    const isTwa = document.referrer && document.referrer.startsWith('android-app://');

    let mode = 'Standard Browser Mode';
    let supportsNativeSms = false;

    if (hasCapacitor) {
      mode = 'Capacitor Android App Mode';
      supportsNativeSms = Boolean(global.Capacitor?.Plugins?.SmsInbox || global.SmsInbox || hasAndroidBridge);
    } else if (hasCordova) {
      mode = 'Cordova Android App Mode';
      supportsNativeSms = Boolean(global.SMS || global.cordova?.plugins?.sms || hasAndroidBridge);
    } else if (hasAndroidBridge) {
      mode = 'Android WebView Mode';
      supportsNativeSms = true;
    } else if (isTwa) {
      mode = 'Trusted Web Activity (TWA) Mode';
      supportsNativeSms = false;
    } else if (isStandalonePwa) {
      mode = 'Progressive Web App (PWA) Mode';
      supportsNativeSms = false;
    }

    return {
      mode,
      supportsNativeSms,
      isOnline: navigator.onLine
    };
  }

  /**
   * Hydrates shared shell elements (sidebar toggle, avatar, greeting name,
   * theme toggle button, and local PIN lock gate) on any HTML page.
   */
  async function initSharedShell() {
    await ensureSeeded();
    const profile = await getProfile();
    const theme = (await getSetting('theme', profile.theme || 'system')) || 'system';
    applyTheme(theme);

    const avatarEl = document.getElementById('sidebar-user-avatar');
    const nameEl = document.getElementById('sidebar-user-name');
    if (avatarEl) {
      avatarEl.src = profile.photoDataUrl || buildMonogramAvatar(profile.fullName);
    }
    if (nameEl) {
      nameEl.textContent = profile.fullName || 'Subin Khullar';
    }

    const modeLabel = document.getElementById('runtime-mode-label');
    if (modeLabel) {
      modeLabel.textContent = `Mode: ${detectRuntimeEnvironment().mode}`;
    }

    // Sidebar Mobile Drawer Logic
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const toggleBtn = document.getElementById('sidebar-toggle');
    const closeBtn = document.getElementById('sidebar-close-btn');

    const closeSidebar = () => {
      if (sidebar) sidebar.classList.remove('open');
      if (backdrop) backdrop.classList.add('hidden');
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    };

    const openSidebar = () => {
      if (sidebar) sidebar.classList.add('open');
      if (backdrop) backdrop.classList.remove('hidden');
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'true');
    };

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (sidebar?.classList.contains('open')) closeSidebar();
        else openSidebar();
      });
    }
    if (closeBtn) closeBtn.addEventListener('click', closeSidebar);
    if (backdrop) backdrop.addEventListener('click', closeSidebar);

    // Quick Theme Cycle Button (System -> Light -> Dark)
    const themeBtn = document.getElementById('btn-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', async () => {
        const current = document.documentElement.getAttribute('data-theme') || 'system';
        const next = current === 'system' ? 'light' : current === 'light' ? 'dark' : 'system';
        applyTheme(next);
        await setSetting('theme', next);
        await saveProfile({ theme: next });
        const themeSel = document.getElementById('setting-theme');
        if (themeSel) themeSel.value = next;
        const profThemeSel = document.getElementById('profile-theme');
        if (profThemeSel) profThemeSel.value = next;
        showToast(`Theme set to ${next.toUpperCase()}`, 'info');
        global.dispatchEvent(new CustomEvent('aet:theme-changed', { detail: { theme: next } }));
      });
    }

    // Local PIN Lock Gate Verification
    await initPinGate();

    return { profile, closeSidebar };
  }

  async function initPinGate() {
    const pinEnabled = await getSetting('pinEnabled', false);
    const pinHash = await getSetting('pinHash', '');
    const overlay = document.getElementById('pin-lock-overlay');
    if (!overlay || !pinEnabled || !pinHash) return;

    // Session unlock flag so switching HTML pages in the same tab doesn't needlessly re-prompt
    if (sessionStorage.getItem('aet_pin_unlocked') === pinHash) return;

    overlay.classList.remove('hidden');
    const input = document.getElementById('pin-unlock-input');
    const btn = document.getElementById('btn-pin-unlock');
    const err = document.getElementById('pin-error-msg');
    const dots = document.querySelectorAll('#pin-dots-display span');

    const syncDots = () => {
      const len = input ? input.value.length : 0;
      dots.forEach((d, idx) => d.classList.toggle('filled', idx < len));
    };

    const attemptUnlock = async () => {
      if (!input) return;
      const enteredHash = await hashPin(input.value.trim());
      if (enteredHash === pinHash) {
        sessionStorage.setItem('aet_pin_unlocked', pinHash);
        overlay.classList.add('hidden');
        if (err) err.classList.add('hidden');
        input.value = '';
        syncDots();
        showToast('Vault unlocked locally', 'success');
      } else {
        if (err) err.classList.remove('hidden');
        input.value = '';
        syncDots();
      }
    };

    if (input) {
      input.addEventListener('input', syncDots);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') attemptUnlock();
      });
    }
    if (btn) btn.addEventListener('click', attemptUnlock);

    document.querySelectorAll('.pin-key[data-pin-key]').forEach((keyBtn) => {
      keyBtn.addEventListener('click', () => {
        if (!input) return;
        const val = keyBtn.getAttribute('data-pin-key');
        if (val === 'clear') input.value = '';
        else if (val === 'back') input.value = input.value.slice(0, -1);
        else if (input.value.length < 8) input.value += val;
        syncDots();
      });
    });
  }

  function lockAppNow() {
    sessionStorage.removeItem('aet_pin_unlocked');
    const overlay = document.getElementById('pin-lock-overlay');
    if (overlay) {
      overlay.classList.remove('hidden');
      const input = document.getElementById('pin-unlock-input');
      if (input) input.focus();
    }
  }

  global.ExpenseDB = {
    DB_NAME,
    DB_VERSION,
    BACKUP_SCHEMA_VERSION,
    APP_SIGNATURE,
    STORE_NAMES,
    DEFAULT_CATEGORIES,
    DEFAULT_RULES,
    DEFAULT_TAGS,
    open,
    getAll,
    get,
    put,
    remove,
    clearStore,
    clearAllStores,
    bulkPut,
    getSetting,
    setSetting,
    getAllSettingsMap,
    getProfile,
    saveProfile,
    ensureSeeded,
    loadDemoData,
    createFullBackupObject,
    restoreFromBackupObject,
    generateId,
    toIsoDate,
    getCurrentMonthKey,
    formatCurrency,
    formatDateDisplay,
    formatDateTimeDisplay,
    escapeHtml,
    applyTheme,
    showToast,
    downloadFile,
    buildMonogramAvatar,
    hashPin,
    estimateStorageUsed,
    detectRuntimeEnvironment,
    initSharedShell,
    lockAppNow
  };
})(window);
