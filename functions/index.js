export async function onRequest(context) {
  const url = new URL(context.request.url);
  const host = url.hostname.toLowerCase();

  // Only the marketing domain needs a hostname-specific root rewrite.
  // Use the directory URL so Pages serves landing/index.html without
  // triggering the /landing/index.html -> /landing/ canonical redirect.
  if ((url.pathname === "/" || url.pathname === "") &&
      (host === "focusforger.com" || host === "www.focusforger.com")) {
    url.pathname = "/landing/";
    return context.next(new Request(url, context.request));
  }

  // Let Pages serve the root index.html naturally for the game,
  // login, dashboard, and status hosts. Rewriting to /index.html
  // causes Pages to canonicalize back to / and can create a loop.
  return context.next();
}
