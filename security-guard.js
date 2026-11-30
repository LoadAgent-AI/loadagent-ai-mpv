(function (global) {
  'use strict';

  const ALLOWED_HOSTS = new Set([
    'loadagent-ai.com',
    'www.loadagent-ai.com',
    'localhost',
    '127.0.0.1'
  ]);

  const RATE_BUCKETS = new Map();

  function isAllowedOrigin() {
    try {
      const host = String(global.location?.hostname || '').toLowerCase();
      if (!host) return true;
      if (ALLOWED_HOSTS.has(host)) return true;
      return host.endsWith('.loadagent-ai.com');
    } catch (_) {
      return false;
    }
  }

  function sanitizeText(input, maxLen = 1000) {
    if (typeof input !== 'string') return '';
    return input
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<[^>]*>/g, '')
      .replace(/javascript:/gi, '')
      .replace(/on\w+\s*=/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  function sanitizeApiKey(rawKey) {
    if (typeof rawKey !== 'string') return '';
    const cleaned = rawKey.trim().replace(/^['"]|['"]$/g, '');
    if (!cleaned || cleaned.includes('PASTE') || cleaned.includes('YOUR_')) {
      return '';
    }
    return cleaned;
  }

  function checkRateLimit(bucketKey = 'default', maxCalls = 20, windowMs = 60000) {
    const now = Date.now();
    const existing = RATE_BUCKETS.get(bucketKey) || [];
    const recent = existing.filter((ts) => now - ts < windowMs);
    if (recent.length >= maxCalls) {
      return { allowed: false, retryAfterMs: windowMs - (now - recent[0]) };
    }
    recent.push(now);
    RATE_BUCKETS.set(bucketKey, recent);
    return { allowed: true, retryAfterMs: 0 };
  }

  function getTwoFactorStatus(storageKey = 'la_2fa_enabled') {
    let enabled = false;
    try {
      enabled = global.localStorage?.getItem(storageKey) === 'true';
    } catch (_) {
      enabled = false;
    }
    return {
      optional: true,
      enabled,
      liabilityNotice: enabled
        ? '2FA is enabled for extra workspace protection.'
        : '2FA is optional; without 2FA enabled, LoadAgent-AI is not responsible for unauthorized account access.'
    };
  }

  function isValidExtensionMessage(event) {
    if (!event || event.source !== global) return false;
    if (!isAllowedOrigin()) return false;
    const data = event.data;
    if (!data || typeof data !== 'object') return false;
    if (data.channel !== 'LOADAGENT_EXT_BRIDGE') return false;
    if (typeof data.type !== 'string' || !data.type.trim()) return false;
    return true;
  }

  function guardConfig(config = {}) {
    const allowedOrigin = isAllowedOrigin();
    const cleanKey = sanitizeApiKey(config.geminiApiKey || '');
    return {
      allowedOrigin,
      hasValidKey: Boolean(allowedOrigin && cleanKey),
      cleanKey,
      shouldUseFallback: !allowedOrigin || !cleanKey
    };
  }

  const VIP_FREE_EMAILS = new Set([
    'zain.loadagent@gmail.com',
    'tanolizain840@gmail.com',
    'aj.freelancevideoeditor@gmail.com'
  ]);

  function isVipFreeEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    return Boolean(clean && VIP_FREE_EMAILS.has(clean));
  }

  function hasFullPlatformAccess(email, hasPaidPlan = false, expiresAt = 0) {
    if (isVipFreeEmail(email)) {
      return { allowed: true, reason: 'vip_test_free', bypassBilling: true };
    }
    const notExpired = !expiresAt || Date.now() <= Number(expiresAt);
    const activePaid = Boolean(hasPaidPlan && notExpired);
    return {
      allowed: activePaid,
      reason: activePaid ? 'paid_plan' : 'plan_required',
      bypassBilling: false
    };
  }

  global.LoadAgentSecurityGuard = {
    isAllowedOrigin,
    sanitizeText,
    sanitizeApiKey,
    checkRateLimit,
    getTwoFactorStatus,
    isValidExtensionMessage,
    guardConfig
  };
})(typeof window !== 'undefined' ? window : globalThis);
