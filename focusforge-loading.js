(() => {
  "use strict";
  const screen=document.getElementById("ffLoadingScreen");
  if(!screen)return;
  const fill=document.getElementById("ffLoaderFill");
  const percent=document.getElementById("ffLoaderPercent");
  const status=document.getElementById("ffLoaderStatus");
  const message=document.getElementById("ffLoaderMessage");
  const tip=document.getElementById("ffLoaderTip");
  const tips=["Every great run starts with one focused move.","Scanning the map for your next challenge…","Tuning the puzzle engine…","Your next personal best is waiting."];
  let shownAt=Date.now(),progress=8,closed=false,loadDone=false,bootDone=false;
  const paint=()=>{if(fill)fill.style.width=progress+"%";if(percent)percent.textContent=Math.round(progress)+"%";};
  const ticker=setInterval(()=>{
    if(closed){clearInterval(ticker);return;}
    progress=Math.min(94,progress+(progress<55?4.2:progress<82?1.8:.45));
    paint();
    if(status)status.textContent=progress<35?"Warming up the puzzle engine":progress<65?"Loading your game world":progress<88?"Syncing the adventure": "Almost ready";
    if(tip&&Math.random()<.12)tip.textContent=tips[Math.floor(Math.random()*tips.length)];
  },260);
  function finish(){
    if(closed||!loadDone||!bootDone)return;
    const wait=Math.max(0,650-(Date.now()-shownAt));
    setTimeout(()=>{
      if(closed)return;
      progress=100;paint();if(message)message.textContent="Your adventure is ready.";if(status)status.textContent="READY";
      setTimeout(()=>{closed=true;screen.classList.add("ff-loading-hidden");clearInterval(ticker);},180);
    },wait);
  }
  window.FocusForgeLoading={
    show(text){
      shownAt=Date.now();closed=false;progress=8;
      if(message)message.textContent=text||"Preparing your adventure…";
      if(status)status.textContent="Loading game";
      screen.classList.remove("ff-loading-hidden");paint();
    },
    complete(){
      const wait=Math.max(0,480-(Date.now()-shownAt));
      setTimeout(()=>{if(closed)return;progress=100;paint();setTimeout(()=>{closed=true;screen.classList.add("ff-loading-hidden");},160);},wait);
    }
  };
  window.addEventListener("load",()=>{loadDone=true;finish();},{once:true});
  window.addEventListener("focusforge:boot-ready",()=>{bootDone=true;finish();},{once:true});
  setTimeout(()=>{loadDone=true;bootDone=true;finish();},14000);
})();