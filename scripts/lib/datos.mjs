import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const leerJSON = (rel, porDefecto) => {
  const f = path.join(RAIZ, rel);
  if (!fs.existsSync(f)) { if (porDefecto !== undefined) return porDefecto; throw new Error("Falta el archivo " + rel); }
  return JSON.parse(fs.readFileSync(f, "utf8"));
};
