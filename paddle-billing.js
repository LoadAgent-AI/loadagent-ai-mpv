(function () {
  const PADDLE_LIVE_TOKEN = "live_ff9e3963fa1108bab0837c91adb";
  const PADDLE_CDN_URL = "https://cdn.paddle.com/paddle/v2/paddle.js";
  const PAID_PLAN_STORAGE_KEY = "loadagent_purchased_plan_v1";
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  const WHITELISTED_EMAILS = [
    "zain.loadagent@gmail.com",
    "tanolizain840@gmail.com",
    "aj.freelancevideoeditor@gmail.com"
  ];

  const PLANS = {
    weekly: {
      name: "Weekly Pass",
      days: 7,
      priceId: "pri_01m8zr8ryhz6vgym9x9svmyh7j"
    },
    monthly: {
      name: "Monthly Pro",
      days: 30,
      priceId: "pri_01m8zrbry1r4ct5d1hw762pe7c"
    },
    yearly: {
      name: "Annual VIP",
      days: 365,
      priceId: "pri_01m8zreyt9dnv8xkacycq6nv7s"
    }
  };

  function cleanEmail(val) {
    return String(val || "").trim().toLowerCase();
  }

  function getLoggedInUser() {
    try {
      if (window.currentUser && window.currentUser.email) {
        return {
          email: cleanEmail(window.currentUser.email),
          id: window.currentUser.id || window.currentUser.user_id || ""
        };
      }
    } catch (_) {}

    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("sb-") && k.endsWith("-auth-token")) {
          const data = JSON.parse(localStorage.getItem(k) || "{}");
          const u = data?.user || data?.currentSession?.user || data?.session?.user;
          if (u && u.email) {
            return { email: cleanEmail(u.email), id: u.id || "" };
          }
        }
      }
    } catch (_) {}

    return { email: "", id: "" };
  }

  function isWhitelistedUser(email) {
    const e = cleanEmail(email);
    return Boolean(e && WHITELISTED_EMAILS.includes(e));
  }

  function readPurchasedPlan() {
    try {
      const raw = localStorage.getItem(PAID_PLAN_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.plan || !parsed.expiresAt || !parsed.purchased) return null;
      if (Date.now() >= Number(parsed.expiresAt)) {
        localStorage.removeItem(PAID_PLAN_STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function recordCompletedPurchase(planKey, email) {
    const cfg = PLANS[planKey] || PLANS.monthly;
    const now = Date.now();
    const record = {
      purchased: true,
      plan: planKey,
      planName: cfg.name,
      days: cfg.days,
      email: cleanEmail(email),
      purchasedAt: now,
      expiresAt: now + cfg.days * ONE_DAY_MS
    };

    try {
      localStorage.setItem(PAID_PLAN_STORAGE_KEY, JSON.stringify(record));
    } catch (_) {}

    return record;
  }

  function getUserAccessState() {
    const user = getLoggedInUser();
    const purchased = readPurchasedPlan();

    if (purchased && purchased.purchased && Number(purchased.expiresAt) > Date.now()) {
      const sameUser = !purchased.email || !user.email || cleanEmail(purchased.email) === user.email;
      if (sameUser) {
        const remainingMs = Number(purchased.expiresAt) - Date.now();
        const isLastDay = remainingMs > 0 && remainingMs <= ONE_DAY_MS;
        return {
          hasAccess: true,
          type: "paid",
          planName: purchased.planName,
          days: purchased.days,
          expiresAt: Number(purchased.expiresAt),
          isLastDay: isLastDay,
          email: user.email || purchased.email
        };
      }
    }

    if (isWhitelistedUser(user.email)) {
      return {
        hasAccess: true,
        type: "whitelisted",
        planName: "Authorized Access",
        days: null,
        expiresAt: null,
        isLastDay: false,
        email: user.email
      };
    }

    return {
      hasAccess: false,
      type: "none",
      planName: "None",
      days: null,
      expiresAt: null,
      isLastDay: false,
      email: user.email
    };
  }

  function hideStatusNote() {
    const note = document.getElementById("pricing-status-note");
    if (!note) return;
    note.textContent = "";
    note.className = "hidden rounded-xl p-3.5 text-center text-[11px]";
  }

  function showStatusNote(text, tone) {
    const note = document.getElementById("pricing-status-note");
    if (!note) return;

    const styles = {
      success: "bg-emerald-950/50 border border-emerald-500/40 rounded-xl p-3.5 text-center text-[11px] text-emerald-300",
      warning: "bg-amber-950/50 border border-amber-500/40 rounded-xl p-3.5 text-center text-[11px] text-amber-300",
      error: "bg-rose-950/50 border border-rose-500/40 rounded-xl p-3.5 text-center text-[11px] text-rose-300",
      info: "bg-sky-950/50 border border-sky-500/40 rounded-xl p-3.5 text-center text-[11px] text-sky-300"
    };

    note.className = styles[tone] || styles.info;
    note.textContent = text;
  }

  function renderPricingStatus(customMessage, customTone) {
    const badge = document.getElementById("pricing-badge");

    if (customMessage) {
      showStatusNote(customMessage, customTone || "info");
      return;
    }

    const state = getUserAccessState();

    if (state.type === "paid") {
      if (badge) badge.textContent = state.planName + " Active";

      if (state.isLastDay) {
        showStatusNote(
          "Your " + state.planName + " is about to expire today. Please renew to continue uninterrupted access.",
          "warning"
        );
      } else {
        showStatusNote(
          "Thank you! You are able to use this — " + state.planName + " (" + state.days + " days full access).",
          "success"
        );
      }
      return;
    }

    if (badge) badge.textContent = "Checkout Ready";
    hideStatusNote();
  }

  function loadPaddleScript() {
    return new Promise(function (resolve) {
      if (window.Paddle && window.Paddle.Checkout) {
        resolve(true);
        return;
      }

      let existing = document.querySelector('script[src*="cdn.paddle.com/paddle/v2/paddle.js"]');
      if (!existing) {
        existing = document.createElement("script");
        existing.src = PADDLE_CDN_URL;
        existing.async = true;
        document.head.appendChild(existing);
      }

      let settled = false;
      const finish = function (ok) {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };

      existing.addEventListener("load", function () {
        setTimeout(function () {
          finish(Boolean(window.Paddle && window.Paddle.Checkout));
        }, 200);
      });

      existing.addEventListener("error", function () {
        finish(false);
      });

      setTimeout(function () {
        finish(Boolean(window.Paddle && window.Paddle.Checkout));
      }, 4500);
    });
  }

  async function ensurePaddleReady() {
    const loaded = await loadPaddleScript();
    if (!loaded || !window.Paddle) {
      return {
        ok: false,
        reason: "Unable to load Paddle checkout script. Please disable ad-blocker or check your network."
      };
    }

    if (!window.__paddleBillingInitialized) {
      try {
        window.Paddle.Initialize({
          token: PADDLE_LIVE_TOKEN,
          eventCallback: function (ev) {
            if (!ev) return;

            if (ev.name === "checkout.error") {
              const detail = ev.error?.detail || ev.detail || "Checkout could not start.";
              showStatusNote("Paddle checkout error: " + detail, "error");
            }

            if (ev.name === "checkout.completed") {
              const chosenPlan =
                ev.data?.custom_data?.plan ||
                window.__lastSelectedPlan ||
                "monthly";
              const cfg = PLANS[chosenPlan] || PLANS.monthly;
              const user = getLoggedInUser();
              const buyerEmail = ev.data?.customer?.email || user.email || "";
              recordCompletedPurchase(chosenPlan, buyerEmail);
              renderPricingStatus(
                "Thank you! You are able to use this — " + cfg.name + " (" + cfg.days + " days full access).",
                "success"
              );
            }
          }
        });
        window.__paddleBillingInitialized = true;
      } catch (err) {
        return { ok: false, reason: "Paddle initialization error: " + (err?.message || String(err)) };
      }
    }

    if (!window.Paddle.Checkout || typeof window.Paddle.Checkout.open !== "function") {
      return { ok: false, reason: "Paddle checkout is not ready yet. Please refresh and try again." };
    }

    return { ok: true };
  }

  async function openPlanCheckout(planKey, explicitPriceId, btnEl) {
    const planInfo = PLANS[planKey] || PLANS.monthly;
    const priceId = explicitPriceId || planInfo.priceId;
    window.__lastSelectedPlan = planKey;

    const oldText = btnEl ? btnEl.textContent : "";
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Opening Checkout...";
    }

    showStatusNote("Opening checkout for " + planInfo.name + "...", "info");

    const ready = await ensurePaddleReady();
    if (!ready.ok) {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = oldText;
      }
      showStatusNote(ready.reason, "error");
      return;
    }

    const user = getLoggedInUser();
    const checkoutConfig = {
      items: [{ priceId: priceId, quantity: 1 }],
      customData: {
        plan: planKey,
        duration_days: String(planInfo.days),
        user_id: user.id || ""
      }
    };

    if (user.email) {
      checkoutConfig.customer = { email: user.email };
    }

    try {
      window.Paddle.Checkout.open(checkoutConfig);
      setTimeout(function () {
        hideStatusNote();
      }, 1200);
    } catch (err) {
      showStatusNote("Unable to open checkout: " + (err?.message || String(err)), "error");
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = oldText;
      }
    }
  }

  window.LoadAgentPlanAccess = {
    canUseApp: function () {
      return getUserAccessState().hasAccess;
    },
    getAccessState: getUserAccessState,
    isAllowedFreeEmail: isWhitelistedUser,
    openCheckout: openPlanCheckout
  };

  document.addEventListener(
    "click",
    function (e) {
      const btn = e.target && e.target.closest ? e.target.closest("[data-paddle-plan]") : null;
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();

      const planKey = btn.getAttribute("data-paddle-plan");
      const priceId = btn.getAttribute("data-price-id");
      openPlanCheckout(planKey, priceId, btn);
    },
    true
  );

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      renderPricingStatus();
      ensurePaddleReady();
    });
  } else {
    renderPricingStatus();
    ensurePaddleReady();
  }
})();
