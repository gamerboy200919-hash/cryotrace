"use strict";

(() => {
  const panel = document.getElementById("nisar-analysis");
  const get = name => panel.querySelector("#nisar-" + name);
  const site = get("site");
  const year = get("year");
  const pair = get("pair");
  const status = get("status");
  const run = get("run");
  const map = get("map");
  const ctx = map.getContext("2d");
  const list = get("list");
  const threshold = get("threshold");
  const overview = name => document.getElementById("overview-" + name);
  const area = new Intl.NumberFormat("en-US", {maximumFractionDigits: 3});
  const reviewKey = "cryotrace-nisar-review";
  const explorer = name => document.getElementById("explorer-" + name);
  let catalogUrl;
  const published = new Map();
  let catalogRequest;
  let acquisitions=[];
  let activeAcquisition;
  let footprintMap, coverage;
  let comparison;
  let visible = [];
  let selected;
  let saved = readReview();

  function readReview() {
    try {
      const records = JSON.parse(localStorage.getItem(reviewKey) || "[]");
      return Array.isArray(records) ? records : [];
    } catch {
      return [];
    }
  }

  async function json(url, options) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new Error(data?.error || "The CryoTrace server could not load this request.");
    return data;
  }

  function image(url, errorMessage = "A radar image could not be loaded.") {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(errorMessage));
      img.src = url;
    });
  }

  function element(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  function projectGeometry(bounds) {
    const [west, south, east, north] = bounds;
    // GCOV overlays are rendered to Web Mercator before publication.
    const mercator = latitude => Math.asinh(Math.tan(latitude * Math.PI / 180));
    const top = mercator(north);
    const height = top - mercator(south);
    const point = ([lon, lat]) => [
      (lon - west) / (east - west) * map.width,
      (top - mercator(lat)) / height * map.height,
    ];
    return geometry => {
      const path = new Path2D();
      if (geometry.type === "Point") {
        path.arc(...point(geometry.coordinates), 3, 0, Math.PI * 2);
      } else {
        const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
        for (const polygon of polygons) {
          for (const ring of polygon) {
            path.moveTo(...point(ring[0]));
            for (const coordinate of ring.slice(1)) path.lineTo(...point(coordinate));
            path.closePath();
          }
        }
      }
      return path;
    };
  }

  async function loadBundle(url) {
    const bundle = await json(url);
    const asset = relative => new URL(relative, url).href;
    const layers = bundle.referenceLayers;
    const [earlier, later, patches, boundary, points] = await Promise.all([
      image(asset(bundle.before.imageUrl)), image(asset(bundle.after.imageUrl)), json(asset(bundle.patchesUrl)),
      layers ? json(asset(layers.boundaryUrl)) : null,
      layers ? json(asset(layers.pointsUrl)) : null,
    ]);
    map.width = earlier.naturalWidth;
    map.height = earlier.naturalHeight;
    const path = projectGeometry(bundle.bounds);
    comparison = {
      bundle, earlier, later,
      patches: patches.features.sort((a, b) => a.properties.rank - b.properties.rank)
        .map(feature => ({...feature, path: path(feature.geometry)})),
      boundary: boundary?.features.map(feature => path(feature.geometry)) || [],
      points: points?.features.map(feature => path(feature.geometry)) || [],
    };
    updateExplorerSync();
    selected = undefined;
    threshold.max = Math.max(1, Math.ceil(Math.max(...comparison.patches.map(p => Math.abs(p.properties.medianDeltaDb)), 0)));
    threshold.value = 0;
    get("swipe").value = 50;
    get("comparison").textContent = bundle.before.date + " → " + bundle.after.date;
    get("reference-control").hidden = !layers;
    get("source").href = "https://doi.org/" + bundle.sources.collectionDoi;
    get("source").textContent = "NISAR " + bundle.sources.maturity + " source ↗";
    get("result").hidden = false;
    renderList();
    renderEvidence();
  }

  function updateExplorerSync() {
    const active = comparison?.bundle.siteId === site.value;
    const button = explorer("sync");
    button.hidden = true;
    button.disabled = true;
    explorer("map-link").hidden = !active || explorer("site").value !== site.value;
  }

  function setExplorerSwipe(value) {
    explorer("landsat-wipe").value = value;
    explorer("landsat-scene").style.setProperty("--split", value + "%");
  }

  function renderExplorer() {
    const picker = explorer("site");
    const glacier = picker.selectedOptions[0]?.textContent;
    const archive = picker.value === "columbia";
    explorer("optical-guide").hidden = true;
    document.getElementById("landsat-analysis").hidden = !archive;
    document.dispatchEvent(new CustomEvent("cryotrace-optical", {detail: {archive}}));
    explorer("optical").hidden = explorer("optical-controls").hidden = !archive;
    explorer("landsat").hidden = true;
    explorer("empty").hidden = archive;
    explorer("seasonal").hidden = true;
    document.getElementById("obs-title").textContent = glacier;
    explorer("description").textContent = archive ? "Move the divider to compare two dates of Landsat imagery."
      : "Open the Glacier Atlas for available optical imagery.";
    explorer("source").textContent = archive ? "Landsat optical archive" : "Satellite imagery";
    explorer("status").textContent = "";
    if (!archive) {
      const atlasSites = new Set(["hubbard","mendenhall","taku","jakobshavn","helheim","perito-moreno","aletsch"]);
      const link = element("a", "Browse imagery in the Glacier Atlas ↗");
      link.href = atlasSites.has(picker.value) ? "/globe.html?site=" + encodeURIComponent(picker.value) + "#imagery" : "/globe.html";
      explorer("message").replaceChildren(link);
    }
    updateExplorerSync();
  }

  explorer("site").addEventListener("change", renderExplorer);

  function draw() {
    const {earlier, later, boundary, points} = comparison;
    const split = map.width * Number(get("swipe").value) / 100;
    ctx.clearRect(0, 0, map.width, map.height);
    // Draw the dates in non-overlapping slices so transparent margins match.
    ctx.save();
    ctx.beginPath();
    ctx.rect(split, 0, map.width - split, map.height);
    ctx.clip();
    ctx.drawImage(later, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, split, map.height);
    ctx.clip();
    ctx.drawImage(earlier, 0, 0);
    ctx.restore();
    if (get("reference").checked) {
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 5]);
      ctx.strokeStyle = "#edce7b";
      for (const path of boundary) ctx.stroke(path);
      ctx.setLineDash([]);
      ctx.fillStyle = "#edce7b";
      for (const path of points) ctx.fill(path);
    }
    for (const patch of visible) {
      const gain = patch.properties.medianDeltaDb > 0;
      ctx.fillStyle = gain ? "#77f3ec42" : "#ffb27e42";
      ctx.strokeStyle = gain ? "#77f3ec" : "#ffb27e";
      ctx.lineWidth = 2;
      ctx.fill(patch.path, "evenodd");
      ctx.stroke(patch.path);
    }
    if (selected) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#fff";
      ctx.stroke(selected.path);
    }
    if (split > 0 && split < map.width) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(split - 1, 0, 2, map.height);
    }
  }

  function renderList() {
    const floor = Number(threshold.value);
    visible = comparison.patches.filter(patch => Math.abs(patch.properties.medianDeltaDb) >= floor);
    if (selected && !visible.includes(selected)) {
      selected = undefined;
      renderEvidence();
    }
    get("db").textContent = floor.toFixed(1) + " dB";
    get("count").textContent = visible.length + " of " + comparison.patches.length + " candidates shown";
    list.replaceChildren(...visible.map(patch => {
      const row = element("li", "");
      const button = element("button", "");
      const {rank, medianDeltaDb} = patch.properties;
      button.type = "button";
      button.dataset.patch = patch.id;
      button.setAttribute("aria-pressed", String(patch === selected));
      button.append(element("span", "Patch " + rank), element("span", formatDb(medianDeltaDb)));
      row.append(button);
      return row;
    }));
    draw();
    renderOverview();
  }

  function formatDb(value) {
    return (value > 0 ? "+" : "") + value.toFixed(2) + " dB";
  }

  function selectPatch(patch) {
    selected = patch;
    for (const button of list.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.patch === patch.id));
    }
    renderEvidence();
    draw();
    renderOverview();
  }

  function renderOverview() {
    const current = comparison?.bundle.siteId === site.value ? comparison : null;
    const glacier = site.selectedOptions[0]?.textContent;
    const dates = overview("pair");
    const metrics = overview("measurements");
    const findings = overview("findings");
    const chosen = pair.value.replace("/", " → ");
    overview("glacier").textContent = glacier || "Glacier comparison";
    dates.hidden = !current && !chosen;
    dates.textContent = current
      ? current.bundle.before.date + " → " + current.bundle.after.date
      : chosen;
    const differentPair = current && chosen && chosen !== dates.textContent;
    overview("status").textContent = differentPair
      ? "Selected " + chosen + ". The map still shows the dates above. " + status.textContent
      : status.textContent || (current ? "" : "Choose an available comparison and run it to see findings.");
    metrics.hidden = !current;
    metrics.replaceChildren();
    findings.replaceChildren();
    if (!current) {
      findings.append(element("p", activeAcquisition
        ? "The selected "+activeAcquisition.release.toLowerCase()+" NISAR scene covers the glacier location. Open the radar section for the acquisition record and scene footprint. A processed radar pair is needed to measure change."
        : "Choose an available radar scene to see the satellite acquisition details."));
      return;
    }

    const increases = visible.filter(patch => patch.properties.medianDeltaDb > 0).length;
    const totalArea = visible.reduce((sum, patch) => sum + patch.properties.areaM2, 0);
    metrics.append(
      element("li", visible.length + " of " + current.patches.length +
        " candidates shown at ≥ " + Number(threshold.value).toFixed(1) + " dB absolute median change"),
      element("li", increases + " increases · " + (visible.length - increases) + " decreases in radar backscatter"),
      element("li", area.format(totalArea / 1e6) + " km² across visible patches"),
    );
    const patch = selected || visible[0];
    if (patch) {
      const {rank, explanation, reference} = patch.properties;
      findings.append(element("p", (selected ? "Selected patch " : "Highest-ranked visible patch ") + rank + ". " + explanation));
      if (reference?.nearbyPoint) {
        const point = reference.nearbyPoint;
        const labels = current.bundle.sources.reference.interpretationLabels;
        findings.append(element("p", "A preliminary USGS inventory point lies " + point.distanceM +
          " m from the patch. USGS interpretation: " + labels[point.interpretationCode] + "."));
      }
    } else {
      findings.append(element("p", current.patches.length ? "Lower the change threshold to see more candidates."
        : "The detector found no patches at the detection settings used for this comparison."));
    }
    findings.append(element("p", "Backscatter can change with snow, surface moisture, or ice motion. The comparison measures radar change and leaves the cause open."));
  }

  function isSaved() {
    const {bundle} = comparison;
    return saved.some(item => item.siteId === bundle.siteId && item.before === bundle.before.date
      && item.after === bundle.after.date && item.patchId === selected.id);
  }

  function renderEvidence() {
    const evidence = get("evidence");
    const save = get("save");
    save.hidden = !selected;
    if (!selected) {
      evidence.replaceChildren(element("p", "Select a patch to see its measurements."));
      return;
    }
    const {rank, medianDeltaDb, areaM2, explanation, reference} = selected.properties;
    evidence.replaceChildren(
      element("h3", "Patch " + rank),
      element("p", formatDb(medianDeltaDb) + " · " + (areaM2 / 1e6).toFixed(3) + " km²"),
      element("p", explanation),
    );
    if (reference) {
      const nearby = reference.nearbyPoint;
      const labels = comparison.bundle.sources.reference.interpretationLabels;
      const coverage = {inside: "Inside", partial: "Partly inside", outside: "Outside"};
      evidence.append(element("p", coverage[reference.surveyCoverage] + " the preliminary USGS survey area."));
      evidence.append(element("p", nearby
        ? (labels[nearby.interpretationCode] || "USGS mapped point") + " · " + nearby.distanceM + " m from this patch."
        : "No USGS inventory point within " + reference.searchRadiusM + " m."));
    }
    save.disabled = isSaved();
    save.textContent = save.disabled ? "Patch saved" : "Save patch";
  }

  function showReviewCount() {
    get("export").disabled = !saved.length;
    get("review").textContent = saved.length ? saved.length + " saved for review" : "";
  }

  list.addEventListener("click", event => {
    const button = event.target.closest("button[data-patch]");
    if (button) selectPatch(visible.find(patch => patch.id === button.dataset.patch));
  });
  map.addEventListener("click", event => {
    const box = map.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width * map.width;
    const y = (event.clientY - box.top) / box.height * map.height;
    const patch = visible.find(item => ctx.isPointInPath(item.path, x, y, "evenodd"));
    if (patch) selectPatch(patch);
  });
  threshold.addEventListener("input", renderList);
  get("swipe").addEventListener("input", draw);
  get("reference").addEventListener("change", draw);
  get("save").addEventListener("click", () => {
    if (!selected || isSaved()) return;
    const {bundle} = comparison;
    const {areaM2, medianDeltaDb} = selected.properties;
    const next = [...saved, {
      siteId: bundle.siteId, before: bundle.before.date, after: bundle.after.date,
      patchId: selected.id, areaM2, medianDeltaDb,
    }];
    try {
      localStorage.setItem(reviewKey, JSON.stringify(next));
      saved = next;
      showReviewCount();
      renderEvidence();
    } catch {
      get("review").textContent = "Browser storage could not save the patch.";
    }
  });
  get("export").addEventListener("click", () => {
    const fields = ["siteId", "before", "after", "patchId", "areaM2", "medianDeltaDb"];
    const records = [fields, ...saved.map(record => fields.map(field => record[field]))];
    const csv = records.map(record => record.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], {type: "text/csv"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "cryotrace-review.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  function setPairs(pairs, preferred) {
    const options = pairs.map(({before, after}) => {
      const option = element("option", before + " → " + after);
      option.value = before + "/" + after;
      return option;
    });
    pair.replaceChildren(...options);
    if (options.some(option => option.value === preferred)) pair.value = preferred;
    pair.disabled = run.disabled = options.length === 0;
    renderOverview();
  }

  const dateText=new Intl.DateTimeFormat("en",{dateStyle:"medium",timeZone:"UTC"});
  const timeText=new Intl.DateTimeFormat("en",{dateStyle:"medium",timeStyle:"medium",timeZone:"UTC"});
  function sourceLink(label,url){
    const link=element("a",label);
    link.href=url;
    link.target="_blank";
    link.rel="noopener";
    return link;
  }
  function showAcquisition(id){
    const item=acquisitions.find(scene=>scene.id===id);
    if(!item)return;
    activeAcquisition=item;
    pair.value=id;
    const detail=get("acquisition-detail");
    detail.replaceChildren(
      element("h4",timeText.format(new Date(item.start))+" UTC"),
      element("p",item.release+" NISAR Level-2 GCOV"+(item.track?" · Track "+item.track+" · Frame "+item.frame+" · "+item.direction:"")),
      element("p",item.name,"nisar-granule"),
      sourceLink("Open scene in NASA Earthdata ↗",item.earthdata),
      sourceLink("View CMR metadata ↗",item.metadata),
    );
    if(item.preview){
      const preview=element("img");
      preview.alt="ASF browse preview of the selected radar scene";
      preview.referrerPolicy="no-referrer";
      preview.addEventListener("error",()=>preview.remove(),{once:true});
      preview.src=item.preview;
      detail.append(preview);
    }
    for(const button of get("acquisitions").querySelectorAll("button")){
      button.setAttribute("aria-pressed",String(button.dataset.scene===id));
    }
    if(window.L){
      if(!footprintMap){
        footprintMap=L.map(get("footprint-map"),{scrollWheelZoom:false});
        L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{
          maxZoom:17,attribution:"Tiles © Esri and contributors"
        }).addTo(footprintMap);
        coverage=L.layerGroup().addTo(footprintMap);
      }
      const center=activeCatalog.center.slice().reverse();
      coverage.clearLayers().addLayer(L.circleMarker(center,{radius:8,color:"#fff",fillColor:"#fb7b4b",fillOpacity:1}).bindTooltip(activeCatalog.site));
      footprintMap.invalidateSize();
      if(item.footprint.length){
        const polygon=L.polygon(item.footprint,{color:"#ff956a",weight:2,fillOpacity:.12});
        coverage.addLayer(polygon);
        footprintMap.fitBounds(polygon.getBounds().extend(center),{padding:[22,22],maxZoom:11});
      }else{
        footprintMap.setView(center,8);
      }
    }
    const note=get("footprint-note");
    note.textContent=item.footprint.length
      ?"The orange outline shows the radar scene footprint. The marker shows the glacier location."
      :"NASA did not publish a footprint for this scene. The map shows the glacier location.";
    renderOverview();
  }

  let activeCatalog;
  async function showAvailableComparison(resetYear=false){
    catalogRequest?.abort();
    activeAcquisition=undefined;
    acquisitions=[];
    get("catalog").hidden=true;
    get("acquisitions").replaceChildren();
    get("acquisition-detail").replaceChildren();
    const entry=published.get(site.value);
    const current=comparison?.bundle.siteId===site.value;
    const dateStatus=get("date-status");
    const retry=get("find");
    retry.hidden=true;
    dateStatus.textContent="";
    status.textContent="";
    get("result").hidden=!current;
    updateExplorerSync();
    get("selection-label").textContent=entry?"Available comparison":"Radar acquisition";
    run.textContent=entry?"Open comparison":"View acquisition";
    if(entry){
      year.replaceChildren(element("option",entry.after.slice(0,4)));
      year.disabled=true;
      setPairs([entry]);
      status.textContent=current?"Showing the November–December 2025 Hubbard comparison.":"Open the published Hubbard comparison.";
      renderOverview();
      return;
    }

    const chosenYear=resetYear?"":year.value;
    const latest=new Date().getUTCFullYear();
    const years=Array.from({length:Math.max(1,latest-2024)},(_,i)=>String(latest-i));
    year.replaceChildren(...years.map(value=>element("option",value)));
    if(years.includes(chosenYear))year.value=chosenYear;
    year.disabled=false;
    pair.replaceChildren(element("option","Loading acquisitions…"));
    pair.disabled=run.disabled=true;
    status.textContent="Looking up NISAR scenes covering this glacier…";
    renderOverview();
    const request=new AbortController();
    catalogRequest=request;
    try {
      const params=new URLSearchParams({route:"radar-catalog",site:site.value,year:year.value});
      const data=await json("/api/index.php?"+params,{signal:request.signal});
      if(request.signal.aborted)return;
      activeCatalog=data;
      acquisitions=data.scenes;
      if(!acquisitions.length){
        pair.replaceChildren(element("option","No scenes found"));
        status.textContent="No NISAR scenes covering this glacier were returned for "+year.value+".";
        dateStatus.textContent="Choose another year or glacier.";
        renderOverview();
        return;
      }
      for(const id of ["pair","acquisitions"]){
        const items=acquisitions.map(scene=>{
          const label=dateText.format(new Date(scene.start))+" · "+scene.release+(scene.track?" · Track "+scene.track:"");
          if(id==="pair"){
            const option=element("option",label);
            option.value=scene.id;
            return option;
          }
          const button=element("button",label);
          button.type="button";
          button.dataset.scene=scene.id;
          button.addEventListener("click",()=>showAcquisition(scene.id));
          const row=element("li");
          row.append(button);
          return row;
        });
        (id==="pair"?pair:get(id)).replaceChildren(...items);
      }
      pair.disabled=run.disabled=false;
      status.textContent="Showing "+acquisitions.length+" recent NISAR "+(acquisitions.length===1?"scene":"scenes")+" covering "+data.site+".";
      dateStatus.textContent=data.stale?"Showing cached NASA Earthdata records while the catalog reconnects."
        :data.partial?"Some NASA collections were temporarily unavailable.":"Select a scene to inspect its acquisition details.";
      get("catalog").hidden=false;
      showAcquisition(acquisitions[0].id);
    } catch(error){
      if(request.signal.aborted)return;
      pair.replaceChildren(element("option","Lookup unavailable"));
      status.textContent=error.message;
      retry.hidden=false;
      renderOverview();
    }
  }

  site.addEventListener("change",()=>showAvailableComparison(true));
  year.addEventListener("change",()=>showAvailableComparison());
  pair.addEventListener("change",()=>activeCatalog?.scenes.length && !published.has(site.value) ? showAcquisition(pair.value) : renderOverview());
  get("find").addEventListener("click",()=>showAvailableComparison());

  get("form").addEventListener("submit",async event=>{
    event.preventDefault();
    const entry=published.get(site.value);
    if(!entry){showAcquisition(pair.value);return;}
    run.disabled=site.disabled=true;
    status.textContent="Loading the published comparison…";
    try {
      await loadBundle(entry.url);
      await showAvailableComparison();
    } catch(error){
      status.textContent=error.message;
    } finally {
      run.disabled=site.disabled=false;
    }
    renderOverview();
  });

  async function initialize() {
    site.disabled = year.disabled = true;
    try {
      catalogUrl = new URL("/slide-trace/data/sites.json", location.href);
      const catalog = await json(catalogUrl);
      site.replaceChildren(...catalog.sites.filter(item => item.status !== "fixture").map(item => {
        const option = element("option", item.name);
        option.value = item.id;
        return option;
      }));
      explorer("site").replaceChildren(...Array.from(site.options, option => option.cloneNode(true)));
      explorer("site").value = "columbia";
      renderExplorer();
      for (const item of catalog.sites.filter(item => item.status === "analysis-ready" && item.bundleUrl)) {
        const url = new URL(item.bundleUrl, catalogUrl);
        const bundle = await json(url);
        published.set(item.id, {url, before: bundle.before.date, after: bundle.after.date});
      }
      const initial = published.get(site.value);
      if (initial) await loadBundle(initial.url);
      showAvailableComparison();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      site.disabled = !site.options.length;
      showReviewCount();
      renderOverview();
    }
  }

  initialize();
})();
