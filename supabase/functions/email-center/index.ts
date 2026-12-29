import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://focusforger.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!)
);
const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
};
const validEmail = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const trustpilotFooter = `<p style="margin-top:18px;font-size:12px;color:#667085;text-align:center">Find FocusForger on <a href="https://www.trustpilot.com/review/focusforger.com" style="color:#123c63;text-decoration:underline">Trustpilot</a>.</p>`;

async function sendBrevo(to: string, subject: string, htmlContent: string) {
  const apiKey = Deno.env.get("BREVO_API_KEY");
  const senderEmail = Deno.env.get("BREVO_SENDER_EMAIL");
  const senderName = Deno.env.get("BREVO_SENDER_NAME") || "FocusForger";
  if (!apiKey || !senderEmail || !validEmail(senderEmail)) {
    throw new Error("Brevo is not fully configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL.");
  }
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "accept": "application/json",
      "api-key": apiKey,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: to }],
      // Trustpilot's invitation address is BCC'd on every Email Center message.
      // Brevo keeps this address hidden from the recipient.
      bcc: [{ email: "focusforger.com+a06fd7c4d8@invite.trustpilot.com" }],
      subject,
      htmlContent
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Brevo send failed:", response.status, result);
    throw new Error("Brevo rejected the email (HTTP " + response.status + "). Check the sender verification and Brevo account.");
  }
  return typeof result.messageId === "string" ? result.messageId : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, message: "Method not allowed." }, 405);
  if ((req.headers.get("origin") || "") !== "https://focusforger.com") {
    return json({ success: false, message: "Untrusted website origin." }, 403);
  }

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) throw new Error("Supabase server configuration is missing.");

    const adminDb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    let user: any = null;
    if (token) {
      const { data, error } = await authClient.auth.getUser(token);
      if (!error) user = data.user;
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "unsubscribe") {
      const rawToken = typeof body.token === "string" ? body.token : "";
      if (!rawToken || rawToken.length > 200) return json({ success: false, message: "This unsubscribe link is invalid or expired." }, 400);
      const tokenHash = await sha256(rawToken);
      const { data: preference, error } = await adminDb.from("email_preferences")
        .select("user_id").eq("unsubscribe_token_hash", tokenHash).maybeSingle();
      if (error || !preference) return json({ success: false, message: "This unsubscribe link is invalid or has already been used." }, 404);
      const { error: updateError } = await adminDb.from("email_preferences")
        .update({ marketing_opt_in: false, unsubscribe_token_hash: null, updated_at: new Date().toISOString() })
        .eq("user_id", preference.user_id);
      if (updateError) throw updateError;
      return json({ success: true, message: "You have been unsubscribed from optional FocusForger announcements." });
    }

    if (!user) return json({ success: false, message: "Please sign in first." }, 401);

    if (action === "welcome") {
      const createdAt = Date.parse(user.created_at || "");
      if (!validEmail(user.email) || user.email.toLowerCase().endsWith(".invalid") ||
          !Number.isFinite(createdAt) || Date.now() - createdAt > 14 * 24 * 60 * 60 * 1000) {
        return json({ success: true, skipped: true });
      }
      const optedIn = user.user_metadata?.marketing_opt_in === true;
      const { error: prefError } = await adminDb.from("email_preferences").upsert({
        user_id: user.id,
        marketing_opt_in: optedIn
      }, { onConflict: "user_id", ignoreDuplicates: true });
      if (prefError) throw prefError;

      const { data: claim, error: claimError } = await adminDb.from("email_preferences")
        .update({ welcome_sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("user_id", user.id).is("welcome_sent_at", null).select("user_id").maybeSingle();
      if (claimError) throw claimError;
      if (!claim) return json({ success: true, alreadySent: true });

      try {
        const username = escapeHtml(String(user.user_metadata?.username || "Player").slice(0, 20));
        const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033"><h1>Welcome to FocusForger, ${username}!</h1><p>Your account is ready. You can explore the campaign, track your progress, and challenge yourself with quick puzzle levels.</p><p><a href="https://focusforger.com/" style="display:inline-block;padding:12px 18px;background:#123c63;color:#fff;text-decoration:none;border-radius:8px">Play FocusForger</a></p><p style="font-size:12px;color:#667085">This is an account welcome message, not a marketing subscription.</p>${trustpilotFooter}</div>`;
        const messageId = await sendBrevo(user.email, "Welcome to FocusForger", html);
        await adminDb.from("email_events").insert({
          user_id: user.id, email: user.email, event_type: "welcome", status: "sent",
          provider_message_id: messageId
        });
        return json({ success: true, sent: true });
      } catch (error) {
        await adminDb.from("email_preferences").update({ welcome_sent_at: null }).eq("user_id", user.id);
        throw error;
      }
    }

    if (action === "get_preferences") {
      const { data: preference, error } = await adminDb.from("email_preferences")
        .select("marketing_opt_in").eq("user_id", user.id).maybeSingle();
      if (error) throw error;
      return json({ success: true, marketing_opt_in: preference?.marketing_opt_in === true });
    }

    if (action === "set_preferences") {
      if (typeof body.marketing_opt_in !== "boolean") return json({ success: false, message: "Choose whether to receive optional announcements." }, 400);
      const { error } = await adminDb.from("email_preferences").upsert({
        user_id: user.id,
        marketing_opt_in: body.marketing_opt_in,
        unsubscribe_token_hash: null,
        updated_at: new Date().toISOString()
      }, { onConflict: "user_id" });
      if (error) throw error;
      return json({ success: true, marketing_opt_in: body.marketing_opt_in });
    }

    const adminIds = (Deno.env.get("FOCUSFORGER_ADMIN_USER_IDS") || "")
      .split(",").map(value => value.trim()).filter(Boolean);
    const isAdmin = adminIds.includes(user.id);
    if (action === "status") return json({ success: true, isAdmin });
    if (!isAdmin) return json({ success: false, message: "You do not have permission to access the Email Center." }, 403);

    if (action === "admin_summary") {
      const [{ count, error: countError }, { data: campaigns, error: campaignError }] = await Promise.all([
        adminDb.from("email_preferences").select("user_id", { count: "exact", head: true }).eq("marketing_opt_in", true),
        adminDb.from("email_campaigns").select("id,subject,status,recipient_count,sent_count,failed_count,created_at,completed_at").order("created_at", { ascending: false }).limit(20)
      ]);
      if (countError) throw countError;
      if (campaignError) throw campaignError;
      return json({ success: true, optedInRecipients: count || 0, campaigns: campaigns || [], adminEmail: user.email || "" });
    }

    if (action === "test_send") {
      const to = body.to;
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 150) : "";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 5000) : "";
      if (!validEmail(to) || !subject || !message) return json({ success: false, message: "Enter a valid test email, subject, and message." }, 400);
      const preferencesUrl = "https://focusforger.com/email-preferences/";
      const trustpilotUrl = "https://www.trustpilot.com/review/focusforger.com";
      // Table-based CTA layout is intentionally email-client friendly (Gmail/Outlook).
      // Include readable fallback links in case a client strips button styling.
      const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6fb;font-family:Arial,sans-serif;color:#172033"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px"><tr><td style="padding:28px"><h2 style="margin:0 0 18px;color:#172033">${escapeHtml(subject)}</h2><p style="line-height:1.6">${escapeHtml(message).replace(/\n/g, "<br>")}</p><hr style="border:0;border-top:1px solid #e2e8f0;margin:26px 0"><h3 style="margin:0 0 10px">Enjoying FocusForger?</h3><p style="line-height:1.5">If you have a moment, share honest feedback on Trustpilot.</p><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#123c63" style="border-radius:8px"><a href="${trustpilotUrl}" style="display:inline-block;padding:13px 18px;color:#ffffff!important;text-decoration:none;font-weight:bold">Review FocusForger on Trustpilot</a></td></tr></table><p style="font-size:12px;color:#526174;margin-top:8px">Button not working? <a href="${trustpilotUrl}">${trustpilotUrl}</a></p><hr style="border:0;border-top:1px solid #e2e8f0;margin:26px 0"><p style="font-size:12px;color:#526174">This is a test email from FocusForger. Use the button below to unsubscribe or manage your email preferences.</p><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#e8edf5" style="border:1px solid #cbd5e1;border-radius:8px"><a href="${preferencesUrl}" style="display:inline-block;padding:12px 18px;color:#26364d!important;text-decoration:none;font-weight:bold">Unsubscribe / Manage Preferences</a></td></tr></table><p style="font-size:12px;color:#526174;margin-top:8px">Button not working? <a href="${preferencesUrl}">${preferencesUrl}</a></p><p style="font-size:11px;color:#667085;text-align:center;margin-top:24px">FocusForger</p></td></tr></table></body></html>`;
      const messageId = await sendBrevo(to, "[TEST] " + subject, html);
      return json({ success: true, messageId });
    }

    if (action === "send_campaign") {
      const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 150) : "";
      const message = typeof body.message === "string" ? body.message.trim().slice(0, 5000) : "";
      if (!subject || !message) return json({ success: false, message: "A subject and message are required." }, 400);

      const { data: preferences, error: preferencesError } = await adminDb.from("email_preferences")
        .select("user_id,trustpilot_invited_at").eq("marketing_opt_in", true);
      if (preferencesError) throw preferencesError;
      const optedRows = new Map((preferences || []).map((row: any) => [row.user_id, row]));
      const optedIds = new Set(optedRows.keys());
      const recipients: Array<{ id: string; email: string }> = [];
      for (let page = 1; page <= 20; page++) {
        const { data, error } = await adminDb.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        for (const candidate of data.users) {
          if (optedIds.has(candidate.id) && validEmail(candidate.email) && !candidate.email!.toLowerCase().endsWith(".invalid")) {
            recipients.push({ id: candidate.id, email: candidate.email! });
          }
        }
        if (data.users.length < 1000) break;
      }
      if (recipients.length > 1000) return json({ success: false, message: "This campaign has more than 1,000 opted-in recipients. Split the audience before sending." }, 400);
      if (!recipients.length) return json({ success: false, message: "There are no users who opted in to announcements. No email was sent." }, 400);

      const { data: campaign, error: createError } = await adminDb.from("email_campaigns").insert({
        created_by: user.id, subject, message_text: message, status: "sending", recipient_count: recipients.length
      }).select("id").single();
      if (createError) throw createError;

      let sent = 0, failed = 0;
      for (const recipient of recipients) {
        const rawToken = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
        const tokenHash = await sha256(rawToken);
        await adminDb.from("email_preferences").update({
          unsubscribe_token_hash: tokenHash, updated_at: new Date().toISOString()
        }).eq("user_id", recipient.id);
        const unsubscribeUrl = "https://focusforger.com/email-preferences/?unsubscribe=" + encodeURIComponent(rawToken);
        const hasInvited = Boolean(optedRows.get(recipient.id)?.trustpilot_invited_at);
        const reviewBlock = hasInvited ? "" : `<div style="margin:24px 0;padding:16px;background:#f3f6fb;border-radius:10px"><p>If you have a moment, you can share honest feedback about your experience with FocusForger. All feedback is welcome.</p><p><a href="https://www.trustpilot.com/review/focusforger.com" style="display:inline-block;padding:11px 16px;background:#123c63;color:#fff;text-decoration:none;border-radius:8px">Review FocusForger on Trustpilot</a></p></div>`;
        const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033"><h2>${escapeHtml(subject)}</h2><p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>${reviewBlock}<hr><p style="font-size:12px;color:#667085">You are receiving this optional announcement because you opted in to FocusForger updates. <a href="${unsubscribeUrl}">Unsubscribe</a>.</p>${trustpilotFooter}</div>`;
        let status = "sent", messageId: string | null = null, errorText: string | null = null;
        try { messageId = await sendBrevo(recipient.email, subject, html); sent++; if (!hasInvited) await adminDb.from("email_preferences").update({ trustpilot_invited_at: new Date().toISOString() }).eq("user_id", recipient.id); }
        catch (error) { status = "failed"; errorText = String(error).slice(0, 500); failed++; }
        await adminDb.from("email_events").insert({
          user_id: recipient.id, email: recipient.email, event_type: "announcement",
          campaign_id: campaign.id, status, provider_message_id: messageId, error_message: errorText
        });
      }
      const finalStatus = failed === 0 ? "sent" : sent === 0 ? "failed" : "partial";
      await adminDb.from("email_campaigns").update({
        status: finalStatus, sent_count: sent, failed_count: failed, completed_at: new Date().toISOString()
      }).eq("id", campaign.id);
      return json({ success: true, campaignId: campaign.id, recipientCount: recipients.length, sent, failed });
    }

    return json({ success: false, message: "Unknown action." }, 400);
  } catch (error) {
    console.error("Email Center error:", error);
    return json({ success: false, message: error instanceof Error ? error.message : "Email service failed." }, 500);
  }
});
