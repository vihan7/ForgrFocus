/* =========================================
   SUPABASE SETUP
========================================= */

const SUPABASE_URL =
  "https://vrtwvzatlnymtuqvzevj.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_oGGExMam7TwvMqYsLDbZww_ZQxM_raA";

// Share the Supabase session safely across FocusForger subdomains.
// The legacy localStorage value is migrated once so existing players keep their sessions.
const ffAuthCookie = {
  read(name) {
    const item = document.cookie.split("; ").find(part => part.startsWith(name + "="));
    return item ? item.slice(name.length + 1) : "";
  },
  write(name, value, maxAge = 60 * 60 * 24 * 30) {
    document.cookie = name + "=" + value + "; Domain=.focusforger.com; Path=/; Max-Age=" + maxAge + "; SameSite=Lax; Secure";
  }
};
const ffSharedAuthStorage = {
  getItem(key) {
    const count = Number(ffAuthCookie.read("ff_auth_count")) || 0;
    if (count > 0) {
      const encoded = Array.from({ length: count }, (_, i) => ffAuthCookie.read("ff_auth_" + i)).join("");
      try { return decodeURIComponent(encoded); } catch (_) { return null; }
    }
    try {
      const legacy = localStorage.getItem(key);
      if (legacy) {
        this.setItem(key, legacy);
        localStorage.removeItem(key);
        return legacy;
      }
    } catch (_) {}
    return null;
  },
  setItem(key, value) {
    const encoded = encodeURIComponent(value);
    const chunks = encoded.match(/.{1,3000}/g) || [""];
    const oldCount = Number(ffAuthCookie.read("ff_auth_count")) || 0;
    chunks.forEach((chunk, i) => ffAuthCookie.write("ff_auth_" + i, chunk));
    for (let i = chunks.length; i < oldCount; i++) ffAuthCookie.write("ff_auth_" + i, "", 0);
    ffAuthCookie.write("ff_auth_count", String(chunks.length));
  },
  removeItem(key) {
    const count = Number(ffAuthCookie.read("ff_auth_count")) || 0;
    for (let i = 0; i < Math.max(count, 8); i++) ffAuthCookie.write("ff_auth_" + i, "", 0);
    ffAuthCookie.write("ff_auth_count", "", 0);
    try { localStorage.removeItem(key); } catch (_) {}
  }
};

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  {
    auth: {
      storage: ffSharedAuthStorage,
      storageKey: "sb-vrtwvzatlnymtuqvzevj-auth-token",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

let currentUser = null;
let currentUsername = null;
let authStateEventReceived = false;
let campaignProgressUserId = null;
let campaignProgressLoadPromise = null;
let campaignProgressSaveTimer = null;
let lazarMode = false;
let lazarVerified = false;
window.FocusForgeSupabase=supabaseClient;
window.FocusForgeAccount={get user(){return currentUser;},get username(){return currentUsername;}};

const LAZAR_TOKEN_KEY = "focusforge-lazar-verification-token";
const TURNSTILE_SITE_KEY = "0x4AAAAAAGea6qsplIvXVbbN";
let turnstileWidgetId = null;
let turnstileToken = "";
let turnstileApiReady = false;
let turnstileVerificationInProgress = false;
const LOGIN_VERIFIED_KEY = "focusforger-login-turnstile-verified-at";
const LOGIN_VERIFIED_MAX_AGE = 30 * 60 * 1000;

function getLoginVerifiedAt() {
  let sessionValue = 0;
  let cookieValue = 0;
  try {
    sessionValue = Number(sessionStorage.getItem(LOGIN_VERIFIED_KEY)) || 0;
  } catch (_) {}
  try {
    const prefix = LOGIN_VERIFIED_KEY + "=";
    const entry = document.cookie.split(";").map(part => part.trim())
      .find(part => part.startsWith(prefix));
    cookieValue = entry ? Number(decodeURIComponent(entry.slice(prefix.length))) || 0 : 0;
  } catch (_) {}
  const verifiedAt = Math.max(sessionValue, cookieValue);
  if (!verifiedAt || Date.now() - verifiedAt >= LOGIN_VERIFIED_MAX_AGE) {
    clearLoginVerified();
    return 0;
  }
  return verifiedAt;
}

function setLoginVerified() {
  const value = String(Date.now());
  try {
    sessionStorage.setItem(LOGIN_VERIFIED_KEY, value);
  } catch (_) {}
  try {
    document.cookie = LOGIN_VERIFIED_KEY + "=" + encodeURIComponent(value) +
      "; Domain=.focusforger.com; Path=/; Max-Age=1800; SameSite=Lax; Secure";
  } catch (_) {}
  return getLoginVerifiedAt() > 0;
}

function clearLoginVerified() {
  try {
    sessionStorage.removeItem(LOGIN_VERIFIED_KEY);
  } catch (_) {}
  try {
    document.cookie = LOGIN_VERIFIED_KEY +
      "=; Domain=.focusforger.com; Path=/; Max-Age=0; SameSite=Lax; Secure";
  } catch (_) {}
}

async function completeLoginTurnstile(token) {
  if (turnstileVerificationInProgress || !token) return;
  turnstileVerificationInProgress = true;
  turnstileToken = "";
  authMessage.textContent = "Verifying your security check…";
  try {
    const { data, error } = await supabaseClient.functions.invoke(
      "verify_turnstile",
      { body: { token } }
    );
    if (error) throw error;
    if (!data?.success) throw new Error(data?.message || "Security check failed. Please try again.");
    if (!setLoginVerified()) {
      throw new Error("Your security check passed, but this browser could not save the verification state. Please allow cookies for login.focusforger.com and try again.");
    }
    // Keep this verified document alive while switching to credentials.
    // A full page navigation can lose the short-lived marker in privacy modes.
    const loginIntent = new URLSearchParams(window.location.search).get("intent") === "signup" ? "signup" : "login";
    const credentialsUrl = new URL(
      getLoginPageUrl("/credentials", getSafeAuthReturnTarget(), loginIntent)
    );
    history.replaceState(
      { focusForgeLoginStep: "credentials" },
      "",
      credentialsUrl.pathname + credentialsUrl.search
    );
    configureLoginStep();
    authMessage.textContent = "Verified. You can now sign in or create your account.";
  } catch (error) {
    console.error("Turnstile verification error:", error);
    let userMessage = "Security check failed. Please try again.";

    // Supabase wraps non-2xx Edge Function responses in FunctionsHttpError.
    // Read the response body so players see the server's actual safe message
    // instead of only "Edge Function returned a non-2xx status code".
    if (error?.context && typeof error.context.clone === "function") {
      try {
        const response = error.context.clone();
        const payload = await response.json().catch(() => null);
        userMessage = payload?.message ||
          ("Security verification returned HTTP " + response.status + ". Please try again.");
      } catch (_) {
        userMessage = "The security service responded, but its message could not be read. Please try again.";
      }
    } else if (error?.name === "FunctionsFetchError") {
      userMessage = "Could not connect to the security service. Check your connection and try again.";
    } else if (error?.message) {
      userMessage = error.message;
    }

    authMessage.textContent = userMessage;
    if (window.turnstile && turnstileWidgetId !== null) {
      window.turnstile.reset(turnstileWidgetId);
    }
  } finally {
    turnstileVerificationInProgress = false;
  }
}

function renderTurnstileWidget() {
  if (document.documentElement.dataset.ffStep !== "turnstile" ||
      !turnstileApiReady || !window.turnstile || turnstileWidgetId !== null ||
      !authOverlay.classList.contains("show")) return;
  turnstileWidgetId = window.turnstile.render("#turnstileWidget", {
    sitekey: TURNSTILE_SITE_KEY,
    action: "login",
    theme: "dark",
    callback: token => { completeLoginTurnstile(token); },
    "expired-callback": () => {
      turnstileToken = "";
      authMessage.textContent = "The security check expired. Please try again.";
    },
    "error-callback": errorCode => {
      turnstileToken = "";
      const code = String(errorCode || "unknown");
      console.error("Cloudflare Turnstile widget error:", code);
      authMessage.textContent =
        "The security check could not load (error " + code +
        "). Please refresh and try again. If it continues, contact support.";
    }
  });
}

window.onTurnstileLoad = () => {
  turnstileApiReady = true;
  renderTurnstileWidget();
};


async function verifyTurnstile() {
  const verifiedAt = getLoginVerifiedAt();
  if (verifiedAt) return true;
  authMessage.textContent = "Your security check has expired. Please complete it again.";
  window.location.replace(getLoginPageUrl("/turnstile", getSafeAuthReturnTarget()));
  return false;
}

const $ = id => document.getElementById(id);

// URL-backed full-screen app routes. The same game engine remains mounted so
// timers, realtime presence, and existing game scripts keep their state.
function focusForgeNavigate(path, replace = false) {
  const next = path || "/";
  if (window.location.pathname !== next) {
    if (replace) history.replaceState({ focusForgeRoute: true }, "", next);
    else history.pushState({ focusForgeRoute: true }, "", next);
  }
  document.body.classList.remove("route-home", "route-game", "route-lobby", "route-match");
  if (next === "/game") document.body.classList.add("route-game");
  else if (/^\/room\/[A-HJ-NP-Z2-9]{6}\/?$/.test(next)) document.body.classList.add("route-lobby");
  else if (/^\/match\/[A-HJ-NP-Z2-9]{6}\/?$/.test(next)) document.body.classList.add("route-match");
  else document.body.classList.add("route-home");
}
window.addEventListener("popstate", () => {
  focusForgeNavigate(window.location.pathname, true);
});
focusForgeNavigate(window.location.pathname, true);


const authPanel = $("authPanel");
const authOverlay = $("authOverlay");
const authMessage = $("authMessage");
configureLoginStep();

// Only check for an already-loaded Turnstile API after authOverlay exists.
// This avoids a temporal-dead-zone error if the API was loaded by the browser cache.
if (window.turnstile) {
  window.onTurnstileLoad();
}

function requireLegalConsent() {
  const checkbox = $("legalConsent");
  if (checkbox && !checkbox.checked) {
    authMessage.textContent = "Please check the box to agree to the Terms and Conditions and acknowledge the Privacy Notice before continuing.";
    checkbox.focus();
    return false;
  }
  return true;
}

const AUTH_RETURN_FALLBACK = "https://dash.focusforger.com/";
const AUTH_RETURN_HOSTS = new Set([
  "focusforger.com",
  "www.focusforger.com",
  "dash.focusforger.com"
]);

// Normalize return URLs and safely unwrap older nested login URLs.
// Never allow login.focusforger.com to become its own return destination.
function normalizeAuthReturnTarget(candidate) {
  let value = candidate || AUTH_RETURN_FALLBACK;
  for (let depth = 0; depth < 100; depth++) {
    try {
      const target = new URL(value);
      if (target.protocol !== "https:") return AUTH_RETURN_FALLBACK;
      if (AUTH_RETURN_HOSTS.has(target.hostname)) return target.href;
      if (target.hostname !== "login.focusforger.com") return AUTH_RETURN_FALLBACK;
      value = target.searchParams.get("returnTo");
      if (!value) return AUTH_RETURN_FALLBACK;
    } catch (_) {
      return AUTH_RETURN_FALLBACK;
    }
  }
  return AUTH_RETURN_FALLBACK;
}

function getSafeAuthReturnTarget() {
  const raw = new URLSearchParams(window.location.search).get("returnTo");
  return normalizeAuthReturnTarget(raw);
}

function getLoginPageUrl(stage = "/turnstile", returnTo = window.location.href, intent = "signup") {
  const safeStage = stage === "/credentials" ? "/credentials" : "/turnstile";
  const url = new URL("https://login.focusforger.com" + safeStage);
  url.searchParams.set("returnTo", normalizeAuthReturnTarget(returnTo));
  if (intent === "signup") url.searchParams.set("intent", "signup");
  return url.href;
}

function getSupabaseAuthCallbackUrl() {
  return getLoginPageUrl("/credentials", getSafeAuthReturnTarget());
}

function configureLoginStep() {
  if (window.location.hostname.toLowerCase() !== "login.focusforger.com") return;
  const url = new URL(window.location.href);
  const isCallback = url.searchParams.has("code") ||
    /access_token=|error=/.test(url.hash);
  const step = url.pathname === "/credentials" ? "credentials" : "turnstile";
  if (step === "credentials" && !isCallback) {
    if (!getLoginVerifiedAt()) {
      // Stay on this page and render the security step instead of creating
      // a credentials <-> turnstile redirect loop if browser storage is blocked.
      document.documentElement.dataset.ffStep = "turnstile";
      authOverlay.classList.add("show");
      authOverlay.setAttribute("aria-hidden", "false");
      authMessage.textContent = "Your verification session was not available. Please complete the security check once more.";
      $("authDialogTitle").textContent = "One quick security check";
      authPanel.querySelector(":scope > p").textContent =
        "Complete the Cloudflare security check to continue to sign in or create your account.";
      return;
    }
  }
  document.documentElement.dataset.ffStep = step;
  authOverlay.classList.add("show");
  authOverlay.setAttribute("aria-hidden", "false");
  if (step === "credentials") {
    const signupFirst = new URLSearchParams(window.location.search).get("intent") === "signup";
    $("authDialogTitle").textContent = signupFirst ? "Create your FocusForger account" : "Welcome back, player";
    authPanel.querySelector(":scope > p").textContent = signupFirst
      ? "Create a free account to unlock this feature and keep your campaign progress together."
      : "Sign in or create your free account to continue your FocusForger adventure.";
    $("emailAuthFields").hidden = !signupFirst;
    $("emailAuthToggle").hidden = signupFirst;
    $("emailAuthToggle").textContent = "Continue with Email";
    $("emailAuthToggle").setAttribute("aria-expanded", String(signupFirst));
    if (signupFirst) $("emailInput").focus();
  } else {
    $("authDialogTitle").textContent = "One quick security check";
    authPanel.querySelector(":scope > p").textContent =
      "Complete the Cloudflare security check to continue to sign in or create your account.";
  }
}

function redirectAfterLoginIfNeeded() {
  if (window.location.hostname.toLowerCase() !== "login.focusforger.com" || !currentUser) return false;
  if (window.location.pathname !== "/credentials" && window.location.pathname !== "/turnstile") return false;
  clearLoginVerified();
  window.location.replace(getSafeAuthReturnTarget());
  return true;
}

function showAuth(message = "", intent = "signup") {
  if (window.location.hostname.toLowerCase() !== "login.focusforger.com") {
    window.location.assign(getLoginPageUrl("/turnstile", window.location.href, intent));
    return;
  }
  authOverlay.classList.add("show");
  authOverlay.setAttribute("aria-hidden", "false");
  authMessage.textContent = message;
  document.body.style.overflow = "hidden";
  requestAnimationFrame(() => {
    renderTurnstileWidget();
    if (!$("googleUsernameSetup").hidden) $("googleUsernameChoice").focus();
    else if (!$("emailAuthFields").hidden && !$("usernameInput").hidden) $("usernameInput").focus();
    else $("googleBtn").focus();
  });
}

function hideAuth() {
  authOverlay.classList.remove("show");
  authOverlay.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  if (!$("showAuth").hidden) $("showAuth").focus();
}

/* =========================================
   ACCOUNT UI
========================================= */

function updateAccountUI() {

  if (currentUser) {

    $("accountStatus").textContent =
      currentUsername
        ? "Signed in as " + currentUsername
        : "Signed in";

    $("welcomeHeading").textContent =
      currentUsername
        ? "Hello, " + currentUsername + "!"
        : "Welcome back!";

    $("showAuth").hidden = true;
    const studentLink = document.getElementById("studentStuffNav");
    if (studentLink) studentLink.hidden = false;
    $("lobbySignInBtn").hidden = true;
    $("showMultiplayer").hidden = false;
    $("logoutBtn").hidden = false;
    $("viewLeaderboard").hidden = false;
    $("editProfileBtn").hidden = false;
    $("profileHeaderChip").hidden = false;
    authPanel.classList.remove("show");

    hideAuth();

  } else {

    $("accountStatus").textContent =
      "Playing as guest — World 1 is free.";

    $("welcomeHeading").textContent = "Ready, player one?";

    $("showAuth").hidden = false;
    const studentLink = document.getElementById("studentStuffNav");
    if (studentLink) studentLink.hidden = true;
    $("lobbySignInBtn").hidden = false;
    $("showMultiplayer").hidden = true;
    $("multiplayerPanel").classList.remove("show");
    $("logoutBtn").hidden = true;
    $("viewLeaderboard").hidden = false;
    $("editProfileBtn").hidden = true;
    $("profileHeaderChip").hidden = true;
    const adminConsoleButton = $("adminConsoleBtn");
    if (adminConsoleButton) adminConsoleButton.hidden = true;

    // Restore the standard signed-out auth options.
    $("googleUsernameSetup").hidden = true;
    $("googleBtn").hidden = false;
    $("emailAuthFields").hidden = true;
    $("emailAuthToggle").hidden = false;
    $("emailAuthToggle").textContent = "Continue with Email";
    $("emailAuthToggle").setAttribute("aria-expanded", "false");
    $("emailInput").hidden = false;
    $("usernameInput").hidden = false;
    $("passwordInput").hidden = false;
    $("signupBtn").hidden = false;
    $("loginBtn").hidden = false;
    $("signupHelp").hidden = false;

    authPanel.classList.remove("show");
  }

  // Account-specific stats are hidden when signed out. Saved progress remains
  // stored locally and will be shown again after the player signs back in.
  $("playerStatsPanel").hidden = false;
  $("xpStatsPanel").hidden = false;
  if(currentUser)window.dispatchEvent(new Event("focusforge:account-ready"));
  window.dispatchEvent(new Event("focusforge:account-changed"));

  // Refresh the progress label immediately when auth state changes. This
  // prevents the initial guest-state label from remaining after login.

  if (typeof render === "function") render();
}

/* =========================================
   LOAD USERNAME
========================================= */

async function loadCurrentUsername(user) {

  if (!user) {
    currentUsername = null;
    updateAccountUI();
    return;
  }

  let profile = null;
  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      console.error("Profile lookup failed:", error.message);
    } else {
      profile = data;
    }
  } catch (error) {
    console.error("Profile lookup threw an error:", error);
  }

  if (!currentUser || currentUser.id !== user.id) return;

  currentUsername = profile?.username || user.user_metadata?.username || null;

  // Detect Google sign-ins from both Supabase metadata and identity records.
  const isGoogleUser =
    user.app_metadata?.provider === "google" ||
    user.app_metadata?.providers?.includes("google") ||
    user.identities?.some(identity => identity.provider === "google");
  const needsGoogleUsername =
    isGoogleUser && (!currentUsername || /^Player_/i.test(currentUsername));

  // Show username setup immediately; campaign loading must not delay the prompt.
  if (needsGoogleUsername) {
    $("googleUsernameSetup").hidden = false;
    $("googleBtn").hidden = true;
    $("emailInput").hidden = true;
    $("usernameInput").hidden = true;
    $("passwordInput").hidden = true;
    $("signupBtn").hidden = true;
    $("loginBtn").hidden = true;
    $("signupHelp").hidden = true;
    showAuth("Choose a username to finish setting up your Google account.");
  } else {
    $("googleUsernameSetup").hidden = true;
    $("googleBtn").hidden = false;
    $("emailInput").hidden = false;
    $("usernameInput").hidden = false;
    $("passwordInput").hidden = false;
    $("signupBtn").hidden = false;
    $("loginBtn").hidden = false;
    $("signupHelp").hidden = false;
  }

  // Update the account label as soon as the username lookup finishes.
  // Campaign progress loading is independent and should not hold the label hostage.
  if (!needsGoogleUsername) updateAccountUI();
  // On the dedicated login host, send authenticated players back only after
  // Google username setup has been completed when it is required.
  if (!needsGoogleUsername && redirectAfterLoginIfNeeded()) return;

  await window.loadCampaignProgress(user);
  if (!currentUser || currentUser.id !== user.id) return;
  updateAccountUI();

  // Welcome messages are idempotent and only sent shortly after account creation.
  // The Edge Function derives the recipient from the verified Supabase session.
  try {
    const { error: welcomeError } = await supabaseClient.functions.invoke("email-center", {
      body: { action: "welcome" }
    });
    if (welcomeError) console.warn("Welcome email could not be queued:", welcomeError.message);
  } catch (welcomeError) {
    console.warn("Welcome email request failed:", welcomeError);
  }

  // The server checks the UID allowlist; the browser never grants admin access itself.
  const adminConsoleButton = $("adminConsoleBtn");
  if (adminConsoleButton) {
    adminConsoleButton.hidden = true;
    try {
      const { data: access, error: accessError } = await supabaseClient.functions.invoke("email-center", {
        body: { action: "status" }
      });
      adminConsoleButton.hidden = !!accessError || access?.isAdmin !== true;
    } catch (_) {
      adminConsoleButton.hidden = true;
    }
  }
  if (needsGoogleUsername) {
    $("googleUsernameSetup").hidden = false;
    showAuth("Choose a username to finish setting up your Google account.");
  }
}
/* =========================================
   CHECK SESSION
========================================= */

async function checkSession() {

  const { data, error } =
    await supabaseClient.auth.getSession();

  if (error) {
    console.error(error.message);
    return;
  }

  // The auth listener is authoritative. Avoid letting this startup
  // getSession() result overwrite a newer INITIAL_SESSION / SIGNED_IN event.
  if (authStateEventReceived) return;

  currentUser = data.session?.user || null;
  currentUsername = null;

  updateAccountUI();

  if (currentUser) {
    await loadCurrentUsername(currentUser);
  }
}

/* =========================================
   AUTH BUTTONS
========================================= */

function beginLoginFlow() {
  if (window.location.hostname.toLowerCase() === "login.focusforger.com") {
    // The login subdomain's automatic sign-in-button click must open the
    // existing overlay, not wrap login.focusforger.com inside returnTo again.
    showAuth();
    return;
  }
  window.location.assign(getLoginPageUrl("/turnstile", window.location.href));
}

$("showAuth").onclick = beginLoginFlow;
$("lobbySignInBtn").onclick = beginLoginFlow;
$("hideAuth").onclick = hideAuth;
$("authCloseX").onclick = hideAuth;
authOverlay.addEventListener("click", event => {
  if (event.target === authOverlay) hideAuth();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && authOverlay.classList.contains("show")) hideAuth();
});
$("emailAuthToggle").onclick = () => {
  const fields = $("emailAuthFields");
  fields.hidden = !fields.hidden;
  $("emailAuthToggle").setAttribute("aria-expanded", String(!fields.hidden));
  $("emailAuthToggle").textContent = fields.hidden ? "Continue with Email" : "Hide Email Sign-in";
  if (!fields.hidden) $("emailInput").focus();
};
$("showMultiplayer").onclick = () => {
  if (!currentUser) {
    showAuth("Sign in to play multiplayer.");
    return;
  }
  $("multiplayerPanel").classList.toggle("show");
};
$("hideMultiplayer").onclick = () => {
  if (!window.focusForgeRoomWaitingForResults && !window.focusForgeRoomResultsActive) {
    $("multiplayerPanel").classList.remove("show");
  }
};

/* =========================================
   GOOGLE SIGN IN
========================================= */

$("googleBtn").onclick = async () => {

  if (!requireLegalConsent()) return;
  if (!(await verifyTurnstile())) return;
  const button = $("googleBtn");

  button.disabled = true;
  authMessage.textContent = "Connecting to Google...";

  const redirectTo = getSupabaseAuthCallbackUrl();

  try {

    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider:"google",
      options:{redirectTo}
    });

    if (error) {
      authMessage.textContent =
        "Google sign-in failed: " + error.message;
      button.disabled = false;
    }

  } catch (error) {

    console.error(error);
    authMessage.textContent =
      "Google sign-in couldn't start. Please try again.";

    button.disabled = false;
  }
};

/* =========================================
   SAVE GOOGLE USERNAME
========================================= */

$("saveGoogleUsernameBtn").onclick = async () => {
  if (!currentUser) {
    authMessage.textContent = "Please sign in with Google again.";
    return;
  }
  const username = $("googleUsernameChoice").value.trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    authMessage.textContent = "Username must be 3–20 characters and use only letters, numbers, or underscores.";
    $("googleUsernameChoice").focus();
    return;
  }
  const saveButton = $("saveGoogleUsernameBtn");
  saveButton.disabled = true;
  authMessage.textContent = "Saving username...";
  try {
    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles")
      .upsert(
        {
          id: currentUser.id,
          username,
          username_lower: username.toLowerCase()
        },
        { onConflict: "id" }
      )
      .select("id,username,username_lower")
      .single();
    if (profileError) throw profileError;
    const { error: metadataError } = await supabaseClient.auth.updateUser({
      data: { username: profile.username }
    });
    if (metadataError) throw metadataError;
    currentUsername = profile.username;
    $("googleUsernameSetup").hidden = true;
    $("googleBtn").hidden = false;
    $("emailInput").hidden = false;
    $("usernameInput").hidden = false;
    $("passwordInput").hidden = false;
    $("signupBtn").hidden = false;
    $("loginBtn").hidden = false;
    $("signupHelp").hidden = false;
    updateAccountUI();
    authMessage.textContent = "Username saved! Welcome, " + currentUsername + ".";
    redirectAfterLoginIfNeeded();
  } catch (error) {
    const msg = String(error?.message || error || "Could not save username.");
    authMessage.textContent = /duplicate|unique|profiles_username_lower_key/i.test(msg)
      ? "That username is already taken. Please choose another."
      : msg;
  } finally {
    saveButton.disabled = false;
  }
};

/* =========================================
   CREATE ACCOUNT
========================================= */

$("signupBtn").onclick = async () => {
  if (!requireLegalConsent()) return;
  if (!(await verifyTurnstile())) return;
  const username = $("usernameInput").value.trim();
  const email = $("emailInput").value.trim();
  const password = $("passwordInput").value;

  if (!username || !password || (!lazarMode && !email)) {
    authMessage.textContent = lazarMode
      ? "Choose a username and password."
      : "Choose a username, then enter your email and password.";
    return;
  }

  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    authMessage.textContent =
      "Username must be 3–20 characters and use only letters, numbers, or underscores.";
    return;
  }

  if (lazarMode && !sessionStorage.getItem(LAZAR_TOKEN_KEY)) {
    authMessage.textContent = "Please complete the Lazar verification question again.";
    setLazarMode(true);
    return;
  }

  if (lazarMode) {
    if (password.length < 8) {
      authMessage.textContent = "Password must be at least 8 characters long.";
      return;
    }
    if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) ||
        !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      authMessage.textContent =
        "Password must include a lowercase letter, uppercase letter, number, and special character.";
      return;
    }
  }

  authMessage.textContent = "Creating your account...";
  $("signupBtn").disabled = true;

  try {
    if (lazarMode) {
      const token = sessionStorage.getItem(LAZAR_TOKEN_KEY);
      const { data, error } = await supabaseClient.functions.invoke(
        "create-lazar-account",
        { body: { token, username, password } }
      );

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.message || "Lazar account could not be created.");
      }

      sessionStorage.removeItem(LAZAR_TOKEN_KEY);
      const hiddenEmail = username.toLowerCase() + "@lazar.focusforge.invalid";
      const { data: loginData, error: loginError } =
        await supabaseClient.auth.signInWithPassword({
          email: hiddenEmail,
          password
        });

      if (loginError) {
        authMessage.textContent =
          "Your Lazar account was created, but automatic sign-in failed. Return to regular login and enter your Lazar username and password.";
        return;
      }

      currentUser = loginData.user;
      currentUsername = username;
      updateAccountUI();
      await loadCurrentUsername(loginData.user);
      authMessage.textContent =
        "Welcome, " + (currentUsername || username) + "! Your Lazar student account is ready.";
      return;
    }

    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: { username, marketing_opt_in: $("marketingOptIn")?.checked === true },
        emailRedirectTo: getSupabaseAuthCallbackUrl()
      }
    });

    if (error) {
      authMessage.textContent =
        /duplicate|unique|profiles_username_lower_key/i.test(error.message)
          ? "That username is already taken. Please choose another."
          : error.message;
      return;
    }

    if (data.session && data.user) {
      clearLoginVerified();
      currentUser = data.user;
      currentUsername = username;
      updateAccountUI();
      await loadCurrentUsername(data.user);
      authMessage.textContent = "Welcome, " + (currentUsername || username) + "!";
    } else {
      authMessage.textContent =
        "Account created! Check your email for a confirmation link, then log in.";
    }
  } catch (error) {
    console.error("Signup error:", error);
    if (lazarMode) {
      // Account creation consumes the one-time token; recover by requiring a new verification.
      sessionStorage.removeItem(LAZAR_TOKEN_KEY);
      setLazarMode(true);

      const errorText = String(error?.message || error || "");
      const isUsernameTaken =
        /username.{0,40}(already (taken|exists)|in use|duplicate)|duplicate.{0,40}username|unique.{0,40}username/i.test(errorText);

      authMessage.textContent = isUsernameTaken
        ? "That Lazar username is already taken. Please choose a different username and answer the verification question again."
        : "Lazar signup couldn't be completed. " +
          (errorText || "Please try again.") +
          " Please answer the Lazar verification question again.";
      $("lazarAnswerInput").focus();
    } else {
      authMessage.textContent = error.message || "Signup failed. Please try again.";
    }
  } finally {
    $("signupBtn").disabled = false;
  }
};

/* =========================================
   LOG IN
========================================= */

$("loginBtn").onclick = async () => {

  if (!requireLegalConsent()) return;
  if (!(await verifyTurnstile())) return;
  const loginId = $("emailInput").value.trim();
  const password = $("passwordInput").value;
  const isEmailLogin = loginId.includes("@");
  const email = isEmailLogin
    ? loginId
    : /^[A-Za-z0-9_]{3,20}$/.test(loginId)
      ? loginId.toLowerCase() + "@lazar.focusforge.invalid"
      : "";

  if (!email || !password) {
    authMessage.textContent =
      "Enter your email (or Lazar username) and password first.";
    return;
  }

  authMessage.textContent = "Logging in...";
  $("loginBtn").disabled = true;

  try {

    const { data, error } =
      await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

    if (error) {
      authMessage.textContent = error.message;
      return;
    }

    clearLoginVerified();
    currentUser = data.user;
    currentUsername = null;

    updateAccountUI();
    await loadCurrentUsername(data.user);

    authMessage.textContent =
      "Successfully signed in" +
      (currentUsername ? ", " + currentUsername : "") +
      "!";

  } catch (error) {

    console.error(error);
    authMessage.textContent = "Login failed. Please try again.";

  } finally {

    $("loginBtn").disabled = false;

  }
};

/* =========================================
   LOG OUT
========================================= */

$("logoutBtn").onclick = async () => {

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert(error.message);
    return;
  }

  // Supabase may fire SIGNED_OUT before or during this handler. Reset the
  // in-memory campaign explicitly so logout never leaves the previous account's
  // stats visible, even if the auth listener no longer detects an ID change.
  currentUser = null;
  currentUsername = null;
  campaignProgressUserId = null;
  clearTimeout(campaignProgressSaveTimer);
  campaignProgressSaveTimer = null;
  save = { cleared:{}, stars:{}, best:0, xp:0, xpLevels:{}, dailyChallenges:{} };
  try {
    const guestSave = JSON.parse(localStorage.getItem(campaignStorageKey(null)));
    if (guestSave && guestSave.cleared && guestSave.stars) save = guestSave;
  } catch (storageError) {
    console.warn("Could not restore guest campaign after logout.", storageError);
  }
  wi = 0;
  li = 0;
  lazarMode = false;
  lazarVerified = false;
  sessionStorage.removeItem(LAZAR_TOKEN_KEY);
  $("googleUsernameChoice").value = "";
  $("authPanel").classList.remove("show");

  if (typeof window.focusForgeResetSessionOnLogout === "function") {
    window.focusForgeResetSessionOnLogout();
  }
  stats();
  render();
  updateAccountUI();
  authMessage.textContent = "You have logged out. Your saved campaign progress is preserved.";
};

/* =========================================
   AUTH STATE CHANGES
========================================= */

supabaseClient.auth.onAuthStateChange((_event, session) => {

  authStateEventReceived = true;
  const previousUserId = currentUser?.id || null;
  const nextUser = session?.user || null;
  const nextUserId = nextUser?.id || null;
  const accountChanged = previousUserId !== nextUserId;

  currentUser = nextUser;
  currentUsername = null;

  if (accountChanged) {
    campaignProgressUserId = null;
    clearTimeout(campaignProgressSaveTimer);
    campaignProgressSaveTimer = null;

    // Clear the in-memory campaign immediately when switching accounts.
    // The new account's data is loaded below, after its identity is confirmed.
    save = { cleared:{}, stars:{}, best:0, xp:0, xpLevels:{}, dailyChallenges:{} };
    wi = 0;
    li = 0;
    if (!currentUser) {
      try {
        const guestSave = JSON.parse(localStorage.getItem(campaignStorageKey(null)));
        if (guestSave && guestSave.cleared && guestSave.stars) save = guestSave;
      } catch (storageError) {
        console.warn("Could not restore guest campaign.", storageError);
      }
    }
  }

  if (!currentUser && typeof window.focusForgeResetSessionOnLogout === "function") {
    lazarMode = false;
    lazarVerified = false;
    sessionStorage.removeItem(LAZAR_TOKEN_KEY);
    window.focusForgeResetSessionOnLogout();
  }
  updateAccountUI();

  if (currentUser) {
    const user = currentUser;
    setTimeout(async () => {
      await loadCurrentUsername(user);
    }, 0);
  }

});

/* =========================================
   LEADERBOARD SCORE SAVING
========================================= */

async function saveDailyChallengeScore(score,levelNumber){
 if(!currentUser)return {error:new Error("Sign in to submit a daily leaderboard score.")};
 try {
  const {error}=await supabaseClient.from("daily_challenge_entries").upsert({
   user_id:currentUser.id,
   username:currentUsername||"Player",
   challenge_date:new Date().toISOString().slice(0,10),
   score:Math.max(0,Math.floor(Number(score)||0)),
   level_number:levelNumber
  },{onConflict:"user_id,challenge_date"});
  if(error) {
   console.error("Daily leaderboard save failed:",error);
   return {error};
  }
  return {error:null};
 } catch(error) {
  console.error("Daily leaderboard save failed:",error);
  return {error};
 }
}
async function saveLeaderboardScore(score, levelNumber) {

  if (!currentUser) return;

  const userId = currentUser.id;

  const anonymous =
    localStorage.getItem("focusforge-anonymous-" + userId) === "true";

  try {

    const { data:existing, error:fetchError } =
      await supabaseClient
        .from("leaderboard_entries")
        .select("best_score")
        .eq("user_id", userId)
        .maybeSingle();

    if (fetchError) throw fetchError;

    if (existing && Number(existing.best_score) >= score) {
      return;
    }

    const { error:saveError } =
      await supabaseClient
        .from("leaderboard_entries")
        .upsert({
          user_id:userId,
          username:currentUsername || "Player",
          is_anonymous:anonymous,
          best_score:score,
          best_level:levelNumber,
          updated_at:new Date().toISOString()
        }, {
          onConflict:"user_id"
        });

    if (saveError) throw saveError;

    console.log("Leaderboard score saved.");

  } catch (error) {

    console.error("Could not save leaderboard score:", error);

  }
}

/* =========================================
   GLOBAL LEADERBOARD
========================================= */

async function loadLeaderboard() {

  $("leaderboardOverlay").classList.add("show");
  $("leaderboardList").textContent = "Loading leaderboard...";
  $("leaderboardStatus").textContent = "";

  $("anonymousOption").hidden = !currentUser;
  $("anonymousToggle").checked = currentUser ? localStorage.getItem(
      "focusforge-anonymous-" + currentUser.id
    ) === "true" : false;

  try {

    const { data, error } = await supabaseClient
      .from("leaderboard_entries")
      .select("user_id,username,is_anonymous,best_score,best_level")
      .order("best_score", {ascending:false})
      .limit(10);

    if (error) throw error;

    const profileResult = await supabaseClient.from("profile_customizations")
      .select("user_id,display_name,avatar,badge")
      .in("user_id", data.map(player => player.user_id));
    const publicProfiles = new Map((profileResult.data || []).map(profile => [profile.user_id, profile]));
    const list = $("leaderboardList");
    list.innerHTML = "";

    if (!data || data.length === 0) {
      list.textContent =
        "No scores yet. Clear a level to add your score!";
      return;
    }

    const heading = document.createElement("div");

    heading.style.cssText = `
      display:grid;
      grid-template-columns:1fr 65px 85px;
      gap:8px;
      padding:10px;
      color:var(--cyan);
      font-size:.8rem;
      font-weight:900;
      border-bottom:1px solid var(--line);
      margin-bottom:8px;
    `;

    heading.innerHTML = `
      <span>PLAYER</span>
      <span style="text-align:center">LEVEL</span>
      <span style="text-align:right">SCORE</span>
    `;

    list.appendChild(heading);

    data.forEach((player,index) => {

      const row = document.createElement("div");

      row.style.cssText = `
        display:grid;
        grid-template-columns:1fr 65px 85px;
        gap:8px;
        align-items:center;
        padding:13px 10px;
        margin-bottom:8px;
        border:1px solid rgba(255,255,255,.1);
        border-radius:14px;
        background:#101a31;
      `;

      const name = player.is_anonymous
        ? "Anonymous Player"
        : currentUser && player.user_id === currentUser.id
          ? "YOU"
          : (player.username || "Player");

      const rank = index + 1;

      const medal =
        rank === 1 ? "🥇" :
        rank === 2 ? "🥈" :
        rank === 3 ? "🥉" :
        "#" + rank;

      const publicProfile = publicProfiles.get(player.user_id);
      const publicName = player.is_anonymous ? name : (publicProfile?.display_name || name);
      const playerName = document.createElement("strong");
      playerName.textContent = medal + " " + (player.is_anonymous ? "" : (publicProfile?.avatar || "🧠") + " ") + publicName +
        (!player.is_anonymous && publicProfile?.badge ? " · " + publicProfile.badge : "");
      playerName.style.overflowWrap = "anywhere";

      const playerLevel = document.createElement("span");
      playerLevel.textContent =
        player.best_level ? "Level " + player.best_level : "—";

      playerLevel.style.textAlign = "center";
      playerLevel.style.color = "var(--cyan)";
      playerLevel.style.fontSize = ".85rem";

      const playerScore = document.createElement("b");
      playerScore.textContent = player.best_score + " pts";
      playerScore.style.color = "var(--gold)";
      playerScore.style.textAlign = "right";
      playerScore.style.fontSize = ".85rem";

      row.appendChild(playerName);
      row.appendChild(playerLevel);
      row.appendChild(playerScore);

      list.appendChild(row);

    });

  } catch (error) {

    console.error("Leaderboard error:", error);

    $("leaderboardList").textContent =
      "Could not load leaderboard: " + error.message;

  }
}

$("viewLeaderboard").onclick = loadLeaderboard;
$("refreshLeaderboard").onclick = loadLeaderboard;

$("closeLeaderboard").onclick = () => {
  $("leaderboardOverlay").classList.remove("show");
};

/* =========================================
   ANONYMOUS LEADERBOARD OPTION
========================================= */

$("anonymousToggle").onchange = async () => {

  if (!currentUser) return;

  const anonymous = $("anonymousToggle").checked;

  localStorage.setItem(
    "focusforge-anonymous-" + currentUser.id,
    String(anonymous)
  );

  const { error } = await supabaseClient
    .from("leaderboard_entries")
    .update({is_anonymous:anonymous})
    .eq("user_id",currentUser.id);

  if (error) {
    $("leaderboardStatus").textContent =
      "Your preference was saved on this device, but your leaderboard entry could not be updated yet.";
    console.error(error);
  } else {
    $("leaderboardStatus").textContent =
      anonymous
        ? "You will appear as Anonymous Player."
        : "Your username will be displayed.";
  }

  loadLeaderboard();
};

/* =========================================
   GAME DATA
========================================= */

(() => {

const puzzleEngine = window.FocusForgePuzzleEngine;
if (!puzzleEngine) throw new Error("FocusForge puzzle engine did not load.");

const colors = [
  ["BLUE","#70a4ff"],
  ["GOLD","#ffd166"],
  ["PINK","#ff85b3"],
  ["GREEN","#62d8b1"],
  ["PURPLE","#ba9cff"]
].map(([name,hex]) => ({name,hex}));

const shapes = [
  ["CIRCLE","●"],
  ["SQUARE","■"],
  ["TRIANGLE","▲"],
  ["DIAMOND","◆"]
].map(([name,glyph]) => ({name,glyph}));

const worlds = [
{
  name:"Training Grounds",
  icon:"🎯",
  desc:"Learn the basics",
  levels:[
    ["Warm-up","Find every matching shape.",35,9,2],
    ["Quick Scan","Spot the targets and avoid marked decoys.",35,12,3,undefined,undefined,"decoy"],
    ["Color Switch","Match the exact shape, color, and rotation.",32,12,3,undefined,undefined,"rotating"],
    ["Shape Shift","Memorize the board before the tiles disappear.",32,16,4,undefined,undefined,"memory"],
    ["First Trial","Find two different target combinations.",30,16,4,undefined,undefined,"dual-rule"]
  ]
},
{
  name:"Distraction City",
  icon:"🌆",
  desc:"Filter the noise",
  levels:[
    ["Crowded Streets","More tiles, more distractions.",30,16,4],
    ["Double Check","Targets hide among lookalikes.",28,16,5],
    ["Fast Lane","Beat a shorter timer and avoid marked decoys.",25,16,5,undefined,undefined,"decoy"],
    ["Focus Tunnel","Find two different target combinations.",25,20,5,undefined,undefined,"dual-rule"],
    ["City Champion","Match the exact shape, color, and rotation.",25,20,6,undefined,undefined,"rotating"]
  ]
},
{
  name:"Mastermind Galaxy",
  icon:"🚀",
  desc:"Master the challenge",
  levels:[
    ["Orbit One","A larger field of shapes.",24,20,6],
    ["Nebula Noise","Study the board before the tiles disappear.",23,20,7,undefined,undefined,"memory"],
    ["Star Switch","Spot the exact shape and orientation.",22,20,7,undefined,undefined,"rotating"],
    ["Cosmic Trial","Track two target combinations at once.",21,20,8,undefined,undefined,"dual-rule"],
    ["Focus Legend","Remember the board and find every target.",20,20,8,undefined,undefined,"memory"]
  ]
},
{
  name:"Crystal Caverns",
  icon:"💎",
  desc:"EXTREME difficulty · Complete World 3 to enter",
  levels:[
    // Format: title, description, seconds, board size, targets, mistake limit, wrong-pick time penalty.
    ["Crystal Entry","A packed cavern with decoys hiding among the targets.",27,20,6,4,3,"decoy"],
    ["Shimmering Paths","Match the exact shape, color, and rotation.",26,20,6,3,3,"rotating"],
    ["Prism Puzzles","Track two target combinations through a crowded board.",25,20,7,3,3,"dual-rule"],
    ["Hidden Geodes","Memorize the packed board before it hides.",24,20,7,2,4,"memory"],
    ["Cavern Champion","The first boss: five packed rounds with only one mistake allowed.",23,20,7,1,4]
  ]
},
{
  name:"Neon Summit",
  icon:"🌌",
  desc:"NIGHTMARE difficulty · Complete World 4 to enter",
  levels:[
    ["Neon Approach","A packed board with rapidly changing orientations.",22,20,7,2,4,"rotating"],
    ["Signal Storm","Avoid the marked decoys while racing the clock.",21,20,7,2,4,"decoy"],
    ["Light Trails","Find both target combinations with almost no mistakes.",20,20,8,1,4,"dual-rule"],
    ["Summit Shift","Memorize eight targets before the board disappears.",19,20,8,1,5,"memory"],
    ["Peak Focus","FINAL BOSS: remember each board and make no mistakes.",18,20,8,0,5,"memory"]
  ]
}
];

const key = (w,l) => w + "-" + l;

let save = {
  cleared:{},
  stars:{},
  best:0,
  xp:0,
  xpLevels:{},
  dailyChallenges:{},dailyAttempts:{},dailyQuestDate:"",dailyQuests:{},
  streakShields:0,dailyShieldDays:{},streakShieldMilestones:{},
  rpg:{skillPoints:0,spentSkillPoints:0,skills:{},unlockedItems:["trail-map"],equipped:{companion:"trail-map",title:"rookie"},storyCompleted:{},dailyDate:"",dailyProgress:{},dailyClaimed:{}}
};

// Guest progress is kept separate. Signed-in accounts load only their own
// local cache and their own Supabase campaign_progress row.
function campaignStorageKey(user = currentUser) {
  return user
    ? "focusforge-quest-v1-user-" + user.id
    : "focusforge-quest-v1-guest";
}

try {
  const stored = JSON.parse(
    localStorage.getItem(campaignStorageKey(null))
  );

  if (stored && stored.cleared && stored.stars) {
    save = stored;
  }
} catch(error) {
  console.warn("Could not load saved guest campaign.",error);
}

// Keep older saved games compatible and award starting XP for levels
// that were already cleared before the XP system was introduced.
if (!Number.isFinite(save.xp)) {
  save.xp = 0;
  save.xpLevels = {};
  Object.entries(save.cleared || {}).forEach(([levelKey, isCleared]) => {
    if (!isCleared) return;
    const earnedStars = Number(save.stars?.[levelKey]) || 0;
    save.xp += 100 + earnedStars * 25;
    save.xpLevels[levelKey] = true;
  });
}
if (!save.xpLevels || typeof save.xpLevels !== "object") save.xpLevels = {};
if (!save.dailyChallenges || typeof save.dailyChallenges !== "object") save.dailyChallenges = {};
if(!save.dailyAttempts||typeof save.dailyAttempts!=="object")save.dailyAttempts={};
if(!save.dailyQuests||typeof save.dailyQuests!=="object")save.dailyQuests={};
if(!save.dailyShieldDays||typeof save.dailyShieldDays!=="object")save.dailyShieldDays={};
if(!save.streakShieldMilestones||typeof save.streakShieldMilestones!=="object")save.streakShieldMilestones={};
if(!Number.isFinite(save.streakShields))save.streakShields=0;
if(!save.rpg||typeof save.rpg!=="object")save.rpg={skillPoints:0,spentSkillPoints:0,skills:{},unlockedItems:["trail-map"],equipped:{companion:"trail-map",title:"rookie"},storyCompleted:{},dailyDate:"",dailyProgress:{},dailyClaimed:{}};
save.rpg={skillPoints:0,spentSkillPoints:0,skills:{},unlockedItems:["trail-map"],equipped:{companion:"trail-map",title:"rookie"},storyCompleted:{},dailyDate:"",dailyProgress:{},dailyClaimed:{},...save.rpg};
save.rpg.skills=save.rpg.skills||{};save.rpg.unlockedItems=Array.isArray(save.rpg.unlockedItems)?save.rpg.unlockedItems:["trail-map"];save.rpg.equipped=save.rpg.equipped||{companion:"trail-map",title:"rookie"};save.rpg.storyCompleted=save.rpg.storyCompleted||{};save.rpg.dailyProgress=save.rpg.dailyProgress||{};save.rpg.dailyClaimed=save.rpg.dailyClaimed||{};
if (!Number.isFinite(save.best)) save.best = 0;

// Friend challenges are intentionally restricted to World 1, which guests can play.
const incomingChallenge = (() => {
  const params = new URLSearchParams(window.location.search);
  if (params.get("challenge") !== "1" || params.get("world") !== "1") return null;
  const levelIndex = Number(params.get("level")) - 1;
  const targetScore = Number(params.get("score"));
  if (!Number.isInteger(levelIndex) || levelIndex < 0 || levelIndex >= worlds[0].levels.length) return null;
  if (!Number.isSafeInteger(targetScore) || targetScore < 0 || targetScore > 1000000) return null;
  return { worldIndex: 0, levelIndex, targetScore };
})();

let wi=0,
    li=incomingChallenge ? incomingChallenge.levelIndex : 0,
    active=false,
    activeLevelStartedAt=0,
    timer=null,
    sharedLevelDeadline=null,
    timeLeft=0,
    score=0,
    attempts=0,
    correct=0,
    tiles=[],
    targets=[],
    currentPuzzleModel=null,
    currentPuzzleType="classic",
    puzzleRevealTimer=null,
    selected=new Set(),
    puzzleDone=false,
    roundsCompleted=0,
    levelDuration=0,
    won=false,
    dailyChallengeMode=false,
    pointBoostCharges=0,
    pickupInterval=null,
    pickupStartTimeout=null,
    dailyRandom=null,
    lastLevelXpEarned=0;

function todayKey() { return new Date().toISOString().slice(0, 10); }
function createDailyRandom() {
 let seed=Number(todayKey().replace(/-/g,""))>>>0;
 return ()=>{seed=(seed+0x6D2B79F5)>>>0;let v=seed;v=Math.imul(v^(v>>>15),v|1);v^=v+Math.imul(v^(v>>>7),v|61);return ((v^(v>>>14))>>>0)/4294967296;};
}

function todayDailyLevelIndex() {
  const dayNumber = Math.floor(Date.parse(todayKey() + "T00:00:00Z") / 86400000);
  return dayNumber % worlds[0].levels.length;
}

function dailyChallengeStreak() {
 const completed=save.dailyChallenges||{},protectedDays=save.dailyShieldDays||{};
 let cursor=new Date(todayKey()+"T00:00:00Z");
 if(!completed[todayKey()]&&!protectedDays[todayKey()])cursor.setUTCDate(cursor.getUTCDate()-1);
 let streak=0;while(streak<365){const date=cursor.toISOString().slice(0,10);if(!completed[date]&&!protectedDays[date])break;streak++;cursor.setUTCDate(cursor.getUTCDate()-1);}return streak;
}
const questDayNumber=Math.floor(Date.parse(todayKey()+"T00:00:00Z")/86400000);
const perfectTarget=questDayNumber%2?2:1,clearTarget=questDayNumber%2?4:3,pickupTarget=questDayNumber%3===0?3:2;
const dailyQuestDefinitions=[
 {id:"perfect",label:"Clear "+perfectTarget+" level(s) with 100% accuracy",target:perfectTarget,reward:perfectTarget===1?60:100},
 {id:"clears",label:"Clear "+clearTarget+" campaign levels",target:clearTarget,reward:clearTarget===3?75:100},
 {id:"pickups",label:"Catch "+pickupTarget+" flying power-ups",target:pickupTarget,reward:pickupTarget===2?50:75}
];
function ensureDailyQuests(){if(save.dailyQuestDate!==todayKey()){save.dailyQuestDate=todayKey();save.dailyQuests={};dailyQuestDefinitions.forEach(q=>save.dailyQuests[q.id]={progress:0,done:false});persist();}dailyQuestDefinitions.forEach(q=>{if(!save.dailyQuests[q.id])save.dailyQuests[q.id]={progress:0,done:false};});}
function updateDailyQuest(id,amount=1){ensureDailyQuests();const def=dailyQuestDefinitions.find(q=>q.id===id);if(!def)return;const state=save.dailyQuests[id];if(state.done)return;state.progress=Math.min(def.target,(Number(state.progress)||0)+amount);if(state.progress>=def.target){state.done=true;save.xp=(Number(save.xp)||0)+def.reward;$("status").textContent="Daily quest completed: +"+def.reward+" XP!";$("status").className="status good";}persist();stats();window.dispatchEvent(new Event("focusforge:quests-updated"));}

function renderDailyChallenge() {
  const levelIndex = todayDailyLevelIndex();
  const levelName = worlds[0].levels[levelIndex][0];
  const completed = !!save.dailyChallenges?.[todayKey()];
  const attempted = !!save.dailyAttempts?.[todayKey()];
  const description = $("dailyChallengeDescription");
  const reward = $("dailyChallengeReward");
  const streak = $("dailyChallengeStreak");
  const button = $("startDailyChallenge");
  if (!description || !button) return;
  description.textContent=completed?"Today's "+levelName+" mission is complete. Your bonus has been claimed!":attempted?"You used today's official attempt. A new seeded board arrives at 00:00 UTC.":"Today's mission: clear "+levelName+" in one run (5 rounds) to earn 250 bonus XP.";
  reward.textContent=completed?"🏆 Today's 250 XP reward claimed":"🎁 Reward: 250 bonus XP";
  streak.textContent="🔥 Streak: "+dailyChallengeStreak()+" days · 🛡️ Shields: "+(save.streakShields||0);
  button.disabled=completed||attempted||active;
  button.textContent=completed?"✓ Challenge completed":attempted?"✓ Attempt used today":active&&dailyChallengeMode?"Daily challenge in progress…":"▶ Play today's challenge";
}

function updatePowerupStatus() {
  const status = $("powerupStatus");
  if (!status) return;
  status.textContent = pointBoostCharges > 0
    ? "⚡ Double points for your next " + pointBoostCharges + " correct picks!"
    : "Catch a flying XP chest or point booster!";
}

function spawnFlyingPickup() {
  const lane = $("flyingPickups");
  if (!active || !lane || lane.children.length >= 1) return;

  const isChest = Math.random() < 0.5;
  const pickup = document.createElement("button");
  pickup.type = "button";
  pickup.className = "flying-pickup " + (isChest ? "pickup-chest" : "pickup-booster");
  pickup.setAttribute("aria-label", isChest ? "Collect 30 bonus XP" : "Collect a double-points booster");
  pickup.innerHTML = isChest
    ? '<span aria-hidden="true">🧰</span><small>+30 XP</small>'
    : '<span aria-hidden="true">⚡</span><small>2× POINTS</small>';

  // Randomize the entry edge and endpoints so collectibles travel across
  // the whole screen in unpredictable horizontal, vertical, or diagonal paths.
  const width = window.innerWidth;
  const height = window.innerHeight;
  const margin = 170;
  const edge = Math.floor(Math.random() * 4);
  let from, to;
  if (edge === 0) {
    from = [-margin, Math.random() * height];
    to = [width + margin, Math.random() * height];
  } else if (edge === 1) {
    from = [width + margin, Math.random() * height];
    to = [-margin, Math.random() * height];
  } else if (edge === 2) {
    from = [Math.random() * width, -margin];
    to = [Math.random() * width, height + margin];
  } else {
    from = [Math.random() * width, height + margin];
    to = [Math.random() * width, -margin];
  }

  const scale = 0.82 + Math.random() * 0.36;
  const duration = 2300 + Math.random() * 1300;
  const startTransform = `translate3d(${from[0]}px,${from[1]}px,0) scale(${scale})`;
  const endTransform = `translate3d(${to[0]}px,${to[1]}px,0) scale(${scale})`;

  pickup.style.position = "fixed";
  pickup.style.left = "0";
  pickup.style.top = "0";
  pickup.style.zIndex = "10000";
  pickup.style.transform = startTransform;

  pickup.addEventListener("click", () => {
    if (!active || pickup.dataset.collected === "true") return;
    pickup.dataset.collected = "true";
    pickup.remove();
    if (isChest) {
      save.xp = (Number(save.xp) || 0) + 30;
      updateDailyQuest("pickups");persist();
      stats();
      $("status").textContent = "XP chest collected! +30 XP";
    } else {
      pointBoostCharges = Math.min(6, pointBoostCharges + 3);
      updateDailyQuest("pickups");updatePowerupStatus();
      $("status").textContent = "Point boost activated! Your next 3 correct picks are worth double.";
    }
    $("status").className = "status good";
  });

  lane.appendChild(pickup);
  const flight = pickup.animate([
    { transform: startTransform },
    { transform: endTransform }
  ], { duration, easing: "linear", fill: "forwards" });
  flight.onfinish = () => pickup.remove();
}

const cleared = (w,l) => !!save.cleared[key(w,l)];

// All five worlds follow the same campaign progression: clear the previous world to enter the next.
const worldProgressUnlocked = w =>
  w >= 0 && w < worlds.length && (w===0 || cleared(w-1,worlds[w-1].levels.length-1));

const unlocked = (w,l) =>
  (w===0 && l===0 ? true :
  l>0 ? cleared(w,l-1) :
  cleared(w-1,worlds[w-1].levels.length-1));

const clearedTotal = () =>
  Object.values(save.cleared).filter(Boolean).length;

const starTotal = () =>
  Object.values(save.stars).reduce((a,b)=>a+b,0);

/* =========================================
   SAVE PROGRESS
========================================= */

function persist() {
  try {
    localStorage.setItem(campaignStorageKey(), JSON.stringify(save));
  } catch(error) {
    console.error("Could not save campaign progress locally.",error);
  }

  // Do not upload until the signed-in account's cloud progress has loaded.
  if (!currentUser || campaignProgressUserId !== currentUser.id) return;
  clearTimeout(campaignProgressSaveTimer);
  const userId = currentUser.id;
  const progressSnapshot = JSON.parse(JSON.stringify(save));
  campaignProgressSaveTimer = setTimeout(async () => {
    if (!currentUser || currentUser.id !== userId || campaignProgressUserId !== userId) return;
    const { error } = await supabaseClient
      .from("campaign_progress")
      .upsert({
        user_id: userId,
        progress: progressSnapshot,
        updated_at: new Date().toISOString()
      }, { onConflict: "user_id" });
    if (error) console.error("Could not sync campaign progress to the account:", error);
  }, 700);
}

function mergeCampaignProgress(localProgress, cloudProgress) {
  const local = localProgress && typeof localProgress === "object" ? localProgress : {};
  const cloud = cloudProgress && typeof cloudProgress === "object" ? cloudProgress : {};
  const merged = {
    cleared: {},
    stars: {},
    best: Math.max(Number(local.best) || 0, Number(cloud.best) || 0),
    xp: Math.max(Number(local.xp) || 0, Number(cloud.xp) || 0),
    xpLevels: { ...(local.xpLevels || {}), ...(cloud.xpLevels || {}) },
    dailyChallenges: { ...(local.dailyChallenges || {}), ...(cloud.dailyChallenges || {}) },
    dailyAttempts: { ...(local.dailyAttempts || {}), ...(cloud.dailyAttempts || {}) },
    dailyQuestDate: [local.dailyQuestDate || "", cloud.dailyQuestDate || ""].sort().pop(),
    dailyQuests: Object.fromEntries([...new Set([...Object.keys(local.dailyQuests || {}), ...Object.keys(cloud.dailyQuests || {})])].map(id => [id, {
      progress: Math.max(Number(local.dailyQuests?.[id]?.progress) || 0, Number(cloud.dailyQuests?.[id]?.progress) || 0),
      done: !!local.dailyQuests?.[id]?.done || !!cloud.dailyQuests?.[id]?.done
    }])),
    streakShields: Math.max(Number(local.streakShields)||0, Number(cloud.streakShields)||0),
    dailyShieldDays: { ...(local.dailyShieldDays || {}), ...(cloud.dailyShieldDays || {}) },
    streakShieldMilestones: { ...(local.streakShieldMilestones || {}), ...(cloud.streakShieldMilestones || {}) },
    rpg: {
      ...(local.rpg || {}), ...(cloud.rpg || {}),
      skills: { ...(local.rpg?.skills || {}), ...(cloud.rpg?.skills || {}) },
      unlockedItems: [...new Set([...(local.rpg?.unlockedItems || ["trail-map"]), ...(cloud.rpg?.unlockedItems || [])])],
      equipped: { ...(local.rpg?.equipped || {}), ...(cloud.rpg?.equipped || {}) },
      storyCompleted: { ...(local.rpg?.storyCompleted || {}), ...(cloud.rpg?.storyCompleted || {}) },
      dailyProgress: { ...(local.rpg?.dailyProgress || {}), ...(cloud.rpg?.dailyProgress || {}) },
      dailyClaimed: { ...(local.rpg?.dailyClaimed || {}), ...(cloud.rpg?.dailyClaimed || {}) }
    }
  };

  // Completion is permanent in the merge: true on either source wins.
  Object.keys({ ...(local.cleared || {}), ...(cloud.cleared || {}) }).forEach(levelKey => {
    merged.cleared[levelKey] = !!local.cleared?.[levelKey] || !!cloud.cleared?.[levelKey];
  });

  // A cleared level stays cleared, and the highest star result wins.
  Object.keys({ ...(local.stars || {}), ...(cloud.stars || {}) }).forEach(levelKey => {
    merged.stars[levelKey] = Math.max(
      Number(local.stars?.[levelKey]) || 0,
      Number(cloud.stars?.[levelKey]) || 0
    );
  });
  return merged;
}

async function loadCampaignProgress(user) {
  if (!user) return;
  if (campaignProgressUserId === user.id) return;
  if (campaignProgressLoadPromise) await campaignProgressLoadPromise;
  if (!currentUser || currentUser.id !== user.id) return;

  campaignProgressLoadPromise = (async () => {
    // Merge guest progress when an account is loaded so a signup from the guest CTA keeps earned stars.
    // This transfers guest progress on this browser to the account being loaded.
    let localProgress = {};
    try {
      const stored = JSON.parse(localStorage.getItem(campaignStorageKey(user)));
      if (stored && stored.cleared && stored.stars) localProgress = stored;
    } catch (storageError) {
      console.warn("Could not read this account's local campaign cache.", storageError);
    }

    let guestProgress = {};
    try {
      const guestStored = JSON.parse(localStorage.getItem(campaignStorageKey(null)));
      if (guestStored && guestStored.cleared && guestStored.stars) guestProgress = guestStored;
    } catch (guestStorageError) {
      console.warn("Could not read guest campaign progress for transfer.", guestStorageError);
    }

    const { data, error } = await supabaseClient
      .from("campaign_progress")
      .select("progress")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!currentUser || currentUser.id !== user.id) return;
    if (error) {
      console.error("Could not load cloud campaign progress. Run the campaign_progress SQL setup:", error);
      return;
    }

    // Merge rather than replace: this preserves progress already on this device
    // and progress already stored in the player's account.
    save = mergeCampaignProgress(mergeCampaignProgress(localProgress, data?.progress || {}), guestProgress);
    campaignProgressUserId = user.id;
    try { localStorage.removeItem(campaignStorageKey(null)); } catch (guestClearError) { console.warn("Guest campaign cleanup failed.", guestClearError); }
    persist();
    stats();
    render();
  })();

  try {
    await campaignProgressLoadPromise;
  } finally {
    campaignProgressLoadPromise = null;
  }
}

// The account/auth code lives outside this game IIFE, so expose the loader it calls.
window.loadCampaignProgress = loadCampaignProgress;

/* =========================================
   PLAYER STATS
========================================= */

function xpRankInfo(xp) {
  const ranks = [
    {name:"ROOKIE",min:0,next:300},
    {name:"BRONZE",min:300,next:750},
    {name:"SILVER",min:750,next:1300},
    {name:"GOLD",min:1300,next:2000},
    {name:"PLATINUM",min:2000,next:2600},
    {name:"DIAMOND",min:2600,next:null}
  ];
  return [...ranks].reverse().find(rank => xp >= rank.min) || ranks[0];
}

function updateXpDisplay() {
  const xp = Math.max(0, Number(save.xp) || 0);
  const rank = xpRankInfo(xp);
  $("xpTotal").textContent = xp.toLocaleString();
  $("xpRank").textContent = rank.name;

  if (rank.next === null) {
    $("xpFill").style.width = "100%";
    $("xpProgress").textContent = "Highest XP rank reached!";
    return;
  }

  const progress = xp - rank.min;
  const range = rank.next - rank.min;
  $("xpFill").style.width = Math.min(100, progress / range * 100) + "%";
  $("xpProgress").textContent =
    (rank.next - xp).toLocaleString() + " XP to " +
    ({300:"Bronze",750:"Silver",1300:"Gold",2000:"Platinum",2600:"Diamond"}[rank.next]);
}

function stats() {

  const st = starTotal();
  const ct = clearedTotal();
  const currentScoreEl = $("currentScore");
  if (currentScoreEl) currentScoreEl.textContent = Number.isFinite(Number(score)) ? Math.max(0, Number(score)).toLocaleString() : "0";

  updateXpDisplay();
  const totalLevels = worlds.reduce((total, world) => total + world.levels.length, 0);
  const totalStars = totalLevels * 3;
  $("stars").textContent = st + " / " + totalStars;
  $("best").textContent = save.best;
  $("clearedCount").textContent = ct + " / " + totalLevels + " cleared";

  $("fill").style.width = (ct/totalLevels*100) + "%";

  $("progressText").textContent =
    ct===totalLevels ? "Campaign complete!" : (totalLevels-ct) + " levels left";

  $("rank").textContent =
    st>=35 ? "FOCUS LEGEND" :
    st>=22 ? "MASTERMIND" :
    st>=10 ? "RISING STAR" :
    "ROOKIE";

  $("accuracy").textContent =
    attempts ? Math.round(correct/attempts*100) + "%" : "—";

  $("time").textContent = active ? timeLeft + "s" : "—";
  const levelTimer = $("levelTimer");
  if (levelTimer) {
    const safeTime = Number.isFinite(Number(timeLeft)) ? Math.max(0, Math.ceil(Number(timeLeft))) : 0;
    levelTimer.textContent = active ? "⏱ Time remaining: " + safeTime + "s" : "⏱ Time remaining: --";
    levelTimer.classList.toggle("urgent", active && timeLeft <= 5);
  }
}

/* =========================================
   STOP CURRENT GAME
========================================= */

function stop() {

  active=false;
  activeLevelStartedAt=0;
  clearInterval(timer);
  timer=null;
  timeLeft=0;
  sharedLevelDeadline=null;
  score=0;
  attempts=0;
  correct=0;
  tiles=[];
  targets=[];
  if (puzzleRevealTimer !== null) clearTimeout(puzzleRevealTimer);
  puzzleRevealTimer = null;
  currentPuzzleModel=null;
  currentPuzzleType="classic";
  selected=new Set();
  puzzleDone=false;
  roundsCompleted=0;
  levelDuration=0;
  won=false;
  dailyChallengeMode=false;
  pointBoostCharges=0;
  clearTimeout(pickupInterval);
  clearTimeout(pickupStartTimeout);
  pickupInterval=null;
  pickupStartTimeout=null;
  const pickupLane = $("powerupLane");
  if (pickupLane) pickupLane.hidden=true;
  const pickupField = $("flyingPickups");
  if (pickupField) pickupField.replaceChildren();
  updatePowerupStatus();
  window.FocusForgeArcade?.reset?.();
}

window.focusForgeResetSessionOnLogout = () => {
  stop();
  exitMissionMode();
  $("overlay").classList.remove("show");
  window.focusForgeRoomWaitingForResults = false;
  window.focusForgeRoomResultsActive = false;
  $("start").disabled = false;
  $("continue").disabled = false;
  $("continue").textContent = "Continue";
  $("close").hidden = false;
  $("status").className = "status";
  $("status").textContent = "Choose a level and start your mission.";
  render();
};

/* =========================================
   DRAW WORLDS
========================================= */

function drawWorlds() {

  const el = $("worlds");
  el.innerHTML = "";

  worlds.forEach((world,index)=>{

    const button = document.createElement("button");

    button.className =
      "world" +
      (wi===index ? " active" : "") +
      (currentUser && world.levels.every((_,level)=>cleared(index,level))
        ? " complete" : "");

    button.disabled = !!world.locked || !worldProgressUnlocked(index);

    button.innerHTML = `
      <span class="emoji">${world.icon}</span>
      <strong>${world.locked ? "🔒 " : ""}${world.name}</strong>
      <small>${world.desc}</small>
    `;

    button.onclick = ()=>{

      if(index>0 && !currentUser) {
        showAuth("Create an account or log in to access this world.");
        return;
      }

      wi=index;
      li=0;
      stop();
      exitMissionMode();
      render();
    };

    el.appendChild(button);

  });
}

/* =========================================
   DRAW LEVELS
========================================= */

function drawLevels() {

  const el = $("levels");
  el.innerHTML = "";

  worlds[wi].levels.forEach((level,index)=>{

    const button = document.createElement("button");

    button.className =
      "level" + (li===index ? " active" : "");

    button.disabled = false;

    // Do not reveal saved completion progress in the signed-out guest view.
    const earned = currentUser ? (save.stars[key(wi,index)] || 0) : 0;

    button.innerHTML = `
      ${index+1}
      <small>
        ${"★".repeat(earned)}
        ${currentUser ? "☆".repeat(3-earned) : "☆☆☆"}
      </small>
    `;

    button.onclick =()=>{
      li=index; stop(); exitMissionMode(); render();
    };

    el.appendChild(button);

  });
}



/* =========================================
   RENDER GAME
========================================= */

function render() {

  drawWorlds();
  drawLevels();
  stats();
  renderDailyChallenge();

  const world = worlds[wi];
  const level = world.levels[li];

  $("chapter").textContent =
    `WORLD ${wi+1} · LEVEL ${li+1}`;

  $("missionTitle").textContent = level[0];
  $("missionDesc").textContent = dailyChallengeMode
    ? "DAILY CHALLENGE: clear all five rounds to earn 250 bonus XP!"
    : incomingChallenge && wi === 0 && li === incomingChallenge.levelIndex
      ? level[1] + " Friend challenge: beat " + incomingChallenge.targetScore.toLocaleString() + " points!"
      : level[1];
  $("worldIcon").textContent = world.icon;

  $("tip").textContent = [
    "Check both the color and shape before tapping.",
    "Scan the board carefully; lookalikes are distractions.",
    "Use a steady scan pattern and prioritize accuracy.",
    "On the crowded cavern boards, scan in a consistent pattern.",
    "At the summit, accuracy matters more than rushing."
  ][wi];

  if(!active) {

    $("ruleText").textContent = "Ready for your mission?";
    $("symbol").textContent = "✦";
    $("symbol").style.color = "var(--gold)";

    $("grid").innerHTML = "";
    $("grid").style.gridTemplateColumns = "repeat(4,1fr)";

    $("status").textContent =
      unlocked(wi,li)
        ? "Press Start level when you are ready."
        : "Clear the previous level to unlock this one.";

    $("start").disabled = !unlocked(wi,li);

    $("start").textContent =
      incomingChallenge && wi === 0 && li === incomingChallenge.levelIndex
        ? "▶ Beat the " + incomingChallenge.targetScore.toLocaleString() + " point challenge"
        : currentUser && cleared(wi,li) ? "↻ Replay level" : "▶ Start level";
  }
}

/* =========================================
   GENERATE PUZZLE
   Puzzle creation and tile rendering live in puzzle-engine.js.
========================================= */

function puzzle() {
  if (!active) return;

  if (puzzleRevealTimer !== null) {
    clearTimeout(puzzleRevealTimer);
    puzzleRevealTimer = null;
  }

  selected = new Set();
  puzzleDone = false;

  const level = worlds[wi].levels[li];
  currentPuzzleType = typeof level[7] === "string" ? level[7] : "classic";
  // Daily Challenge uses exactly five correct targets in every round.
  // Keep the campaign's original per-level target counts unchanged.
  const puzzleTargetCount = dailyChallengeMode ? 5 : level[4];
  currentPuzzleModel = puzzleEngine.generate(currentPuzzleType, {
    colors, shapes, boardSize: level[3], targetCount: puzzleTargetCount
  }, dailyChallengeMode ? dailyRandom : Math.random);

  tiles = currentPuzzleModel.tiles || [];
  targets = puzzleEngine.getTargetIndices(currentPuzzleType, currentPuzzleModel);

  const presentation = puzzleEngine.getPresentation(currentPuzzleType, currentPuzzleModel);
  $("ruleText").textContent = presentation.instruction;
  const missionSymbol = $("symbol");
  missionSymbol.replaceChildren();
  missionSymbol.style.color = presentation.color || "var(--gold)";
  missionSymbol.style.transform = "none";
  const missionSymbols = Array.isArray(presentation.symbols) && presentation.symbols.length
    ? presentation.symbols
    : [{ glyph: presentation.symbol || "✦", color: presentation.color || "var(--gold)", rotation: presentation.rotation }];
  missionSymbols.forEach((item) => {
    const glyph = document.createElement("span");
    glyph.className = "mission-rule-shape";
    glyph.textContent = item.glyph;
    glyph.style.color = item.color || presentation.color || "var(--gold)";
    if (Number.isFinite(item.rotation)) glyph.style.transform = "rotate(" + item.rotation + "deg)";
    missionSymbol.appendChild(glyph);
  });
  if (presentation.warning) {
    const warning = document.createElement("span");
    warning.className = "mission-rule-warning";
    warning.textContent = "!";
    warning.setAttribute("aria-label", "Avoid marked decoys");
    missionSymbol.appendChild(warning);
  }

  const renderResult = puzzleEngine.render(currentPuzzleType, {
    grid: $("grid"),
    model: currentPuzzleModel,
    onSelect: choose,
    columns: level[3] <= 9 ? 3 : 4
  });
  puzzleRevealTimer = renderResult?.timer ?? null;
  const random=dailyChallengeMode?dailyRandom:Math.random;
  const distractors=tiles.map((_,index)=>index).filter(index=>!targets.includes(index));
  if(distractors.length&&random()<0.28){const goldenIndex=distractors[Math.floor(random()*distractors.length)],goldenButton=$("grid").children[goldenIndex];if(goldenButton){goldenButton.dataset.golden="true";goldenButton.classList.add("golden-tile");goldenButton.setAttribute("aria-label",goldenButton.getAttribute("aria-label")+", golden bonus shape, adds 3 seconds");targets.push(goldenIndex);}}

  const mistakeRule = Number.isFinite(level[5])
    ? " · Max mistakes: " + level[5]
    : "";
  $("status").textContent = presentation.status ||
    ("Round " + (roundsCompleted + 1) + "/5 · Find all " + level[4] + " targets!" + mistakeRule);
  $("status").className = "status";

  stats();
}

/* =========================================
   SELECT TILE
========================================= */


function choose(index,button) {

  if(!active || puzzleDone || selected.has(index)) return;

  const level = worlds[wi].levels[li];
  if (!currentPuzzleModel) return;
  const isGolden=button.dataset.golden==="true";
  const isTarget=isGolden||puzzleEngine.isTarget(currentPuzzleType,currentPuzzleModel,index);
  selected.add(index);attempts++;

  if(isTarget) {

    correct++;
    const comboMultiplier=window.FocusForgeArcade?.onCorrect?.()||1;
    if(isGolden){if(Number.isFinite(Number(sharedLevelDeadline)))sharedLevelDeadline+=3000;timeLeft=Math.min(levelDuration+3,timeLeft+3);score+=25;}
    const safeTimeLeft = Number.isFinite(Number(timeLeft)) ? Math.max(0, Number(timeLeft)) : 0;
    const safeLevelDuration = Number.isFinite(Number(levelDuration)) ? Math.max(1, Number(levelDuration)) : 1;
    const pointsForThisTarget = Math.max(10, Math.ceil(100 * (safeTimeLeft / safeLevelDuration)));
    const boostedPoints = pointBoostCharges > 0;
    score = (Number.isFinite(Number(score)) ? Number(score) : 0) +
      pointsForThisTarget * comboMultiplier * (boostedPoints ? 2 : 1);
    if (boostedPoints) {
      pointBoostCharges--;
      updatePowerupStatus();
    }
    button.className="tile correct";
    button.classList.add("particle-hit");
    window.FocusForgeArcade?.particle?.(button);
    button.textContent=isGolden?"✦":"✓";

  } else {

    window.FocusForgeArcade?.onWrong?.();
    score=Math.max(0,(Number.isFinite(Number(score)) ? Number(score) : 0)-50);
    const wrongPickPenalty = Number.isFinite(Number(level[6])) ? Math.max(0, Number(level[6])) : 2;
    if (Number.isFinite(Number(sharedLevelDeadline))) {
      sharedLevelDeadline = Math.max(Date.now(), Number(sharedLevelDeadline) - wrongPickPenalty * 1000);
      timeLeft = Math.max(0, Math.ceil((sharedLevelDeadline - Date.now()) / 1000));
    } else {
      timeLeft = Math.max(0, (Number.isFinite(Number(timeLeft)) ? Number(timeLeft) : 0) - wrongPickPenalty);
    }
    button.className="tile wrong";
    button.textContent="×";

  }

  button.disabled=true;
  const progressPercent=Math.min(100,roundsCompleted*20+(selected.size/Math.max(1,tiles.length))*20);
  window.FocusForgeArcade?.progress?.(progressPercent,wi,li);
  stats();

  // Worlds 4 and 5 add a limited-mistake rule. Older worlds have no limit.
  const mistakeLimit = level[5];
  const mistakesMade = attempts - correct;
  if (Number.isFinite(mistakeLimit) && mistakesMade > mistakeLimit) {
    finish(false);
    return;
  }

  if (typeof window.focusForgeRoomScore === "function") {
    window.focusForgeRoomScore(score, false);
  }

  const remaining =
    targets.filter(target=>!selected.has(target)).length;

  if(!remaining) {

    puzzleDone=true;

    [...$("grid").children].forEach(tile=>{
      tile.disabled=true;
    });

    roundsCompleted++;
    if(roundsCompleted < 5) {
      $("status").textContent =
        "Round " + roundsCompleted + "/5 complete! Next round...";
      $("status").className="status good";
      puzzle();
    } else {
      finish(true);
    }

  } else {

    $("status").textContent =
      isTarget
        ? remaining+" target(s) remaining."
        : "Not a match — check the mission rule.";

    $("status").className =
      isTarget ? "status" : "status bad";
  }

  if(timeLeft<=0) finish(false);
}

/* =========================================
   MISSION MODE
========================================= */

function enterMissionMode() {

  document.body.classList.add("mission-mode");
  if (!/^\/match\//.test(window.location.pathname)) focusForgeNavigate("/game");
  $("restart").textContent="↩ Exit mission";

  if(document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(()=>{});
  }
}

function exitMissionMode() {

  document.body.classList.remove("mission-mode");
  if (window.location.pathname === "/game" || /^\/match\//.test(window.location.pathname)) focusForgeNavigate("/");
  $("restart").textContent="↩ Level map";

  if(document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(()=>{});
  }
}

/* =========================================
   START LEVEL
========================================= */

function start(sharedStartAt = null) {

  if(wi>0 && !currentUser) {
    showAuth("Log in to play Worlds 2 and 3.");
    return;
  }

  if(!unlocked(wi,li) && !dailyChallengeMode) return;

  window.FocusForgeLoading?.show?.("Building your next challenge…");
  enterMissionMode();
  const launchAsDailyChallenge=dailyChallengeMode;
  stop();lastLevelXpEarned=0;dailyChallengeMode=launchAsDailyChallenge;
  dailyRandom=launchAsDailyChallenge?createDailyRandom():null;
  window.FocusForgeArcade?.reset?.();
  const campaignTimer = $("levelTimer");
  if (campaignTimer) { campaignTimer.style.display = "block"; campaignTimer.style.visibility = "visible"; }

  active=true;
  activeLevelStartedAt=Date.now();
  renderDailyChallenge();
  if (typeof gtag === "function") gtag("event", "focusforge_level_start", { world: wi + 1, level: li + 1, guest: !currentUser });

  const level=worlds[wi].levels[li];
  levelDuration=level[2];
  roundsCompleted=0;
  const requestedStartAt = sharedStartAt !== null && sharedStartAt !== undefined
    ? Number(sharedStartAt)
    : null;
  sharedLevelDeadline = Number.isFinite(requestedStartAt)
    ? requestedStartAt + level[2] * 1000
    : Date.now() + level[2] * 1000;
  if (!Number.isFinite(sharedLevelDeadline)) sharedLevelDeadline = Date.now() + level[2] * 1000;
  timeLeft = Math.max(0, Math.ceil((sharedLevelDeadline - Date.now()) / 1000));

  $("start").disabled=true;
  $("start").textContent="Mission in progress…";

  puzzle();
  window.FocusForgeLoading?.complete?.();
  const powerupLane = $("powerupLane");
  if (powerupLane) powerupLane.hidden = false;
  updatePowerupStatus();
  pickupStartTimeout = setTimeout(() => {
    spawnFlyingPickup();
    // Random gaps make the next fly-by difficult to predict.
    const scheduleNextPickup = () => {
      if (!active) return;
      spawnFlyingPickup();
      pickupInterval = setTimeout(scheduleNextPickup, 4200 + Math.random() * 4200);
    };
    pickupInterval = setTimeout(scheduleNextPickup, 4200 + Math.random() * 4200);
  }, 1800 + Math.random() * 1800);

  timer=setInterval(()=>{

    if (!Number.isFinite(Number(sharedLevelDeadline))) {
      sharedLevelDeadline = Date.now() + Math.max(1, Number(levelDuration) || 1) * 1000;
    }
    timeLeft = Math.max(0, Math.ceil((sharedLevelDeadline - Date.now()) / 1000));
    stats();

    if(timeLeft<=0) finish(false);

  },200);
}


/* Expose a consistent campaign level for synchronized room starts. */
window.focusForgeStartRoomLevel = (worldIndex, levelIndex, startAt = null) => {
  if (!currentUser) return;
  wi = Math.max(0, Math.min(2, Number(worldIndex) || 0));
  li = Math.max(0, Math.min(4, Number(levelIndex) || 0));
  const matchPath = window.location.pathname;
  stop();
  exitMissionMode();
  if (/^\/match\//.test(matchPath)) focusForgeNavigate(matchPath, true);
  render();
  start(startAt);
};

/* =========================================
   PLAY HISTORY
========================================= */

// Each finished attempt is recorded separately. Guests have no authenticated
// account row yet, so their attempts are not uploaded to private account history.
async function recordPastPlay(entry) {
  const userId = currentUser?.id;
  if (!userId) return;
  try {
    const { error } = await supabaseClient.from("play_history").insert({
      user_id: userId,
      mode: entry.mode,
      result: entry.result,
      world_number: entry.world_number,
      level_number: entry.level_number,
      level_name: entry.level_name,
      score: entry.score,
      accuracy: entry.accuracy,
      attempts: entry.attempts,
      correct_answers: entry.correct_answers,
      rounds_completed: entry.rounds_completed,
      duration_seconds: entry.duration_seconds,
      stars_awarded: entry.stars_awarded,
      xp_earned: entry.xp_earned,
      first_clear: entry.first_clear
    });
    if (error) throw error;
    window.dispatchEvent(new CustomEvent("focusforge:play-history-updated", {
      detail: { userId }
    }));
  } catch (error) {
    // A failed history write must never interrupt the game results screen.
    console.warn("Could not save this play to Past Plays:", error?.message || error);
  }
}

/* =========================================
   FINISH LEVEL
========================================= */

function finish(success) {
  if(!active)return;
  const wasDailyChallenge=dailyChallengeMode;
  const playedWorldIndex = wi;
  const playedLevelIndex = li;
  const playedLevelName = worlds[wi]?.levels?.[li]?.[0] || ("Level " + (li + 1));
  const playedDurationSeconds = activeLevelStartedAt
    ? Math.max(0, Math.round((Date.now() - activeLevelStartedAt) / 1000))
    : 0;
  let historyStars = 0;
  let historyXp = 0;
  let historyFirstClear = false;
  activeLevelStartedAt=0;
  $("privateRoomRematch").hidden=true;
  $("roomReactionControls").hidden=true;
  $("challengeFriend").hidden=true;
  active=false;
  clearInterval(timer);
  timer=null;
  clearTimeout(pickupInterval);
  clearTimeout(pickupStartTimeout);
  pickupInterval=null;
  pickupStartTimeout=null;
  const pickupLane = $("powerupLane");
  if (pickupLane) pickupLane.hidden=true;
  const pickupField = $("flyingPickups");
  if (pickupField) pickupField.replaceChildren();

  [...$("grid").children].forEach(tile=>{
    tile.disabled=true;
  });

  won=success;
  $("start").disabled=false;

  const accuracy=attempts ? correct/attempts : 0;

  score = Number.isFinite(Number(score)) ? Number(score) : 0;
  save.best = Number.isFinite(Number(save.best)) ? Number(save.best) : 0;
  save.xp = Number.isFinite(Number(save.xp)) ? Number(save.xp) : 0;
  attempts = Number.isFinite(Number(attempts)) ? Number(attempts) : 0;
  correct = Number.isFinite(Number(correct)) ? Number(correct) : 0;

  let dailyBonusXp = 0;

  const rewardedAdButton = $("watchRewardedAdBtn");
  const continueButton = $("continue");
  const closeButton = $("close");
  if (rewardedAdButton) {
    rewardedAdButton.hidden = true;
    rewardedAdButton.disabled = false;
    rewardedAdButton.textContent = "▶ Watch required ad";
  }
  let mandatoryAdDue = false;

  if(success) {

    const stars =
      timeLeft>=worlds[wi].levels[li][2]*.45 && accuracy>=.85 ? 3 :
      accuracy>=.65 ? 2 : 1;
    historyStars = stars;

    const levelKey = key(wi,li);
    const firstClear = !save.cleared[levelKey];
    historyFirstClear = firstClear;
    const completedLevelName = worlds[wi].levels[li][0];
    const worldWasAlreadyComplete = worlds[wi].levels.every((_, levelIndex) =>
      Boolean(save.cleared[key(wi,levelIndex)])
    );

    if (typeof gtag === "function") gtag("event", "focusforge_level_complete", { world: wi + 1, level: li + 1, score: score, stars: stars, guest: !currentUser });
    save.cleared[levelKey]=true;

    const worldJustCompleted = !worldWasAlreadyComplete &&
      worlds[wi].levels.every((_, levelIndex) =>
        Boolean(save.cleared[key(wi,levelIndex)])
      );

    save.stars[levelKey]=Math.max(
      save.stars[levelKey]||0,
      stars
    );

    const xpEarned = firstClear ? 100 + stars * 25 : 0;
    if (firstClear && !save.xpLevels[levelKey]) {
      save.xp = (Number(save.xp) || 0) + xpEarned;
      save.xpLevels[levelKey] = true;
    }

    save.dailyChallenges = save.dailyChallenges || {};
    if(wasDailyChallenge&&!save.dailyChallenges[todayKey()]){
      dailyBonusXp=250;
      const yesterday=new Date(todayKey()+"T00:00:00Z");yesterday.setUTCDate(yesterday.getUTCDate()-1);
      const before=new Date(yesterday);before.setUTCDate(before.getUTCDate()-1);
      const y=yesterday.toISOString().slice(0,10),b=before.toISOString().slice(0,10);
      if(!save.dailyChallenges[y]&&!save.dailyShieldDays[y]&&save.dailyChallenges[b]&&save.streakShields>0){save.dailyShieldDays[y]=true;save.streakShields--;}
      save.dailyChallenges[todayKey()]=true;save.xp=(Number(save.xp)||0)+dailyBonusXp;
      const streak=dailyChallengeStreak();if(streak>0&&streak%7===0&&!save.streakShieldMilestones[streak]){save.streakShields=(save.streakShields||0)+1;save.streakShieldMilestones[streak]=true;}
    }
    const totalXpEarned=xpEarned+dailyBonusXp;lastLevelXpEarned=totalXpEarned;
    historyXp = totalXpEarned;
    if(firstClear)updateDailyQuest("clears");if(firstClear&&accuracy>=0.999)updateDailyQuest("perfect");
    save.best=Math.max(save.best,score);

    save.completedGamesSinceAd = Math.max(0, Number(save.completedGamesSinceAd) || 0) + 1;
    mandatoryAdDue = save.completedGamesSinceAd >= 2;
    if (mandatoryAdDue) save.mandatoryAdPending = true;

    persist();
    window.dispatchEvent(new CustomEvent("focusforge:level-complete",{detail:{worldIndex:wi,levelIndex:li,stars,accuracy,firstClear,worldCompleted:worldJustCompleted,boss:li===4,wasDailyChallenge}}));

    // Save the score and level to the global leaderboard.
    const globalLevel=(wi*5)+li+1;

    if(currentUser) {
      saveLeaderboardScore(score,globalLevel);
    }

    $("challengeFriend").hidden = wi !== 0;
  $("challengeFriend").onclick = async () => {
    if (wi !== 0) {
      $("resultText").textContent += " Friend challenges are currently available for World 1 only.";
      return;
    }
    const challengeUrl = new URL(window.location.origin + window.location.pathname);
    challengeUrl.searchParams.set("challenge", "1");
    challengeUrl.searchParams.set("world", "1");
    challengeUrl.searchParams.set("level", String(li + 1));
    challengeUrl.searchParams.set("score", String(Math.max(0, Math.floor(Number(score) || 0))));
    const challengeText = "Can you beat my " + Math.max(0, Math.floor(Number(score) || 0)).toLocaleString() +
      " score on World 1, Level " + (li + 1) + " in FocusForge Quest? Play as a guest: " + challengeUrl.toString();
    if (navigator.share) {
      try {
        await navigator.share({ title: "Can you beat my FocusForge score?", text: challengeText, url: challengeUrl.toString() });
      } catch (shareError) {
        if (shareError?.name === "AbortError") return;
        console.warn("Share failed; trying clipboard.", shareError);
        try { await navigator.clipboard.writeText(challengeText); $("resultText").textContent += " Challenge link copied—send it to a friend!"; }
        catch (copyError) { window.prompt("Copy this challenge:", challengeText); }
      }
    } else if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(challengeText); $("resultText").textContent += " Challenge link copied—send it to a friend!"; }
      catch (copyError) { window.prompt("Copy this challenge:", challengeText); }
    } else {
      window.prompt("Copy this challenge:", challengeText);
    }
  };
  $("resultIcon").textContent =
      stars===3 ? "🏆" : stars===2 ? "🌟" : "⭐";

    $("resultTitle").textContent = worldJustCompleted
      ? "WORLD COMPLETED! 🎉"
      : "LEVEL COMPLETED!";

    const completionMessage = worldJustCompleted
      ? `You completed ${worlds[wi].name} and finished all ${worlds[wi].levels.length} levels in this world! `
      : `You completed ${completedLevelName}! `;

    const accountNudge = !currentUser && wi === 0 && li === 4
      ? " Create a free account to unlock World 2 and Worlds beyond!"
      : "";
    const challengeResult = incomingChallenge && wi === 0 && li === incomingChallenge.levelIndex
      ? (score > incomingChallenge.targetScore
          ? " You beat your friend's challenge by " + (score - incomingChallenge.targetScore).toLocaleString() + " points!"
          : score === incomingChallenge.targetScore
            ? " You tied the challenge score! Try again to beat it."
            : " Your friend's score is still ahead by " + (incomingChallenge.targetScore - score).toLocaleString() + " points. Try again!")
        + " Want to save your progress and keep competing? You can create an account after playing."
      : "";
    $("resultText").textContent =
      completionMessage +
      `You earned ${stars} star(s), scored ${score}, and had ${Math.round(accuracy*100)}% accuracy. ${dailyBonusXp ? "Daily challenge bonus: +250 XP! " : ""}${totalXpEarned ? "You earned " + totalXpEarned + " XP!" : "This level was already cleared, so no bonus XP this time."} Your total is ${save.xp} XP.` +
      accountNudge +
      challengeResult;

    $("continue").textContent =
      !currentUser && wi === 0 && li === 4
        ? "Unlock World 2 ➜"
        : hasNext() ? "Next level ➜" : "Campaign complete";

    if (mandatoryAdDue && rewardedAdButton) {
      rewardedAdButton.hidden = false;
      rewardedAdButton.disabled = false;
      rewardedAdButton.textContent = "▶ Watch required ad";
      if (continueButton) continueButton.disabled = true;
      if (closeButton) closeButton.hidden = true;
      $("resultText").textContent += " An ad is required every two completed levels. Watch this ad to continue.";
    }

    $("status").textContent="Level cleared! Star rating saved.";
    $("status").className="status good";

  } else {

    const mistakeLimit = worlds[wi].levels[li][5];
    const mistakesMade = attempts - correct;
    const failedByMistakes = Number.isFinite(mistakeLimit) && mistakesMade > mistakeLimit;
    $("resultIcon").textContent = failedByMistakes ? "🎯" : "⏱️";
    $("resultTitle").textContent = failedByMistakes ? "TOO MANY MISTAKES!" : "TIME UP!";

    $("resultText").textContent = failedByMistakes
      ? `You made ${mistakesMade} mistakes, but this level allows only ${mistakeLimit}. You scored ${score}. Reset your focus and try again.`
      : `You scored ${score} with ${attempts?Math.round(accuracy*100):0}% accuracy. Retry and see if you can clear the level.`;

    $("continue").textContent="Retry level";

    $("status").textContent = failedByMistakes
      ? "Mistake limit exceeded. Try again with greater accuracy."
      : "Time ran out. Try the level again.";
    $("status").className="status bad";
  }

  // Record every official Daily Challenge attempt, including failed runs.
  // The leaderboard remains score-ranked, but an unsuccessful attempt is
  // still visible instead of leaving the board falsely empty.
  if(wasDailyChallenge) {
    const resultText=$("resultText");
    if(!currentUser) {
      resultText.textContent += " Sign in to submit your attempt to the daily leaderboard.";
    } else {
      resultText.textContent += " Saving your daily leaderboard attempt…";
      saveDailyChallengeScore(score,(playedWorldIndex*5)+playedLevelIndex+1).then(({error})=>{
        resultText.textContent=resultText.textContent.replace(" Saving your daily leaderboard attempt…","");
        resultText.textContent += error
          ? " Your attempt could not be saved to the daily leaderboard: "+error.message+" (Check the daily leaderboard SQL setup and Supabase permissions.)"
          : " Your attempt was submitted to today's daily leaderboard!";
      });
    }
  }

  dailyChallengeMode = false;
  window.FocusForgeArcade?.showBonus?.();
  stats();
  renderDailyChallenge();

  const multiplayerMatch =
    typeof window.focusForgeRoomScore === "function" &&
    window.focusForgeRoomScore(score, true) === true;

  // Preserve every finished attempt, including failed attempts and repeats.
  void recordPastPlay({
    mode: wasDailyChallenge ? "daily" : multiplayerMatch ? "multiplayer" : "campaign",
    result: success ? "completed" : "failed",
    world_number: playedWorldIndex + 1,
    level_number: playedLevelIndex + 1,
    level_name: playedLevelName,
    score: Math.max(0, Math.floor(Number(score) || 0)),
    accuracy: Number((attempts ? correct / attempts * 100 : 0).toFixed(2)),
    attempts: Math.max(0, Math.floor(Number(attempts) || 0)),
    correct_answers: Math.max(0, Math.floor(Number(correct) || 0)),
    rounds_completed: Math.max(0, Math.min(5, Math.floor(Number(roundsCompleted) || 0))),
    duration_seconds: playedDurationSeconds,
    stars_awarded: historyStars,
    xp_earned: historyXp,
    first_clear: historyFirstClear
  });

  if (multiplayerMatch) {
    $("bonusRoundStart").hidden = true;
    window.focusForgeRoomWaitingForResults = true;
    window.focusForgeRoomResultsActive = false;
    $("resultIcon").textContent = "⏳";
    $("resultTitle").textContent = "MATCH FINISHED";
    $("resultText").textContent =
      `You scored ${score} points. Waiting for the other players to finish...`;
    $("continue").textContent = "Waiting for players...";
    $("continue").disabled = true;
    $("close").hidden = true;
  } else {
    $("continue").disabled = !!mandatoryAdDue;
    $("close").hidden = !!mandatoryAdDue;
  }

  if (rewardedAdButton && !rewardedAdButton.dataset.bound) {
    rewardedAdButton.dataset.bound = "true";
    rewardedAdButton.addEventListener("click", () => {
      if (typeof window.initializeAndOpenPlayer !== "function") {
        $("resultText").textContent += " The ad player has not loaded yet. Please try again.";
        return;
      }
      rewardedAdButton.disabled = true;
      rewardedAdButton.textContent = "Loading ad…";
      let adFinished = false;
      const options = {
        apiKey: "5a4db0c5-0000-4000-8000-5a4db0c50001",
        injectionElementId: "applixir-ad-container",
        adStatusCallbackFn: (status) => {
          if (status?.type === "complete" && !adFinished) {
            adFinished = true;
            save.completedGamesSinceAd = 0;
            save.mandatoryAdPending = false;
            persist();
            rewardedAdButton.textContent = "✓ Ad completed";
            rewardedAdButton.hidden = true;
            if (continueButton) continueButton.disabled = false;
            if (closeButton) closeButton.hidden = false;
            $("resultText").textContent += " Ad completed. You can continue!";
          }
        },
        adErrorCallbackFn: (error) => {
          console.error("AppLixir ad error:", error?.getError?.()?.data || error);
          rewardedAdButton.disabled = false;
          rewardedAdButton.textContent = "↻ Retry required ad";
          $("resultText").textContent += " The ad failed to load. Retry the ad to continue.";
        }
      };
      try {
        window.initializeAndOpenPlayer(options);
      } catch (error) {
        console.error("AppLixir launch error:", error);
        rewardedAdButton.disabled = false;
        rewardedAdButton.textContent = "↻ Retry required ad";
        $("resultText").textContent += " The ad could not start. Retry to continue.";
      }
    });
  }

  $("overlay").classList.add("show");
}

/* =========================================
   CHECK NEXT LEVEL
========================================= */

function hasNext() {
  return li<4 || wi<2;
}

/* =========================================
   CONTINUE GAME
========================================= */

function continueGame() {

  $("overlay").classList.remove("show");

  if(!won) {
    start();
    return;
  }

  if(li<4) {
    li++;
  } else if(wi<2) {
    wi++;
    li=0;
  } else {
    stop();
    exitMissionMode();
    render();
    return;
  }

  if(wi>0 && !currentUser) {

    wi=0;
    li=4;

    stop();
    exitMissionMode();
    render();

    showAuth("Log in to continue into the next world.");
    return;
  }

  stop();
  render();
}

/* =========================================
   GAME BUTTON EVENTS
========================================= */

$("start").onclick=start;

$("startDailyChallenge").onclick = () => {
  if (save.dailyChallenges?.[todayKey()] || save.dailyAttempts?.[todayKey()]) return;
  stop();
  wi = 0;
  li = todayDailyLevelIndex();
  dailyChallengeMode=true;save.dailyAttempts[todayKey()]=true;persist();
  render();start();
};

$("restart").onclick=()=>{

  stop();
  exitMissionMode();
  render();

};

document.addEventListener("keydown",event=>{
  if((event.key==="Enter"||event.code==="Space")&&$("overlay").classList.contains("show")&&!window.focusForgeRoomWaitingForResults){
    if(event.target?.tagName==="BUTTON"&&event.target.id!=="continue")return;
    event.preventDefault();if(!$("continue").disabled)$("continue").click();
  }
});
$("continue").onclick=()=>{
  if (window.focusForgeRoomResultsActive) {
    window.focusForgeRoomResultsActive = false;
    window.focusForgeRoomWaitingForResults = false;
    $("overlay").classList.remove("show");
    $("continue").disabled = false;
    $("close").hidden = false;
    stop();
    exitMissionMode();
    render();
    return;
  }
  continueGame();
};

$("close").onclick=()=>{

  $("overlay").classList.remove("show");
  stop();
  exitMissionMode();
  render();

};

$("overlay").onclick=event=>{

  if ((window.focusForgeRoomWaitingForResults || window.focusForgeRoomResultsActive) &&
      event.target === $("overlay")) return;

  if(event.target===$("overlay")) {

    $("overlay").classList.remove("show");
    stop();
    exitMissionMode();
    render();

  }
};

/* =========================================
   RESET PROGRESS
========================================= */

$("resetProgress").onclick=()=>{

  if(confirm("Reset all unlocked levels and stars on this browser?")) {

    save={
      cleared:{},stars:{},best:0,xp:0,xpLevels:{},dailyChallenges:{},
      dailyAttempts:{},dailyQuestDate:"",dailyQuests:{},streakShields:0,
      dailyShieldDays:{},streakShieldMilestones:{}
    };

    persist();

    wi=0;
    li=0;

    stop();
    exitMissionMode();
    render();
  }
};

/* =========================================
   INITIALIZE GAME
========================================= */

render();

// A valid World 1 challenge link opens directly into its exact level for guests.
if (incomingChallenge) {
  setTimeout(() => {
    if (!active && wi === 0 && li === incomingChallenge.levelIndex) start();
  }, 0);
}

// New and returning visitors land on the level map unless they opened a valid challenge link.

  window.FocusForgeGame=Object.freeze({
    getXP:()=>Number(save.xp)||0,
    grantXP:amount=>{const n=Math.max(0,Math.floor(Number(amount)||0));if(!n)return 0;save.xp=(Number(save.xp)||0)+n;persist();stats();return n;},
    getRpgData:()=>JSON.parse(JSON.stringify(save.rpg||{})),
    updateRpgData:updater=>{const next=typeof updater==="function"?updater(JSON.parse(JSON.stringify(save.rpg||{}))):updater;if(!next||typeof next!=="object")return;save.rpg=next;persist();stats();},
    getCampaignState:()=>({cleared:{...save.cleared},stars:{...save.stars},xp:Number(save.xp)||0}),
    startBossLevel:worldIndex=>{const w=Math.max(0,Math.min(worlds.length-1,Number(worldIndex)||0));if(!unlocked(w,4))return false;wi=w;li=4;stop();exitMissionMode();render();start();return true;},
    getLastLevelXp:()=>Number(lastLevelXpEarned)||0,
    addXP:amount=>{const n=Math.max(0,Math.floor(Number(amount)||0));if(!n||!lastLevelXpEarned)return;save.xp+=n;lastLevelXpEarned=0;persist();stats();},
    isActive:()=>active,
    getDailyQuests:()=>{ensureDailyQuests();return dailyQuestDefinitions.map(def=>({...def,...save.dailyQuests[def.id]}));},
    getRoundProgress:()=>roundsCompleted,
    endActiveSession:()=>{
      if(!active)return false;
      stop();
      exitMissionMode();
      persist();
      $("overlay").classList.remove("show");
      render();
      $("status").textContent="Your mission ended because you left this tab. Your completed progress is saved.";
      return true;
    }
  });
})(); // End game


/* =========================================
   MULTIPLAYER ROOMS
   Uses Supabase Realtime Presence + Broadcast.
========================================= */
(() => {
  const room = {
    channel: null,
    code: null,
    hostId: null,
    isHost: false,
    players: {},
    scores: {},
    countdown: null,
    roundTimer: null,
    lobbyTimer: null,
    lobbyElapsedTimer: null,
    joinedAt: null,
    roomId: null,
    isPublic: false,
    lobbyDeadline: null,
    roomStatus: "waiting",
    finishedPlayers: {},
    matchStarted: false,
    resultsShown: false
  };

  const roomText = (message) => { $("roomMessage").textContent = message; };

  function maybeShowMultiplayerResults() {
    if (!room.channel || !room.matchStarted || room.resultsShown) return;
    if (currentUser && !room.players[currentUser.id]) {
      room.players[currentUser.id] = { username: currentUsername || "Player", score: room.scores[currentUser.id] || 0 };
    }
    const playerIds = Object.keys(room.players);
    if (!playerIds.length || !playerIds.every(id => room.finishedPlayers[id])) return;

    const standings = playerIds.map(id => ({
      id,
      username: room.players[id]?.username || "Player",
      score: Number(room.scores[id] ?? room.players[id]?.score) || 0
    })).sort((a,b) => b.score-a.score || a.username.localeCompare(b.username));
    const me = standings.find(player => player.id === currentUser?.id);
    if (!me) return;

    const place = 1 + standings.filter(player => player.score > me.score).length;
    const tied = standings.filter(player => player.score === me.score).length > 1;
    const winner = standings[0];
    const ordinal = place === 1 ? "1ST" : place === 2 ? "2ND" : place === 3 ? "3RD" : place + "TH";

    room.resultsShown = true;
    room.matchStarted = false;
    $("challengeFriend").hidden = true;
    $("privateRoomRematch").hidden = room.isPublic;
    $("privateRoomRematch").textContent = room.isHost ? "↻ Rematch" : "↻ Request rematch";
    $("privateRoomRematch").onclick = async () => {
      if (!room.channel || room.isPublic) return;
      if (room.isHost) await startRoomRound();
      else { await sendRoomEvent("rematch_request", { userId: currentUser.id, username: currentUsername || "Player" }); $("roomRoundClock").textContent = "Rematch requested — waiting for the host."; }
    };
    $("roomReactionControls").hidden = room.isPublic;
    window.focusForgeRoomWaitingForResults = false;
    window.focusForgeRoomResultsActive = true;
    $("resultIcon").textContent = place === 1 ? "🏆" : place === 2 ? "🥈" : place === 3 ? "🥉" : "🎖️";
    $("resultTitle").textContent = place === 1 ? (tied ? "YOU TIED FOR 1ST!" : "YOU WON!") : "YOU FINISHED " + ordinal + " PLACE!";
    $("resultText").textContent = place === 1
      ? `You finished with ${me.score} points. ${standings.length} player(s) competed. Congratulations!`
      : `You placed ${place} of ${standings.length} with ${me.score} points. ${winner.username} finished first with ${winner.score} points.`;
    $("continue").textContent = "Return to room";
    $("continue").disabled = false;
    $("close").hidden = true;
    $("roomRoundClock").textContent = "Match finished · final scores are ready.";
    $("overlay").classList.add("show");
  }

  function roomRoster() {
    const roster = $("roomRoster");
    roster.innerHTML = "";
    const entries = Object.values(room.players);
    if (!entries.length) {
      roster.textContent = "Waiting for players to join...";
      return;
    }
    entries.sort((a,b) => (b.score || 0) - (a.score || 0));
    entries.forEach((player,index) => {
      const row = document.createElement("div");
      row.className = "room-player";
      const name = document.createElement("span");
      name.textContent = (index === 0 && (player.score || 0) > 0 ? "🏅 " : "") +
        (player.avatar || "🧠") + " " + (player.displayName || player.username);
      const round = Math.max(0,Math.min(5,Number(player.round)||0));
      const detail = document.createElement("span");
      detail.textContent = "R" + round + "/5";
      detail.style.cssText = "color:var(--cyan);font-size:.72rem;white-space:nowrap";
      const progress = document.createElement("div");
      progress.className = "room-round-track";
      progress.setAttribute("role","progressbar");
      progress.setAttribute("aria-label",player.username+" round progress");
      progress.setAttribute("aria-valuemin","0");progress.setAttribute("aria-valuemax","5");progress.setAttribute("aria-valuenow",String(round));
      const fill = document.createElement("span");
      fill.style.width = (round/5*100)+"%";
      progress.appendChild(fill);
      const points = document.createElement("b");
      points.textContent = (player.score || 0) + " pts";
      row.append(name, detail, progress, points);
      roster.appendChild(row);
    });
  }

  function updateLobbyReadout() {
    const count = Object.keys(room.players || {}).length;
    const countNode = $("lobbyPlayerCount");
    const elapsedNode = $("lobbyElapsed");
    if (countNode) countNode.textContent = count + (count === 1 ? " player joined" : " players joined");
    if (elapsedNode) {
      const seconds = Math.max(0, Math.floor((Date.now() - (room.joinedAt || Date.now())) / 1000));
      const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
      const ss = String(seconds % 60).padStart(2, "0");
      elapsedNode.textContent = mm + ":" + ss;
    }
  }

  function startLobbyElapsedClock() {
    clearInterval(room.lobbyElapsedTimer);
    updateLobbyReadout();
    room.lobbyElapsedTimer = setInterval(updateLobbyReadout, 1000);
  }

  function updateRoomUI() {
    const inRoom = !!room.channel;
    $("roomEntryControls").hidden = inRoom;
    $("roomActive").hidden = !inRoom;
    $("activeRoomCode").textContent = room.code || "------";
    $("roomHostLabel").textContent = room.isPublic
      ? "Public matchmaking · up to 5 players."
      : room.isHost
        ? "You are the room host."
        : "The room host controls when the round starts.";
    $("startRoomRoundBtn").hidden = room.isPublic || !room.isHost;
    roomRoster();
    updateLobbyReadout();
  }

  async function sendRoomEvent(event, payload) {
    if (!room.channel) return;
    await room.channel.send({
      type: "broadcast",
      event: "room_event",
      payload: { event, ...payload }
    });
  }

  function startRoomClock(startAt, durationSeconds = 35) {
    clearInterval(room.roundTimer);
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((startAt + durationSeconds * 1000 - Date.now()) / 1000));
      $("roomRoundClock").textContent = remaining > 0
        ? "Timed round in progress · " + remaining + "s remaining"
        : "Round timer finished. Check the scores above.";
      if (remaining <= 0) clearInterval(room.roundTimer);
    };
    tick();
    room.roundTimer = setInterval(tick, 250);
  }

  async function handleRoomEvent(payload) {
    if (!payload || !payload.event) return;
    if (payload.event === "round_start") {
      room.finishedPlayers = {};
      room.resultsShown = false;
      room.matchStarted = true;
      focusForgeNavigate("/match/" + room.code);
      window.focusForgeRoomWaitingForResults = false;
      window.focusForgeRoomResultsActive = false;
      if (room.isPublic) { room.roomStatus = "started"; clearInterval(room.lobbyTimer); }
      const delay = Math.max(0, Number(payload.startAt) - Date.now());
      $("roomRoundClock").textContent = "Round starts in 3 seconds...";
      startRoomClock(Number(payload.startAt), Number(payload.durationSeconds) || 35);
      clearTimeout(room.countdown);
      room.countdown = setTimeout(() => {
        if (room.channel) window.focusForgeStartRoomLevel(Number(payload.worldIndex) || 0, Number(payload.levelIndex) || 0, Number(payload.startAt));
      }, delay);
    } else if (payload.event === "score_update") {
      room.scores[payload.userId] = Number(payload.score) || 0;
      if (!room.players[payload.userId]) {
        room.players[payload.userId] = { username: "Player", score: room.scores[payload.userId] };
      } else {
        room.players[payload.userId].score = room.scores[payload.userId];
      }
      room.players[payload.userId].round = Number(payload.round) || 0;
      if (payload.final) {
        room.finishedPlayers[payload.userId] = true;
        $("roomRoundClock").textContent = "A player has finished their round.";
      }
      roomRoster();
      maybeShowMultiplayerResults();
    } else if (payload.event === "reaction") {
      $("roomReactionStatus").textContent = (payload.username || "Player") + ": " + payload.reaction;
    } else if (payload.event === "rematch_request") {
      if (room.isHost && !room.isPublic) {
        $("roomRoundClock").textContent = (payload.username || "A player") + " requested a rematch. Starting…";
        startRoomRound();
      }
    } else if (payload.event === "round_end") {
      $("roomRoundClock").textContent = "The host ended the round.";
    }
  }

  async function connectToRoom(code, hostId, isHost, options = {}) {
    if (room.channel) await leaveRoom(false);
    room.code = code;
    // Navigate as soon as the room connection begins, rather than waiting for
    // Supabase presence subscription confirmation to complete.
    if (/^\/match\//.test(window.location.pathname)) focusForgeNavigate("/match/" + code, true);
    else focusForgeNavigate("/room/" + code);
    room.joinedAt = options.joinedAt ? new Date(options.joinedAt).getTime() : Date.now();
    room.hostId = hostId;
    room.isHost = isHost;
    room.roomId = options.roomId || null;
    room.isPublic = !!options.isPublic;
    room.lobbyDeadline = options.countdownStartedAt ? new Date(options.countdownStartedAt).getTime() + 30000 : null;
    room.roomStatus = options.status || "waiting";
    room.players = {};
    room.scores = {};
    room.finishedPlayers = {};
    room.matchStarted = false;
    room.resultsShown = false;
    const channel = supabaseClient.channel("focusforge-room-" + code, {
      config: {
        broadcast: { self: true },
        presence: { key: currentUser.id }
      }
    });
    room.channel = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        const next = {};
        Object.values(state).flat().forEach(p => {
          if (p.user_id) {
            next[p.user_id] = {
              username: p.username || "Player",
              displayName: p.display_name || p.username || "Player",
              avatar: p.avatar || "🧠",
              badge: p.badge || "",
              score: room.scores[p.user_id] || 0,
              round: Number(p.round) || 0
            };
          }
        });
        room.players = next;
        roomRoster();
        updateLobbyReadout();
        maybeShowMultiplayerResults();
        if (room.isPublic) refreshPublicLobby();
      })
      .on("broadcast", { event: "room_event" }, ({ payload }) => {
        handleRoomEvent(payload);
      });

    channel.subscribe(async status => {
      if (status === "SUBSCRIBED") {
        await window.FocusForgeProfiles?.load?.();
        await channel.track({
          user_id: currentUser.id,
          username: currentUsername || "Player",
          display_name: window.FocusForgeProfiles?.getProfile?.().display_name || currentUsername || "Player",
          avatar: window.FocusForgeProfiles?.getProfile?.().avatar || "🧠",
          badge: window.FocusForgeProfiles?.getProfile?.().badge || "ROOKIE",
          round: 0,
          joined_at: new Date().toISOString()
        });
        updateRoomUI();
        if (/^\/match\//.test(window.location.pathname)) focusForgeNavigate("/match/" + room.code, true);
        else focusForgeNavigate("/room/" + room.code);
        startLobbyElapsedClock();
        roomText(room.isPublic ? "You are in a public match. Waiting for players..." : "Connected! Share the room code with your friends.");
        if (room.isPublic) refreshPublicLobby();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        roomText("Could not connect to the room. Check your connection and try again.");
      }
    });
    updateRoomUI();
  }

  async function leaveRoom(showMessage = true) {
    clearTimeout(room.countdown);
    clearInterval(room.roundTimer);
    clearInterval(room.lobbyTimer);
    clearInterval(room.lobbyElapsedTimer);
    const oldRoomId = room.roomId;
    const wasPublic = room.isPublic;
    if (room.channel) {
      const old = room.channel;
      room.channel = null;
      await supabaseClient.removeChannel(old);
    }
    if (wasPublic && oldRoomId && currentUser) {
      const { error } = await supabaseClient.rpc("leave_public_room", { p_room_id: oldRoomId });
      if (error) console.warn("Public room leave cleanup:", error.message);
    }
    room.code = null;
    room.joinedAt = null;
    room.hostId = null;
    room.isHost = false;
    room.roomId = null;
    room.isPublic = false;
    room.lobbyDeadline = null;
    room.roomStatus = "waiting";
    room.players = {};
    room.scores = {};
    room.finishedPlayers = {};
    room.matchStarted = false;
    room.resultsShown = false;
    window.focusForgeRoomWaitingForResults = false;
    window.focusForgeRoomResultsActive = false;
    updateRoomUI();
    $("roomRoundClock").textContent = "Waiting for the host to start a round.";
    if (showMessage) {
      focusForgeNavigate("/");
      roomText("You left the room.");
    }
  }

  window.focusForgeEndRoomSession = async () => {
    if (!room.channel) return false;
    await leaveRoom(false);
    focusForgeNavigate("/");
    roomText("Your room session ended because you left this tab.");
    return true;
  };

  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, byte => chars[byte % chars.length]).join("");
  }


  async function refreshPublicLobby() {
    if (!room.isPublic || !room.roomId || !room.channel) return;
    const { data, error } = await supabaseClient
      .from("multiplayer_rooms")
      .select("player_count,status,countdown_started_at,started_at")
      .eq("id", room.roomId)
      .maybeSingle();
    if (error || !data) return;
    room.roomStatus = data.status;
    const count = Number(data.player_count) || 0;
    const startAt = data.countdown_started_at ? new Date(data.countdown_started_at).getTime() : null;
    room.lobbyDeadline = startAt ? startAt + 30000 : null;
    clearInterval(room.lobbyTimer);
    if (data.status === "started") {
      $("roomRoundClock").textContent = "Match started · room closed to new players.";
      return;
    }
    if (count < 2 || !room.lobbyDeadline) {
      $("roomRoundClock").textContent = "Public lobby · " + count + "/5 players · waiting for at least 2 players.";
      return;
    }
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((room.lobbyDeadline - Date.now()) / 1000));
      $("roomRoundClock").textContent = "Public lobby · " + count + "/5 players · game starts in " + seconds + "s";
      if (seconds <= 0) {
        clearInterval(room.lobbyTimer);
        beginPublicMatch();
      }
    };
    tick();
    room.lobbyTimer = setInterval(tick, 250);
  }

  async function beginPublicMatch() {
    if (!room.isPublic || !room.roomId || !room.channel || room.publicStartInProgress) return;
    room.publicStartInProgress = true;
    try {
      let result;
      // The browser countdown and Supabase's clock can differ slightly.
      // Retry briefly if the database has not quite reached the 30-second mark.
      for (let attempt = 0; attempt < 6; attempt++) {
        result = await supabaseClient.rpc("start_public_room", { p_room_id: room.roomId });
        if (!result.error) break;
        const message = result.error.message || "";
        if (!message.includes("30-second lobby countdown has not finished") || attempt === 5) {
          throw result.error;
        }
        $("roomRoundClock").textContent = "Lobby countdown finished · starting match...";
        await new Promise(resolve => setTimeout(resolve, 1000));
        if (!room.isPublic || !room.roomId || !room.channel) return;
      }
      const { data } = result;
      if (data?.started_by_me) {
        const startAt = Date.now() + 3000;
        await sendRoomEvent("round_start", {
          startAt, worldIndex: 0, levelIndex: 0, durationSeconds: 35
        });
        handleRoomEvent({ event: "round_start", startAt, worldIndex: 0, levelIndex: 0, durationSeconds: 35 });
      } else if (data?.status === "started") {
        $("roomRoundClock").textContent = "Match started · waiting for the round signal...";
      }
    } catch (error) {
      console.error("Public match start error:", error);
      roomText(error.message || "Could not start the public match. Please leave and rejoin.");
    } finally {
      room.publicStartInProgress = false;
    }
  }

 
  async function restoreRoomFromUrl() {
    const match = window.location.pathname.match(/^\/(room|match)\/([A-HJ-NP-Z2-9]{6})\/?$/);
    if (!match || !currentUser || room.channel) return;
    const code = match[2];
    try {
      const { data, error } = await supabaseClient.from("multiplayer_rooms")
        .select("id,room_code,host_user_id,is_public,status,countdown_started_at,created_at,expires_at")
        .eq("room_code", code).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("This room no longer exists or has expired.");
      let options = { roomId: data.id, isPublic: !!data.is_public, status: data.status,
        countdownStartedAt: data.countdown_started_at, joinedAt: data.created_at };
      if (data.is_public && data.status !== "started") {
        const { data: membership, error: membershipError } = await supabaseClient.rpc("join_public_room");
        if (membershipError) throw membershipError;
        if (membership?.room_code !== code) throw new Error("Your public room is no longer available.");
        options = { ...options, roomId: membership.room_id, status: membership.status,
          countdownStartedAt: membership.countdown_started_at };
      }
      await connectToRoom(code, data.host_user_id, data.host_user_id === currentUser.id, options);
      if (match[1] === "match" || data.status === "started") {
        focusForgeNavigate("/match/" + code, true);
        setTimeout(() => window.focusForgeStartRoomLevel?.(0, 0, Date.now() + 3000), 700);
      }
    } catch (error) {
      console.warn("Room URL restore failed:", error);
      roomText(error.message || "Could not reopen this room. Return home and join again.");
      focusForgeNavigate("/", true);
    }
  }

  async function joinPublicRoom() {
    if (!currentUser) {
      showAuth("Please sign in before joining public matchmaking.");
      return;
    }
    $("joinPublicRoomBtn").disabled = true;
    roomText("Finding the public room with the fewest players...");
    try {
      if (room.channel) await leaveRoom(false);
      const { data, error } = await supabaseClient.rpc("join_public_room");
      if (error) throw error;
      if (!data?.room_code) throw new Error("No public room could be found. Please try again.");
      await connectToRoom(
        data.room_code,
        data.host_user_id,
        data.host_user_id === currentUser.id,
        {
          roomId: data.room_id,
          isPublic: true,
          countdownStartedAt: data.countdown_started_at,
          status: data.status
        }
      );
      $("roomRoundClock").textContent = "Public lobby · " + data.player_count + "/5 players.";
      refreshPublicLobby();
    } catch (error) {
      console.error("Public matchmaking error:", error);
      roomText(error.message || "Could not join public matchmaking.");
    } finally {
      $("joinPublicRoomBtn").disabled = false;
    }
  }

  async function createRoom() {
    if (!currentUser) {
      showAuth("Please sign in before creating a multiplayer room.");
      return;
    }
    $("createRoomBtn").disabled = true;
    roomText("Creating your room...");
    try {
      let code = generateRoomCode();
      let created = false;
      for (let attempt = 0; attempt < 3 && !created; attempt++) {
        const { error } = await supabaseClient.from("multiplayer_rooms").insert({
          room_code: code,
          host_id: currentUser.id,
          host_user_id: currentUser.id
        });
        if (!error) created = true;
        else if (error.code !== "23505") throw error;
        else code = generateRoomCode();
      }
      if (!created) throw new Error("Could not generate a unique room code. Try again.");
      await connectToRoom(code, currentUser.id, true);
    } catch (error) {
      console.error("Create room error:", error);
      roomText(error.message || "Could not create the room. Run the multiplayer SQL setup first.");
    } finally {
      $("createRoomBtn").disabled = false;
    }
  }

  async function joinRoom() {
    if (!currentUser) {
      showAuth("Please sign in before joining a multiplayer room.");
      return;
    }
    const code = $("roomCodeInput").value.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      roomText("Enter a valid six-character room code.");
      return;
    }
    $("joinRoomBtn").disabled = true;
    roomText("Looking for room...");
    try {
      const { data, error } = await supabaseClient
        .from("multiplayer_rooms")
        .select("room_code,host_user_id")
        .eq("room_code", code)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Room not found or expired. Check the code with the host.");
      await connectToRoom(code, data.host_user_id, data.host_user_id === currentUser.id);
    } catch (error) {
      console.error("Join room error:", error);
      roomText(error.message || "Could not join the room.");
    } finally {
      $("joinRoomBtn").disabled = false;
    }
  }

  async function startRoomRound() {
    if (!room.channel || !room.isHost) return;
    const startAt = Date.now() + 3000;
    room.scores = {};
    Object.values(room.players).forEach(player => { player.score = 0; player.round = 0; });
    $("roomReactionControls").hidden = true;
    $("roomReactionStatus").textContent = "";
    $("privateRoomRematch").hidden = true;
    roomRoster();
    await sendRoomEvent("round_start", { startAt, worldIndex: 0, levelIndex: 0, durationSeconds: 35 });
  }

  window.focusForgeRoomScore = (score, final) => {
    if (!room.channel || !currentUser) return false;
    const value = Number(score) || 0;
    room.scores[currentUser.id] = value;
    if (!room.players[currentUser.id]) {
      room.players[currentUser.id] = {
        username:currentUsername||"Player",
        displayName:window.FocusForgeProfiles?.getProfile?.().display_name||currentUsername||"Player",
        avatar:window.FocusForgeProfiles?.getProfile?.().avatar||"🧠",score:value
      };
    } else {
      room.players[currentUser.id].score = value;
      room.players[currentUser.id].displayName = window.FocusForgeProfiles?.getProfile?.().display_name || currentUsername || "Player";
      room.players[currentUser.id].avatar = window.FocusForgeProfiles?.getProfile?.().avatar || "🧠";
    }
    if (final) room.finishedPlayers[currentUser.id] = true;
    if (room.players[currentUser.id]) room.players[currentUser.id].round = Number(window.FocusForgeGame?.getRoundProgress?.()) || 0;
    roomRoster();
    sendRoomEvent("score_update", {
      userId: currentUser.id,
      score: value,
      round: Number(window.FocusForgeGame?.getRoundProgress?.()) || 0,
      final: !!final
    }).then(() => maybeShowMultiplayerResults());
    return true;
  };

  $("roomReactionControls").querySelectorAll("[data-reaction]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!room.channel || room.isPublic || !room.resultsShown) return;
      const reaction = button.dataset.reaction;
      $("roomReactionStatus").textContent = "You: " + reaction;
      await sendRoomEvent("reaction", { userId: currentUser.id, username: currentUsername || "Player", reaction });
    });
  });
  $("joinPublicRoomBtn").addEventListener("click", joinPublicRoom);
  $("createRoomBtn").addEventListener("click", createRoom);
  $("joinRoomBtn").addEventListener("click", joinRoom);
  $("startRoomRoundBtn").addEventListener("click", startRoomRound);
  $("leaveRoomBtn").addEventListener("click", () => leaveRoom());
  $("roomCodeInput").addEventListener("input", event => {
    event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0,6);
  });

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    if (!session?.user && room.channel) leaveRoom();
    if (!session?.user) roomText("Sign in to create or join a room.");
    else setTimeout(restoreRoomFromUrl, 0);
  });
})();

checkSession().then(() => {
  if (new URLSearchParams(window.location.search).get("studentstuff") === "1") {
    if (currentUser) window.location.replace("/studentstuff/");
    else showAuth("Sign in or create a free account to open Student Stuff.");
  }
}).catch(error => console.warn("FocusForger startup check:", error)).finally(() => {
  window.dispatchEvent(new Event("focusforge:boot-ready"));
});
