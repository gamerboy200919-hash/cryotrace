"use strict";
(() => {
const eo = "https://science.nasa.gov/earth/earth-observatory/";
const studies = "https://docs.oggm.org/en/stable/download-projections.html";
const projectionStudy = "https://doi.org/10.1126/science.abo1324";
const sites = [
  {id:"columbia", name:"Columbia Glacier", region:"Alaska, USA", point:[-147.12,61.14],
    past:"NASA’s Landsat archive documents the breakup of the Main and West branches and more than 20 km of Main Branch retreat since the 1980s.", span:"1986–2024",
    source:eo+"world-of-change/columbia-glacier/", archive:"./#observatory", regionModel:"Alaska"},
  {id:"mendenhall", name:"Mendenhall Glacier", region:"Alaska, USA", point:[-134.53,58.45],
    past:"NASA compares 1984 and 2023 Landsat imagery of the shrinking glacier and the lake at its terminus.", span:"1984–2023",
    source:eo+"alaskas-mendenhall-glacier-151682/", regionModel:"Alaska"},
  {id:"jakobshavn", name:"Jakobshavn Isbræ", region:"Western Greenland", point:[-49.7,69.15],
    past:"NASA documented a temporary reversal in retreat as nearby ocean waters cooled. Landsat observed the glacier in June 2019.", span:"2016–2019",
    source:eo+"major-greenland-glacier-is-growing-145185/", regionModel:null},
  {id:"pine", name:"Pine Island Glacier", region:"West Antarctica", point:[-100.3,-75.2],
    past:"NASA’s satellite archive documents repeated iceberg calving and retreat of the floating ice front over multiple decades.", span:"Satellite archive · 1972–2019",
    source:eo+"the-wide-view-of-a-shrinking-glacier-retreat-at-pine-island/", regionModel:null},
  {id:"gangotri", name:"Gangotri Glacier", region:"Uttarakhand, India", point:[79.12,30.84],
    past:"NASA’s historical map shows where the front was surveyed in several years, overlaid on Landsat imagery.", span:"1780–2001",
    source:eo+"retreat-of-the-gangotri-glacier-4594/", regionModel:"South Asia West"},
  {id:"alps", name:"Aletsch Glacier", region:"Swiss Alps", point:[8.03,46.48],
    past:"The Great Aletsch Glacier runs through the Jungfrau-Aletsch World Heritage area. The UNESCO site documents the region’s glacier landscape.", span:"World Heritage inventory",
    source:"https://whc.unesco.org/en/list/1037/", regionModel:"Central Europe"}
];
const projectionCatalog = studies;
const nisarCollections = ["NISAR_L2_GCOV_V1", "NISAR_L2_GCOV_PROVISIONAL_V1"];



const byId = id => document.getElementById(id);
const globe = byId("earth");
const ctx = globe.getContext("2d");
const select = byId("glacier-select");
const records = byId("records");
const periodButtons = [...document.querySelectorAll("[data-period]")];
const colors = {past:"#f2c17e", current:"#69e6ff", future:"#c8adfc"};
const RAD = Math.PI / 180;
const degree = new Intl.NumberFormat(undefined, {maximumFractionDigits:2});
const date = new Intl.DateTimeFormat(undefined, {dateStyle:"medium", timeZone:"UTC"});
const sceneCache = new Map();
let period = "current";
let scenario = "1.5";
let selected = sites[0];
let longitude = -120;
let latitude = 43;
let zoom = 1;
let land;
let width, height, radius, cx, cy, frame;
let hitPoints = [];

for (const site of sites) select.add(new Option(site.name + " · " + site.region, site.id));

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function link(text, href) {
  const anchor = node("a", text);
  anchor.href = href;
  if (href.startsWith("https:")) {
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
  }
  return anchor;
}

function card(title, text, label) {
  const box = node("article", "", "record");
  box.style.setProperty("--record-color", colors[period]);
  box.append(node("h3", title));
  if (label) box.append(node("small", label));
  if (text) box.append(node("p", text));
  return box;
}

function currentRecords(site) {
  const box = card("Latest archived radar acquisitions",
    "NASA Earthdata records for the location pin. The acquisition date shows when the satellite collected the scene.");
  const items = node("div");
  box.append(items, link("NASA Earthdata", "https://search.earthdata.nasa.gov/"),
    link("NASA ITS_LIVE ice velocity", "https://nasa-jpl.github.io/itslive-web/"));
  records.append(box);
  items.append(node("p", "Checking NASA’s catalog…"));
  const cached = sceneCache.get(site.id);
  const pending = cached && Date.now() - cached.time < 300000 ? cached.promise : fetch("api/index.php?route=scenes&site=" + site.id, {
    signal: AbortSignal.timeout(14000)
  }).then(async response => {
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (!Array.isArray(result.scenes)) throw new Error();
    return result;
  });
  if (!cached || cached.promise !== pending) sceneCache.set(site.id, {time:Date.now(), promise:pending});
  pending.then(({scenes, partial}) => {
    if (!items.isConnected) return;
    items.replaceChildren();
    if (!scenes.length) items.append(node("p", "The available catalog returned no matching NISAR records for this pin."));
    for (const scene of scenes) {
      const row = node("p");
      row.append(link(date.format(new Date(scene.date)) + " · " + scene.release + " GCOV", scene.url),
        node("small", scene.title));
      items.append(row);
    }
    if (partial) items.append(node("small", "One catalog collection could not be reached."));
  }).catch(() => {
    if (sceneCache.get(site.id)?.promise === pending) sceneCache.delete(site.id);
    if (items.isConnected) items.replaceChildren(node("p", "Radar records are temporarily unavailable. Try reselecting this location or open NASA Earthdata."));
  });
}

function futureRecords(site) {
  const box = card("Modeled scenarios · 2100",
    "Global glacier mass loss relative to 2015. Estimates exclude the Greenland and Antarctic ice sheets.");
  const label = node("label", "Global warming scenario ");
  const sw = node("select");
  sw.setAttribute("aria-label", "Global warming scenario");
  for (const warming of ["1.5","4"]) sw.add(new Option("+" + warming + " °C", warming));
  sw.value = scenario;
  const metric = node("p");
  const display = () => {
    metric.replaceChildren(node("strong", scenario === "1.5" ? "26 ± 6% global mass loss" : "41 ± 11% global mass loss"));
  };
  sw.addEventListener("change", () => {scenario = sw.value; display();});
  display();
  label.append(sw);
  box.append(label, metric, link("Rounce et al. · Science", projectionStudy));
  const region = card(site.regionModel ? site.regionModel + " · regional modeling" : "Ice-sheet outlet",
    site.regionModel ? "Explore OGGM’s published CMIP6 regional and per-glacier model outputs. The global estimate above applies across glaciers worldwide." :
      "This outlet drains a major ice sheet. The global glacier scenarios above exclude the parent ice sheet. Use NASA’s ice-sheet observations for this site.");
  region.append(site.regionModel ? link("OGGM projection data", projectionCatalog) :
    link("NASA ice-sheet data", "https://science.nasa.gov/earth/earth-observatory/ice-sheets/"));
  records.append(box, region);
}

function details() {
  byId("site-title").textContent = selected.name;
  byId("site-region").textContent = selected.region;
  const coord = (value, pos, neg) => degree.format(Math.abs(value)) + "° " + (value >= 0 ? pos : neg);
  byId("site-coords").textContent = coord(selected.point[1], "N", "S") + " · " + coord(selected.point[0], "E", "W") + " · Approximate site pin";
  records.replaceChildren();
  if (period === "current") currentRecords(selected);
  if (period === "future") futureRecords(selected);
  if (period === "past") {
    const box = card("Historical observation", selected.past, selected.span);
    box.append(link("Open source", selected.source));
    if (selected.archive) box.append(link("Compare Landsat scenes", selected.archive));
    records.append(box);
  }
}

function project([lon, lat]) {
  const phi = lat * RAD, center = latitude * RAD, angle = (lon - longitude) * RAD;
  const distance = Math.sin(center) * Math.sin(phi) + Math.cos(center) * Math.cos(phi) * Math.cos(angle);
  return [cx + radius * Math.cos(phi) * Math.sin(angle),
    cy - radius * (Math.cos(center) * Math.sin(phi) - Math.sin(center) * Math.cos(phi) * Math.cos(angle)), distance];
}

function render() {
  frame = undefined;
  if (!ctx || !width || !height) return;
  ctx.clearRect(0, 0, width, height);
  cx = width / 2;
  cy = height * .56;
  radius = Math.min(width * .39, height * .36) * zoom;
  const ocean = ctx.createRadialGradient(cx-radius*.29, cy-radius*.42, radius*.05, cx,cy,radius);
  ocean.addColorStop(0,"#275f76"); ocean.addColorStop(.73,"#102e42"); ocean.addColorStop(1,"#081923");
  ctx.beginPath(); ctx.arc(cx,cy,radius,0,Math.PI*2);
  ctx.fillStyle=ocean; ctx.fill();
  ctx.strokeStyle="#73bfce"; ctx.lineWidth=1; ctx.stroke();
  const geo = window.d3;
  if (geo?.geoOrthographic) {
    const projection = geo.geoOrthographic().rotate([-longitude,-latitude])
      .scale(radius).translate([cx,cy]).precision(.7);
    const path = geo.geoPath(projection,ctx);
    if (land) {
      ctx.beginPath(); path(land); ctx.fillStyle="#4e7779"; ctx.fill();
      ctx.strokeStyle="#8fb2ad"; ctx.lineWidth=.5; ctx.stroke();
    }
    ctx.beginPath(); path(geo.geoGraticule10());
    ctx.strokeStyle="#b9eef422"; ctx.lineWidth=.65; ctx.stroke();
  }
  hitPoints = sites.map(site => ({site, pos:project(site.point)})).filter(({pos}) => pos[2] > .015);
  for (const {site,pos:[x,y]} of hitPoints) {
    ctx.beginPath(); ctx.arc(x,y,site === selected ? 9 : 6,0,Math.PI*2);
    ctx.fillStyle=colors[period]; ctx.fill();
    ctx.strokeStyle="#07141c"; ctx.lineWidth=2; ctx.stroke();
  }
  const active = hitPoints.find(point => point.site === selected);
  if (active) {
    const [x,y] = active.pos;
    ctx.font="600 13px DM Sans, sans-serif";
    const offset = Math.min(x+14, Math.max(10,width-ctx.measureText(selected.name).width-14));
    ctx.strokeStyle="#07141c"; ctx.lineWidth=4; ctx.strokeText(selected.name,offset,y-10);
    ctx.fillStyle="#effcff"; ctx.fillText(selected.name,offset,y-10);
  }
}
const schedule = () => { if (frame === undefined) frame = requestAnimationFrame(render); };
const resize = () => {
  const box = globe.getBoundingClientRect();
  width = box.width; height = box.height;
  const density = Math.min(2, devicePixelRatio || 1);
  globe.width = Math.round(width*density);
  globe.height = Math.round(height*density);
  ctx?.setTransform(density,0,0,density,0,0);
  schedule();
};
const changeZoom = delta => { zoom = Math.max(.75,Math.min(2.2,zoom+delta)); schedule(); };
const changeCenter = (x,y) => {
  longitude = ((x+540)%360+360)%360-180;
  latitude = Math.max(-86,Math.min(86,y));
  schedule();
};
const focusSite = site => {
  selected = site;
  select.value = site.id;
  changeCenter(site.point[0], site.point[1]);
  details();
};

let drag;
globe.addEventListener("pointerdown", event => {
  if (drag || (event.pointerType === "mouse" && event.button !== 0)) return;
  drag = {id:event.pointerId,x:event.clientX,y:event.clientY,longitude,latitude};
  globe.setPointerCapture(event.pointerId);
});
globe.addEventListener("pointermove", event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
  if (!drag.moved && Math.hypot(dx,dy) < 5) return;
  drag.moved = true;
  changeCenter(drag.longitude-dx*65/radius,drag.latitude+dy*65/radius);
});
globe.addEventListener("pointerup", event => {
  if (drag?.id !== event.pointerId) return;
  if (!drag.moved) {
    const rect = globe.getBoundingClientRect();
    const nearest = [...hitPoints].map(({site,pos:[x,y]}) =>
      ({site,d:Math.hypot(x-event.clientX+rect.left,y-event.clientY+rect.top)})).sort((a,b) => a.d-b.d)[0];
    if (nearest?.d < 16) focusSite(nearest.site);
  }
  drag = undefined;
});
globe.addEventListener("pointercancel", () => { drag = undefined; });
globe.addEventListener("keydown", event => {
  const steps = {ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,10],ArrowDown:[0,-10]};
  if (steps[event.key]) {
    event.preventDefault();
    const [x,y] = steps[event.key];
    changeCenter(longitude+x,latitude+y);
  } else if (event.key === "+" || event.key === "=" || event.key === "-") {
    event.preventDefault();
    changeZoom(event.key === "-" ? -.2 : .2);
  }
});

byId("reset").addEventListener("click", () => { zoom=1; changeCenter(-120,43); });
byId("plus").addEventListener("click", () => changeZoom(.2));
byId("minus").addEventListener("click", () => changeZoom(-.2));
select.addEventListener("change", () => focusSite(sites.find(site => site.id === select.value)));
periodButtons.forEach(button => button.addEventListener("click", () => {
  period = button.dataset.period;
  for (const item of periodButtons) item.setAttribute("aria-pressed", String(item === button));
  details();
  schedule();
}));
new ResizeObserver(resize).observe(globe);
window.addEventListener("load", schedule, {once:true});
fetch("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json", {signal:AbortSignal.timeout(10000)})
  .then(response => { if (!response.ok) throw new Error(); return response.json(); })
  .then(data => {
    const draw = () => { land = window.topojson?.feature(data,data.objects.land); schedule(); };
    if (window.topojson) draw(); else window.addEventListener("load",draw,{once:true});
  }).catch(() => {document.querySelector(".map-caption").textContent="Basemap unavailable. Location pins remain interactive.";});
details();
resize();
})();
