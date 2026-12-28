(() => {
  "use strict";

  const host = window.location.hostname.toLowerCase();
  const isLoginHost = host === "login.focusforger.com";
  const isDashboardHost = host === "dash.focusforger.com";

  function loginUrl(returnTo) {
    const url = new URL("https://login.focusforger.com/");
    url.searchParams.set("returnTo", returnTo || window.location.href);
    return url.href;
  }

  function goToLogin() {
    window.location.replace(loginUrl(window.location.href));
  }

  if (!isLoginHost && !isDashboardHost) {
    // The existing View Profile button and sidebar entry now open the
    // dedicated dashboard subdomain instead of the old in-page modal.
    document.getElementById("editProfileBtn")?.addEventListener("click", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.location.assign("https://dash.focusforger.com/");
    }, true);
    return;
  }

  if (isLoginHost) {
    // Existing sessions are redirected by game.js after profile and
    // Google-username checks. New visitors see the dedicated auth screen.
    window.setTimeout(() => {
      const button = document.getElementById("showAuth");
      if (button && !window.FocusForgeAccount?.user) button.click();
    }, 0);
    return;
  }

  // The dashboard is private: never display account data to a guest.
  let opened = false;
  function openDashboard() {
    if (!window.FocusForgeAccount?.user) {
      goToLogin();
      return;
    }
    if (opened) return;
    if (!window.FocusForgeProfiles?.open) {
      window.setTimeout(openDashboard, 80);
      return;
    }
    opened = true;
    window.FocusForgeProfiles.open();
  }

  window.addEventListener("focusforge:account-ready", openDashboard);
  window.addEventListener("focusforge:account-changed", () => {
    if (!window.FocusForgeAccount?.user) goToLogin();
    else openDashboard();
  });

  if (window.FocusForgeAccount?.user) {
    openDashboard();
  } else if (window.FocusForgeSupabase?.auth) {
    window.FocusForgeSupabase.auth.getSession().then(({ data, error }) => {
      if (error || !data?.session?.user) goToLogin();
      else if (window.FocusForgeAccount?.user) openDashboard();
      // If the session exists but the account profile is still loading,
      // focusforge:account-ready will open the dashboard when it is ready.
    }).catch(goToLogin);
  } else {
    goToLogin();
  }

  // Closing the dashboard returns players to the main game instead of a blank shell.
  function returnToGame() {
    window.location.assign("https://focusforger.com/");
  }
  ["closeProfileBtn", "closeProfileBtn2"].forEach(id => {
    document.getElementById(id)?.addEventListener("click", () => {
      window.setTimeout(returnToGame, 0);
    });
  });
  document.getElementById("profileOverlay")?.addEventListener("click", event => {
    if (event.target === event.currentTarget) window.setTimeout(returnToGame, 0);
  });
})();
