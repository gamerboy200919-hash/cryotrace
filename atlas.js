(() => {
  const blue = "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg";
  const highResolution="https://www.solarsystemscope.com/textures/download/8k_earth_daymap.jpg";
  const night = "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg";
  const relief = "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png";
  const space = "https://cdn.jsdelivr.net/npm/three-globe/example/img/night-sky.png";
  const byId = id => document.getElementById(id);
  const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
  function view(site,updates) {
    try {
      const previous=JSON.parse(sessionStorage.getItem("cryo-atlas-view") || "null");
      if (!updates) return previous?.site===site ? previous : null;
      const state={...(previous?.site===site?previous:{}),site,...updates};
      sessionStorage.setItem("cryo-atlas-view",JSON.stringify(state));
      return state;
    } catch { return null; }
  }
  const api = async (route, params = {}, options = {}) => {
    const query = new URLSearchParams({route, ...params});
    const response = await fetch("api/index.php?" + query, {signal:AbortSignal.timeout(50000), ...options});
    const val = await response.json();
    if (!response.ok) throw new Error(val.error || "The CryoTrace server could not complete the request.");
    return val;
  };
  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const outbound = (text, url) => {
    const a = make("a",text);
    if (typeof url === "string" && /^https:\/\//i.test(url)) {
      a.href=url; a.rel="noopener noreferrer"; a.target="_blank";
    }
    return a;
  };
  function appendAnswer(card, text, records = [], related = false, researchStatus) {
    const answer=make("p");
    const selected=new Map();
    const usable=record=>record && typeof record.label==="string" && typeof record.url==="string" && URL.canParse(record.url) && /^https:\/\//i.test(record.url);
    let end=0;
    for(const match of text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)){
      answer.append(text.slice(end,match.index));
      end=match.index+match[0].length;
      const numbers=match[1].split(",").map(Number);
      for(const number of numbers){
        const record=records[number-1];
        if(!usable(record))continue;
        if(!selected.has(record.url))selected.set(record.url,{record,index:selected.size+1});
        const entry=selected.get(record.url);
        const link=outbound("["+entry.index+"]",record.url);
        link.className="inline-citation";
        link.title=record.label;
        link.setAttribute("aria-label","Source "+entry.index+": "+record.label);
        answer.append(link);
      }
    }
    answer.append(text.slice(end));
    card.append(answer);
    const provenance={
      cited:"Used outside research sources",
      unavailable:"The outside research search was unavailable",
      "no-citation":"Outside research search completed. No outside study was cited."
    }[researchStatus];
    if(provenance)card.append(make("p",provenance,"research-status"));
    const entries=related
      ? [...new Map(records.filter(usable).map(record=>[record.url,record])).values()].slice(0,5)
      : [...selected.values()].map(entry=>entry.record);
    if(!entries.length)return;
    const sources=make(related?"details":"section","","answer-sources");
    sources.append(make(related?"summary":"h4",related?"Related records":"Sources cited"));
    const list=make(related?"ul":"ol");
    for(const record of entries){
      const row=make("li");
      row.append(outbound(record.label,record.url));
      const host=new URL(record.url).hostname.replace(/^www\./,"");
      row.append(make("small",record.kind==="outside-research"?"Outside research · "+host:host));
      list.append(row);
    }
    sources.append(list);
    card.append(sources);
  }
  const globe = (host, hero) => {
    if (!host) return null;
    host.classList.add("planet");
    try {
      if (!window.Globe) return null;
      const object = new window.Globe(host, {animateIn:false})
        .backgroundColor("rgba(0,0,0,0)").globeImageUrl(hero ? night : blue)
        .bumpImageUrl(relief).showAtmosphere(true).atmosphereColor(hero ? "#80bdff" : "#72cce8")
        .atmosphereAltitude(hero ? .16 : .12).backgroundImageUrl(space);
      const renderer=object.renderer();
      const useHighDetail=!hero && (navigator.deviceMemory ?? 4)>=4 && !matchMedia("(max-width: 680px)").matches;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1,1.35));
      if(useHighDetail){
        const texture=new Image();texture.crossOrigin="anonymous";
        texture.onload=()=>object.globeImageUrl(highResolution);
        texture.src=highResolution;
      }
      if(!hero) object.bumpImageUrl(null);
      let dimensions="";
      const resize=()=>{
        const w=host.clientWidth,h=host.clientHeight;
        const next=w+"x"+h;
        if(w>0&&h>0&&next!==dimensions){dimensions=next;object.width(w).height(h);}
      };
      if("IntersectionObserver" in window) new IntersectionObserver(entries=>{
        if(entries[0].isIntersecting){object.resumeAnimation();}else{object.pauseAnimation();}
      },{rootMargin:"160px"}).observe(host);
      new ResizeObserver(resize).observe(host);
      resize();
      const orientation = {lat:hero ? 27 : 24,lng:hero ? -73 : -113,altitude:hero ? 1.28 : 2.1};
      object.controls().enableZoom = !hero;
      object.controls().enablePan = false;
      object.controls().autoRotate = hero && !reduce;
      object.controls().autoRotateSpeed = .28;
      if (hero) {
        object.controls().enableRotate = false;
        object.onGlobeReady(() => {
          object.pointOfView(orientation,0);
          object.camera().lookAt(0,0,0);
          object.controls().update();
        });
      } else object.pointOfView(orientation,0);
      return object;
    } catch {
      host.replaceChildren();
      return null;
    }
  };
  const sites = () => api("sites").catch(async () => {
    const response = await fetch("atlas-sites.json");
    return {sites:await response.json()};
  });
  const date = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0,10) : "Date unavailable";
  window.CryoAtlas = {api, byId, make, outbound, appendAnswer, globe, sites, date, reduce, view};
  globe(byId("hero-earth"),true);
  const homepage=byId("home-glaciers");
  if(homepage)sites().then(({sites:list})=>{
    for(const site of list){
      const link=make("a","","home-site");
      link.href="globe.html?site="+encodeURIComponent(site.id)+"#imagery";
      link.append(make("strong",site.name),make("span",site.region));
      homepage.append(link);
    }
  }).catch(()=>homepage.append(make("p","The glacier list is unavailable. Open the atlas to try again.")));
})();