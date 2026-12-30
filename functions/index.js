export async function onRequest(context) {
  const url = new URL(context.request.url);
  const host = url.hostname.toLowerCase();

  // Route the same Pages deployment by hostname:
  // - Main domain serves the marketing homepage.
  // - Game subdomain serves the original game.
  // - Login/dashboard keep using the original app shell.
  if (url.pathname === "/" || url.pathname === "") {
    if (host === "game.focusforger.com") {
      url.pathname = "/index.html";
    } else if (host === "focusforger.com" || host === "www.focusforger.com") {
      url.pathname = "/landing/index.html";
    } else if (host === "status.focusforger.com") {
      url.pathname = "/status/";
    } else {
      url.pathname = "/index.html";
    }

    return context.next(new Request(url, context.request));
  }

  return context.next();
}
