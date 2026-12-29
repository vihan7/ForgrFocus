import { corsHeaders } from "npm:@supabase/supabase-js@^2/cors";

const allowedOrigins = new Set([
  "https://focusforger.com",
  "https://login.focusforger.com"
]);

function corsHeadersFor(origin: string) {
  return {
    ...corsHeaders,
    // Keep CORS restricted to FocusForger instead of using the SDK's wildcard.
    "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://focusforger.com",
    "Vary": "Origin",
    "Content-Type": "application/json"
  };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const corsHeaders = corsHeadersFor(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ success: false, message: "Method not allowed." }), {
      status: 405,
      headers: corsHeaders
    });
  }

  try {
    const secret = Deno.env.get("TURNSTILE_SECRET");
    if (!secret) {
      console.error("TURNSTILE_SECRET is not configured.");
      return new Response(JSON.stringify({ success: false, message: "Security verification is temporarily unavailable." }), {
        status: 500,
        headers: corsHeaders
      });
    }

    if (!allowedOrigins.has(origin)) {
      return new Response(JSON.stringify({ success: false, message: "Untrusted website origin." }), {
        status: 403,
        headers: corsHeaders
      });
    }

    const body = await req.json().catch(() => ({}));
    const token = typeof body.token === "string" ? body.token : "";
    if (!token || token.length > 2048) {
      return new Response(JSON.stringify({ success: false, message: "Please complete the security check again." }), {
        status: 400,
        headers: corsHeaders
      });
    }

    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", token);
    const remoteIp = req.headers.get("cf-connecting-ip");
    if (remoteIp) form.set("remoteip", remoteIp);

    const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form
    });

    if (!verifyResponse.ok) {
      throw new Error("Cloudflare Siteverify request failed.");
    }

    const result = await verifyResponse.json();
    // Bind this token to the login flow as well as the approved hostnames.
    // A valid token created for a different action must not authorize login.
    const valid = result.success === true &&
      result.action === "login" &&
      ["focusforger.com", "login.focusforger.com"].includes(result.hostname);

    if (!valid) {
      console.warn("Turnstile rejected a token.", result["error-codes"] || []);
      return new Response(JSON.stringify({ success: false, message: "Security check failed. Please try again." }), {
        status: 403,
        headers: corsHeaders
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: corsHeaders
    });
  } catch (error) {
    console.error("Turnstile verification error:", error);
    return new Response(JSON.stringify({ success: false, message: "Security verification could not be completed. Please try again." }), {
      status: 500,
      headers: corsHeaders
    });
  }
});
