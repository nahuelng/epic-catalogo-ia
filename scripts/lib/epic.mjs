// Lectura de la web pública de Epic (sistema Tokko): descubrir publicaciones activas y convertir cada ficha a nuestro formato.
import * as cheerio from "cheerio";

export const BASE = process.env.EPIC_BASE || "https://www.epicrealestate.com.ar";
export const LISTADOS = [
  ["lote", ["/Terrenos-en-Venta", "/Terrenos"]],
  ["casa", ["/Casas-en-Venta", "/Casas"]],
  ["departamento", ["/Departamentos-en-Venta", "/Departamentos"]],
  ["ph", ["/PHs-en-Venta", "/PHs"]],
  ["local", ["/Locales-en-Venta", "/locales"]],
  ["campo", ["/Campos-en-Venta", "/Campos"]],
  ["chacra", ["/Chacra-en-Venta", "/Chacra"]],
  ["hotel", ["/Hoteles-en-Venta", "/Hoteles"]],
  ["fondo de comercio", ["/fondos-de-comercio-en-Venta", "/fondos-de-comercio"]],
  ["galpón", ["/Galpones-en-Venta", "/Galpones"]],
  ["depósito", ["/Depositos-en-Venta", "/Depositos"]],
  ["nave industrial", ["/Naves-industriales-en-Venta", "/Naves-industriales"]]
];
// Nombre legible del tipo a partir del texto de la URL (Terreno, Casa, Fondo-de-Comercio...)
const TIPOS = { terreno: "lote", casa: "casa", departamento: "departamento", ph: "ph", local: "local", campo: "campo", chacra: "chacra", hotel: "hotel", "fondo-de-comercio": "fondo de comercio", galpon: "galpón", deposito: "depósito", "nave-industrial": "nave industrial" };
export const tipoDeUrl = (txt) => { let t = txt; try { t = decodeURIComponent(txt); } catch (e) {} const k = t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); return TIPOS[k] || k.replace(/-/g, " "); };

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
export async function pedir(url, { reintentos = 4, espera = 400 } = {}) {
  let ultimo;
  for (let i = 0; i <= reintentos; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "EpicCatalogoIABot/1.0 (actualizacion diaria del catalogo de Epic Real Estate para su asistente)", "Accept-Language": "es-AR,es;q=0.9" }, signal: AbortSignal.timeout(20000), redirect: "follow" });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.text();
    } catch (e) { ultimo = e; await dormir(/429/.test(e.message) ? 3000 * (i + 1) : espera * (i + 1) * 2); } // si la web pide ir más despacio (429), se espera más
  }
  throw new Error(`No se pudo leer ${url}: ${ultimo && ultimo.message}`);
}

const limpiaUrl = (u) => { try { const x = new URL(u, BASE); return x.origin + x.pathname; } catch (e) { return null; } };
export function enlacesFicha(html) {
  const $ = cheerio.load(html), out = new Set();
  $("a[href]").each((_, a) => { const h = limpiaUrl($(a).attr("href")); if (h && /\/p\/\d+-/.test(h)) out.add(h); });
  for (const m of html.matchAll(/<loc>([^<]+\/p\/\d+-[^<]*)<\/loc>/g)) out.add(limpiaUrl(m[1].trim()));
  return [...out];
}
export const esVenta = (u) => /\/p\/\d+-[^/]+?-en-Venta-/.test(u); // los alquileres (anuales y temporarios) quedan afuera a propósito

// Descubre las URLs de todas las publicaciones en venta (listados, paginación y sitemap). Devuelve {urls, log}.
export async function descubrir(log = console.log) {
  const todas = new Set();
  const intentos = [];
  for (const [tipo, rutas] of LISTADOS) {
    for (const ruta of rutas) {
      const html = await pedir(BASE + ruta).catch(() => null);
      if (!html) { intentos.push(`${ruta}: no disponible`); continue; }
      const vistos = new Set(enlacesFicha(html).filter(esVenta));
      let paginacion = "sin paginación detectada";
      for (const patron of ["?page=", "?pagina=", "?p="]) {
        let n = 2, vacias = 0, nuevosEnPatron = 0;
        while (n <= 60 && vacias < 1) {
          const h2 = await pedir(`${BASE}${ruta}${patron}${n}`).catch(() => null);
          const nuevos = h2 ? enlacesFicha(h2).filter(esVenta).filter((u) => !vistos.has(u)) : [];
          if (!nuevos.length) vacias++; else { nuevos.forEach((u) => vistos.add(u)); nuevosEnPatron += nuevos.length; n++; }
          await dormir(250);
        }
        if (nuevosEnPatron) { paginacion = `paginación "${patron}N" (${n - 1} páginas)`; break; }
      }
      intentos.push(`${ruta}: ${vistos.size} publicaciones, ${paginacion}`);
      vistos.forEach((u) => todas.add(u));
      if (vistos.size) break; // ya tenemos este tipo; no probar la ruta alternativa
    }
  }
  for (const s of ["/sitemap.xml"]) {
    const x = await pedir(BASE + s).catch(() => null);
    if (x) { const antes = todas.size; enlacesFicha(x).filter(esVenta).forEach((u) => todas.add(u)); intentos.push(`${s}: ${enlacesFicha(x).filter(esVenta).length} publicaciones (${todas.size - antes} nuevas)`); }
    else intentos.push(`${s}: no disponible`);
  }
  intentos.forEach((l) => log("  · " + l));
  return { urls: [...todas], intentos };
}

// ---------- ficha ----------
const nb = (s) => String(s).replace(/[\u00a0\s]+/g, " ").trim();
export function lineas(html) {
  const limpio = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6]|tr|dt|dd|section|ul|ol|table|label)>/gi, "$&\n");
  return cheerio.load(limpio).root().text().split("\n").map(nb).filter(Boolean);
}
const num = (s) => { // "1.000" -> 1000 ; "210,9" / "210.9" -> 210.9
  const x = String(s ?? "").replace(/[^\d.,]/g, "");
  if (!x) return null;
  if (x.includes(",")) return parseFloat(x.replace(/\./g, "").replace(",", "."));
  return /^\d{1,3}(\.\d{3})+$/.test(x) ? parseFloat(x.replace(/\./g, "")) : parseFloat(x);
};
const m2txt = (n) => (n == null ? null : (Number.isInteger(n) ? n.toLocaleString("es-AR") : String(Math.round(n * 100) / 100).replace(".", ",")) + " m²");
// Nombres de zona prolijos: "Valeria Del Mar" -> "Valeria del Mar", "Carilo" -> "Cariló", "El Salvaje - Chacras Marítimas" -> "El Salvaje · Chacras Marítimas"
const MINUSCULAS = new Set(["de", "del", "la", "las", "los", "y", "e"]);
const ACENTOS = { carilo: "Cariló", alamos: "Álamos", maritimo: "Marítimo", maritimos: "Marítimos", maritima: "Marítima", maritimas: "Marítimas", nayades: "Náyades", tuyu: "Tuyú", jose: "José" };
export function nombreZona(s) {
  return nb(s).replace(/\s+-\s+/g, " · ").split(" ").map((w, i) => {
    if (w === "·") return w;
    const l = w.toLowerCase();
    if (/^[ivx]{1,4}$/i.test(w)) return w.toUpperCase();
    if (i > 0 && MINUSCULAS.has(l)) return l;
    return ACENTOS[l.normalize("NFD").replace(/[\u0300-\u036f]/g, "")] || l.charAt(0).toUpperCase() + l.slice(1);
  }).join(" ");
}
const oracion = (s) => nb(s).split(" ").map((w, i) => (/^[A-ZÁÉÍÓÚÑ0-9]{2,}$/.test(w) ? w : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join(" ");
const REGIONES = { "costa atlantica": "Costa Atlántica", carilo: "Cariló", "costa esmeralda": "Costa Esmeralda", pinamar: "Pinamar" };

function seccion(L, titulo, hasta, desde = 0, ultima = false) {
  const idx = ultima ? L.map((x, i) => (x === titulo ? i : -1)).filter((i) => i >= desde).pop() : L.findIndex((x, i) => i >= desde && x === titulo);
  if (idx == null || idx < 0) return [];
  const out = [];
  for (let i = idx + 1; i < L.length; i++) { if (hasta.includes(L[i])) break; out.push(L[i]); }
  return out;
}
const pares = (items) => { const o = {}; for (const l of items) { const m = l.replace(/^[-•]\s*/, "").match(/^([^:]+?)\s*:\s*(.+)$/); if (m) o[nb(m[1])] = nb(m[2]); } return o; };
const lista = (items) => items.map((l) => l.replace(/^[-•]\s*/, "")).filter((l) => l && !/:\s*$/.test(l));
const ETIQ = ["Dirección", "Ubicación", "Total construido", "Dormitorios", "Baños", "Antigüedad", "Superficie cubierta", "Plantas", "Tipo de Propiedad"];
function detalles(L) {
  const i = L.findIndex((x) => /^Detalles de la Propiedad$/i.test(x));
  const o = {};
  if (i < 0) return o;
  for (let k = i + 1; k < L.length && !/^\(REF\./.test(L[k]); k++) {
    for (const e of ETIQ) {
      if (L[k] === e && L[k + 1] && !ETIQ.includes(L[k + 1])) { o[e] = L[k + 1]; break; }
      if (L[k].startsWith(e + " ") || L[k].startsWith(e + ":")) { o[e] = nb(L[k].slice(e.length).replace(/^:/, "")); break; }
    }
  }
  return o;
}

// html -> registro compacto para el asistente. Si algo esencial falta devuelve {error}.
// A diferencia de la vitrina web, acá se conservan también las publicaciones "a consultar" (sin precio) y sin fotos.
export function parsearFicha(html, url) {
  const L = lineas(html);
  const m = url.match(/\/p\/(\d+)-([^/]+?)-en-Venta-/);
  if (!m) return { error: "URL que no es una venta" };
  const epicId = m[1], tipo = tipoDeUrl(m[2]);
  const ref = (L.join("\n").match(/\(REF\.\s*([^)]+)\)/) || [])[1];
  if (!ref) return { error: "no se encontró el código (REF.)" };
  const id = ref.replace(/[^A-Za-z0-9]/g, "");

  // precio (si dice "consultar" queda null)
  const iV = L.findIndex((x) => x === "VENTA");
  const zonaPrecio = L.slice(Math.max(0, iV), iV + 4).join(" ");
  const pm = zonaPrecio.match(/USD\s*([\d.]+)/i) || L.slice(0, 80).join(" ").match(/USD\s*([\d.]+)/i);
  const precio = pm ? num(pm[1]) : null;

  const det = detalles(L);
  const basica = pares(seccion(L, "INFORMACIÓN BÁSICA", ["SUPERFICIES Y MEDIDAS", "DESCRIPCIÓN"]));
  const sup = pares(seccion(L, "SUPERFICIES Y MEDIDAS", ["DESCRIPCIÓN"]));
  const iDesc = L.findIndex((x) => x === "DESCRIPCIÓN");
  const FIN = ["AMBIENTES", "ADICIONALES", "SERVICIOS", "DETALLES DE LA PROPIEDAD", "ATRIBUTOS EXTRA", "Contacto"];
  const servicios = lista(seccion(L, "SERVICIOS", FIN, Math.max(0, iDesc), true)).map(oracion);
  const ambientes = lista(seccion(L, "AMBIENTES", FIN, Math.max(0, iDesc), true)).map(oracion);
  const adicionales = lista(seccion(L, "ADICIONALES", FIN, Math.max(0, iDesc), true)).map(oracion);
  const destacados = [...new Set([...adicionales, ...ambientes])].filter((x) => !servicios.includes(x));

  // ubicación y título
  const ubicRaw = det["Ubicación"];
  if (!ubicRaw) return { error: "no se encontró la ubicación" };
  const zona = nombreZona(ubicRaw);
  const $ = cheerio.load(html);
  const alt = nb($('img[alt^="Foto"]').first().attr("alt") || "");
  let region = "";
  const dir0 = det["Dirección"] || "";
  const a1 = alt.indexOf(ubicRaw + ", ");
  if (a1 >= 0) { const resto = alt.slice(a1 + ubicRaw.length + 2); const f = dir0 ? resto.indexOf(" " + dir0) : -1; region = nb(f >= 0 ? resto.slice(0, f) : resto.replace(/\s+n[úu]mero\s+\d+$/i, "")); }
  const localidad = REGIONES[region.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")] || (region && region.length < 30 ? region : "Costa Atlántica");
  const direccion = dir0 ? (dir0.toLowerCase().startsWith(ubicRaw.toLowerCase()) ? dir0.replace(/\s+-\s+/g, ", ") : dir0) : "";
  const h1 = nb($("h1").first().text() || "");
  const titulo = h1 || `${m[2].replace(/-/g, " ")} en venta en ${zona}`;

  // números
  const terreno = num(sup["Terreno"]), cub = num(sup["Cubierta"] ?? det["Superficie cubierta"]), semi = num(sup["Semicubierta"]), desc = num(sup["Descubierta"]);
  const total = num(sup["Total Construido"] ?? det["Total construido"]);
  const amb = num(basica["Ambientes"]), dorm = num(basica["Dormitorios"] ?? det["Dormitorios"]), banos = num(basica["Baños"] ?? det["Baños"]), coch = num(basica["Cocheras"]);
  const antRaw = basica["Antigüedad"] || det["Antigüedad"] || "";
  const antiguedad = /^\d+$/.test(antRaw) ? `${antRaw} años` : oracion(antRaw);
  const enConstruccion = adicionales.some((x) => /en construcci/i.test(x)) || /construcci/i.test(antRaw);
  const todo = [...servicios, ...destacados].map((x) => x.toLowerCase());
  const registro = {
    id, epicId, url, tipo, titulo, zona, localidad, direccion, precio,
    terreno, cubierta: cub, semicubierta: semi, descubierta: desc, total,
    ambientes: amb, dormitorios: dorm, banos, cocheras: coch,
    antiguedad: antiguedad || null,
    orientacion: basica["Orientación"] || null,
    zonificacion: basica["Zonificación"] ? oracion(basica["Zonificación"]) : null,
    estrenar: enConstruccion || /estrenar/i.test(antRaw),
    enConstruccion,
    pileta: todo.some((x) => /pileta|piscina/.test(x)),
    cochera: (coch || 0) > 0 || todo.some((x) => /cochera/.test(x)),
    servicios: servicios.slice(0, 12), destacados: destacados.slice(0, 12)
  };
  return { registro };
}
