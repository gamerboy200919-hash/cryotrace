(() => {
  const el = id => document.getElementById(id);
  const colors = ["#213342", "#54bdff", "#cef2ff"];
  const transition = ["#263748", "#46c6ff", "#e8fbff", "#d5a66b", "#306e94", "#b5e1fa", "#fa8d68", "#c99df5", "#869fae"];
  const file = (name, data) => {
    const blob = new Blob([JSON.stringify(data)], {type: "application/json"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const read = async (id, max) => {
    const item = el(id).files[0];
    if (!item || item.size > max) throw new Error("Choose a file under " + (max / 1000000) + " MB.");
    return (await item.text()).replace(/^\uFEFF/, "");
  };
  async function api(path, data) {
    const target = new URL(window.cryotraceApi(), location.href);
    if (target.searchParams.get("route") === "analyze") {
      target.searchParams.set("route", path);
    } else {
      target.pathname = target.pathname.replace(/\/analyze\/?$/, "/" + path);
      if (!target.pathname.endsWith("/" + path)) throw new Error("Use the CryoTrace analyze endpoint.");
    }
    const result = await fetch(target, {method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify(data), signal: AbortSignal.timeout(20000)});
    const body = await result.json();
    if (!result.ok) throw new Error(body.error || "The API returned HTTP " + result.status + ".");
    return body;
  }
  function run(form, status, action) {
    el(form).addEventListener("submit", async event => {
      event.preventDefault();
      const button = el(form).querySelector('button[type="submit"]');
      button.disabled = true;
      el(status).textContent = "Working…";
      try { await action(); }
      catch (error) { el(status).textContent = error.message || "Request failed."; }
      finally { button.disabled = false; }
    });
  }
  let masks, trace;
  const number = (n, precision = 3) => n.toLocaleString(undefined, {maximumFractionDigits: precision});
  function drawMask() {
    const layer = el("mask-layer").value;
    const canvas = el("mask-image");
    canvas.width = masks.width;
    canvas.height = masks.height;
    const ctx = canvas.getContext("2d");
    const palette = layer === "change" ? transition : colors;
    masks.masks[layer].forEach((value, i) => {
      ctx.fillStyle = value === null ? "#070d15" : palette[value];
      ctx.fillRect(i % masks.width, Math.floor(i / masks.width), 1, 1);
    });
    el("mask-key").textContent = layer === "change"
      ? "Orange · snow/ice → other   Purple · snow/ice → water   Cyan · other → water   Black · masked"
      : "Light cyan · snow/ice candidate   Blue · water candidate   Slate · other   Black · masked";
  }
  run("segment-form", "segment-status", async () => {
    masks = null;
    el("mask-output").hidden = true;
    masks = await api("segment", JSON.parse(await read("grid-file", 12000000)));
    const {counts, areaKm2} = masks;
    el("segment-status").textContent = counts.clearOnBoth
      ? "Shared clear pixels: " + number(counts.clearOnBoth) + " · Water change: " + number(areaKm2.waterChange, 6) +
        " km² · Snow/ice change: " + number(areaKm2.snowIceChange, 6) + " km². " + masks.limitations
      : "The scenes share no clear pixels. Compare better matched dates or review the QA masks.";
    el("mask-output").hidden = false;
    drawMask();
  });
  el("mask-layer").addEventListener("change", drawMask);
  el("mask-download").addEventListener("click", () => file("cryotrace-masks.json", masks));

  function drawPath(canvas, points, label, preserveAspect) {
    const context = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    const margin = 24;
    context.fillStyle = "#0b1723";
    context.fillRect(0, 0, W, H);
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const dx = Math.max(Math.max(...xs) - minX, 1e-9), dy = Math.max(Math.max(...ys) - minY, 1e-9);
    let sx = (W - 2 * margin) / dx, sy = (H - 2 * margin) / dy;
    if (preserveAspect) sx = sy = Math.min(sx, sy);
    const plot = points.map(([x,y]) => [W / 2 + (x - minX - dx / 2) * sx, H / 2 - (y - minY - dy / 2) * sy]);
    context.strokeStyle = "#67ccf4";
    context.lineWidth = 2.5;
    context.beginPath();
    plot.forEach(([x,y]) => context.lineTo(x,y));
    context.stroke();
    plot.forEach(([x,y], i) => {
      context.fillStyle = i === 0 ? "#fff0c5" : "#8be6ff";
      context.beginPath(); context.arc(x, y, 3.5, 0, Math.PI * 2); context.fill();
    });
    context.font = "12px sans-serif";
    context.fillStyle = "#e3efff";
    context.fillText(label, margin, H - 7);
  }

  run("trace-form", "trace-status", async () => {
    trace = null;
    el("trace-output").hidden = true;
    const lines = el("front-points").value.trim().split(/\r?\n/).filter(Boolean);
    if (!lines.length || lines.length > 400) throw new Error("Enter 2–400 dated front positions.");
    const points = lines.map(line => {
      const pieces = line.split(",").map(piece => piece.trim());
      if (pieces.length !== 3 || pieces.some(piece => !piece)) throw new Error("Use date, longitude, latitude on each line.");
      const [date, lon, lat] = pieces;
      return {date, lon: Number(lon), lat: Number(lat)};
    });
    trace = await api("trace", {points});
    const features = trace.geojson.features.slice(1);
    const radians = Math.PI / 180;
    const [lon0,lat0] = features[0].geometry.coordinates;
    const meanLat = features.reduce((sum, f) => sum + f.geometry.coordinates[1], 0) / features.length;
    const plotted = features.map(({geometry:{coordinates:[lon,lat]}}) => [
      ((lon - lon0 + 540) % 360 - 180) * Math.cos(meanLat * radians), lat - lat0
    ]);
    const from = features[0].properties.date;
    const to = features.at(-1).properties.date;
    drawPath(el("trace-image"), plotted, from + " → " + to + " · Local view, north up", true);
    el("trace-output").hidden = false;
    el("trace-status").textContent = number(trace.firstToLastMeters / 1000) +
      " km between first and last observations. " + trace.limitations;
  });
  el("trace-download").addEventListener("click", () => file("cryotrace-terminus.geojson", trace.geojson));

  let projectionRows = [];
  const projectionLabels = {length_m:"Length (m)", area_m2:"Area (m²)", volume_m3:"Volume (m³)", mean_thickness_m:"Mean thickness (m)"};
  function drawProjection() {
    const column = el("projection-metric").value;
    const series = projectionRows.flatMap(row => Number.isFinite(row[column]) ? [[row.year, row[column]]] : []);
    if (series.length < 2) {
      el("projection-status").textContent = "At least two modeled values are needed for " + projectionLabels[column] + ".";
      el("projection-image").hidden = true;
      return;
    }
    el("projection-image").hidden = false;
    drawPath(el("projection-image"), series, projectionLabels[column] + " · " +
      series[0][0] + "–" + series.at(-1)[0], false);
    el("projection-status").textContent = number(series[0][1]) + " → " + number(series.at(-1)[1]) +
      " · " + projectionLabels[column] + ". These values belong to the uploaded model scenario.";
  }
  run("projection-form", "projection-status", async () => {
    el("projection-output").hidden = true;
    const result = await api("projection", {csv:await read("projection-file", 1000000)});
    projectionRows = result.rows;
    el("projection-output").hidden = false;
    drawProjection();
  });
  el("projection-metric").addEventListener("change", drawProjection);
})();