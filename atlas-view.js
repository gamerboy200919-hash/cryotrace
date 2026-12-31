(() => {
  const {api,byId,make,outbound,globe,sites,date,reduce,view}=window.CryoAtlas;
  const host=byId("world-earth");
  let earth=globe(host,false);
  function showMapFallback(){
    earth=null;
    host.replaceChildren();
    host.removeAttribute("aria-hidden");
    byId("globe-fallback").hidden=false;
  }
  if(!earth)showMapFallback();
  host.addEventListener("webglcontextlost",showMapFallback,true);
  const select=byId("site-select"), panel=byId("site-records"), photo=byId("image-pair");
  const periods=[...document.querySelectorAll("[data-period]")];
  const requested=new URLSearchParams(location.search).get("site");
  const cache=new Map();
  let active, all=[], period="current", scenario="ssp245", generation=0;
  const get=(type,site,extra={})=>{
    const params={site:site.id,...extra};
    const key=type+JSON.stringify(params);
    const stored=cache.get(key);
    if(stored&&Date.now()-stored.at<120000)return stored.promise;
    const promise=api(type,params)
      .then(data=>{if(data.unavailable||data.error)cache.delete(key);return data;})
      .catch(()=>{cache.delete(key);return {unavailable:true};});
    cache.set(key,{at:Date.now(),promise});
    return promise;
  };
  function card(title,text,link,href){
    const box=make("article","","card");
    box.append(make("h3",title));
    if(text)box.append(make("p",text));
    if(link&&href)box.append(outbound(link,href));
    return box;
  }
  function rows(box,data,label,url,description){
    const list=make("ul");
    for(const item of data){
      const li=make("li");const text=label(item);
      li.append(url(item)?outbound(text,url(item)):make("span",text));
      if(description)li.append(make("small",description(item)));
      list.append(li);
    }
    if(data.length)box.append(list);
  }
  const formatPoint=point=>Math.abs(point[1]).toFixed(2)+"° "+(point[1]<0?"S":"N")+" · "+
       Math.abs(point[0]).toFixed(2)+"° "+(point[0]<0?"W":"E");
  function viewSite(site) {
    active=site;
    select.value=site.id;
    byId("site-region").textContent=site.region;
    byId("site-name").textContent=site.name;
    byId("site-point").textContent=formatPoint(site.point);
    byId("iceprint-link").hidden = site.id !== "columbia";
    byId("ask-site").href="cryo-ai.html?site="+encodeURIComponent(site.id);
    const url=new URL(location.href);
    url.searchParams.set("site",site.id);
    history.replaceState(null,"",url);
    if(earth)try{
      earth.pointColor(item=>item.id===site.id?"#f7bc88":"#abf9e6");
      earth.pointRadius(item=>item.id === site.id ? .92 : .59);
      earth.labelColor(item=>item.id===site.id?"#ffe3b0":"#d4fff3");
      earth.pointOfView({lat:site.point[1],lng:site.point[0],altitude:1.78},reduce?0:1100);
    }catch{showMapFallback();}
    window.CryoInsights.activate(site);
    view(site.id,{panel:period});
    window.CryoMap.focus(site);
    loadPhotos(site);
    renderPanel();
  }
  function photoCard(slot,item,site) {
    const box=make("figure");
    const fallback=message=>make("div",message,"photo-placeholder");
    if(!item)box.append(fallback("No matching Sentinel-2 scene was returned."));
    else {
      const img=make("img");img.loading="lazy";img.alt=site.name+" Sentinel-2 image, "+date(item.date);
      const holder=fallback("Loading the satellite preview…");
      box.append(holder);
      const show=src=>{
        if(!src){holder.textContent="Preview unavailable. Open the catalog record to explore the satellite data.";return;}
        img.addEventListener("error",()=>{
          if(img.dataset.fallback==="true"){img.replaceWith(fallback("The provider does not offer a browser preview for this scene."));return;}
          img.dataset.fallback="true";
          window.CryoMap.picture(item,site).then(url=>img.src=url)
            .catch(()=>img.replaceWith(fallback("The provider does not offer a browser preview for this scene.")));
        });
        holder.replaceWith(img);img.src=src;
      };
      if(item.assets?.thumbnail)show(item.assets.thumbnail);
      else window.CryoMap.picture(item,site).then(show).catch(()=>show(null));
    }
    const label=make("figcaption");
    label.append(make("strong",slot+(item?" · "+date(item.date):"")));
    if(item){
      label.append(make("small","Sentinel-2 L2A"+(typeof item.cloud==="number"?" · "+Math.round(item.cloud)+"% tile cloud cover":"")));
      label.append(outbound("Open source scene ↗",item.source));
    }
    box.append(label);return box;
  }
  async function loadPhotos(site) {
    byId("image-note").textContent="Finding dated satellite scenes for "+site.name+"…";
    photo.replaceChildren();
    const result=await get("optical",site);
    if(site!==active)return;
    photo.replaceChildren(photoCard("Earlier scene",result.before,site),photoCard("Latest selected scene",result.after,site));
    byId("image-note").textContent=result.unavailable?"Satellite catalog temporarily unavailable.":"Optical tile previews. View the local terrain map below to center on the glacier.";
    const maskDate=byId("mask-date");
    maskDate.replaceChildren();
    const candidates=[["after","Latest"],["before","Earlier"]].filter(([key])=>result[key]?.assets?.scl);
    for(const [key,label] of candidates)maskDate.add(new Option(label+" · "+date(result[key].date),key));
    maskDate.disabled=!candidates.length;
    maskDate.onchange=()=>window.CryoMap.ready(site,result[maskDate.value],maskDate.value);
    window.CryoMap.ready(site,result[candidates[0]?.[0]],candidates[0]?.[0]);
    window.CryoInsights.setScenes(site,result);
  }
  function chart(series){
    const canvas=make("canvas","","chart");canvas.width=450;canvas.height=220;
    canvas.setAttribute("aria-label","OGGM regional volume by year");canvas.setAttribute("role","img");
    const c=canvas.getContext("2d"),x=year=>36+(year-2020)/80*392;
    const max=Math.max(105,...series.map(row=>row[1]));
    const y=val=>188-val/max*157;
    c.font="12px sans-serif"; c.fillStyle="#a9becb";
    for(const value of [0,25,50,75,100]){
      c.fillText(value+"%",0,y(value)+4);
      c.beginPath();c.strokeStyle="#304453";c.moveTo(36,y(value));c.lineTo(428,y(value));c.stroke();
    }
    for(const year of [2020,2040,2060,2080,2100])c.fillText(String(year),x(year)-15,210);
    c.strokeStyle="#b1eddf";c.lineWidth=3;c.beginPath();
    series.forEach(([year,val],i)=>i?c.lineTo(x(year),y(val)):c.moveTo(x(year),y(val)));
    c.stroke();return canvas;
  }
  function load(box,kind,site,ticket,show,extra={}){
    get(kind,site,extra).then(data=>{
      if(ticket!==generation)return;
      box.querySelector("p")?.remove();
      if(data.unavailable)box.append(make("p","This source did not return a usable record."));
      else show(data);
      if(data.stale)box.append(make("small","Showing a previously retrieved record."));
    });
  }
  function renderPanel(){
    const site=active,ticket=++generation;
    view(site.id,{panel:period});
    panel.replaceChildren();
    if(period==="past"){
      panel.append(card("Historical record",site.past || "See the dated earlier Sentinel-2 scene below and explore the GLIMS outline archive.",
        site.source?"Open historical source ↗":"Explore GLIMS ↗",site.source || "https://www.glims.org/glacierdata/"));
      const jump=make("a","View before and after imagery ↓","outline");jump.href="#imagery";panel.append(jump);
      return;
    }
    if(period==="future"){
      const proj=card("Regional OGGM projection","Loading the published model ensemble…","OGGM model documentation ↗","https://docs.oggm.org/en/latest/download-projections.html");
      const field=make("label","Climate scenario");
      const options=make("select");
      for(const [value,label] of [["ssp126","SSP1-2.6"],["ssp245","SSP2-4.5"],["ssp585","SSP5-8.5"]])options.add(new Option(label,value));
      options.value=scenario;options.setAttribute("aria-label","Climate scenario");
      field.append(options);proj.append(field);panel.append(proj);
      options.addEventListener("change",()=>{scenario=options.value;renderPanel();});
      load(proj,"future",site,ticket,data=>{
        if(data.series?.length){
          const last=data.series.at(-1);
          proj.append(make("p",last[1]+"% of 2020 modeled regional volume remaining by "+last[0]+" · "+data.scope),chart(data.series));
        }
        proj.append(make("small",data.note || ""));
        if(data.source)proj.append(outbound("Open published scenario ↗",data.source));
      },{scenario});
      return;
    }
    const area=card("Glacier outline area","Checking the GLIMS and RGI inventories…");
    const flow=card("Observed motion products","Checking NASA ITS_LIVE…","NASA ITS_LIVE explorer ↗","https://its-live.jpl.nasa.gov/");
    const radar=card("Recent NISAR radar","Checking NASA Earthdata…");
    const news=card("Recent coverage","Checking date-stamped coverage…");
    panel.append(area,flow,radar,news);
    load(area,"area",site,ticket,data=>{
      const entry=data.measurement;
      area.append(make("p",entry?(entry.named===false?"Nearby outline · ":"")+entry.km2+" km² · "+date(entry.date):"No reliable named outline area returned for this pin."));
      if(entry?.id)area.append(make("small",entry.id));
      if(data.note)area.append(make("small",data.note));
      if(data.source)area.append(outbound((data.inventory || "Glacier inventory")+" ↗",data.source));
    });
    load(flow,"flow",site,ticket,data=>{
      if(!data.records?.length)flow.append(make("p","No recent velocity products were returned for this location."));
      else rows(flow,data.records,item=>date(item.date)+" · Velocity image pair",item=>item.download,item=>item.id);
      flow.append(make("small",data.note));
    });
    load(radar,"scenes",site,ticket,data=>{
      if(!data.scenes?.length)radar.append(make("p","No matching radar records returned."));
      else rows(radar,data.scenes,item=>date(item.date)+" · "+item.release+" GCOV",item=>item.url);
    });
    load(news,"news",site,ticket,data=>{
      if(!data.items?.length)news.append(make("p","No matching headlines in the last year."));
      else rows(news,data.items,item=>item.title,item=>item.url,item=>date(item.date));
    });
  }
  for(const button of periods)button.addEventListener("click",()=>{
    period=button.dataset.period;
    periods.forEach(item=>item.setAttribute("aria-pressed",String(item===button)));
    if(active)renderPanel();
  });
  select.addEventListener("change",()=>{
    const site=all.find(x=>x.id===select.value);
    if(site){viewSite(site);byId("imagery").scrollIntoView({behavior:reduce?"instant":"smooth"});}
  });
  sites().then(result=>{
    all=result.sites;
    for(const site of all)select.add(new Option(site.name,site.id));
    if(earth)try{earth.pointsData(all).pointLat(x=>x.point[1]).pointLng(x=>x.point[0])
      .pointAltitude(.035).pointLabel(x=>x.name).onPointClick(site=>{
        viewSite(site);
        byId("imagery").scrollIntoView({behavior:reduce?"instant":"smooth"});
      })
      .labelsData(all).labelLat(x=>x.point[1]).labelLng(x=>x.point[0])
      .labelText(x=>x.name.replace(/ Glacier.*$/,"")).labelAltitude(.042)
      .labelSize(.55).labelDotRadius(.20).labelResolution(2).onLabelClick(site=>{
        viewSite(site);
        byId("imagery").scrollIntoView({behavior:reduce?"instant":"smooth"});
      });
    }catch{showMapFallback();}
    viewSite(all.find(site=>site.id===requested)||all[0]);
    if(new URLSearchParams(location.search).has("focus")){
      (byId("map-answer").hidden?byId("site-map"):byId("map-answer")).scrollIntoView({behavior:"instant",block:"start"});
    }
  }).catch(()=>panel.append(card("Atlas unavailable","The glacier catalog could not be loaded.")));
})();