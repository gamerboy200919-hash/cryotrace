const eo = "https://science.nasa.gov/earth/earth-observatory/";
const studies = "https://docs.oggm.org/en/stable/download-projections.html";
export const projectionStudy = "https://doi.org/10.1126/science.abo1324";
export const sites = [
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
export const projectionCatalog = studies;
export const nisarCollections = ["NISAR_L2_GCOV_V1", "NISAR_L2_GCOV_PROVISIONAL_V1"];

export async function latestScenes(site) {
  const [lon, lat] = site.point;
  const batches = await Promise.allSettled(nisarCollections.map(async name => {
    const url = new URL("https://cmr.earthdata.nasa.gov/search/granules.json");
    url.search = new URLSearchParams({short_name:name, point:lon + "," + lat,
      page_size:"5", "sort_key[]":"-start_date"});
    const response = await fetch(url, {signal:AbortSignal.timeout(9200), headers:{Accept:"application/json"}});
    if (!response.ok) throw new Error("NASA's catalog returned HTTP " + response.status + ".");
    const data = await response.json();
    if (!Array.isArray(data.feed?.entry)) throw new Error("NASA's catalog returned an unexpected result.");
    return data.feed.entry.flatMap(entry => {
      const date = entry.time_start;
      if (typeof date !== "string" || !Number.isFinite(Date.parse(date)) ||
          typeof entry.id !== "string" || !/^G\d+-[\w-]+$/.test(entry.id)) return [];
      const title = String(entry.producer_granule_id || entry.title || entry.id);
      return [{id:entry.id, title, date, release:name.includes("PROVISIONAL") ? "Provisional" : "Validated",
        url:"https://cmr.earthdata.nasa.gov/search/concepts/" + entry.id + ".json"}];
    });
  }));
  const available = batches.filter(batch => batch.status === "fulfilled");
  if (!available.length) throw new Error("No catalog collections responded.");
  const byTitle = new Map();
  for (const scene of available.flatMap(batch => batch.value)) {
    if (!byTitle.has(scene.title)) byTitle.set(scene.title,scene);
  }
  return {scenes:[...byTitle.values()].sort((a,b) => b.date.localeCompare(a.date)).slice(0,5),
    partial:available.length !== nisarCollections.length};
}
