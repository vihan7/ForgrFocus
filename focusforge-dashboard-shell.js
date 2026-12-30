(() => {
"use strict";
const main=document.querySelector("body > main");
if(!main || document.querySelector(".ff-app-shell")) return;
const shell=document.createElement("div");shell.className="ff-app-shell";
const sidebar=document.createElement("aside");sidebar.className="ff-app-sidebar";sidebar.setAttribute("aria-label","FocusForger navigation");
sidebar.innerHTML=`<a class="ff-app-brand" href="/" aria-label="FocusForger home"><span class="ff-app-mark">F</span><span>FOCUSFORGE<small>QUEST</small></span></a><div class="ff-app-section-label">WORKSPACE</div><nav class="ff-app-nav"><a href="/" data-nav="home"><span>⌂</span> Overview</a><a href="#game" data-nav="play"><span>ϟ</span> Play</a><a href="#dailyChallengeHeading" data-nav="daily"><span>◎</span> Daily Challenge</a><button type="button" data-action="multiplayer"><span>♧</span> Multiplayer</button><a href="/studentstuff/" id="ffAppStudentLink" hidden><span>▤</span> Student Stuff</a></nav><div class="ff-app-section-label">COMMUNITY</div><nav class="ff-app-nav"><button type="button" data-action="leaderboard"><span>★</span> Leaderboard</button><button type="button" data-action="profile"><span>◉</span> My Profile</button></nav><div class="ff-app-sidebar-bottom"><a href="/how-to-play/">How to Play</a><a href="/focus-games/">Puzzle Guides</a><a href="/about/">About</a><a href="/contact/">Contact</a></div>`;
const trustpilot=document.createElement("section");trustpilot.className="ff-sidebar-trustpilot";trustpilot.setAttribute("aria-label","Share a FocusForger review");trustpilot.innerHTML=`<p>⭐ Enjoying FocusForger?</p><div class="trustpilot-widget" data-locale="en-US" data-template-id="56278e9abfbbba0bdcd568bc" data-businessunit-id="6b317abb7c9e71396b30b47b" data-style-height="52px" data-style-width="100%"><a href="https://www.trustpilot.com/review/focusforger.com" target="_blank" rel="noopener">Trustpilot</a></div>`;sidebar.append(trustpilot);
const loadTrustpilot=()=>{const widget=trustpilot.querySelector(".trustpilot-widget");if(window.Trustpilot?.loadFromElement)window.Trustpilot.loadFromElement(widget,true);};
if(window.Trustpilot)loadTrustpilot();else{const trustScript=document.querySelector('script[src*="tp.widget.bootstrap"]');if(trustScript)trustScript.addEventListener("load",loadTrustpilot,{once:true});else{const script=document.createElement("script");script.src="https://widget.trustpilot.com/bootstrap/v5/tp.widget.bootstrap.min.js";script.async=true;script.onload=loadTrustpilot;document.head.append(script);}}
const content=document.createElement("div");content.className="ff-app-content";const mainHost=document.createElement("div");mainHost.className="ff-app-main";
main.parentNode.insertBefore(shell,main);shell.append(sidebar,content);content.append(mainHost);mainHost.append(main);main.classList.add("ff-dashboard-main");
sidebar.querySelector('[data-action="multiplayer"]').addEventListener("click",()=>document.getElementById("showMultiplayer")?.click());
sidebar.querySelector('[data-action="leaderboard"]').addEventListener("click",()=>document.getElementById("viewLeaderboard")?.click());
sidebar.querySelector('[data-action="profile"]').addEventListener("click",()=>document.getElementById("editProfileBtn")?.click());
const student=sidebar.querySelector("#ffAppStudentLink");
const sync=()=>{student.hidden=!window.FocusForgeAccount?.user;};
window.addEventListener("focusforge:account-changed",sync);window.addEventListener("focusforge:account-ready",sync);sync();
if(!window.FocusForgeAccount){
 const checkSession=()=>{
  if(!window.supabase)return;
  const authClient=window.supabase.createClient("https://vrtwvzatlnymtuqvzevj.supabase.co","sb_publishable_oGGExMam7TwvMqYsLDbZww_ZQxM_raA");
  authClient.auth.getSession().then(({data})=>{student.hidden=!data?.session?.user;}).catch(()=>{student.hidden=true;});
 };
 if(window.supabase)checkSession();
 else{const sdk=document.createElement("script");sdk.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";sdk.onload=checkSession;sdk.onerror=()=>{student.hidden=true;};document.head.append(sdk);}
}
sidebar.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener("click",e=>{const target=document.querySelector(a.getAttribute("href"));if(target){e.preventDefault();target.scrollIntoView({behavior:"smooth",block:"start"});}}));
})();
(function(){var s=document.createElement("script");s.src="/cookie-consent.js";s.defer=true;document.head.appendChild(s);})();
