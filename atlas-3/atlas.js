(() => {
  const blue = "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg";
  const night = "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg";
  const relief = "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png";
  const space = "https://cdn.jsdelivr.net/npm/three-globe/example/img/night-sky.png";
  const byId = id => document.getElementById(id);
  const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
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
  const globe = (host, hero) => {
    if (!host) return null;
    host.classList.add("planet");
    try {
      if (!window.Globe) return null;
      const object = new window.Globe(host, {animateIn:false})
        .backgroundColor("rgba(0,0,0,0)").globeImageUrl(hero ? night : blue)
        .bumpImageUrl(relief).showAtmosphere(true).atmosphereColor(hero ? "#80bdff" : "#72cce8")
        .atmosphereAltitude(hero ? .16 : .12).backgroundImageUrl(space);
      const resize = () => object.width(host.clientWidth).height(host.clientHeight);
      new ResizeObserver(resize).observe(host);
      resize();
      object.pointOfView({lat:hero ? 29 : 24,lng:hero ? -60 : -113,altitude:hero ? .94 : 2.1}, 0);
      object.controls().enableZoom = !hero;
      object.controls().enablePan = false;
      object.controls().autoRotate = hero && !reduce;
      object.controls().autoRotateSpeed = .28;
      if (hero) object.controls().enabled = false;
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
  window.CryoAtlas = {api, byId, make, outbound, globe, sites, date, reduce};
  globe(byId("hero-earth"),true);
})();