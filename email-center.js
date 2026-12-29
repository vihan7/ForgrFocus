(() => {
"use strict";
const URL="https://vrtwvzatlnymtuqvzevj.supabase.co",KEY="sb_publishable_oGGExMam7TwvMqYsLDbZww_ZQxM_raA";
// Match game.js and /admin/: share the persisted Supabase session across FocusForger subdomains.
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
const supabase=window.supabase.createClient(URL,KEY,{
  auth:{
    storage:ffSharedAuthStorage,
    storageKey:"sb-vrtwvzatlnymtuqvzevj-auth-token",
    persistSession:true,
    autoRefreshToken:true,
    detectSessionInUrl:true
  }
}),$=id=>document.getElementById(id);
let adminEmail="";
async function call(action,extra={}){const {data,error}=await supabase.functions.invoke("email-center",{body:Object.assign({action},extra)});if(error)throw new Error(data?.message||error.message||"Email Center request failed.");if(!data?.success)throw new Error(data?.message||"Email Center request failed.");return data;}
function renderHistory(rows){const host=$("campaignHistory");if(!rows||!rows.length){host.innerHTML='<tr><td colspan="5">No campaigns have been sent yet.</td></tr>';return;}host.replaceChildren();rows.forEach(row=>{const tr=document.createElement("tr");[row.subject,row.status,row.recipient_count,(row.sent_count||0)+" / "+(row.failed_count||0),new Date(row.created_at).toLocaleString()].forEach(value=>{const td=document.createElement("td");td.textContent=String(value??"");tr.appendChild(td);});host.appendChild(tr);});}
async function refresh(){const data=await call("admin_summary");adminEmail=data.adminEmail||"";$("recipientCount").textContent=String(data.optedInRecipients);$("campaignCount").textContent=String(data.campaigns.length);renderHistory(data.campaigns);}
function preview(){const subject=$("campaignSubject").value.trim(),message=$("campaignMessage").value;$("campaignPreview").textContent=(subject?subject+"\n\n":"")+message;}
$("campaignSubject").addEventListener("input",preview);$("campaignMessage").addEventListener("input",preview);
$("sendTestBtn").addEventListener("click",async()=>{const status=$("composeStatus"),button=$("sendTestBtn");if(!adminEmail){status.textContent="Your account does not have a usable email address.";return;}if(!$("campaignSubject").value.trim()||!$("campaignMessage").value.trim()){status.textContent="Enter a subject and message first.";return;}button.disabled=true;status.textContent="Sending test email…";try{await call("test_send",{to:adminEmail,subject:$("campaignSubject").value,message:$("campaignMessage").value});status.textContent="Test email sent. Check your inbox (and spam folder).";}catch(e){status.textContent=e.message;}finally{button.disabled=false;}});
$("sendCampaignBtn").addEventListener("click",async()=>{const status=$("composeStatus"),button=$("sendCampaignBtn"),subject=$("campaignSubject").value.trim(),message=$("campaignMessage").value.trim();if(!subject||!message){status.textContent="Enter a subject and message first.";return;}if(!confirm("Send this announcement to every account that opted in? This cannot be undone."))return;button.disabled=true;status.textContent="Sending campaign. Keep this page open until it finishes…";try{const result=await call("send_campaign",{subject,message});status.textContent="Campaign finished: "+result.sent+" sent, "+result.failed+" failed, from "+result.recipientCount+" opted-in recipients.";await refresh();}catch(e){status.textContent=e.message;}finally{button.disabled=false;}});
(async()=>{try{const {data:{session}}=await supabase.auth.getSession();if(!session)throw new Error("Sign in with your FocusForger administrator account first.");const access=await call("status");if(!access.isAdmin)throw new Error("This account is not on the administrator allowlist.");$("emailLoading").hidden=true;$("emailApp").hidden=false;await refresh();}catch(e){$("emailLoading").textContent=e.message;}})();
})();