(() => {
  const {byId,make,date,api,outbound,view}=window.CryoAtlas;
  const root=byId("glacier-insights");
  const note=byId("insight-note");
  const bars=byId("insight-bars");
  const metric=byId("insight-metric");
  const compare=byId("compare-masks");
  const summary=byId("map-answer");
  let selected, scenes={}, measured={};
  const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
  const format=x=>number.format(x);
  const readAction=()=>{
    try{return JSON.parse(sessionStorage.getItem("cryo-map-answer") || "null");}catch{return null;}
  };
  function activate(site){
    selected=site;scenes={};measured={};compare.disabled=true;
    view(site.id,{masks:{}});
    byId("insight-site").textContent=site.name;
    byId("thickness-data").textContent="Consulting dated ice-thickness surveys…";
    note.textContent="Choose an image or load the two surface layers to compare their measured areas.";
    bars.replaceChildren();
    summary.replaceChildren();summary.hidden=true;
    const action=readAction();
    if(action?.site===site.id && new URLSearchParams(location.search).has("focus")) {
      summary.hidden=false;
      summary.append(make("h3","Cryo AI"));
      window.CryoAtlas.appendAnswer(summary,action.answer,action.sources || [],false,action.researchStatus);
      const back=make("a","Return to Cryo AI ↗","outline");back.href="cryo-ai.html?site="+encodeURIComponent(site.id);summary.append(back);
    }
    api("thickness",{site:site.id},{signal:AbortSignal.timeout(27000)}).then(data=>{
      if(selected!==site)return;
      const box=byId("thickness-data");
      box.replaceChildren();
      const latest=data.surveys?.[0];
      if(!latest && !data.evidence?.length)box.append(make("p","No named, dated thickness survey is available in the connected inventory for this pin."));
      if(latest) {
        const measurements=[];
        if(Number.isFinite(latest.meanMeters))measurements.push(format(latest.meanMeters)+" m mean");
        if(Number.isFinite(latest.maximumMeters))measurements.push(format(latest.maximumMeters)+" m maximum");
        box.append(make("p",measurements.join(" · ")+" · "+(latest.date || "Survey date unavailable")));
        if(latest.reference)box.append(make("small",latest.reference));
      }
      for(const evidence of data.evidence || [])box.append(make("p",evidence.text),outbound(evidence.label+" ↗",evidence.url));
      if(data.source)box.append(outbound("World Glacier Monitoring Service · thickness database ↗",data.source));
    }).catch(()=>{if(selected===site)byId("thickness-data").textContent="Thickness records are temporarily unavailable.";});
  }
  function draw(){
    if(!selected)return;
    const key=metric.value, rows=Object.entries(measured);
    bars.replaceChildren();
    const available=rows.filter(([,v])=>Number.isFinite(v?.[key]));
    if(!available.length)return;
    const max=Math.max(.01,...available.map(([,r])=>key==="clearPercent"?100:r.cropKm2));
    for(const [phase,row] of available){
      const n=row[key];
      const label=(phase==="after"?"Later":"Earlier")+" · "+row.date;
      const line=make("div","","insight-bar");
      const caption=make("p",label);
      caption.append(make("strong",format(n)+(key==="clearPercent"?"%":" km²")));
      const track=make("meter");track.min=0;track.max=max;track.value=n;track.setAttribute("aria-label",label);
      line.append(caption,track);
      bars.append(line);
    }
    const {before,after}=measured;
    if(before&&after&&key!=="clearPercent"){
      const dates=(Date.parse(after.date)-Date.parse(before.date))/86400000;
      if(before.grid===after.grid && before.clearPercent>=95 && after.clearPercent>=95 && dates>0) {
        const diff=after[key]-before[key];
        note.textContent=(diff>=0?"+":"")+format(diff)+" km² of mapped coverage over "+Math.round(dates)+" days. This is a footprint change, not a melt rate.";
      } else note.textContent="Cloud cover or differing scene footprints limit a direct comparison. Each bar shows what was detected on its own date.";
    }else note.textContent="The chart uses a local satellite crop. Its covered area varies with cloud, snow, and surface conditions.";
  }
  function record(site,phase,result){
    if(site!==selected)return;
    measured[phase]=result;
    view(site.id,{masks:{...measured}});
    draw();
  }
  async function loadBoth(){
    const site=selected;
    if(!site)return;
    compare.disabled=true;
    let available=0;
    try{
      for(const key of ["before","after"]){
        if(selected!==site)break;
        if(measured[key]){available++;continue;}
        if(!scenes[key])continue;
        const result=await window.CryoMap.measure(site,scenes[key],key,key==="after");
        if(result)available++;
      }
      if(selected===site&&!available)note.textContent="Neither scene contains enough usable clear pixels in this crop. Inspect the dated imagery below.";
    }finally{if(selected===site)compare.disabled=false;}
  }
  function setScenes(site,items){
    if(selected!==site)return;
    scenes=items;
    const after=items.after?.assets?.scl, before=items.before?.assets?.scl;
    compare.disabled=!(after||before);
    if(!after&&!before){note.textContent="There are no usable mask inputs for these acquisitions.";return;}
    const loadLatest=()=>{
      if(selected!==site||measured.after)return;
      const phase=after?"after":"before";
      window.CryoMap.measure(site,items[phase],phase,true).then(result=>{
        if(!result && selected===site && phase==="after" && before && !measured.before)
          return window.CryoMap.measure(site,items.before,"before",true);
      });
    };
    if("IntersectionObserver" in window){
      const observer=new IntersectionObserver(entries=>{
        if(selected!==site || entries.some(e=>e.isIntersecting)){observer.disconnect();if(selected===site)loadLatest();}
      },{rootMargin:"220px"});
      observer.observe(root);
    }
  }
  metric.addEventListener("change",draw);compare.addEventListener("click",loadBoth);
  window.CryoInsights={activate,setScenes,record};
})();