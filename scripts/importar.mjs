// Importador diario: lee TODAS las publicaciones en venta de la web de Epic (nunca alquileres) y escribe data/catalogo.json.
// Uso:  node scripts/importar.mjs                 (importación normal)
//       node scripts/importar.mjs --simulacro     (muestra qué haría, sin escribir nada)
//       node scripts/importar.mjs --max=10        (solo las primeras 10, para probar)
//       node scripts/importar.mjs --diagnostico=URL   (muestra cómo se lee UNA ficha, para depurar)
import fs from "node:fs";
import path from "node:path";
import { RAIZ, leerJSON } from "./lib/datos.mjs";
import { descubrir, pedir, parsearFicha, lineas } from "./lib/epic.mjs";

const arg = (k) => (process.argv.find((a) => a.startsWith("--" + k + "=")) || "").split("=").slice(1).join("=");
const flag = (k) => process.argv.includes("--" + k);
const hoy = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" })).toISOString().slice(0, 10);
const log = (...a) => console.log(...a);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const escribir = (rel, obj) => fs.writeFileSync(path.join(RAIZ, rel), JSON.stringify(obj, null, 1));

if (arg("diagnostico")) {
  const url = arg("diagnostico");
  const html = await pedir(url);
  if (!html) { console.error("La página no existe (404)."); process.exit(1); }
  const L = lineas(html);
  log(`Líneas de texto leídas: ${L.length}\n--- primeras 60 ---\n${L.slice(0, 60).join("\n")}\n--- resultado ---`);
  log(JSON.stringify(parsearFicha(html, url), null, 1));
  process.exit(0);
}

log(`Importación ${hoy}${flag("simulacro") ? " (SIMULACRO: no se escribe nada)" : ""}`);
const prev = leerJSON("data/catalogo.json", { propiedades: [] });
const prevMap = new Map(prev.propiedades.map((p) => [p.id, p]));
const hayBase = prev.propiedades.length > 0;

log("1) Buscando publicaciones en venta...");
const { urls: todas } = await descubrir(log);
let urls = todas;
if (arg("max")) urls = urls.slice(0, +arg("max"));
log(`   Encontradas: ${todas.length}${arg("max") ? ` (se procesan ${urls.length})` : ""}`);
if (todas.length < 50 && !arg("max")) { console.error("✖ Se encontraron muy pocas publicaciones (¿cambió la web de Epic?). No se modifica nada."); process.exit(1); }

log("2) Leyendo cada ficha...");
const ok = [], fallas = [];
let i = 0;
async function worker() {
  while (i < urls.length) {
    const u = urls[i++];
    try {
      const html = await pedir(u);
      if (!html) { fallas.push({ url: u, motivo: "404: ya no existe" }); continue; }
      const r = parsearFicha(html, u);
      if (r.error) fallas.push({ url: u, motivo: r.error }); else ok.push(r.registro);
    } catch (e) { fallas.push({ url: u, motivo: e.message }); }
    await dormir(250);
    if (i % 25 === 0) log(`   ${i}/${urls.length}`);
  }
}
await Promise.all([worker(), worker(), worker()]);
log(`   Leídas bien: ${ok.length} · con problemas: ${fallas.length}`);
fallas.slice(0, 10).forEach((f) => log(`   - ${f.url.split("/p/")[1]?.slice(0, 70)} → ${f.motivo}`));

// controles de seguridad: ante la duda, se conserva lo anterior
if (ok.length < 20) { console.error("✖ Se pudieron leer muy pocas fichas. No se modifica nada."); process.exit(1); }
if (!arg("max") && prev.propiedades.length >= 50 && ok.length < prev.propiedades.length * 0.7) { console.error(`✖ Se leyeron ${ok.length} fichas contra ${prev.propiedades.length} de la última vez. No se modifica nada.`); process.exit(1); }

// historial: altas y bajas de precio
const nuevas = [], bajas = [], subas = [];
for (const r of ok) {
  const p = prevMap.get(r.id);
  if (!hayBase) continue;
  if (!p) { r.alta = hoy; nuevas.push(r.id); continue; }
  if (p.alta) r.alta = p.alta;
  if (p.precio && r.precio && r.precio < p.precio) { r.precioAnterior = p.precio; r.bajoEl = hoy; bajas.push(`${r.id}: ${p.precio} → ${r.precio}`); }
  else if (p.precio && r.precio && r.precio > p.precio) subas.push(`${r.id}: ${p.precio} → ${r.precio}`);
  else if (p.precioAnterior && p.bajoEl && r.precio === p.precio && (Date.parse(hoy) - Date.parse(p.bajoEl)) / 864e5 <= 45) { r.precioAnterior = p.precioAnterior; r.bajoEl = p.bajoEl; }
}
// salidas: propiedades que estaban publicadas ayer y hoy ya no (no significa que se vendieron: pueden estar alquiladas, pausadas o dadas de baja)
const okIds = new Set(ok.map((r) => r.id));
const fallaSinBorrar = new Set(fallas.filter((f) => !String(f.motivo).startsWith("404")).map((f) => f.url));
const retiradasHoy = [];
if (hayBase && !arg("max")) {
  for (const p of prev.propiedades) {
    if (okIds.has(p.id) || fallaSinBorrar.has(p.url)) continue;
    retiradasHoy.push({
      id: p.id, epicId: p.epicId, url: p.url, tipo: p.tipo, titulo: p.titulo, zona: p.zona, localidad: p.localidad, direccion: p.direccion,
      ultimoPrecio: p.precio, precioAnterior: p.precioAnterior ?? null, terreno: p.terreno, cubierta: p.cubierta, total: p.total,
      ambientes: p.ambientes, dormitorios: p.dormitorios, banos: p.banos, cocheras: p.cocheras, antiguedad: p.antiguedad,
      publicadaDesde: p.alta ?? null, retiradaEl: hoy, estado: "salió de publicación",
    });
  }
}
ok.sort((a, b) => a.tipo.localeCompare(b.tipo) || (a.precio ?? 1e12) - (b.precio ?? 1e12));

const porTipo = {};
ok.forEach((r) => (porTipo[r.tipo] = (porTipo[r.tipo] || 0) + 1));
log("3) Resumen:");
log(`   En venta ahora: ${ok.length} → ${Object.entries(porTipo).map(([t, n]) => `${n} ${t}`).join(", ")}`);
log(hayBase ? `   Nuevas: ${nuevas.length} · Bajas de precio: ${bajas.length} · Subas de precio: ${subas.length} · Salieron: ${retiradasHoy.length}` : "   (primera importación: no se calculan altas ni bajas de precio todavía)");
if (flag("simulacro") || arg("max")) { log("Prueba: no se escribió nada."); process.exit(0); }

const cambio = JSON.stringify(ok) !== JSON.stringify(prev.propiedades);
if (cambio) escribir("data/catalogo.json", { generado: hoy, origen: "importador", propiedades: ok });
if (hayBase) {
  // archivo acumulativo de salidas (se agrega cada día; si una propiedad vuelve a publicarse, se quita)
  const hist = leerJSON("data/retiradas.json", { retiradas: [] });
  const previas = hist.retiradas.filter((x) => !okIds.has(x.id) && !(x.retiradaEl === hoy));
  escribir("data/retiradas.json", { actualizado: hoy, nota: "Propiedades que dejaron de figurar publicadas en Epic. No significa que se vendieron. El último precio publicado no es el precio de cierre.", retiradas: [...previas, ...retiradasHoy] });
}
escribir("data/ultima-importacion.json", { fecha: hoy, publicadas: ok.length, porTipo, conProblemas: fallas.length, fallas: fallas.slice(0, 40), nuevas, bajas, subas, retiradas: retiradasHoy.map((r) => `${r.id}: ${r.titulo} | ${r.ultimoPrecio}`) });
log(cambio ? "✔ data/catalogo.json actualizado." : "✔ Sin cambios respecto de ayer.");
