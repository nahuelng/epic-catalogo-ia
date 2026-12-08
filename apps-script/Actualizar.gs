/**
 * Actualiza en tu Drive los Docs del catálogo de Epic para el asistente de IA.
 * Copia cada archivo de la carpeta docs/ del repositorio nahuelng/epic-catalogo-ia a un Google Doc
 * con el mismo nombre, dentro de la carpeta "Catálogo IA Epic" (la crea si no existe).
 * No usa tokens de IA: corre dentro de Google.
 *
 * Configuración (una sola vez):
 *  1. Propiedades del script (Configuración del proyecto > Propiedades del script): GITHUB_TOKEN = token de solo lectura.
 *  2. Ejecutá la función  actualizarCatalogo  una vez y aceptá los permisos.
 *  3. Ejecutá  crearDisparadorDiario  una vez: queda programado todos los días a las 12:40 (hora de Argentina).
 */
var REPO = "nahuelng/epic-catalogo-ia";
var RAMA = "main";
var CARPETA = "Catálogo IA Epic";

function actualizarCatalogo() {
  var token = PropertiesService.getScriptProperties().getProperty("GITHUB_TOKEN");
  var cab = { "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (token) cab["Authorization"] = "Bearer " + token;

  var lista = JSON.parse(UrlFetchApp.fetch("https://api.github.com/repos/" + REPO + "/contents/docs?ref=" + RAMA, { headers: cab }).getContentText());
  var archivos = lista.filter(function (f) { return f.type === "file" && /\.txt$/.test(f.name); });
  if (archivos.length < 5) throw new Error("Se encontraron muy pocos archivos en docs/. No se modifica nada.");

  var carpeta = obtenerCarpeta_();
  var existentes = {};
  var it = carpeta.getFiles();
  while (it.hasNext()) { var f = it.next(); existentes[f.getName()] = f; }

  var vigentes = {};
  archivos.forEach(function (a) {
    var nombre = a.name.replace(/\.txt$/, "");
    vigentes[nombre] = true;
    var texto = UrlFetchApp.fetch(a.download_url ? a.download_url : a.url, { headers: Object.assign({}, cab, { "Accept": "application/vnd.github.raw" }) }).getContentText("UTF-8");
    var doc;
    if (existentes[nombre]) doc = DocumentApp.openById(existentes[nombre].getId());
    else { doc = DocumentApp.create(nombre); DriveApp.getFileById(doc.getId()).moveTo(carpeta); }
    doc.getBody().setText(texto);
    doc.saveAndClose();
  });

  // Los archivos son siempre los mismos (se actualizan por dentro, conservando su identidad), así Meta no pierde la selección.
  // Nunca se borra ni se manda a la papelera nada automáticamente; solo se avisa en el registro.
  Object.keys(existentes).forEach(function (n) { if (!vigentes[n]) Logger.log("Aviso: el Doc '" + n + "' ya no está en el repositorio y no se actualiza."); });
  Logger.log("Catálogo actualizado: " + archivos.length + " documentos.");
}

function obtenerCarpeta_() {
  var c = DriveApp.getFoldersByName(CARPETA);
  return c.hasNext() ? c.next() : DriveApp.createFolder(CARPETA);
}

function crearDisparadorDiario() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "actualizarCatalogo") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("actualizarCatalogo").timeBased().everyDays(1).atHour(12).nearMinute(40).inTimezone("America/Argentina/Buenos_Aires").create();
}
