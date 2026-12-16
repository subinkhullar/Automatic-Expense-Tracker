```javascript
/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: transactions.js
 * Purpose: Complete Transactions Module (Add, Edit, Duplicate, Delete, Search,
 *          Sort, Advanced Filters, CSV/JSON Export), Enhanced Mobile & Desktop
 *          Local SMS Transaction Extraction Engine (Multi-line SMS, Indian/Global
 *          Bank & UPI Formats, Sender ID Bank Recognition, XML/CSV/JSON SMS
 *          Backup Importer), Statement Parser, and Offline Import Wizard.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

(function (global) {
  'use strict';

  const DB = () => global.ExpenseDB;
  let _lastFiltered = [];
  let _pendingImport = null;

  function notifyChange(reason = 'transactions') {
    global.dispatchEvent(new CustomEvent('aet:data-changed', { detail: { reason } }));
  }

  /* --------------------------------------------------------------------------
     SMS TRANSACTION EXTRACTION ENGINE (100% ON-DEVICE, MOBILE-READY)
     ----------------------------------------------------------------------- */

  const KNOWN_BANKS = [
    'HDFC', 'ICICI', 'SBI', 'AXIS', 'KOTAK', 'YES BANK', 'INDUSIND',
    'PNB', 'BOB', 'IDFC', 'FEDERAL', 'CITI', 'AMEX', 'HSBC',
    'PAYTM', 'PHONEPE', 'GPAY', 'AMAZON PAY'
  ];

  const SENDER_BANK_CODES = {
    HDFC: 'HDFC',
    ICICI: 'ICICI',
    SBI: 'SBI',
    AXIS: 'AXIS',
    KOTAK: 'KOTAK',
    YESB: 'YES BANK',
    INDUS: 'INDUSIND',
    IDFC: 'IDFC',
    PNB: 'PNB',
    BOB: 'BOB',
    FED: 'FEDERAL',
    CITI: 'CITI',
    AMEX: 'AMEX',
    PAYTM: 'PAYTM',
    PHONEPE: 'PHONEPE',
    GPAY: 'GPAY'
  };

  const MONTH_ABBR = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
  };

  function parseCurrencyNumber(rawStr) {
    if (!rawStr) return NaN;
    const cleaned = String(rawStr).replace(/,/g, '').trim();
    return parseFloat(cleaned);
  }

  function hashString(str) {
    let h = 5381;
    const s = String(str || '');
    for (let i = 0; i < s.length; i += 1) {
      h = ((h << 5) + h) + s.charCodeAt(i);
    }
    return `h_${(h >>> 0).toString(16)}`;
  }

  /**
   * Splits pasted text from mobile SMS apps into distinct SMS messages while
   * keeping multi-line single SMS messages (common on Android/iOS) intact.
   */
  function splitSmsMessages(rawInput) {
    const normalized = String(rawInput || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!normalized) return [];

    // First split by blank lines or horizontal dividers
    const blocks = normalized.split(/\n\s*\n+|^\s*-{3,}\s*$/m).map((b) => b.trim()).filter(Boolean);
    const messages = [];

    const hasAmountToken = (txt) =>
      /(?:rs\.?|inr\.?|₹|\$|usd|eur)\s*[\d,]+/i.test(txt) ||
      /(?:debited|credited|spent|paid|sent|received)\s+(?:by|for|of)?\s*[\d,]+/i.test(txt);

    const startsNewSms = (line) =>
      /^(?:dear|your|amt\b|rs\.?|inr\.?|₹|\$|alert|you have|thank you|hdfc|icici|sbi|axis|kotak|upi\b|info:|txn\b)/i.test(line);

    for (const block of blocks) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length <= 1) {
        if (lines[0]) messages.push(lines[0]);
        continue;
      }

      let current = lines[0];
      for (let i = 1; i < lines.length; i += 1) {
        const line = lines[i];
        if (hasAmountToken(current) && startsNewSms(line) && hasAmountToken(line)) {
          messages.push(current);
          current = line;
        } else {
          current = `${current} ${line}`;
        }
      }
      if (current) messages.push(current);
    }

    return messages;
  }

  function extractBankName(text, senderHint = '') {
    const lowerText = String(text || '').toLowerCase();
    for (const bank of KNOWN_BANKS) {
      if (lowerText.includes(bank.toLowerCase())) {
        return bank;
      }
    }
    const upperSender = String(senderHint || '').toUpperCase();
    for (const [code, label] of Object.entries(SENDER_BANK_CODES)) {
      if (upperSender.includes(code)) {
        return label;
      }
    }
    return '';
  }

  function extractSmsDate(text, timestampHint = null) {
    // 1. YYYY-MM-DD
    const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoMatch) return isoMatch[1];

    // 2. DD-MMM-YY or DDMMMYY or DD MMM YYYY (e.g., 15Dec26, 15-Dec-2026)
    const alphaMatch = text.match(/\b(\d{1,2})[\s-]*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s-]*(\d{2,4})\b/i);
    if (alphaMatch) {
      const dd = String(Number(alphaMatch[1])).padStart(2, '0');
      const mm = String(MONTH_ABBR[alphaMatch[2].toLowerCase().slice(0, 3)] || 1).padStart(2, '0');
      let yy = Number(alphaMatch[3]);
      if (yy < 100) yy += 2000;
      return `${yy}-${mm}-${dd}`;
    }

    // 3. DD/MM/YY or DD-MM-YYYY
    const numMatch = text.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
    if (numMatch) {
      const parsed = normalizeDateInput(numMatch[1]);
      if (parsed) return parsed;
    }

    return timestampHint ? DB().toIsoDate(timestampHint) : DB().toIsoDate(new Date());
  }

  function extractMerchantName(text, bankName, subType) {
    const isNoiseMatch = (candidate) => {
      const c = String(candidate || '').trim();
      if (!c || c.length < 2) return true;
      if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(c)) return true;
      if (/^\d{1,2}[\s-]*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(c)) return true;
      if (/^(?:your|hdfc|icici|sbi|axis|kotak|a\/c|acct|account|card|debit|credit|upi|date|rs\.?|inr)/i.test(c) && /\b(?:card|bank|a\/c|acct|account)\b/i.test(c)) {
        return true;
      }
      return false;
    };

    const cleanCandidate = (raw) =>
      String(raw || '')
        .trim()
        .replace(/^(?:trf\s+to|paid\s+to|sent\s+to)\s+/i, '')
        .replace(/\b(?:ref(?:no)?|utr|upi|avl|bal|not you).*$/i, '')
        .replace(/[.,;:]+$/, '')
        .trim();

    // Priority 1: Explicit merchant/payee prepositions (at, to, towards, trf to, merchant)
    const regexList = [
      /(?:\btrf\s+to|\bpaid\s+to|\btransferred\s+to|\btowards|\bmerchant)\s+([A-Za-z0-9 &._'*/-]{2,36}?)(?=\s+(?:using|via|from|on|ref|upi|avl|bal|for|dated|not you|\.)|$)/gi,
      /(?:\bat|\bto)\s+([A-Za-z0-9 &._'*-]{2,34}?)(?=\s+(?:using|via|from|on|ref|upi|avl|bal|for|dated|not you|\.)|$)/gi,
      /(?:\bon|\bvia)\s+([A-Za-z0-9 &._'*-]{2,34}?)(?=\s+(?:using|via|from|at|to|ref|upi|avl|bal|for|dated|not you|\.)|$)/gi
    ];

    for (const rx of regexList) {
      let m;
      while ((m = rx.exec(text)) !== null) {
        const cleaned = cleanCandidate(m[1]);
        if (!isNoiseMatch(cleaned)) {
          return cleaned;
        }
      }
    }

    // Priority 2: UPI Slash format (UPI/P2M/123456/Zomato or UPI/432100/Swiggy)
    const upiSlash = text.match(/\bUPI\/(?:P2[AM]\/)?(?:\d+\/)?([A-Za-z][A-Za-z0-9 ._-]{2,28})/i);
    if (upiSlash && !isNoiseMatch(upiSlash[1])) {
      return cleanCandidate(upiSlash[1]);
    }

    // Priority 3: UPI VPA handle (zomato@okaxis -> Zomato)
    const vpaMatch = text.match(/\b([a-z0-9._-]{2,24})@(?:ok[a-z]+|ybl|ibl|axl|paytm|upi|hdfcbank|icici)\b/i);
    if (vpaMatch) {
      const handle = vpaMatch[1].replace(/[._-]+/g, ' ').trim();
      return handle.charAt(0).toUpperCase() + handle.slice(1);
    }

    if (/\bsalary\b/i.test(text)) return 'Employer';
    if (subType === 'EMI') return bankName ? `${bankName} EMI` : 'Loan EMI';
    return bankName ? `${bankName} Transaction` : 'Unknown Merchant';
  }

  /**
   * Parses a single SMS or bank alert string and extracts structured financial
   * attributes locally without any external API.
   */
  function parseSmsMessage(rawText, timestampHint = null, senderHint = '') {
    const text = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    const lower = text.toLowerCase();

    // Reject non-transaction SMS: OTPs, failed/declined txns, promo/loan offers, reminders & balance-only alerts
    if (/\b(?:otp|one[- ]time\s*password|verification\s*code|passcode|cvv|do\s+not\s+share)\b/i.test(lower)) return null;
    if (/\b(?:failed|declined|rejected|cancelled|canceled|unsuccessful|could\s+not\s+be\s+processed|insufficient\s+(?:funds|balance)|bounced|timed\s+out)\b/i.test(lower)) return null;
    if (/\b(?:pre-?approved|eligible\s+for|apply\s+now|avail\s+now|loan\s+(?:offer|up\s*to)|up\s*to\s+(?:rs\.?|inr\.?|₹)|credit\s+limit\s+(?:increased|enhanced|upgrade)|increase\s+your\s+limit|win\s+up\s*to|flat\s+\d+%\s+off|use\s+code|offer\s+valid|click\s+here|t&c\s+apply|unsubscribe)\b/i.test(lower)) return null;

    const hasActionVerb =
      /\b(?:debited|credited|spent|paid|sent|withdrawn|received|deducted|charged|deposited|transferred|trf|purchased|refunded|reversed|auto-?debited|dr|cr)\b/i.test(lower);
    if (!hasActionVerb) return null;

    if (/\b(?:reminder|is\s+due\s+on|will\s+be\s+debited|upcoming\s+(?:emi|bill|payment)|payment\s+request|has\s+requested|requesting\s+(?:rs|inr|₹)|statement\s+(?:is\s+)?generated)\b/i.test(lower)
      && !/\b(?:debited|credited|spent|paid|received|deducted|charged)\b/i.test(lower)) {
      return null;
    }

    // 1. Extract primary transaction amount (strip trailing Avl Bal / Avl Limit / Due figures first so we never grab account balance)
    const txAmountSearchText = text
      .replace(/(?:avl\.?\s*bal(?:ance)?|bal(?:ance)?|clear\s*bal|avl\.?\s*(?:cr\.?\s*)?limit|available\s*limit|total\s*(?:amt|amount)?\s*due|min(?:imum)?\s*(?:amt|amount)?\s*due)\s*(?:is|:)?\s*(?:rs\.?|inr\.?|₹|\$)?\s*[\d,]+(?:\.\d{1,2})?/gi, ' ');

    const amtMatch =
      txAmountSearchText.match(/(?:rs\.?|inr\.?|₹|\$|usd|eur)\s*([\d,]+(?:\.\d{1,2})?)/i)
      || txAmountSearchText.match(/(?:amount\s*(?:of|is|:)?\s*)(?:rs\.?|inr\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i)
      || txAmountSearchText.match(/(?:debited|credited|spent|paid|sent|received|withdrawn|deducted|charged)\s+(?:by|for|of|with)?\s*([\d,]+(?:\.\d{1,2})?)/i);

    const amount = amtMatch ? parseCurrencyNumber(amtMatch[1]) : NaN;
    if (!amount || Number.isNaN(amount) || amount <= 0) return null;

    // 2. Detect Transaction Type & Subtype
    let type = 'expense';
    let subType = 'Expense';

    const isCardBillPayment =
      /(?:credit\s*card\s*(?:bill|payment|dues)|towards\s+.*credit\s*card|payment\s+.*?(?:received|credited|made|towards|for).*?(?:credit\s*card|\bcard\b)|thank\s+you\s+for\s+(?:your\s+)?payment.*?\bcard\b)/i.test(lower)
      && !/\b(?:spent|used|charged|purchase|pos|ecom)\b/i.test(lower);
    const isSelfOrWalletTransfer =
      /\b(transferred to self|own account|self transfer|internal transfer|added to.*wallet|wallet top-?up|loaded.*wallet)\b/i.test(lower);

    if (isCardBillPayment) {
      type = 'transfer';
      subType = 'Card Payment';
    } else if (isSelfOrWalletTransfer) {
      type = 'transfer';
      subType = 'Transfer';
    } else if (/\b(refund|cashback|reversed|reversal)\b/i.test(lower)) {
      type = 'income';
      subType = 'Refund';
    } else if (/\b(credited|received|salary|deposited|credit alert)\b/i.test(lower) && !/credit card.*(?:spent|debited|used|charged)/i.test(lower)) {
      type = 'income';
      subType = 'Income';
    } else if (/\b(emi|loan payment|instalment|installment)\b/i.test(lower)) {
      type = 'expense';
      subType = /\bloan\b/i.test(lower) ? 'Loan Payment' : 'EMI';
    } else if (/\b(subscription|auto-?debit|mandate|autopay|netflix|spotify|prime|youtube)\b/i.test(lower)) {
      type = 'expense';
      subType = 'Subscription';
    }

    // 3. Extract Bank Name from body or SMS sender ID
    const bankName = extractBankName(text, senderHint);

    // 4. Extract Masked Account Number & Type Hint
    let accountNumber = '';
    const accMatch =
      text.match(/(?:a\/c|ac\b|acct|account|card)\s*(?:(?:no\.?|ending|with|in|bearing)\s*)*([x*]*\d{4})\b/i)
      || text.match(/\b(?:x{2,}|\*{1,})(\d{4})\b/i);
    if (accMatch) {
      const digits = accMatch[1].slice(-4);
      accountNumber = `XXXX${digits}`;
    }

    let accountTypeHint = 'savings';
    if (/\b(credit card|coral|millennia|regalia|amex|visa|mastercard|card)\b/i.test(lower)) {
      accountTypeHint = 'credit_card';
    } else if (/\b(wallet|paytm|phonepe|gpay|upi lite)\b/i.test(lower) && !accountNumber) {
      accountTypeHint = 'wallet';
    }

    // 5. Extract Available Running Balance & Available Credit Limit
    let availableBalance = null;
    const balMatch = text.match(/(?:avl\.?\s*bal(?:ance)?|bal(?:ance)?|clear\s*bal)\s*(?:is|:)?\s*(?:rs\.?|inr\.?|₹|\$)?\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (balMatch) {
      availableBalance = parseCurrencyNumber(balMatch[1]);
    }

    let availableCreditLimit = null;
    const limitMatch = text.match(/(?:avl\.?\s*(?:cr\.?\s*)?limit|available\s*limit)\s*(?:is|:)?\s*(?:rs\.?|inr\.?|₹|\$)?\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (limitMatch) {
      availableCreditLimit = parseCurrencyNumber(limitMatch[1]);
    }

    // 6. Extract UPI / Transaction Reference
    let reference = '';
    const refMatch = text.match(/(?:upi\s*ref(?:\s*no)?|ref(?:no|\s*no)?|txn\s*id|utr)\s*[:#-]?\s*([a-z0-9]{6,22})/i);
    if (refMatch) reference = refMatch[1].toUpperCase();

    // 7. Extract Merchant / Payee
    const merchant = extractMerchantName(text, bankName, subType);

    // 8. Extract Date & Time
    const isoDate = extractSmsDate(text, timestampHint);
    const timeMatch = text.match(/\b(\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)\b/i);
    const time = timeMatch ? timeMatch[1].toUpperCase() : '';

    const isCreditCardPaymentReceived =
      isCardBillPayment && /\b(?:received|credited|thank\s+you\s+for)\b/i.test(lower);

    return {
      rawText: text,
      smsHash: hashString(`${isoDate}|${amount}|${type}|${reference || text.slice(0, 64)}`),
      amount,
      type,
      subType,
      isCreditCardPaymentReceived,
      merchant,
      bankName,
      accountNumber,
      accountTypeHint,
      availableBalance,
      availableCreditLimit,
      reference,
      date: isoDate,
      time
    };
  }

  /**
   * Executes local extraction, auto-categorization, account recognition,
   * balance alignment, and audit logging on an array of SMS messages.
   */
  function normalizeDupText(val) {
    return String(val || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function daysBetweenIso(d1, d2) {
    const t1 = Date.parse(String(d1 || ''));
    const t2 = Date.parse(String(d2 || ''));
    if (Number.isNaN(t1) || Number.isNaN(t2)) return 999;
    return Math.abs(t1 - t2) / 86400000;
  }

  function createDuplicateTracker(initialTxs = []) {
    const hashes = new Set();
    const byRef = new Map();
    const bySig = new Map();

    const register = (tx) => {
      if (!tx) return;
      if (tx.smsHash) hashes.add(tx.smsHash);
      const amt = Number(tx.amount) || 0;
      const type = String(tx.type || '').toLowerCase();
      const date = String(tx.date || '').slice(0, 10);
      const ref = normalizeDupText(tx.reference);
      if (ref.length >= 6) {
        const refKey = `${type}|${amt.toFixed(2)}|${ref}`;
        if (!byRef.has(refKey)) byRef.set(refKey, []);
        byRef.get(refKey).push(date);
      }
      const merch = normalizeDupText(tx.merchant);
      if (date && merch && merch !== 'unknownmerchant' && merch !== 'general') {
        const sigKey = `${date}|${type}|${amt.toFixed(2)}|${merch}`;
        if (!bySig.has(sigKey)) bySig.set(sigKey, []);
        bySig.get(sigKey).push({
          time: String(tx.time || '').trim(),
          ref,
          accountId: tx.accountId || ''
        });
      }
    };

    const isDuplicate = (candidate) => {
      if (!candidate) return false;
      if (candidate.smsHash && hashes.has(candidate.smsHash)) return true;

      const amt = Number(candidate.amount) || 0;
      const type = String(candidate.type || '').toLowerCase();
      const date = String(candidate.date || '').slice(0, 10);
      const ref = normalizeDupText(candidate.reference);
      if (ref.length >= 6) {
        const refKey = `${type}|${amt.toFixed(2)}|${ref}`;
        const prevDates = byRef.get(refKey) || [];
        if (prevDates.some((d) => daysBetweenIso(d, date) <= 1)) return true;
      }

      const merch = normalizeDupText(candidate.merchant);
      if (date && merch && merch !== 'unknownmerchant' && merch !== 'general') {
        const sigKey = `${date}|${type}|${amt.toFixed(2)}|${merch}`;
        const matches = bySig.get(sigKey) || [];
        const candTime = String(candidate.time || '').trim();
        for (const m of matches) {
          // If both have distinct non-empty references, they are distinct transactions
          if (ref.length >= 6 && m.ref.length >= 6 && ref !== m.ref) continue;
          // If both have distinct timestamps (e.g. two coffees at 09:15 and 16:40), keep both
          if (candTime && m.time && candTime !== m.time) continue;
          return true;
        }
      }
      return false;
    };

    initialTxs.forEach(register);
    return { isDuplicate, register };
  }

  function snapshotSortKey(dateStr, timeStr, tsHint) {
    if (tsHint !== null && tsHint !== undefined && tsHint !== '') {
      const n = typeof tsHint === 'number' ? tsHint : Date.parse(tsHint);
      if (!Number.isNaN(n)) return n;
    }
    const iso = `${String(dateStr || '1970-01-01').slice(0, 10)} ${String(timeStr || '00:00')}`;
    const parsed = Date.parse(iso);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  async function processSmsBatch(messages = [], sourceLabel = 'sms') {
    const existingTxs = await DB().getAll('transactions');
    const dupTracker = createDuplicateTracker(existingTxs);
    const latestSnapshots = new Map();

    let processed = 0;
    let extracted = 0;
    let duplicates = 0;
    let accountsCreated = 0;
    let balancesUpdated = 0;
    const touchedAccountIds = new Set();

    for (const item of messages) {
      const body = typeof item === 'string'
        ? item
        : (item.body || item.text || item.message || item.smsBody || '');
      const ts = typeof item === 'object' ? (item.date || item.timestamp || item.time || null) : null;
      const sender = typeof item === 'object' ? (item.address || item.sender || item.from || '') : '';
      if (!String(body).trim()) continue;
      processed += 1;

      const parsed = parseSmsMessage(body, ts, sender);
      if (!parsed) continue;

      if (dupTracker.isDuplicate(parsed)) {
        duplicates += 1;
        continue;
      }

      // Account Recognition
      const { account, created } = await global.ExpenseAccounts.recognizeOrCreateAccount({
        bankName: parsed.bankName,
        accountNumber: parsed.accountNumber,
        typeHint: parsed.accountTypeHint,
        balanceSnapshot: parsed.availableBalance,
        creditLimitSnapshot: parsed.availableCreditLimit
      });
      if (created) accountsCreated += 1;

      // Auto-Categorization
      const prediction = await global.ExpenseCategories.predictCategory(
        parsed.merchant,
        `${parsed.subType} ${parsed.rawText}`,
        parsed.type
      );

      let categoryId = prediction.categoryId;
      if (parsed.subType === 'EMI' || parsed.subType === 'Loan Payment') categoryId = 'cat_emi';
      if (parsed.subType === 'Subscription' && categoryId === 'cat_misc') categoryId = 'cat_subscription';

      const txRecord = {
        id: DB().generateId('tx'),
        type: parsed.type,
        date: parsed.date,
        time: parsed.time,
        amount: parsed.amount,
        merchant: parsed.merchant,
        description: `${parsed.subType}${parsed.bankName ? ` • ${parsed.bankName}` : ''}`,
        categoryId,
        accountId: parsed.isCreditCardPaymentReceived ? '' : account.id,
        toAccountId: parsed.isCreditCardPaymentReceived ? account.id : '',
        tags: [],
        notes: `Extracted locally (${sourceLabel})${parsed.reference ? ` • Ref: ${parsed.reference}` : ''}`,
        source: sourceLabel,
        reference: parsed.reference,
        smsHash: parsed.smsHash,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await DB().put('transactions', txRecord);
      dupTracker.register(txRecord);
      extracted += 1;
      touchedAccountIds.add(account.id);

      const effectiveSnap = (parsed.availableBalance !== null && !Number.isNaN(parsed.availableBalance))
        ? parsed.availableBalance
        : (parsed.accountTypeHint === 'credit_card' && parsed.availableCreditLimit !== null && !Number.isNaN(parsed.availableCreditLimit)
          ? parsed.availableCreditLimit
          : null);
      if (effectiveSnap !== null) {
        const sortKey = snapshotSortKey(parsed.date, parsed.time, ts);
        const prevSnap = latestSnapshots.get(account.id);
        if (!prevSnap || sortKey >= prevSnap.sortKey) {
          latestSnapshots.set(account.id, { balance: effectiveSnap, date: parsed.date, sortKey });
        }
      }

      const catObj = await DB().get('categories', categoryId);
      await DB().put('smsLogs', {
        id: DB().generateId('smslog'),
        timestamp: new Date().toISOString(),
        rawPreview: parsed.rawText.slice(0, 140),
        merchant: parsed.merchant,
        amount: parsed.amount,
        type: parsed.type,
        accountLabel: account.name,
        categoryName: catObj ? catObj.name : 'Miscellaneous',
        reference: parsed.reference,
        source: sourceLabel
      });
    }

    for (const [accId, snap] of latestSnapshots.entries()) {
      await global.ExpenseAccounts.alignAccountWithSnapshot(accId, snap.balance, snap.date);
      balancesUpdated += 1;
    }
    await global.ExpenseAccounts.recalculateAllBalances();

    // Update Transparency & Live SMS Metrics
    const prevProcessed = Number(await DB().getSetting('smsProcessedCount', 0));
    const prevExtracted = Number(await DB().getSetting('txExtractedCount', 0));
    const prevCats = Number(await DB().getSetting('catsAssignedCount', 0));
    const prevAccs = Number(await DB().getSetting('accountsDetectedCount', 0));

    await DB().setSetting('smsProcessedCount', prevProcessed + processed);
    await DB().setSetting('txExtractedCount', prevExtracted + extracted);
    await DB().setSetting('catsAssignedCount', prevCats + extracted);
    await DB().setSetting('accountsDetectedCount', prevAccs + accountsCreated);
    await DB().setSetting('lastSmsScan', new Date().toISOString());

    notifyChange('sms-batch');

    return {
      processed,
      extracted,
      duplicates,
      accountsCreated,
      balancesUpdated: Math.max(balancesUpdated, touchedAccountIds.size)
    };
  }

  /* --------------------------------------------------------------------------
     TRANSACTION CRUD, DUPLICATE, FILTER & SORT
     ----------------------------------------------------------------------- */

  async function saveTransaction(payload) {
    const id = payload.id || DB().generateId('tx');
    const existing = await DB().get('transactions', id);
    const now = new Date().toISOString();

    const tagsArray = Array.isArray(payload.tags)
      ? payload.tags
      : String(payload.tags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

    const normalizedTags = await global.ExpenseCategories.syncTagsFromArray(tagsArray);

    const record = {
      id,
      type: payload.type || 'expense',
      date: payload.date || DB().toIsoDate(new Date()),
      time: payload.time || '',
      amount: Math.abs(Number(payload.amount) || 0),
      merchant: String(payload.merchant || '').trim() || 'General',
      description: String(payload.description || '').trim(),
      categoryId: payload.categoryId || 'cat_misc',
      accountId: payload.accountId,
      toAccountId: payload.type === 'transfer' ? payload.toAccountId : '',
      tags: normalizedTags,
      notes: String(payload.notes || '').trim(),
      source: existing ? existing.source : (payload.source || 'manual'),
      reference: payload.reference || (existing ? existing.reference : ''),
      smsHash: existing ? existing.smsHash : '',
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    await DB().put('transactions', record);

    // Auto-learn merchant -> category rule if user modified/chose category
    if (record.merchant && record.categoryId && record.type !== 'transfer') {
      await global.ExpenseCategories.learnFromCorrection(record.merchant, record.categoryId);
    }

    await global.ExpenseAccounts.recalculateAllBalances();
    notifyChange('transactions');
    return record;
  }

  async function duplicateTransaction(txId) {
    const orig = await DB().get('transactions', txId);
    if (!orig) return null;
    const copy = {
      ...orig,
      id: DB().generateId('tx'),
      date: DB().toIsoDate(new Date()),
      source: 'manual',
      smsHash: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await DB().put('transactions', copy);
    await global.ExpenseAccounts.recalculateAllBalances();
    notifyChange('transactions');
    return copy;
  }

  async function deleteTransaction(txId) {
    await DB().remove('transactions', txId);
    await global.ExpenseAccounts.recalculateAllBalances();
    notifyChange('transactions');
  }

  function getFilteredTransactions(txs, catMap, accMap) {
    const q = (document.getElementById('tx-filter-search')?.value || '').trim().toLowerCase();
    const type = document.getElementById('tx-filter-type')?.value || 'all';
    const cat = document.getElementById('tx-filter-category')?.value || 'all';
    const acc = document.getElementById('tx-filter-account')?.value || 'all';
    const tag = document.getElementById('tx-filter-tag')?.value || 'all';
    const from = document.getElementById('tx-filter-from')?.value || '';
    const to = document.getElementById('tx-filter-to')?.value || '';
    const sortBy = document.getElementById('tx-sort-by')?.value || 'date-desc';

    const filtered = txs.filter((tx) => {
      if (type !== 'all' && tx.type !== type) return false;
      if (cat !== 'all' && tx.categoryId !== cat) return false;
      if (acc !== 'all' && tx.accountId !== acc && tx.toAccountId !== acc) return false;
      if (tag !== 'all' && !(tx.tags || []).includes(tag)) return false;
      if (from && tx.date < from) return false;
      if (to && tx.date > to) return false;
      if (q) {
        const hay = [
          tx.merchant,
          tx.description,
          tx.notes,
          tx.reference,
          catMap[tx.categoryId]?.name,
          accMap[tx.accountId]?.name,
          ...(tx.tags || [])
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'date-asc') return String(a.date).localeCompare(String(b.date));
      if (sortBy === 'amount-desc') return (Number(b.amount) || 0) - (Number(a.amount) || 0);
      if (sortBy === 'amount-asc') return (Number(a.amount) || 0) - (Number(b.amount) || 0);
      if (sortBy === 'merchant-asc') return String(a.merchant || '').localeCompare(String(b.merchant || ''));
      return String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    return filtered;
  }

  async function renderTransactionsView() {
    const [txs, categories, accounts, settings] = await Promise.all([
      DB().getAll('transactions'),
      DB().getAll('categories'),
      DB().getAll('accounts'),
      DB().getAllSettingsMap()
    ]);

    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    const accMap = Object.fromEntries(accounts.map((a) => [a.id, a]));
    const currency = settings.currency || 'INR';
    const dateFmt = settings.dateFormat || 'DD/MM/YYYY';

    _lastFiltered = getFilteredTransactions(txs, catMap, accMap);

    let inc = 0;
    let exp = 0;
    _lastFiltered.forEach((t) => {
      if (t.type === 'income') inc += Number(t.amount) || 0;
      else if (t.type === 'expense') exp += Number(t.amount) || 0;
    });

    const summaryEl = document.getElementById('tx-filtered-summary');
    if (summaryEl) {
      summaryEl.innerHTML = `
        <span><strong>${_lastFiltered.length}</strong> txns</span> •
        <span class="text-success">In: ${DB().formatCurrency(inc, currency)}</span> •
        <span class="text-danger">Out: ${DB().formatCurrency(exp, currency)}</span>
      `;
    }

    const container = document.getElementById('transactions-list-container');
    if (!container) return;

    if (!_lastFiltered.length) {
      container.innerHTML = `
        <div class="text-center" style="padding:32px 16px;">
          <p class="text-muted">No transactions match the current filters.</p>
          <button type="button" class="btn btn-primary btn-sm" id="btn-empty-add-tx">+ Add Your First Transaction</button>
        </div>
      `;
      container.querySelector('#btn-empty-add-tx')?.addEventListener('click', () => openTransactionModal(null));
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Merchant &amp; Description</th>
            <th>Category</th>
            <th>Account</th>
            <th>Tags</th>
            <th>Amount</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${_lastFiltered.map((tx) => {
            const c = catMap[tx.categoryId] || { icon: '📦', name: 'Misc', color: '#64748b' };
            const a = accMap[tx.accountId] || { name: 'Account' };
            const toA = tx.toAccountId ? accMap[tx.toAccountId] : null;
            const amtClass = tx.type === 'income' ? 'text-success' : tx.type === 'expense' ? 'text-danger' : 'text-primary';
            const prefix = tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : '⇄ ';
            return `
              <tr>
                <td>
                  <div>${DB().formatDateDisplay(tx.date, dateFmt)}</div>
                  <span class="badge badge-neutral text-xs">${DB().escapeHtml(tx.source || 'manual')}</span>
                </td>
                <td>
                  <strong>${DB().escapeHtml(tx.merchant)}</strong>
                  <div class="text-xs text-muted">${DB().escapeHtml(tx.description || tx.notes || '')}</div>
                </td>
                <td>
                  <span class="badge badge-neutral" style="border-color:${DB().escapeHtml(c.color)}55;">
                    ${DB().escapeHtml(c.icon)} ${DB().escapeHtml(c.name)}
                  </span>
                </td>
                <td>
                  <span class="text-sm">${DB().escapeHtml(a.name)}</span>
                  ${toA ? `<div class="text-xs text-muted">→ ${DB().escapeHtml(toA.name)}</div>` : ''}
                </td>
                <td>
                  ${(tx.tags || []).map((t) => `<span class="tag-chip">${DB().escapeHtml(t)}</span>`).join(' ')}
                </td>
                <td class="${amtClass}"><strong>${prefix}${DB().formatCurrency(tx.amount, currency)}</strong></td>
                <td>
                  <div class="toolbar-actions">
                    <button type="button" class="btn btn-ghost btn-sm" data-edit-tx="${DB().escapeHtml(tx.id)}" title="Edit">✏️</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-dup-tx="${DB().escapeHtml(tx.id)}" title="Duplicate">⧉</button>
                    <button type="button" class="btn btn-ghost btn-sm text-danger" data-del-tx="${DB().escapeHtml(tx.id)}" title="Delete">🗑️</button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;

    container.querySelectorAll('[data-edit-tx]').forEach((b) => {
      b.addEventListener('click', () => openTransactionModal(b.getAttribute('data-edit-tx')));
    });
    container.querySelectorAll('[data-dup-tx]').forEach((b) => {
      b.addEventListener('click', async () => {
        await duplicateTransaction(b.getAttribute('data-dup-tx'));
        DB().showToast('Transaction duplicated.', 'success');
      });
    });
    container.querySelectorAll('[data-del-tx]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (confirm('Delete this transaction?')) {
          await deleteTransaction(b.getAttribute('data-del-tx'));
          DB().showToast('Transaction deleted.', 'info');
        }
      });
    });
  }

  /* --------------------------------------------------------------------------
     OFFLINE IMPORT WIZARD (CSV, JSON, SMS XML/CSV/JSON, STATEMENTS PDF/CSV/JSON)
     ----------------------------------------------------------------------- */

  function normalizeDateInput(raw) {
    if (!raw) return null;
    const s = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (dmy) {
      let d = Number(dmy[1]);
      let m = Number(dmy[2]);
      let y = Number(dmy[3]);
      if (y < 100) y += 2000;
      if (m > 12 && d <= 12) [d, m] = [m, d];
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) return DB().toIsoDate(parsed);
    return null;
  }

  function parseCsvRows(csvText) {
    const lines = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim());
    if (lines.length < 2) return [];
    const splitLine = (line) => {
      const out = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === ',' && !inQuotes) {
          out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      out.push(cur.trim());
      return out.map((v) => v.replace(/^"|"$/g, ''));
    };

    const headers = splitLine(lines[0]).map((h) => h.toLowerCase().trim());
    return lines.slice(1).map((line, idx) => {
      const vals = splitLine(line);
      const obj = { _rowNumber: idx + 2 };
      headers.forEach((h, i) => {
        obj[h] = vals[i] !== undefined ? vals[i] : '';
      });
      return obj;
    });
  }

  function extractPdfTextLines(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const decoded = new TextDecoder('latin1').decode(bytes);
    const chunks = [];
    const regex = /\(([^()]{3,200})\)/g;
    let m;
    while ((m = regex.exec(decoded)) !== null) {
      const clean = m[1].replace(/\\[()\\]/g, '').replace(/[^\x20-\x7E]/g, ' ').trim();
      if (clean.length >= 3) chunks.push(clean);
    }
    const combined = chunks.join(' ');
    return combined.split(/(?=\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b)/g);
  }

  async function prepareImportWizard(sourceType, file) {
    const errors = [];
    const [existingTxs, categories, accounts] = await Promise.all([
      DB().getAll('transactions'),
      DB().getAll('categories'),
      DB().getAll('accounts')
    ]);

    const catByName = Object.fromEntries(categories.map((c) => [c.name.toLowerCase(), c]));
    const accByName = Object.fromEntries(accounts.map((a) => [a.name.toLowerCase(), a]));
    const defaultAccId = accounts[0]?.id || 'acc_cash_default';
    const dupTracker = createDuplicateTracker(existingTxs);

    let storeTarget = 'transactions';
    let records = [];
    let duplicateCount = 0;

    try {
      if (sourceType === 'statement' && file.name.toLowerCase().endsWith('.pdf')) {
        const buf = await file.arrayBuffer();
        const lines = extractPdfTextLines(buf);
        const smsMessages = lines.filter((l) => /\d/.test(l));
        smsMessages.forEach((line, idx) => {
          const parsed = parseSmsMessage(line);
          if (parsed) {
            records.push({
              id: DB().generateId('tx'),
              type: parsed.type,
              date: parsed.date,
              amount: parsed.amount,
              merchant: parsed.merchant,
              description: `PDF Statement Line #${idx + 1}`,
              categoryName: 'Auto',
              categoryId: 'cat_misc',
              accountId: defaultAccId,
              notes: parsed.rawText.slice(0, 120),
              tags: [],
              source: 'import',
              smsHash: parsed.smsHash
            });
          }
        });
        if (!records.length) {
          errors.push('Could not detect readable tabular text inside PDF (scanned image PDFs may require CSV/JSON export from your bank).');
        }
      } else {
        const text = await file.text();

        if (sourceType === 'transactions-csv' || (sourceType === 'statement' && file.name.toLowerCase().endsWith('.csv'))) {
          const rows = parseCsvRows(text);
          for (const row of rows) {
            const date = normalizeDateInput(row.date || row['txn date'] || row['transaction date']);
            const rawAmt = parseCurrencyNumber(row.amount || row.debit || row.credit || row.withdrawal || row.deposit);
            if (!date || Number.isNaN(rawAmt) || rawAmt === 0) {
              errors.push(`Row ${row._rowNumber}: Invalid or missing Date/Amount.`);
              continue;
            }
            const type = row.type
              ? row.type.toLowerCase()
              : (row.credit || row.deposit ? 'income' : 'expense');
            const amount = Math.abs(rawAmt);
            const merchant = row.merchant || row.payee || row.description || row.narration || 'Imported Item';
            const catName = (row.category || '').trim().toLowerCase();
            let categoryId = catByName[catName]?.id;
            if (!categoryId) {
              const pred = await global.ExpenseCategories.predictCategory(merchant, row.notes || '', type);
              categoryId = pred.categoryId;
            }
            const accName = (row.account || '').trim().toLowerCase();
            const accountId = accByName[accName]?.id || defaultAccId;
            const sig = hashString(`${date}|${amount}|${type}|${merchant.toLowerCase()}`);

            if (existingTxs.some((t) => t.smsHash === sig || (t.date === date && Number(t.amount) === amount && t.merchant.toLowerCase() === merchant.toLowerCase()))) {
              duplicateCount += 1;
              continue;
            }

            records.push({
              id: DB().generateId('tx'),
              type: ['expense', 'income', 'transfer'].includes(type) ? type : 'expense',
              date,
              amount,
              merchant,
              description: row.description || row.narration || merchant,
              categoryId,
              accountId,
              tags: row.tags ? String(row.tags).split(/[;| ]+/).filter(Boolean) : [],
              notes: row.notes || 'Imported via CSV',
              source: 'import',
              smsHash: sig,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            });
          }
        } else if (sourceType === 'sms-xml') {
          const doc = new DOMParser().parseFromString(text, 'text/xml');
          const smsNodes = Array.from(doc.querySelectorAll('sms'));
          if (!smsNodes.length) errors.push('No <sms> elements found in XML file.');
          for (const node of smsNodes) {
            const body = node.getAttribute('body') || '';
            const sender = node.getAttribute('address') || '';
            const ts = Number(node.getAttribute('date'));
            const parsed = parseSmsMessage(body, ts ? new Date(ts) : null, sender);
            if (!parsed) continue;
            if (dupTracker.isDuplicate(parsed)) {
              duplicateCount += 1;
              continue;
            }
            const pred = await global.ExpenseCategories.predictCategory(parsed.merchant, parsed.rawText, parsed.type);
            const xmlSnap = parsed.availableBalance !== null ? parsed.availableBalance : (parsed.accountTypeHint === 'credit_card' ? parsed.availableCreditLimit : null);
            const rec = {
              id: DB().generateId('tx'),
              type: parsed.type,
              date: parsed.date,
              time: parsed.time,
              amount: parsed.amount,
              merchant: parsed.merchant,
              description: `${parsed.subType}${parsed.bankName ? ` • ${parsed.bankName}` : ''} (SMS XML)`,
              categoryId: pred.categoryId,
              accountId: defaultAccId,
              toAccountId: '',
              tags: [],
              notes: parsed.rawText.slice(0, 120),
              source: 'sms',
              reference: parsed.reference,
              smsHash: parsed.smsHash,
              _accountHint: {
                bankName: parsed.bankName,
                accountNumber: parsed.accountNumber,
                typeHint: parsed.accountTypeHint,
                isCreditCardPaymentReceived: parsed.isCreditCardPaymentReceived,
                balanceSnapshot: xmlSnap,
                creditLimitSnapshot: parsed.availableCreditLimit,
                sortKey: snapshotSortKey(parsed.date, parsed.time, ts || null)
              },
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            };
            dupTracker.register(rec);
            records.push(rec);
          }
        } else if (sourceType === 'sms-csv-json') {
          let msgs = [];
          if (file.name.toLowerCase().endsWith('.json')) {
            const json = JSON.parse(text);
            msgs = Array.isArray(json) ? json : (json.messages || json.sms || []);
          } else {
            msgs = parseCsvRows(text).map((r) => ({
              body: r.body || r.message || r.text || r.sms || '',
              date: r.date || r.timestamp || r.time,
              address: r.address || r.sender || r.from || ''
            }));
          }
          for (const m of msgs) {
            const tsHint = typeof m === 'object' ? (m.date || m.timestamp || m.time || null) : null;
            const parsed = parseSmsMessage(
              typeof m === 'string' ? m : (m.body || m.text || m.message || m.smsBody || ''),
              tsHint,
              typeof m === 'object' ? (m.address || m.sender || m.from || '') : ''
            );
            if (!parsed) continue;
            if (dupTracker.isDuplicate(parsed)) {
              duplicateCount += 1;
              continue;
            }
            const pred = await global.ExpenseCategories.predictCategory(parsed.merchant, parsed.rawText, parsed.type);
            const csvSnap = parsed.availableBalance !== null ? parsed.availableBalance : (parsed.accountTypeHint === 'credit_card' ? parsed.availableCreditLimit : null);
            const rec = {
              id: DB().generateId('tx'),
              type: parsed.type,
              date: parsed.date,
              time: parsed.time,
              amount: parsed.amount,
              merchant: parsed.merchant,
              description: `${parsed.subType}${parsed.bankName ? ` • ${parsed.bankName}` : ''} (SMS Backup)`,
              categoryId: pred.categoryId,
              accountId: defaultAccId,
              toAccountId: '',
              tags: [],
              notes: parsed.rawText.slice(0, 120),
              source: 'sms',
              reference: parsed.reference,
              smsHash: parsed.smsHash,
              _accountHint: {
                bankName: parsed.bankName,
                accountNumber: parsed.accountNumber,
                typeHint: parsed.accountTypeHint,
                isCreditCardPaymentReceived: parsed.isCreditCardPaymentReceived,
                balanceSnapshot: csvSnap,
                creditLimitSnapshot: parsed.availableCreditLimit,
                sortKey: snapshotSortKey(parsed.date, parsed.time, tsHint)
              },
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            };
            dupTracker.register(rec);
            records.push(rec);
          }
        } else {
          const parsedJson = JSON.parse(text);
          const list = Array.isArray(parsedJson) ? parsedJson : (parsedJson.data || parsedJson.items || []);
          if (!Array.isArray(list)) throw new Error('JSON must contain an array of records.');

          if (sourceType.startsWith('categories')) storeTarget = 'categories';
          else if (sourceType.startsWith('budgets')) storeTarget = 'budgets';
          else if (sourceType.startsWith('accounts')) storeTarget = 'accounts';
          else if (sourceType.startsWith('goals')) storeTarget = 'goals';
          else if (sourceType.startsWith('tags')) storeTarget = 'tags';
          else storeTarget = 'transactions';

          records = list;
        }
      }
    } catch (err) {
      errors.push(`Parse Error: ${err.message}`);
    }

    _pendingImport = { storeTarget, records, duplicateCount, errors };
    renderImportWizardModal(_pendingImport);
  }

  function renderImportWizardModal(state) {
    const modal = document.getElementById('modal-import-wizard');
    if (!modal) return;

    const summaryEl = document.getElementById('import-validation-summary');
    const errEl = document.getElementById('import-errors-box');
    const tableEl = document.getElementById('import-preview-table');

    if (summaryEl) {
      summaryEl.innerHTML = `
        <article class="kpi-card glass-card"><span class="kpi-label">Ready to Import</span><div class="kpi-value text-success">${state.records.length}</div></article>
        <article class="kpi-card glass-card"><span class="kpi-label">Duplicates Skipped</span><div class="kpi-value text-warning">${state.duplicateCount}</div></article>
        <article class="kpi-card glass-card"><span class="kpi-label">Validation Warnings</span><div class="kpi-value text-danger">${state.errors.length}</div></article>
      `;
    }

    if (errEl) {
      if (state.errors.length) {
        errEl.classList.remove('hidden');
        errEl.innerHTML = state.errors.slice(0, 6).map((e) => `<div>• ${DB().escapeHtml(e)}</div>`).join('');
      } else {
        errEl.classList.add('hidden');
      }
    }

    if (tableEl) {
      const preview = state.records.slice(0, 15);
      tableEl.innerHTML = preview.length
        ? `<table class="data-table"><thead><tr><th>Preview Record</th><th>Details</th></tr></thead><tbody>
            ${preview.map((r) => `<tr>
              <td><strong>${DB().escapeHtml(r.merchant || r.name || r.scope || 'Record')}</strong></td>
              <td>${DB().escapeHtml(r.date || r.type || '')} ${r.amount !== undefined ? `• ${r.amount}` : ''}</td>
            </tr>`).join('')}
           </tbody></table>`
        : '<p class="text-muted text-sm">No valid new records found to import.</p>';
    }

    modal.classList.remove('hidden');
  }

  async function executePendingImport() {
    if (!_pendingImport || !_pendingImport.records.length) {
      DB().showToast('No valid records to import.', 'warning');
      return;
    }
    const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'merge';
    if (mode === 'replace') {
      await DB().clearStore(_pendingImport.storeTarget);
    }

    const latestSnapshots = new Map();
    const recordsToSave = [];
    for (const rawRec of _pendingImport.records) {
      const rec = { ...rawRec };
      const hint = rec._accountHint;
      delete rec._accountHint;
      if (hint && _pendingImport.storeTarget === 'transactions') {
        const { account } = await global.ExpenseAccounts.recognizeOrCreateAccount({
          bankName: hint.bankName,
          accountNumber: hint.accountNumber,
          typeHint: hint.typeHint,
          balanceSnapshot: hint.balanceSnapshot,
          creditLimitSnapshot: hint.creditLimitSnapshot
        });
        if (account?.id) {
          if (hint.isCreditCardPaymentReceived) {
            rec.accountId = '';
            rec.toAccountId = account.id;
          } else {
            rec.accountId = account.id;
          }
          if (hint.balanceSnapshot !== null && hint.balanceSnapshot !== undefined && !Number.isNaN(hint.balanceSnapshot)) {
            const prev = latestSnapshots.get(account.id);
            if (!prev || hint.sortKey >= prev.sortKey) {
              latestSnapshots.set(account.id, { balance: hint.balanceSnapshot, date: rec.date, sortKey: hint.sortKey });
            }
          }
        }
      }
      recordsToSave.push(rec);
    }

    await DB().bulkPut(_pendingImport.storeTarget, recordsToSave);
    for (const [accId, snap] of latestSnapshots.entries()) {
      await global.ExpenseAccounts.alignAccountWithSnapshot(accId, snap.balance, snap.date);
    }
    await global.ExpenseAccounts.recalculateAllBalances();
    await DB().setSetting('lastImport', new Date().toISOString());

    document.getElementById('modal-import-wizard')?.classList.add('hidden');
    DB().showToast(`Imported ${_pendingImport.records.length} records offline!`, 'success');
    _pendingImport = null;
    notifyChange('import');
  }

  /* --------------------------------------------------------------------------
     CSV / JSON EXPORTS & SMS LOG RENDERING
     ----------------------------------------------------------------------- */

  async function exportTransactionsCsv(txList = null) {
    const [txs, cats, accs] = await Promise.all([
      txList ? Promise.resolve(txList) : DB().getAll('transactions'),
      DB().getAll('categories'),
      DB().getAll('accounts')
    ]);
    const catMap = Object.fromEntries(cats.map((c) => [c.id, c.name]));
    const accMap = Object.fromEntries(accs.map((a) => [a.id, a.name]));

    const header = ['Date', 'Type', 'Amount', 'Category', 'Merchant', 'Account', 'Tags', 'Description', 'Notes'];
    const rows = txs.map((t) => [
      t.date,
      t.type,
      t.amount,
      catMap[t.categoryId] || 'Miscellaneous',
      t.merchant || '',
      accMap[t.accountId] || '',
      (t.tags || []).join(' '),
      t.description || '',
      t.notes || ''
    ].map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','));

    DB().downloadFile([header.join(','), ...rows].join('\n'), `transactions_${DB().toIsoDate(new Date())}.csv`, 'text/csv');
    DB().showToast(`Exported ${txs.length} transactions to CSV.`, 'success');
  }

  async function exportTransactionsJson(txList = null) {
    const txs = txList || await DB().getAll('transactions');
    DB().downloadFile(JSON.stringify(txs, null, 2), `transactions_${DB().toIsoDate(new Date())}.json`, 'application/json');
    DB().showToast(`Exported ${txs.length} transactions to JSON.`, 'success');
  }

  async function renderSmsExtractionLog() {
    const container = document.getElementById('sms-extraction-log');
    if (!container) return;
    const logs = await DB().getAll('smsLogs');
    logs.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
    const currency = await DB().getSetting('currency', 'INR');

    if (!logs.length) {
      container.innerHTML = '<p class="text-muted text-sm" style="padding:12px;">No SMS extractions logged yet. Paste bank SMS or tap Scan Clipboard SMS above.</p>';
      return;
    }

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr><th>Time</th><th>Merchant</th><th>Category</th><th>Account</th><th>Amount</th><th>Preview</th></tr>
        </thead>
        <tbody>
          ${logs.slice(0, 25).map((l) => `
            <tr>
              <td class="text-xs">${DB().formatDateTimeDisplay(l.timestamp)}</td>
              <td><strong>${DB().escapeHtml(l.merchant)}</strong></td>
              <td>${DB().escapeHtml(l.categoryName)}</td>
              <td>${DB().escapeHtml(l.accountLabel)}</td>
              <td class="${l.type === 'income' ? 'text-success' : 'text-danger'}"><strong>${DB().formatCurrency(l.amount, currency)}</strong></td>
              <td class="text-xs text-muted">${DB().escapeHtml(l.rawPreview)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  /* --------------------------------------------------------------------------
     TRANSACTION MODAL & EVENT WIRING
     ----------------------------------------------------------------------- */

  async function openTransactionModal(txId = null) {
    const modal = document.getElementById('modal-transaction');
    if (!modal) return;

    await Promise.all([
      global.ExpenseCategories.populateCategoryDropdowns(),
      global.ExpenseAccounts.populateAccountDropdowns()
    ]);

    const title = document.getElementById('modal-tx-title');
    const setTypeSeg = (t) => {
      document.getElementById('tx-type').value = t;
      modal.querySelectorAll('[data-tx-type]').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-tx-type') === t);
      });
      document.getElementById('tx-to-account-group')?.classList.toggle('hidden', t !== 'transfer');
    };

    if (txId) {
      const tx = await DB().get('transactions', txId);
      if (!tx) return;
      title.textContent = 'Edit Transaction';
      document.getElementById('tx-id').value = tx.id;
      setTypeSeg(tx.type || 'expense');
      document.getElementById('tx-amount').value = tx.amount;
      document.getElementById('tx-date').value = tx.date;
      document.getElementById('tx-merchant').value = tx.merchant || '';
      document.getElementById('tx-category').value = tx.categoryId || 'cat_misc';
      document.getElementById('tx-account').value = tx.accountId || '';
      document.getElementById('tx-to-account').value = tx.toAccountId || '';
      document.getElementById('tx-tags').value = (tx.tags || []).join(', ');
      document.getElementById('tx-description').value = tx.description || '';
      document.getElementById('tx-notes').value = tx.notes || '';
    } else {
      title.textContent = 'Add Transaction';
      document.getElementById('tx-id').value = '';
      setTypeSeg('expense');
      document.getElementById('tx-amount').value = '';
      document.getElementById('tx-date').value = DB().toIsoDate(new Date());
      document.getElementById('tx-merchant').value = '';
      document.getElementById('tx-tags').value = '';
      document.getElementById('tx-description').value = '';
      document.getElementById('tx-notes').value = '';
    }
    document.getElementById('tx-autocat-hint')?.classList.add('hidden');
    modal.classList.remove('hidden');
  }

  /**
   * Scans copied SMS text directly from the mobile/desktop clipboard using
   * the Web Clipboard API (triggered strictly on user tap).
   */
  async function scanClipboardSms() {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      DB().showToast('Clipboard read is unavailable in this browser. Paste SMS into the text box instead.', 'warning');
      return null;
    }
    try {
      const clipText = await navigator.clipboard.readText();
      const messages = splitSmsMessages(clipText);
      if (!messages.length) {
        DB().showToast('Clipboard is empty. Copy a bank or UPI SMS first.', 'warning');
        return null;
      }
      const box = document.getElementById('sms-manual-paste');
      if (box) box.value = clipText;
      const res = await processSmsBatch(messages, 'sms');
      if (res.extracted === 0 && res.duplicates === 0) {
        DB().showToast('Clipboard text did not look like a bank/UPI transaction SMS.', 'warning');
      } else {
        DB().showToast(`Clipboard scan: ${res.extracted} extracted, ${res.duplicates} duplicates skipped.`, 'success');
      }
      await renderSmsExtractionLog();
      return res;
    } catch (err) {
      DB().showToast('Clipboard permission denied. Paste SMS manually into the box.', 'warning');
      return null;
    }
  }

  function init() {
    document.getElementById('btn-tx-add')?.addEventListener('click', () => openTransactionModal(null));
    document.getElementById('btn-quick-add-tx')?.addEventListener('click', () => openTransactionModal(null));
    document.getElementById('btn-hero-add-tx')?.addEventListener('click', () => openTransactionModal(null));
    document.getElementById('mobile-fab-add')?.addEventListener('click', () => openTransactionModal(null));

    document.getElementById('btn-tx-import')?.addEventListener('click', () => {
      global.ExpenseApp?.navigateTo('live-sms');
    });
    document.getElementById('btn-tx-export-csv')?.addEventListener('click', () => exportTransactionsCsv(_lastFiltered));
    document.getElementById('btn-tx-export-json')?.addEventListener('click', () => exportTransactionsJson(_lastFiltered));

    document.querySelectorAll('#modal-transaction [data-tx-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-tx-type');
        document.getElementById('tx-type').value = t;
        document.querySelectorAll('#modal-transaction [data-tx-type]').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('tx-to-account-group')?.classList.toggle('hidden', t !== 'transfer');
      });
    });

    const merchInput = document.getElementById('tx-merchant');
    if (merchInput) {
      merchInput.addEventListener('input', async () => {
        if (document.getElementById('tx-id').value) return;
        const pred = await global.ExpenseCategories.predictCategory(
          merchInput.value,
          document.getElementById('tx-description')?.value || '',
          document.getElementById('tx-type')?.value || 'expense'
        );
        if (pred.matchedRule) {
          document.getElementById('tx-category').value = pred.categoryId;
          document.getElementById('tx-autocat-hint')?.classList.remove('hidden');
        }
      });
    }

    document.getElementById('form-transaction')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveTransaction({
        id: document.getElementById('tx-id').value || null,
        type: document.getElementById('tx-type').value,
        amount: document.getElementById('tx-amount').value,
        date: document.getElementById('tx-date').value,
        merchant: document.getElementById('tx-merchant').value,
        categoryId: document.getElementById('tx-category').value,
        accountId: document.getElementById('tx-account').value,
        toAccountId: document.getElementById('tx-to-account').value,
        tags: document.getElementById('tx-tags').value,
        description: document.getElementById('tx-description').value,
        notes: document.getElementById('tx-notes').value
      });
      document.getElementById('modal-transaction')?.classList.add('hidden');
      DB().showToast('Transaction saved locally.', 'success');
    });

    ['tx-filter-search', 'tx-filter-type', 'tx-filter-category', 'tx-filter-account', 'tx-filter-tag', 'tx-filter-from', 'tx-filter-to', 'tx-sort-by']
      .forEach((id) => {
        document.getElementById(id)?.addEventListener('input', () => renderTransactionsView());
        document.getElementById(id)?.addEventListener('change', () => renderTransactionsView());
      });

    document.getElementById('btn-tx-reset-filters')?.addEventListener('click', () => {
      document.getElementById('tx-filter-search').value = '';
      document.getElementById('tx-filter-type').value = 'all';
      document.getElementById('tx-filter-category').value = 'all';
      document.getElementById('tx-filter-account').value = 'all';
      document.getElementById('tx-filter-tag').value = 'all';
      document.getElementById('tx-filter-from').value = '';
      document.getElementById('tx-filter-to').value = '';
      document.getElementById('tx-sort-by').value = 'date-desc';
      renderTransactionsView();
    });

    document.getElementById('btn-sms-load-samples')?.addEventListener('click', () => {
      const box = document.getElementById('sms-manual-paste');
      if (box) {
        box.value = [
          'Amt Sent Rs.450.00\nFrom HDFC Bank A/C *4321\nOn 15-12-26\nTo ZOMATO\nRef 634912345678',
          '',
          'Dear UPI user A/C X4321 debited by 1200.0 on date 15Dec26 trf to Amazon Refno 435123456789',
          '',
          'Your account XXXX1234 credited with salary of Rs.85,000. Avl Bal Rs.1,95,000.',
          '',
          'INR 649.00 auto-debited for Netflix subscription on ICICI Card XXXX9876. Avl Limit Rs.1,34,500.'
        ].join('\n');
      }
    });

    document.getElementById('btn-sms-parse-paste')?.addEventListener('click', async () => {
      const box = document.getElementById('sms-manual-paste');
      const messages = splitSmsMessages(box?.value || '');
      if (!messages.length) {
        DB().showToast('Paste one or more bank SMS messages first.', 'warning');
        return;
      }
      const res = await processSmsBatch(messages, 'sms');
      if (res.extracted === 0 && res.duplicates === 0) {
        DB().showToast(`Scanned ${res.processed} message(s), but no valid transaction amount/bank pattern was recognized.`, 'warning');
      } else {
        DB().showToast(`Processed ${res.processed} SMS • Extracted ${res.extracted} txns (${res.duplicates} duplicates skipped).`, 'success');
      }
      await renderSmsExtractionLog();
    });

    document.getElementById('btn-sms-scan-clipboard')?.addEventListener('click', scanClipboardSms);

    document.getElementById('btn-start-import-wizard')?.addEventListener('click', () => {
      const fileInput = document.getElementById('import-file-input');
      const sourceType = document.getElementById('import-source-type')?.value || 'transactions-csv';
      const file = fileInput?.files?.[0];
      if (!file) {
        DB().showToast('Please select a file to import.', 'warning');
        return;
      }
      prepareImportWizard(sourceType, file);
    });

    document.getElementById('btn-confirm-import')?.addEventListener('click', executePendingImport);

    document.getElementById('btn-download-sample-csv')?.addEventListener('click', () => {
      const sample = [
        'Date,Amount,Category,Merchant,Account,Notes',
        '2026-12-01,450,Food,Zomato,HDFC Savings XXXX4321,Lunch order',
        '2026-12-03,1299,Shopping,Amazon,ICICI Coral Card XXXX9876,Desk lamp',
        '2026-12-05,280,Transportation,Uber,UPI Lite Wallet,Office commute'
      ].join('\n');
      DB().downloadFile(sample, 'sample_transactions_import.csv', 'text/csv');
    });
  }

  global.ExpenseTransactions = {
    init,
    renderTransactionsView,
    renderSmsExtractionLog,
    openTransactionModal,
    saveTransaction,
    duplicateTransaction,
    deleteTransaction,
    splitSmsMessages,
    parseSmsMessage,
    processSmsBatch,
    scanClipboardSms,
    exportTransactionsCsv,
    exportTransactionsJson
  };
})(window);
```
