// Generador: toma data/catalogo.json y escribe en docs/ los archivos de texto para el asistente de IA:
// un índice (lo primero que lee), atajos prearmados por tipo, precio, zona y tema, y el catálogo completo.
import fs from "node:fs";
import path from "node:path";
import { RAIZ, leerJSON } from "./lib/datos.mjs";

const DOCS = path.join(RAIZ, "docs");
const { generado, propiedades } = leerJSON("data/catalogo.json");
const hoyMs = Date.parse(generado);
const fmt = (n) => "USD " + Math.round(n).toLocaleString("es-AR");
const m2 = (n) => (n >= 20000 ? `${Math.round(n / 100) / 100} ha`.replace(".", ",") : n ? `${Number.isInteger(n) ? n : String(Math.round(n * 10) / 10).replace(".", ",")} m²` : null);
const plural = (n, a, b) => (n === 1 ? `${n} ${a}` : `${n} ${b}`);
const norm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// nombre de zona a mostrar (evita ambigüedades como "Centro")
const zonaVista = (p) => (p.localidad && p.localidad !== "Costa Atlántica" && norm(p.localidad) !== norm(p.zona) ? `${p.zona} (${p.localidad})` : p.zona);

const dirSola = (p) => { const d = (p.direccion || "").trim(); const z = p.zona; return norm(d).startsWith(norm(z)) ? d.slice(z.length).replace(/^[\s,·-]+/, "") : d; };
function linea(p) {
  const med = [p.terreno && `terreno ${m2(p.terreno)}`, (p.total || p.cubierta) && `construido ${m2(p.total || p.cubierta)}`].filter(Boolean).join(", ");
  const amb = [p.dormitorios != null && plural(p.dormitorios, "dormitorio", "dormitorios"), p.banos != null && plural(p.banos, "baño", "baños"), p.ambientes && !p.dormitorios && plural(p.ambientes, "ambiente", "ambientes")].filter(Boolean).join(", ");
  const extra = [p.pileta && "pileta", p.cochera && "cochera", p.enConstruccion ? "en construcción" : p.estrenar ? "a estrenar" : p.antiguedad && `antigüedad ${p.antiguedad}`, p.precioAnterior && "bajó de precio"].filter(Boolean).join(", ");
  return `- [${p.id}] ${p.titulo} | ${p.precio ? fmt(p.precio) : "Precio a consultar"} | ${zonaVista(p)}${dirSola(p) ? ", " + dirSola(p) : ""} | ${[med, amb, extra].filter(Boolean).join(" | ")} | ${p.url}`;
}

const archivos = []; // {nombre, titulo, uso, items}
// El conjunto de archivos es FIJO: siempre se generan los mismos nombres, aunque estén vacíos.
// Así la selección de archivos que se hace una sola vez en Meta nunca queda desactualizada.
function agregar(nombre, titulo, uso, items, nota = "") {
  archivos.push({ nombre, titulo, uso, nota, items: [...items].sort((a, b) => (a.precio ?? 1e12) - (b.precio ?? 1e12)) });
}
const de = (tipo) => propiedades.filter((p) => p.tipo === tipo);
const entre = (lista, a, b) => lista.filter((p) => p.precio != null && p.precio >= a && p.precio < b);

// --- por tipo y precio ---
const BANDAS = {
  casa: [[0, 150e3, "hasta-150mil", "hasta USD 150.000"], [150e3, 300e3, "150mil-a-300mil", "de USD 150.000 a USD 300.000"], [300e3, 500e3, "300mil-a-500mil", "de USD 300.000 a USD 500.000"], [500e3, 1e12, "mas-de-500mil", "más de USD 500.000"]],
  departamento: [[0, 100e3, "hasta-100mil", "hasta USD 100.000"], [100e3, 200e3, "100mil-a-200mil", "de USD 100.000 a USD 200.000"], [200e3, 350e3, "200mil-a-350mil", "de USD 200.000 a USD 350.000"], [350e3, 1e12, "mas-de-350mil", "más de USD 350.000"]],
  lote: [[0, 50e3, "hasta-50mil", "hasta USD 50.000"], [50e3, 100e3, "50mil-a-100mil", "de USD 50.000 a USD 100.000"], [100e3, 200e3, "100mil-a-200mil", "de USD 100.000 a USD 200.000"], [200e3, 1e12, "mas-de-200mil", "más de USD 200.000"]]
};
const NOMBRE = { casa: ["Casas", "casas"], departamento: ["Departamentos", "departamentos"], lote: ["Lotes", "lotes"] };
for (const [tipo, bandas] of Object.entries(BANDAS)) {
  for (const [a, b, slug, txt] of bandas) {
    agregar(`${NOMBRE[tipo][1]}-${slug}`, `${NOMBRE[tipo][0]} en venta ${txt}`, `Para preguntas de ${NOMBRE[tipo][1]} con ese presupuesto.`, entre(de(tipo), a, b));
  }
}
// departamentos por dormitorios
const deptos = de("departamento");
agregar("departamentos-monoambiente-y-1-dormitorio", "Departamentos de monoambiente y de 1 dormitorio", "Para quien busca algo chico: monoambiente o 1 dormitorio.", deptos.filter((p) => (p.dormitorios ?? 9) <= 1 || p.ambientes === 1));
agregar("departamentos-2-dormitorios", "Departamentos de 2 dormitorios", "Para quien busca 2 dormitorios.", deptos.filter((p) => p.dormitorios === 2));
agregar("departamentos-3-o-mas-dormitorios", "Departamentos de 3 o más dormitorios", "Para quien busca 3 dormitorios o más.", deptos.filter((p) => p.dormitorios >= 3));
// casas por dormitorios
const casas = de("casa");
agregar("casas-1-o-2-dormitorios", "Casas de 1 o 2 dormitorios", "Casas chicas o medianas.", casas.filter((p) => p.dormitorios >= 1 && p.dormitorios <= 2));
agregar("casas-3-dormitorios", "Casas de 3 dormitorios", "Casas de 3 dormitorios.", casas.filter((p) => p.dormitorios === 3));
agregar("casas-4-o-mas-dormitorios", "Casas de 4 o más dormitorios", "Casas grandes.", casas.filter((p) => p.dormitorios >= 4));

// --- otros tipos (una sola lista por tipo) ---
const OTROS = [["ph", "PH", "ph"], ["campo", "Campos", "campos"], ["chacra", "Chacras", "chacras"], ["local", "Locales comerciales", "locales"], ["hotel", "Hoteles", "hoteles"], ["fondo de comercio", "Fondos de comercio", "fondos-de-comercio"], ["galpón", "Galpones", "galpones"], ["depósito", "Depósitos", "depositos"], ["nave industrial", "Naves industriales", "naves-industriales"]];
for (const [t, tit, slug] of OTROS) agregar(`${slug}`, `${tit} en venta`, `Para preguntas sobre ${tit.toLowerCase()}.`, de(t));

// --- por zona (las zonas con 8 o más propiedades tienen archivo propio) ---
const zonas = new Map();
for (const p of propiedades) { const z = zonaVista(p); (zonas.get(z) || zonas.set(z, []).get(z)).push(p); }
// Zonas con archivo propio: lista FIJA (no cambia según la cantidad de propiedades). Cualquier otra zona va a "otras zonas".
const ZONAS_FIJAS = ["Álamos (Pinamar)", "Centro (Pinamar)", "Costa Esmeralda", "El Salvaje · Chacras Marítimas (Villa Gesell)", "Mar de las Pampas", "Northbeach (Pinamar)", "Pinamar Norte (Pinamar)", "Pinamar", "Sur Playa (Pinamar)", "Valeria del Mar", "Villarobles"];
const slugZona = (z) => norm(z).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const zonasGrandes = ZONAS_FIJAS.map((z) => [z, zonas.get(z) || []]);
for (const [z, l] of zonasGrandes) agregar(`zona-${slugZona(z)}`, `Propiedades en venta en ${z}`, `Para preguntas sobre ${z}, de cualquier tipo.`, l);
const chicas = [...zonas.entries()].filter(([z]) => !ZONAS_FIJAS.includes(z)).flatMap(([, l]) => l);
agregar("zona-otras-zonas", "Propiedades en venta en otras zonas", "Zonas con pocas propiedades; cada línea indica la zona.", chicas, "Zonas con pocas propiedades; cada línea indica la zona.");

// --- temáticos ---
const conPrecio = propiedades.filter((p) => p.precio != null);
const porTipoTema = (slug, titulo, uso, filtro, tipos) => { for (const t of tipos) agregar(`${slug}-${NOMBRE[t][1]}`, `${titulo} (${NOMBRE[t][1]})`, uso, propiedades.filter((p) => p.tipo === t && filtro(p)), uso); };
porTipoTema("tema-con-pileta", "Con pileta (propia o del edificio)", "Casas o departamentos con pileta.", (p) => p.pileta, ["casa", "departamento"]);
porTipoTema("tema-con-cochera", "Con cochera", "Casas o departamentos con cochera.", (p) => p.cochera, ["casa", "departamento"]);
porTipoTema("tema-a-estrenar-o-en-construccion", "A estrenar o en construcción", "Para quien busca algo nuevo o en obra.", (p) => p.estrenar || p.enConstruccion, ["casa", "departamento", "lote"].filter((t) => t !== "lote"));
agregar("tema-bajaron-de-precio", "Propiedades que bajaron de precio en los últimos 45 días", "Oportunidades: bajaron de precio hace poco.", propiedades.filter((p) => p.precioAnterior), "Oportunidades: bajaron de precio hace poco.");
agregar("tema-nuevas", "Propiedades publicadas en los últimos 15 días", "Novedades recientes.", propiedades.filter((p) => p.alta && (hoyMs - Date.parse(p.alta)) / 864e5 <= 15), "Novedades recientes.");

// --- escritura ---
// Control: el conjunto de archivos tiene que ser siempre el mismo (si cambia, hay que volver a marcarlos en Meta).
const ARCHIVOS_ESPERADOS = 47;
if (archivos.length !== ARCHIVOS_ESPERADOS) throw new Error(`Se esperaban ${ARCHIVOS_ESPERADOS} archivos fijos y hay ${archivos.length}. No se modifica nada.`);
fs.rmSync(DOCS, { recursive: true, force: true });
fs.mkdirSync(DOCS, { recursive: true });
const cab = (t, uso, n) => `${t}\nActualizado: ${generado} · ${n} propiedades\nCuándo usar este archivo: ${uso}\nCada línea: [código] título | precio | zona y dirección | superficies, dormitorios, baños y extras | enlace a la ficha.\nLos precios están en dólares estadounidenses (USD) y pueden cambiar.\n\n`;
const VACIO = "Sin propiedades para este archivo en este momento. No ofrezcas nada de este archivo.";
for (const f of archivos) fs.writeFileSync(path.join(DOCS, `${f.nombre}.txt`), cab(f.titulo, f.uso, f.items.length) + (f.items.length ? f.items.map(linea).join("\n") : VACIO) + "\n");
const ordenTipos = ["casa", "departamento", "lote", "ph", "campo", "chacra", "local", "hotel", "fondo de comercio", "galpón", "depósito", "nave industrial"];
const completo = [...propiedades].sort((a, b) => ordenTipos.indexOf(a.tipo) - ordenTipos.indexOf(b.tipo) || a.zona.localeCompare(b.zona) || (a.precio ?? 1e12) - (b.precio ?? 1e12));
const detalle = (p) => [linea(p), p.servicios.length ? `  Servicios: ${p.servicios.join(", ")}` : null, p.destacados.length ? `  Características: ${p.destacados.join(", ")}` : null, p.orientacion ? `  Orientación: ${p.orientacion}` : null].filter(Boolean).join("\n");
fs.writeFileSync(path.join(DOCS, "catalogo-completo.txt"), cab("Catálogo completo de propiedades en venta de Epic Real Estate", "Para el detalle de una propiedad puntual o cuando ningún atajo alcanza.", propiedades.length) + completo.map(detalle).join("\n") + "\n");

// --- índice ---
const porTipo = ordenTipos.map((t) => [t, de(t).length]).filter(([, n]) => n);
const idx = [];
idx.push("ÍNDICE DEL CATÁLOGO DE EPIC REAL ESTATE (propiedades en venta)");
idx.push(`Actualizado: ${generado} · ${propiedades.length} propiedades en venta (${conPrecio.length} con precio publicado)`);
idx.push("");
idx.push("CÓMO USAR ESTE ÍNDICE");
idx.push("1. Leé siempre este índice primero y abrí solo el archivo que corresponde a la pregunta; no recorras todo el catálogo.");
idx.push("2. Si la pregunta combina criterios (por ejemplo casa de 3 dormitorios hasta USD 300.000 en Pinamar Norte), abrí el archivo por tipo y precio y filtrá ahí por zona y dormitorios.");
idx.push("3. Si ningún atajo alcanza, usá catalogo-completo.");
idx.push("4. Compartí siempre el enlace de la ficha. No inventes datos: si algo no figura, decí que Nahuel lo confirma.");
idx.push("5. Solo se informan propiedades EN VENTA. Nahuel no trabaja alquileres (ni anuales ni temporarios): no des información ni precios de alquiler.");
idx.push("");
idx.push("CANTIDAD POR TIPO");
porTipo.forEach(([t, n]) => idx.push(`- ${t}: ${n}`));
idx.push("");
idx.push("ATAJOS (nombre del archivo → cuándo usarlo)");
for (const f of archivos) idx.push(`- ${f.nombre} (${f.items.length}) → ${f.titulo}${f.nota ? ". " + f.nota : ""}${f.items.length ? "" : " (vacío por ahora)"}`);
idx.push("- catalogo-completo → todas las propiedades con detalle.");
idx.push("");
idx.push("ZONAS CON ARCHIVO PROPIO");
zonasGrandes.forEach(([z, l]) => idx.push(`- ${z}: ${l.length} → zona-${slugZona(z)}`));
fs.writeFileSync(path.join(DOCS, "00-indice.txt"), idx.join("\n") + "\n");
console.log(`Generados ${archivos.length + 2} archivos en docs/ para ${propiedades.length} propiedades.`);
