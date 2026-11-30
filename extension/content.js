(function () {
  'use strict';

  const BRIDGE_CHANNEL = 'LOADAGENT_EXT_BRIDGE';
  const API_ENDPOINT = 'https://loadagent-ai.com/api/parse-email';
  const FALLBACK_ENDPOINT = 'https://loadagent-ai-mpv.vercel.app/api/parse-email';

  let planState = {
    hasPaidPlan: false,
    expiresAt: 0
  };

  function isPlanActive() {
    if (!planState.hasPaidPlan) return false;
    if (planState.expiresAt && Date.now() > Number(planState.expiresAt)) return false;
    return true;
  }

  function loadStoredPlan(cb) {
    try {
      chrome.storage?.local?.get(['la_plan_state'], (res) => {
        if (res && res.la_plan_state) {
          planState = {
            hasPaidPlan: Boolean(res.la_plan_state.hasPaidPlan),
            expiresAt: Number(res.la_plan_state.expiresAt || 0)
          };
        }
        if (typeof cb === 'function') cb(isPlanActive());
      });
    } catch (_) {
      if (typeof cb === 'function') cb(isPlanActive());
    }
  }

  function cleanText(text, maxLen = 6000) {
    if (typeof text !== 'string') return '';
    return text.replace(/\s+/g, ' ').trim().slice(0, maxLen);
  }

  function buildAutoReplyText(data) {
    const origin = data.origin || 'Origin';
    const destination = data.destination || 'Destination';
    const counterRate = data.suggestedCounterRate || data.counterRate || 'TBD';
    return (
      `Hi,\n\n` +
      `Thanks for sharing the load details (${origin} to ${destination}). ` +
      `We can run this load at ${counterRate} all-in.\n\n` +
      `Please confirm if this works so we can get dispatch moving right away.\n\n` +
      `Best regards,\nLoadAgent-AI Dispatch`
    );
  }

  function fillGmailReplyBox(replyText) {
    const replyBox =
      document.querySelector('div[role="textbox"][aria-label*="Reply"]') ||
      document.querySelector('div[role="textbox"][g_editable="true"]');
    if (!replyBox) return false;
    replyBox.focus();
    replyBox.innerText = replyText;
    replyBox.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  async function parseAndCounterEmail(emailText) {
    const body = JSON.stringify({ emailText: cleanText(emailText, 6000) });
    for (const url of [API_ENDPOINT, FALLBACK_ENDPOINT]) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body
        });
        if (res.ok) return await res.json();
      } catch (_) {}
    }
    throw new Error('Parse engine unreachable');
  }

  function injectLoadAgentButton() {
    const emailBody = document.querySelector('div[role="listitem"] .a3s');
    if (!emailBody || document.getElementById('loadagent-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'loadagent-btn';
    btn.type = 'button';
    btn.textContent = '⚡ Parse & Counter (LoadAgent AI)';
    btn.style.cssText =
      'background:#2563eb;color:#ffffff;border:none;padding:8px 14px;margin-top:10px;border-radius:8px;font-weight:600;cursor:pointer;';

    btn.addEventListener('click', async () => {
      loadStoredPlan(async (active) => {
        if (!active) {
          alert(
            'Chrome Extension is available on paid plans only. Please upgrade on loadagent-ai.com to enable email sync & auto-reply.'
          );
          return;
        }

        const original = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Analyzing...';

        try {
          const emailText = cleanText(emailBody.innerText || '', 6000);
          const data = await parseAndCounterEmail(emailText);

          const origin = data.origin || 'N/A';
          const destination = data.destination || 'N/A';
          const counterRate = data.suggestedCounterRate || data.counterRate || 'N/A';
          const replyDraft = buildAutoReplyText(data);

          const replyInserted = fillGmailReplyBox(replyDraft);
          if (!replyInserted && navigator.clipboard?.writeText) {
            try {
              await navigator.clipboard.writeText(replyDraft);
            } catch (_) {}
          }

          alert(
            `Origin: ${origin}\nDestination: ${destination}\nSuggested Counter Rate: ${counterRate}\n\n` +
              (replyInserted
                ? 'Auto-reply draft inserted into Gmail reply box.'
                : 'Auto-reply draft copied to clipboard (open Gmail Reply to paste).')
          );
        } catch (_) {
          alert('Error connecting to LoadAgent Engine!');
        } finally {
          btn.disabled = false;
          btn.textContent = original;
        }
      });
    });

    emailBody.appendChild(btn);
  }

  function initWebAppBridge() {
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.channel !== BRIDGE_CHANNEL) return;

      if (msg.type === 'SYNC_PLAN_STATE') {
        planState = {
          hasPaidPlan: Boolean(msg.hasPaidPlan),
          expiresAt: Number(msg.expiresAt || 0)
        };
        try {
          chrome.storage?.local?.set({ la_plan_state: planState });
        } catch (_) {}

        window.postMessage(
          {
            channel: BRIDGE_CHANNEL,
            type: 'PLAN_SYNCED',
            allowed: isPlanActive()
          },
          window.location.origin
        );
      }

      if (msg.type === 'EXT_PING') {
        loadStoredPlan((active) => {
          window.postMessage(
            {
              channel: BRIDGE_CHANNEL,
              type: 'EXT_PONG',
              source: 'extension',
              allowed: active
            },
            window.location.origin
          );
        });
      }
    });
  }

  const host = String(window.location.hostname || '').toLowerCase();
  if (host === 'loadagent-ai.com' || host.endsWith('.loadagent-ai.com')) {
    initWebAppBridge();
    return;
  }

  loadStoredPlan();
  injectLoadAgentButton();
  const observer = new MutationObserver(injectLoadAgentButton);
  observer.observe(document.body, { childList: true, subtree: true });
})();
