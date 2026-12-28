(() => {
  "use strict";
  let handling=false;
  async function endOnTabExit(){
    if(handling||document.visibilityState!=="hidden")return;
    handling=true;
    try{
      window.FocusForgeGame?.endActiveSession?.();
      await window.focusForgeEndRoomSession?.();
    }catch(error){console.warn("Could not fully close the hidden-tab game session:",error);}
    finally{handling=false;}
  }
  document.addEventListener("visibilitychange",endOnTabExit);
  window.addEventListener("pagehide",()=>{
    if(document.visibilityState==="hidden"){
      window.FocusForgeGame?.endActiveSession?.();
      window.focusForgeEndRoomSession?.();
    }
  });
})();