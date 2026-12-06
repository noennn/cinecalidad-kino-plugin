const BASE = "https://www.cinecalidad.am";
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:154.0) Gecko/20100101 Firefox/154.0";
const LANG = "es-MX,es;q=0.9,en-US;q=0.8,en;q=0.7";

function clean(s) {
  if (!s) return "";
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&#0?38;|&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\\\//g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

function absUrl(u) {
  if (!u) return u;
  u = clean(u);
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.indexOf("http") === 0) return u;
  return BASE + (u.charAt(0) === "/" ? u : "/" + u);
}

function originOf(url) {
  const m = String(url).match(/^https?:\/\/[^/]+/i);
  return m ? m[0] : BASE;
}

function hostOf(url) {
  const m = String(url).match(/^https?:\/\/([^/]+)/i);
  return m ? m[1].toLowerCase() : "";
}

async function fetchText(pathOrUrl, referer) {
  const r = await kino.fetch(absUrl(pathOrUrl), {
    maxBytes: 2000000,
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": LANG,
      "Referer": referer || BASE + "/",
    },
  });
  if (!r.ok) throw kino.error("unavailable", "http " + r.status);
  return r.text();
}

// ---------- Catálogo ----------

function parseCards(html) {
  const out = [];
  const seen = new Set();
  const parts = html.split(/<article[\s>]/);
  for (let i = 1; i < parts.length; i++) {
    const block = parts[i].slice(0, 4000);
    const hrefM = block.match(/href="(https:\/\/www\.cinecalidad\.am\/(ver-pelicula|ver-serie)\/([^"/]+)\/)"/i);
    if (!hrefM) continue;
    const kind = hrefM[2] === "ver-pelicula" ? "movie" : "series";
    const slug = hrefM[3];
    const key = kind + "|" + slug;
    if (seen.has(key)) continue;
    seen.add(key);
    let title = "";
    const titleM = block.match(/in_title">([^<]+)</i);
    if (titleM) title = clean(titleM[1]);
    if (!title) {
      const aM = block.match(/<a href="[^"]+" title="([^"]+)"/i);
      if (aM) title = clean(aM[1]);
    }
    const imgM = block.match(/data-src="(https:\/\/image\.tmdb\.org\/[^"]+)"/i) || block.match(/src="(https:\/\/image\.tmdb\.org\/[^"]+)"/i);
    const yearM = block.match(/<p>(\d{4})<\/p>/i);
    const safeId = slug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 128) || "item";
    const item = {
      id: safeId,
      ref: "/" + hrefM[2] + "/" + slug + "/",
      title: title || slug,
      kind,
    };
    if (imgM) item.poster = clean(imgM[1]);
    if (yearM) item.year = yearM[1];
    item.open = { screen: { route: "title", args: { ref: item.ref } } };
    out.push(item);
  }
  return out;
}

export async function search(query) {
  const q = query && typeof query === "object" ? query.q : query;
  const term = q ? String(q).trim() : "";
  if (!term || term === "undefined" || term === "null") {
    const html = await fetchText("/ver-pelicula/");
    return parseCards(html).slice(0, 24);
  }
  const html = await fetchText("/?s=" + encodeURIComponent(term));
  const items = parseCards(html);
  if (items.length) return items;
  const fallback = await fetchText("/ver-pelicula/");
  return parseCards(fallback).slice(0, 24);
}

export async function home() {
  const rows = [];
  try {
    const html = await fetchText("/ver-pelicula/");
    const items = parseCards(html).slice(0, 24);
    if (items.length) rows.push({ id: "peliculas", title: "Películas", ref: "/ver-pelicula/", items });
  } catch (e) {}
  try {
    const html = await fetchText("/ver-serie/");
    const items = parseCards(html).slice(0, 24);
    if (items.length) rows.push({ id: "series", title: "Series", ref: "/ver-serie/", items });
  } catch (e) {}
  return rows;
}

export async function categories() {
  return [
    { id: "peliculas", title: "Películas", ref: "/ver-pelicula/" },
    { id: "series", title: "Series", ref: "/ver-serie/" },
    { id: "accion", title: "Acción", ref: "/genero-de-la-pelicula/accion/" },
    { id: "animacion", title: "Animación", ref: "/genero-de-la-pelicula/animacion/" },
    { id: "aventura", title: "Aventura", ref: "/genero-de-la-pelicula/aventura/" },
    { id: "comedia", title: "Comedia", ref: "/genero-de-la-pelicula/comedia/" },
    { id: "crimen", title: "Crimen", ref: "/genero-de-la-pelicula/crimen/" },
    { id: "drama", title: "Drama", ref: "/genero-de-la-pelicula/drama/" },
    { id: "fantasia", title: "Fantasía", ref: "/genero-de-la-pelicula/fantasia/" },
    { id: "romance", title: "Romance", ref: "/genero-de-la-pelicula/romance/" },
    { id: "terror", title: "Terror", ref: "/genero-de-la-pelicula/terror/" },
  ];
}

export async function browse(ref, cursor) {
  let base = typeof ref === "string" && ref ? ref : "/ver-pelicula/";
  if (base.indexOf("http") === 0) {
    try {
      const u = new URL(base);
      base = u.pathname;
    } catch (e) {}
  }
  if (base.charAt(base.length - 1) !== "/") base += "/";
  const p = cursor ? Math.max(1, parseInt(cursor)) : 1;
  const html = await fetchText(base + (p > 1 ? "page/" + p + "/" : ""));
  const items = parseCards(html);
  const next = new RegExp("/page/" + (p + 1) + '"/').test(html) || html.indexOf("/page/" + (p + 1) + "/") !== -1 ? String(p + 1) : null;
  return { items, next };
}

export async function episodes(ref) {
  let s = String(ref || "");
  if (s.indexOf("http") === 0) {
    try { s = new URL(s).pathname; } catch (e) {}
  }
  const slugM = s.match(/ver-serie\/([^/]+)/i) || s.match(/^([^/]+)/);
  const slug = slugM ? slugM[1] : "";
  if (!slug) throw kino.error("unavailable", "no slug");
  const html = await fetchText("/ver-serie/" + encodeURIComponent(slug) + "/");
  const titleM = html.match(/<meta property="og:title" content="([^"]+)"/i);
  let seriesTitle = titleM ? clean(titleM[1]) : slug;
  seriesTitle = seriesTitle.replace(/^Ver Serie\s+/i, "").replace(/\s+Online.*$/i, "").trim() || slug;
  const posterM = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const series = {
    title: seriesTitle,
    poster: posterM ? clean(posterM[1]) : undefined,
  };
  const castNames = castFromElenco(html);
  if (castNames.length) {
    series.overview = "⭐ Actores: " + castNames.join(", ");
    series.title += " ⭐ " + castNames[0];
  }
  const byKey = new Map();
  const re = /<a href="https:\/\/www\.cinecalidad\.am\/ver-el-episodio\/([^"/]+)-(\d+)x(\d+)\/"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const season = parseInt(m[2], 10);
    const number = parseInt(m[3], 10);
    const key = season + "x" + number;
    if (byKey.has(key)) continue;
    const before = html.slice(Math.max(0, m.index - 900), m.index);
    const imgM = before.match(/data-src="(https:\/\/image\.tmdb\.org\/[^"]+)"/i) || before.match(/src="(https:\/\/image\.tmdb\.org\/[^"]+)"/i);
    byKey.set(key, {
      season,
      number,
      ref: "/ver-el-episodio/" + m[1] + "-" + season + "x" + number + "/",
      title: clean(m[4]) || "Episodio " + number,
      still: imgM ? clean(imgM[1]) : undefined,
    });
  }
  const list = Array.from(byKey.values()).sort((a, b) => a.season - b.season || a.number - b.number);
  return { series, episodes: list };
}

function castFromElenco(html) {
  const out = [];
  const seen = new Set();
  const idx = html.indexOf("Elenco:");
  const slice = idx >= 0 ? html.slice(idx, idx + 3000) : html;
  const re = /href="https:\/\/www\.cinecalidad\.am\/reparto\/([^"/]+)\/"[^>]*>([^<]+)</g;
  let m;
  while ((m = re.exec(slice)) !== null) {
    const name = clean(m[2]);
    if (name && !seen.has(m[1])) {
      seen.add(m[1]);
      out.push(name);
    }
    if (out.length >= 5) break;
  }
  return out;
}

function castItemsFromElenco(html) {
  const out = [];
  const seen = new Set();
  const idx = html.indexOf("Elenco:");
  const slice = idx >= 0 ? html.slice(idx, idx + 3000) : html;
  const re = /href="https:\/\/www\.cinecalidad\.am\/reparto\/([^"/]+)\/"[^>]*>([^<]+)</g;
  let m;
  while ((m = re.exec(slice)) !== null) {
    const name = clean(m[2]);
    if (name && !seen.has(m[1])) {
      seen.add(m[1]);
      out.push({ slug: m[1], name });
    }
    if (out.length >= 5) break;
  }
  return out;
}

export async function screen({ route, args } = {}) {
  const p = (route && route.params) || {};
  const ref =
    p.ref ||
    (p.args && p.args.ref) ||
    (args && args.ref) ||
    ((route && route.args && route.args.ref) || "");
  const html = await fetchText(ref);
  const titleM = html.match(/<meta property="og:title" content="([^"]+)"/i) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  let title = titleM ? clean(titleM[1]) : ref;
  title = title.replace(/^Ver online gratis\s+/i, "").replace(/^Ver\s+/i, "").replace(/\s+\|\s*Cinecalidad.*$/i, "").replace(/ ⭐ .*$/, "").trim();
  const posterM = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const kind = ref.indexOf("/ver-pelicula/") !== -1 ? "movie" : "series";
  const slug = ref.split("/").filter(Boolean).pop() || "";
  const actors = castItemsFromElenco(html);
  const children = [{ type: "Text", text: title, style: "h1" }];
  if (posterM) children.push({ type: "Image", url: clean(posterM[1]), width: 200, height: 320, borderRadius: "small" });
  children.push({
    type: "Button",
    label: "▶ Abrir",
    variant: "primary",
    onTap: { go: { title: { ref, kind, id: slug, title } } },
  });
  if (actors.length) {
    children.push({ type: "Text", text: "⭐ Actores — toca uno para ver sus películas y series:", style: "h3" });
    for (const a of actors) {
      children.push({
        type: "Button",
        label: "⭐ " + a.name,
        onTap: { go: { browse: { ref: "/reparto/" + a.slug + "/", title: a.name } } },
      });
    }
  }
  return { type: "SingleChildScrollView", children: [{ type: "Column", padding: 16, gap: 12, children }] };
}

export async function screenEvent() {
  return null;
}

export async function details(ref) {
  const html = await fetchText(ref);
  const titleM = html.match(/<meta property="og:title" content="([^"]+)"/i) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  let title = titleM ? clean(titleM[1]) : "";
  title = title.replace(/^Ver online gratis\s+/i, "").replace(/^Ver\s+/i, "").replace(/\s+\|\s*Cinecalidad.*$/i, "").trim();
  const posterM = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const names = castFromElenco(html);
  const out = {
    title: title + (names.length ? " ⭐ " + names[0] : ""),
    poster: posterM ? clean(posterM[1]) : undefined,
  };
  if (names.length) out.overview = "⭐ Actores: " + names.join(", ");
  return out;
}

// ---------- Reproductor ----------

function parseOptions(html) {
  const out = [];
  const re = /<li[^>]*class="[^"]*dooplay_player_option[^"]*"[^>]*data-option="([^"]+)"[^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const url = clean(m[1]);
    const label = clean(m[2]).replace(/Recomendado.*$/i, "").trim() || "Servidor";
    if (!url) continue;
    if (/youtube\.com/i.test(url) || /trailer/i.test(label)) continue;
    out.push({ label, url });
  }
  return out;
}

function formFields(html) {
  const fields = {};
  const re = /<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gi;
  let m;
  while ((m = re.exec(html)) !== null) fields[m[1]] = m[2];
  return fields;
}

async function vimeosResolve(embedUrl, pageRef) {
  const first = await fetchText(embedUrl, pageRef);
  const fields = formFields(first);
  if (!fields.pg_challenge || !fields.file_code) throw kino.error("unavailable", "vimeos form not found");
  const body = Object.keys(fields)
    .map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(fields[k]))
    .join("&");
  const r = await kino.fetch(embedUrl, {
    method: "POST",
    maxBytes: 2000000,
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": LANG,
      "Content-Type": "application/x-www-form-urlencoded",
      "Origin": originOf(embedUrl),
      "Referer": pageRef,
    },
    body,
  });
  if (!r.ok) throw kino.error("unavailable", "vimeos post http " + r.status);
  const html = r.text();
  const grantM = html.match(/XVSPlaybackGuard\.create\(\s*(\{[\s\S]*?\})\s*\)/);
  if (!grantM) throw kino.error("unavailable", "vimeos grant not found");
  let grant = null;
  try { grant = JSON.parse(grantM[1]); } catch (e) {}
  if (!grant || !grant.url || !grant.credential) throw kino.error("unavailable", "vimeos grant invalid");
  const origin = originOf(embedUrl);
  return {
    url: clean(grant.url),
    headers: {
      "Referer": origin + "/",
      "Origin": origin,
      "User-Agent": UA,
      "Accept-Language": LANG,
      "X-XVS-Playback": grant.credential,
    },
    mime: "application/x-mpegURL",
  };
}

function mediaScore(item) {
  const u = ((item && item.url) || "").toLowerCase();
  if (u.indexOf("master.m3u8") !== -1) return 0;
  if (u.indexOf(".m3u8") !== -1) return 1;
  return 2;
}

function mediaStream(page) {
  const media = (page && page.media) ? page.media : [];
  if (!media.length) throw kino.error("timeout", "no media");
  const first = media.slice().sort((a, b) => mediaScore(a) - mediaScore(b))[0];
  const stream = { url: first.url, headers: first.headers || {} };
  if (first.mime) stream.mime = first.mime;
  if (page.subtitles && page.subtitles.length) {
    stream.subtitles = page.subtitles.map((s) => ({ url: s.url, lang: s.lang || "es" }));
  }
  return stream;
}

async function captureEmbed(embedUrl, deadline) {
  if (!(kino.browser && typeof kino.browser.capture === "function")) {
    throw kino.error("browser_unavailable", "no browser");
  }
  const left = Math.max(1000, Math.min(25000, deadline - Date.now()));
  return mediaStream(await kino.browser.capture(embedUrl, {
    timeoutMs: left,
    match: "\\.m3u8|master\\.txt|\\.mp4",
    headers: { "Referer": BASE + "/" },
  }));
}

async function resolveOption(opt, pageRef, deadline) {
  const host = hostOf(opt.url);
  if (host.indexOf("vimeos.net") !== -1) {
    try {
      return await vimeosResolve(opt.url, pageRef);
    } catch (e) {
      return await captureEmbed(opt.url, deadline);
    }
  }
  if (host.indexOf("videoapp.zip") !== -1) {
    const html = await fetchText(opt.url, pageRef);
    const codeM = html.match(/vimeos\.net\/embed-([A-Za-z0-9]+)\.html/i);
    if (codeM) {
      try {
        return await vimeosResolve("https://vimeos.net/embed-" + codeM[1] + ".html", pageRef);
      } catch (e) {}
    }
    return await captureEmbed(opt.url, deadline);
  }
  return await captureEmbed(opt.url, deadline);
}

export async function resolve(ref) {
  const deadline = Date.now() + 60000;
  let baseRef = String(ref || "");
  let chosen = null;
  const bar = baseRef.indexOf("|");
  if (bar !== -1) {
    chosen = parseInt(baseRef.slice(bar + 1), 10);
    baseRef = baseRef.slice(0, bar);
  }
  const pageRef = absUrl(baseRef);
  const html = await fetchText(pageRef);
  const options = parseOptions(html);
  if (!options.length) throw kino.error("unavailable", "no servers");

  const tryOption = async (opt, idx) => {
    const stream = await resolveOption(opt, pageRef, deadline);
    const alternatives = options
      .filter((s, j) => j !== idx)
      .slice(0, 12)
      .map((s) => ({ label: s.label, ref: ref + "|" + options.indexOf(s) }));
    const ret = {
      url: stream.url,
      headers: stream.headers,
      label: opt.label,
      alternatives,
    };
    if (stream.mime) ret.mime = stream.mime;
    if (stream.subtitles) ret.subtitles = stream.subtitles;
    return ret;
  };

  if (chosen !== null && !isNaN(chosen)) {
    const opt = options[chosen] || options[0];
    return await tryOption(opt, options.indexOf(opt));
  }

  for (let i = 0; i < options.length; i++) {
    if (Date.now() >= deadline) break;
    try {
      return await tryOption(options[i], i);
    } catch (e) {}
  }
  throw kino.error("unavailable", "no server answered");
}
