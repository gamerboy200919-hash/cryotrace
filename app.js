"use strict";

const $ = id => document.getElementById(id);
const sourceUrl = "https://science.nasa.gov/earth/earth-observatory/world-of-change/columbia-glacier/";
const assetRoot = "https://assets.science.nasa.gov/dynamicimage/assets/science/esd/eo/woc/images/columbia_glacier/";
const frames = [
  [1986, "columbia_tm5_1986209.jpg", "Landsat 5 TM", "1986-07-28"],
  [2000, "columbia_etm_2000208.jpg", "Landsat 7 ETM+", "2000-07-26"],
  [2010, "columbia_tm5_2010259.jpg", "Landsat 5 TM", "2010-09-16"],
  [2018, "columbia_oli_2018153.jpg", "Landsat 8 OLI", "2018-06-02"],
  [2024, "columbia_oli_20240805.jpg", "Landsat 8 OLI", "2024-08-05"]
].map(([year, file, sensor, acquiredOn]) => ({
  year, acquiredOn, sensor, imageUrl: assetRoot + file + "?fit=clip&h=480&w=720", sourceUrl
}));

const beforeSelect = $("before-select");
const afterSelect = $("after-select");
const play = $("play");
const wipe = $("wipe");
const scene = $("scene");
const result = $("result-body");
const settings = $("settings");
const field = $("endpoint");
let before = 0;
let after = frames.length - 1;
let magnification = 1;
let timer;
let request;
let endpoint = "";
let imageFailures = new Set();
try { endpoint = normalizeEndpoint(localStorage.getItem("cryotrace.endpoint") || ""); } catch {}

const make = (tag, value, className) => {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
};

const stops = frames.map(({year}, index) => {
  beforeSelect.add(new Option(String(year), index));
  afterSelect.add(new Option(String(year), index));
  const stop = make("button", String(year));
  stop.type = "button";
  stop.addEventListener("click", () => updateSelection(before, index));
  $("stops").append(stop);
  return stop;
});

function refreshImages() {
  updateImage($("before-img"), frames[before], "Earlier");
  updateImage($("after-img"), frames[after], "Later");
}

function updateImage(image, frame, side) {
  if (image.dataset.year === String(frame.year)) return;
  image.dataset.year = String(frame.year);
  image.alt = side + " Landsat view of Columbia Glacier in " + frame.year;
  imageFailures.delete(side);
  showImageStatus();
  image.classList.add("loading");
  const loader = new Image();
  loader.onload = () => {
    if (image.dataset.year !== String(frame.year)) return;
    image.src = loader.src;
    image.classList.remove("loading");
    image.hidden = false;
  };
  loader.onerror = () => {
    if (image.dataset.year !== String(frame.year)) return;
    image.classList.remove("loading");
    image.hidden = true;
    imageFailures.add(side);
    showImageStatus();
  };
  loader.src = frame.imageUrl;
}

function showImageStatus() {
  const banner = $("image-error");
  banner.hidden = !imageFailures.size;
  banner.textContent = imageFailures.size ? "A NASA image could not load. Check your internet connection, then choose another scene or reload." : "";
}

function renderPair() {
  const a = frames[before].year;
  const b = frames[after].year;
  play.disabled = before === frames.length - 2;
  beforeSelect.value = before;
  afterSelect.value = after;
  [...beforeSelect.options].forEach((option, index) => { option.disabled = index >= after; });
  [...afterSelect.options].forEach((option, index) => { option.disabled = index <= before; });
  $("before-label").textContent = a;
  $("after-label").textContent = b;
  $("span-years").textContent = (b - a) + " years apart";
  $("pair-summary").textContent = "Columbia Glacier · " + a + " → " + b;
  stops.forEach((stop, index) => {
    stop.disabled = index <= before;
    stop.setAttribute("aria-pressed", String(index === after));
  });
  refreshImages();
}

function updateSelection(nextBefore, nextAfter, fromPlayback = false) {
  if (!fromPlayback) stopPlaying();
  if (nextBefore >= nextAfter || (before === nextBefore && after === nextAfter)) return;
  before = nextBefore;
  after = nextAfter;
  resetResult("Scene pair changed. Run the analysis for the updated comparison.");
  renderPair();
}

function stopPlaying() {
  clearInterval(timer);
  timer = undefined;
  play.textContent = "▶";
  play.setAttribute("aria-pressed", "false");
  play.setAttribute("aria-label", "Play timeline");
  play.title = "Play timeline";
}

beforeSelect.addEventListener("change", () => updateSelection(Number(beforeSelect.value), after));
afterSelect.addEventListener("change", () => updateSelection(before, Number(afterSelect.value)));
play.addEventListener("click", () => {
  if (timer) { stopPlaying(); return; }
  const step = () => updateSelection(before, after + 1 < frames.length ? after + 1 : before + 1, true);
  if (before === frames.length - 2) return;
  setMode("compare");
  if (after === frames.length - 1) step();
  play.textContent = "Ⅱ";
  play.setAttribute("aria-pressed", "true");
  play.setAttribute("aria-label", "Pause timeline");
  play.title = "Pause timeline";
  timer = setInterval(() => {
    if (after === frames.length - 1) stopPlaying();
    else step();
  }, 1350);
});

function setMode(mode) {
  scene.dataset.mode = mode;
  document.querySelectorAll("[data-mode][aria-pressed]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
}

document.querySelectorAll(".modes button").forEach(button => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});
wipe.addEventListener("input", () => {
  scene.style.setProperty("--split", wipe.value + "%");
  wipe.setAttribute("aria-valuetext", wipe.value + " percent earlier image");
});

function zoom(value) {
  magnification = Math.min(2.5, Math.max(1, value));
  scene.style.setProperty("--zoom", magnification);
  $("zoom-out").disabled = magnification <= 1;
  $("zoom-in").disabled = magnification >= 2.5;
}
$("zoom-in").addEventListener("click", () => zoom(magnification + 0.25));
$("zoom-out").addEventListener("click", () => zoom(magnification - 0.25));
$("zoom-reset").addEventListener("click", () => {
  zoom(1);
  wipe.value = 50;
  wipe.dispatchEvent(new Event("input"));
});

function normalizeEndpoint(value) {
  if (!value) return "";
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.hash) {
    throw new Error("Enter an HTTPS URL or a local HTTP URL without credentials or a fragment.");
  }
  return url.href;
}

function updateModeLabel() {
  const badge = $("mode-status");
  badge.textContent = endpoint ? " Endpoint configured" : " Demo mode";
  badge.prepend(document.createElement("i"));
}

$("settings-open").addEventListener("click", () => {
  field.value = endpoint;
  $("settings-error").textContent = "";
  settings.showModal();
});
$("settings-close").addEventListener("click", () => settings.close());
$("settings-form").addEventListener("submit", event => {
  event.preventDefault();
  let value;
  try {
    value = normalizeEndpoint(field.value.trim());
  } catch (error) {
    $("settings-error").textContent = error instanceof TypeError ? "Enter a full URL, such as https://your-server.example/api/analyze." : error.message;
    return;
  }
  endpoint = value;
  try { localStorage.setItem("cryotrace.endpoint", endpoint); } catch {}
  updateModeLabel();
  resetResult(endpoint ? "Endpoint configured. Run the analysis to send the selected scenes to your model." : "Demo mode is active. Run the analysis to see an example.");
  settings.close();
});

function payload() {
  return {
    schemaVersion: "1.0",
    glacier: {id: "columbia-alaska", name: "Columbia Glacier", coordinates: {lat: 61.14, lon: -147.12}},
    before: frames[before],
    after: frames[after],
    question: $("question").value.trim() || "Describe the visible glacier changes."
  };
}

$("export").addEventListener("click", () => {
  const data = payload();
  const blob = new Blob([JSON.stringify(data, null, 2)], {type: "application/json"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "columbia-" + data.before.year + "-" + data.after.year + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

function resetResult(message) {
  request?.abort();
  request = undefined;
  setBusy(false);
  $("result-kind").textContent = "";
  result.replaceChildren(make("p", message));
}

function setBusy(value) {
  $("run").disabled = value;
  result.parentElement.dataset.busy = String(value);
}

function safeLink(item) {
  if (typeof item?.label !== "string" || typeof item.url !== "string") return null;
  try {
    const url = new URL(item.url);
    if (url.protocol !== "https:") return null;
    const link = make("a", item.label + " ↗", "result-source");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  } catch { return null; }
}

function showFindings(data, label) {
  $("result-kind").textContent = label;
  result.replaceChildren(make("p", data.summary));
  const list = make("ul", "");
  for (const item of (Array.isArray(data.observations) ? data.observations : []).slice(0, 12)) {
    if (typeof item === "string") list.append(make("li", item));
  }
  if (list.children.length) result.append(list);
  if (typeof data.limitations === "string") result.append(make("p", data.limitations, "notice"));
  for (const item of (Array.isArray(data.sources) ? data.sources : []).slice(0, 6)) {
    const link = safeLink(item);
    if (link) result.append(link, document.createElement("br"));
  }
}

function sampleFindings(data) {
  const isFullSpan = data.before.year === 1986 && data.after.year === 2024;
  return {
    summary: isFullSpan
      ? "Over the full archive span, Columbia Glacier’s main ice front moved inland, leaving a longer reach of open fjord."
      : "Example finding from the full Columbia archive. Compare the selected pair visually or connect a model for a pair-specific interpretation.",
    observations: isFullSpan ? [
      "Follow the main glacier tongue and look for where bright cyan ice gives way to darker water.",
      "Brown bands along the valley sides can help locate newly exposed bedrock."
    ] : [],
    limitations: "Built-in archive context. The demo does not process pixels or respond to the custom question.",
    sources: [{label: "NASA Earth Observatory", url: sourceUrl}]
  };
}

$("analysis-form").addEventListener("submit", async event => {
  event.preventDefault();
  stopPlaying();
  const data = payload();
  if (!endpoint) {
    showFindings(sampleFindings(data), "ARCHIVE EXAMPLE");
    return;
  }
  const active = new AbortController();
  request = active;
  const timeout = setTimeout(() => active.abort(), 35000);
  setBusy(true);
  $("result-kind").textContent = "RUNNING";
  result.replaceChildren(make("p", "Waiting for the model to analyze the selected scenes…"));
  try {
    const response = await fetch(endpoint, {
      method: "POST", headers: {"Content-Type": "application/json", "Accept": "application/json"},
      body: JSON.stringify(data), signal: active.signal, credentials: "omit", redirect: "error"
    });
    if (!response.ok) throw new Error("The model returned HTTP " + response.status + ".");
    const findings = await response.json();
    if (typeof findings?.summary !== "string" || !findings.summary.trim()) throw new Error("The response needs a non-empty summary field.");
    if (request === active) showFindings(findings, "MODEL RESPONSE");
  } catch (error) {
    if (request !== active) return;
    const message = active.signal.aborted ? "The analysis timed out. Try again." :
      error instanceof TypeError ? "The endpoint could not be reached. Check its URL, availability, and CORS settings." :
      error instanceof SyntaxError ? "The endpoint did not return valid JSON." : error.message;
    $("result-kind").textContent = "REQUEST FAILED";
    result.replaceChildren(make("p", message, "warning"));
  } finally {
    clearTimeout(timeout);
    if (request === active) {
      request = undefined;
      setBusy(false);
    }
  }
});

document.documentElement.style.setProperty("--hero-image", 'url("' + frames.at(-1).imageUrl + '")');
updateModeLabel();
renderPair();
zoom(1);
