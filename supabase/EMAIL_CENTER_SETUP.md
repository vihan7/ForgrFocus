# FocusForger Email Center setup

The Email Center code is in this repository, but Supabase database changes and Edge Function deployment are separate from the website's GitHub deployment.

## 1. Create the database tables

1. Open the Supabase project for FocusForger.
2. Open **SQL Editor** and create a new query.
3. Copy and run the complete contents of `supabase/email_center_setup.sql`.
4. Confirm the three tables exist: `email_preferences`, `email_campaigns`, and `email_events`.

## 2. Configure Edge Function secrets

In **Project Settings / Edge Functions / Secrets** (or the Edge Functions secrets page), make sure these exist:

- `BREVO_API_KEY` — already added by the project owner.
- `FOCUSFORGER_ADMIN_USER_IDS` — comma-separated Supabase Auth user UUIDs allowed to use the Email Center.
- `BREVO_SENDER_EMAIL` — a sender address verified/authenticated in Brevo.
- `BREVO_SENDER_NAME` — optional; defaults to `FocusForger`.

Do not put the Brevo API key or Supabase service-role key in website JavaScript. Supabase provides its project URL and server keys to Edge Functions.

## 3. Deploy the Edge Function

From the repository root with Supabase CLI authenticated:

```bash
supabase functions deploy email-center --project-ref vrtwvzatlnymtuqvzevj
```

The function is named `email-center`. Do not turn off JWT verification for it; it validates the signed-in user itself and checks the administrator UID allowlist for admin-only actions.

## 4. Verify the sender in Brevo

The `BREVO_SENDER_EMAIL` value must be an approved sender in Brevo. If using a sending subdomain such as `mail.focusforger.com`, finish Brevo's domain authentication (SPF/DKIM) before testing. Keep the existing Supabase Auth SMTP settings unchanged.

## 5. Test safely

1. Sign in to FocusForger with the account whose UID is in `FOCUSFORGER_ADMIN_USER_IDS`.
2. Open `https://focusforger.com/admin/email/`.
3. Send a test message to the admin account first.
4. Try the preferences page at `https://focusforger.com/email-preferences/`.
5. Send an announcement only after the recipient count is correct.

Announcements go only to accounts with explicit opt-in. The signup checkbox is optional and unchecked by default. Existing accounts and Google accounts can change their choice from the email preferences page. Lazar accounts and hidden `.invalid` addresses are excluded.

Welcome emails are transactional and are attempted when a regular account signs in within 14 days of creation. A per-account database marker prevents repeated welcome messages.

## 6. Trustpilot BCC on outgoing Email Center messages

The shared `sendBrevo` function automatically BCCs `focusforger.com+a06fd7c4d8@invite.trustpilot.com` on every message sent through the Email Center, including welcome messages, test messages, and announcement campaigns. Brevo keeps the BCC address hidden from the message recipient. This applies to Email Center sends; Supabase Auth emails sent directly through the separate SMTP configuration do not pass through this function.

Run the complete contents of `supabase/trustpilot_email_migration.sql` in the Supabase SQL Editor to retain the per-user invitation marker used by the optional Trustpilot review block in announcement emails. The Email Center links to the public FocusForger profile at `https://www.trustpilot.com/review/focusforger.com`. A live star rating is not fabricated or hardcoded; add an approved Trustpilot widget or API integration before displaying numeric rating data.
