(() => {
  "use strict";
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
        .catch(error => console.warn("FocusForger offline support could not start:", error));
    });
  }

  const installButton = document.getElementById("installAppBtn");
  if (!installButton) return;

  let installPrompt = null;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  if (isStandalone) return;

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });

  if (isIOS) installButton.hidden = false;

  installButton.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      installButton.hidden = true;
      return;
    }
    if (isIOS) {
      alert('To install FocusForger on iPhone or iPad: tap the Share button in Safari, then choose “Add to Home Screen”.');
      return;
    }
    alert('To install FocusForger, open your browser menu and choose “Install app” or “Add to Home screen”.');
  });
})();
