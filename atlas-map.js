(() => {
  const {byId,date,view}=window.CryoAtlas;
  let map, marker, clicked, mask, current, basemaps, scenePhase="after", layer="satellite";
  const pending=new Map();
  const button=byId("mask-run"), status=byId("mask-info");
  function focus(site) {
    current=site;
    if(mask){mask.remove();mask=null;}
    button.disabled=true;
    status.textContent="Computes snow/ice and water candidates from a dated optical scene around this pin.";
    if(!window.L) {byId("site-map").textContent="Terrain map service is unavailable.";return;}
    const [lon,lat]=site.point;
    if(!map){
      map=L.map("site-map",{scrollWheelZoom:false});
      const tiles=(name,path)=>L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/"+path+"/MapServer/tile/{z}/{y}/{x}",
        {attribution:"Tiles © Esri and contributors",maxZoom:16});
      const imagery=tiles("Satellite","World_Imagery"), terrain=tiles("Terrain","World_Topo_Map");
      imagery.addTo(map);
      basemaps={satellite:imagery,terrain};
      L.control.layers({"Satellite imagery":imagery,"Terrain / topography":terrain}).addTo(map);
      map.on("baselayerchange", event=>{layer=event.layer===terrain?"terrain":"satellite";if(current)view(current.id,{layer});});
      map.on("click",event=>{
        if(!current)return;
        const {lat,lng}=event.latlng;
        if(clicked)clicked.remove();
        clicked=L.circleMarker([lat,lng],{radius:5,color:"#fff1cc",fillColor:"#f6b76b",fillOpacity:1}).addTo(map);
        clicked.bindTooltip("Selected point · "+lat.toFixed(5)+", "+lng.toFixed(5)).openTooltip();
        view(current.id,{point:[lng,lat],mapZoom:map.getZoom()});
      });
      map.on("zoomend",()=>{if(current)view(current.id,{mapZoom:map.getZoom()});});
    }
    if(marker) marker.remove();
    if(clicked){clicked.remove();clicked=null;}
    marker=L.circleMarker([lat,lon],{radius:6,color:"#fff",fillColor:"#50d6f2",fillOpacity:1}).addTo(map);
    marker.bindTooltip(document.createTextNode(site.name).textContent);
    const params=new URLSearchParams(location.search);
    const direct=params.has("focus") && params.get("site")===site.id;
    if(direct && params.get("layer")==="terrain"){map.removeLayer(basemaps.satellite);basemaps.terrain.addTo(map);layer="terrain";}
    const lonText=params.get("lon"),latText=params.get("lat");
    const focusLon=Number(lonText),focusLat=Number(latText);
    const point=direct && lonText!==null && latText!==null && Math.abs(focusLon-lon)<=2 && Math.abs(focusLat-lat)<=2;
    map.setView(point?[focusLat,focusLon]:[lat,lon],direct?13:11);
    if(point){
      clicked=L.circleMarker([focusLat,focusLon],{radius:5,color:"#fff1cc",fillColor:"#f6b76b",fillOpacity:1}).addTo(map);
      view(site.id,{point:[focusLon,focusLat]});
    }
    view(site.id,{layer,mapZoom:map.getZoom()});
  }
  function ready(site,scene) {
    if(current!==site) return;
    const assets=scene?.assets;
    if(!assets || !["green","nir","swir16","scl"].every(key=>assets[key])) return;
    button.disabled=false;
    view(site.id,{sceneDate:date(scene.date)});
    status.textContent="Sentinel-2 acquisition: "+date(scene.date)+". Compute surface classes over approximately 4 × 4 km.";
  }
  const script=url=>new Promise((resolve,reject)=>{
    const el=document.createElement("script");el.src=url;el.onload=resolve;el.onerror=reject;document.head.append(el);
  });
  let packages;
  const libraries=()=>packages ??= Promise.all([
    script("https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js"),
    script("https://cdn.jsdelivr.net/npm/proj4@2.11.0/dist/proj4.js")
  ]).catch(e=>{packages=null;throw e;});
  async function crop(scene,site,keys,size,half) {
    await libraries();
    const files=await Promise.all(keys.map(name=>GeoTIFF.fromUrl(scene.assets[name])));
    const image=await files[0].getImage();
    const epsg=Number(image.getGeoKeys()?.ProjectedCSTypeGeoKey ?? scene.epsg);
    const north=epsg>=32601&&epsg<=32660, south=epsg>=32701&&epsg<=32760;
    if(!north&&!south)throw Error("Scene projection is unsupported.");
    const crs="+proj=utm +zone="+(epsg%100)+(south?" +south":"")+" +datum=WGS84 +units=m +no_defs";
    const [x,y]=proj4("EPSG:4326",crs,site.point);
    const edge=image.getBoundingBox();
    const bbox=[Math.max(x-half,edge[0]),Math.max(y-half,edge[1]),Math.min(x+half,edge[2]),Math.min(y+half,edge[3])];
    if(bbox[2]-bbox[0]<100||bbox[3]-bbox[1]<100)throw Error("The pin is too close to a tile edge.");
    const bands=await Promise.all(files.map(file=>file.readRasters({bbox,width:size,height:size,interleave:true,resampleMethod:"nearest"})));
    return {bands,bbox,crs};
  }
  async function picture(scene,site) {
    const size=220;
    const keys=["red","green","blue"];
    const {bands}=await crop(scene,site,keys,size,6200);
    const canvas=document.createElement("canvas");canvas.width=canvas.height=size;
    const context=canvas.getContext("2d"), buffer=context.createImageData(size,size);
    const reflect=keys.map(name=>{
      const b=scene.calibration?.[name] || {};
      return val=>Math.min(255, 255*Math.sqrt(Math.max(0,val*(b.scale ?? .0001)+(b.offset ?? 0))/.65));
    });
    let count=0;
    for(let i=0;i<size*size;i++){
      if(!bands[0][i]&&!bands[1][i]&&!bands[2][i])continue;
      count++;
      buffer.data.set([reflect[0](bands[0][i]),reflect[1](bands[1][i]),reflect[2](bands[2][i]),255],i*4);
    }
    if(count<size*size*.08)throw Error("Too few pixels in the crop.");
    context.putImageData(buffer,0,0);
    return canvas.toDataURL("image/png");
  }
  let scene;
  async function calculate(site, chosen) {
    if(!site || !chosen || !map)return null;
    try {
      const {bands: rasters,bbox,crs}=await crop(chosen,site,["green","nir","swir16","scl"],160,2000);
      const [green,nir,swir,scl]=rasters;
      const size=160;
      if(site!==current)return;
      const canvas=document.createElement("canvas");canvas.width=canvas.height=size;
      const context=canvas.getContext("2d"), buffer=context.createImageData(size,size);
      const bands=["green","nir","swir16"].map((name,i)=>{
        const meta=chosen.calibration?.[name] || {};
        return raw=>raw*(meta.scale ?? .0001)+(meta.offset ?? 0);
      });
      let ice=0, water=0, valid=0;
      const clear=new Set([4,5,6,7,11]);
      for(let i=0;i<scl.length;i++){
        if(!clear.has(scl[i])||!green[i]||!nir[i]||!swir[i])continue;
        valid++;
        const g=bands[0](green[i]),n=bands[1](nir[i]),s=bands[2](swir[i]);
        let color;
        if(g>=.10&&n>=.11&&g+s>0&&(g-s)/(g+s)>=.4){ice++;color=[77,219,255,185];}
        else if(n<.15&&g+n>0&&(g-n)/(g+n)>.12){water++;color=[255,181,93,190];}
        if(color)buffer.data.set(color,i*4);
      }
      if(valid<size*size*.10)throw Error("Fewer than 10% of pixels were usable. Try the other acquisition.");
      context.putImageData(buffer,0,0);
      const corners=[[bbox[0],bbox[1]],[bbox[0],bbox[3]],[bbox[2],bbox[1]],[bbox[2],bbox[3]]]
        .map(p=>proj4(crs,"EPSG:4326",p));
      const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
      const bounds=[[Math.min(...ys),Math.min(...xs)],[Math.max(...ys),Math.max(...xs)]];
      const area=(bbox[2]-bbox[0])*(bbox[3]-bbox[1])/size**2/1e6;
      return {date:date(chosen.date),iceKm2:ice*area,waterKm2:water*area,clearPercent:valid/size**2*100,cropKm2:area*size**2,grid:crs+JSON.stringify(bbox.map(Math.round)),bounds,image:canvas.toDataURL()};
    }catch(error){throw error;}
  }
  async function measure(site,chosen,phase,display){
    if(site!==current||!chosen)return null;
    if(display){button.disabled=true;status.textContent="Reading satellite bands for "+date(chosen.date)+"…";}
    const key=site.id+":"+chosen.id;
    let work=pending.get(key);
    if(!work){if(pending.size>24)pending.delete(pending.keys().next().value); work=calculate(site,chosen);pending.set(key,work);}
    try {
      const result=await work;
      if(!result||site!==current)return null;
      const {image,bounds, ...metrics}=result;
      window.CryoInsights?.record(site,phase,metrics);
      if(display){
        if(mask)mask.remove();
        mask=L.imageOverlay(image,bounds,{opacity:.85}).addTo(map);
        view(site.id,{layer:"mask",mapZoom:map.getZoom(),sceneDate:metrics.date});
      }
      if(display)status.textContent=date(chosen.date)+" · "+metrics.iceKm2.toFixed(2)+" km² snow/ice candidate · "+metrics.waterKm2.toFixed(2)+" km² water candidate · "+Math.round(metrics.clearPercent)+"% clear crop. These values describe the local crop.";
      return metrics;
    }catch(error){
      pending.delete(key);
      if(display&&site===current)status.textContent="Mask unavailable for this scene. "+(error.message || "");
      return null;
    }finally{if(display&&site===current)button.disabled=false;}
  }
  button.addEventListener("click",()=>measure(current,scene,scenePhase,true));
  window.CryoMap={focus,picture,measure,ready:(site,value,phase="after")=>{if(current===site){scene=value;scenePhase=phase;ready(site,value);}}};
})();