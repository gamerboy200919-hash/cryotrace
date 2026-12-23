(() => {
  const {byId,date}=window.CryoAtlas;
  let map, marker, mask, current;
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
      L.control.layers({"Satellite imagery":imagery,"Terrain / topography":terrain}).addTo(map);
    }
    if(marker) marker.remove();
    marker=L.circleMarker([lat,lon],{radius:6,color:"#fff",fillColor:"#50d6f2",fillOpacity:1}).addTo(map);
    marker.bindTooltip(document.createTextNode(site.name).textContent);
    map.setView([lat,lon],11);
  }
  function ready(site,scene) {
    if(current!==site) return;
    const assets=scene?.assets;
    if(!assets || !["green","nir","swir16","scl"].every(key=>assets[key])) return;
    button.disabled=false;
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
  let scene;
  async function classify() {
    const site=current, chosen=scene;
    if(!site || !chosen || !map) return;
    button.disabled=true;
    status.textContent="Reading Sentinel-2 reflectance bands and cloud classification…";
    try {
      await libraries();
      const files=await Promise.all(["green","nir","swir16","scl"].map(k=>GeoTIFF.fromUrl(chosen.assets[k])));
      const image=await files[0].getImage();
      const epsg=Number(image.getGeoKeys()?.ProjectedCSTypeGeoKey ?? chosen.epsg);
      const north=epsg>=32601&&epsg<=32660, south=epsg>=32701&&epsg<=32760;
      if(!north&&!south)throw Error("This scene’s projection is not supported by the mask tool.");
      const crs="+proj=utm +zone="+(epsg%100)+(south?" +south":"")+" +datum=WGS84 +units=m +no_defs";
      const [x,y]=proj4("EPSG:4326",crs,site.point);
      const edge=image.getBoundingBox(), half=2000;
      const bbox=[Math.max(x-half,edge[0]),Math.max(y-half,edge[1]),Math.min(x+half,edge[2]),Math.min(y+half,edge[3])];
      if(bbox[2]-bbox[0]<100||bbox[3]-bbox[1]<100)throw Error("The location is too close to a tile edge.");
      const size=160;
      const [green,nir,swir,scl]=await Promise.all(files.map(file=>file.readRasters({bbox,width:size,height:size,interleave:true,resampleMethod:"nearest"})));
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
      if(!valid)throw Error("No usable clear pixels were available in the crop.");
      context.putImageData(buffer,0,0);
      const corners=[[bbox[0],bbox[1]],[bbox[0],bbox[3]],[bbox[2],bbox[1]],[bbox[2],bbox[3]]]
        .map(p=>proj4(crs,"EPSG:4326",p));
      const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
      const bounds=[[Math.min(...ys),Math.min(...xs)],[Math.max(...ys),Math.max(...xs)]];
      if(mask)mask.remove();
      mask=L.imageOverlay(canvas.toDataURL(),bounds,{opacity:.85}).addTo(map);
      map.fitBounds(bounds,{padding:[25,25]});
      const area=(bbox[2]-bbox[0])*(bbox[3]-bbox[1])/size**2/1e6;
      status.textContent=date(chosen.date)+" · "+(ice*area).toFixed(2)+" km² snow/ice candidate · "+(water*area).toFixed(2)+" km² water candidate · "+Math.round(valid/size**2*100)+"% clear crop. These values describe the local crop.";
    }catch(error){
      if(site===current)status.textContent="Mask unavailable for this scene. "+(error.message || "");
    }finally{if(site===current)button.disabled=false;}
  }
  button.addEventListener("click",classify);
  window.CryoMap={focus,ready:(site,value)=>{if(current===site){scene=value;ready(site,value);}}};
})();