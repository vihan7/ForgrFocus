(() => {
"use strict";
const main=document.querySelector("body > main");
if(!main || document.querySelector(".ff-app-shell")) return;
const shell=document.createElement("div");shell.className="ff-app-shell";
const sidebar=document.createElement("aside");sidebar.className="ff-app-sidebar";sidebar.setAttribute("aria-label","FocusForger navigation");
sidebar.innerHTML=`<a class="ff-app-brand" href="/" aria-label="FocusForger home"><span class="ff-app-mark">F</span><span>FOCUSFORGE<small>QUEST</small></span></a><div class="ff-app-section-label">WORKSPACE</div><nav class="ff-app-nav"><a href="/" data-nav="home"><span>⌂</span> Overview</a><a href="#game" data-nav="play"><span>ϟ</span> Play</a><a href="#dailyChallengeHeading" data-nav="daily"><span>◎</span> Daily Challenge</a><button type="button" data-action="multiplayer"><span>♧</span> Multiplayer</button><a href="/studentstuff/" id="ffAppStudentLink" hidden><span>▤</span> Student Stuff</a></nav><div class="ff-app-section-label">COMMUNITY</div><nav class="ff-app-nav"><button type="button" data-action="leaderboard"><span>★</span> Leaderboard</button><button type="button" data-action="profile"><span>◉</span> My Profile</button></nav><div class="ff-app-sidebar-bottom"><a href="/how-to-play/">How to Play</a><a href="/focus-games/">Puzzle Guides</a><a href="/about/">About</a><a href="/contact/">Contact</a></div>`;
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