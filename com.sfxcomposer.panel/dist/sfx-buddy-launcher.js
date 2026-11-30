(function(){
  const ID = 'sfx-buddy-launcher';
  const storageKey = 'sfxBuddyLauncherPos';
  const defaultPos = {right:16,bottom:24};

  function isEnabled() {
    try {
      if (localStorage.getItem('sfxBuddyFloating') === "false") return false;
      if (localStorage.getItem('sfxBuddyEnabled') === "false") return false;
      if (localStorage.getItem('sfxBuddyMode') === "hidden") return false;
      const raw = localStorage.getItem('sfxBuddyPreferences.v2');
      if (raw) {
        const p = JSON.parse(raw);
        if (p.assistantEnabled === false || p.floatingEnabled === false || p.displayMode === 'hidden') return false;
      }
    } catch(e) {}
    return true;
  }

  function create(){
    if (!isEnabled()) {
      const el = document.getElementById(ID);
      if (el) {
        el.style.setProperty('display', 'none', 'important');
        el.classList.add('is-disabled');
      }
      return;
    }
    let btn = document.getElementById(ID);
    if(btn) {
      btn.style.removeProperty('display');
      btn.style.display = 'inline-flex';
      btn.classList.remove('is-disabled');
      return;
    }
    btn=document.createElement('button');
    btn.id=ID; btn.type='button';
    btn.className='sfx-buddy-launcher';
    btn.setAttribute('aria-label','Open SFX Buddy AI Assistant');
    btn.innerHTML=`<img src="./assets/mark-128.png" class="sfx-buddy-launcher__avatar" alt="Buddy"/>`+
                  `<span class="sfx-buddy-launcher__dot" title="Ready"></span>`;
    btn.addEventListener('click',e=>{
      e.preventDefault();
      e.stopPropagation();
      if (window.__sfxBuddy && typeof window.__sfxBuddy.isAssistantEnabled === 'function' && !window.__sfxBuddy.isAssistantEnabled()) return;
      window.__sfxBuddy && window.__sfxBuddy.open();
    });
    // drag handling
    let dragging=false, startX, startY, startRect;
    btn.addEventListener('mousedown',e=>{
      if (btn.classList.contains('is-disabled')) return;
      dragging=true; startX=e.clientX; startY=e.clientY; startRect=btn.getBoundingClientRect(); e.preventDefault();
    });
    document.addEventListener('mousemove',e=>{if(!dragging) return; const dx=e.clientX-startX; const dy=e.clientY-startY; const vpW=window.innerWidth, vpH=window.innerHeight; let newRight=vpW-(startRect.right+dx); let newBottom=vpH-(startRect.bottom+dy); newRight=Math.max(8,newRight); newBottom=Math.max(8,newBottom); btn.style.right=newRight+'px'; btn.style.bottom=newBottom+'px';});
    document.addEventListener('mouseup',()=>{if(dragging){dragging=false; const style=window.getComputedStyle(btn); const pos={right:parseInt(style.right),bottom:parseInt(style.bottom)}; localStorage.setItem(storageKey,JSON.stringify(pos));}});
    // apply stored position
    const stored=localStorage.getItem(storageKey);
    if(stored){try{const p=JSON.parse(stored); btn.style.right=p.right+'px'; btn.style.bottom=p.bottom+'px';}catch(e){}}
    else{btn.style.right=defaultPos.right+'px'; btn.style.bottom=defaultPos.bottom+'px';}
    document.body.appendChild(btn);
  }
  // expose controls
  window.__sfxBuddyLauncher={
    enable:()=>{create();},
    disable:()=>{
      const el=document.getElementById(ID);
      if(el) {
        el.style.setProperty('display', 'none', 'important');
        el.classList.add('is-disabled');
      }
    }
  };

  window.addEventListener('sfx-buddy-mode-changed', function(e) {
    if (e && e.detail && e.detail.enabled === false) {
      window.__sfxBuddyLauncher.disable();
    } else if (e && e.detail && e.detail.enabled === true) {
      window.__sfxBuddyLauncher.enable();
    }
  });

  // auto‑create based on stored setting
  if(isEnabled()) create();
})();
