# Catálogo de Epic para el asistente de IA

Lee todos los días la web de epicrealestate.com.ar y arma archivos de texto con **todas las propiedades en venta** (casas, departamentos, lotes, PH, campos, chacras, locales y demás). **No incluye alquileres, ni anuales ni temporarios.**

Es independiente de la vitrina web (`epic-vitrina`): no comparte archivos ni publicaciones con ella.

## Cómo funciona
1. `.github/workflows/actualizar.yml` corre todos los días a las 12:00 (hora de Argentina): `importar.mjs` lee la web y escribe `data/catalogo.json`; `generar.mjs` arma los archivos de `docs/`.
2. `apps-script/Actualizar.gs` (Google Apps Script en tu Drive) copia cada archivo de `docs/` a un Google Doc en la carpeta "Catálogo IA Epic", todos los días a las 12:40. No usa IA ni tokens.
3. El asistente de WhatsApp Business lee primero `00-indice` y abre solo el atajo que corresponde.

## Archivos de docs/
- `00-indice`: mapa, reglas de uso y lista de atajos.
- Por tipo y precio: `casas-*`, `departamentos-*`, `lotes-*`; por dormitorios; por zona (`zona-*`); otros tipos (`ph`, `campos`, `locales`...).
- Temáticos: `tema-con-pileta-*`, `tema-con-cochera-*`, `tema-bajaron-de-precio`, `tema-nuevas`, `tema-a-estrenar-o-en-construccion-*`.
- `catalogo-completo`: todo, con detalle.

## Comandos (opcional, en tu compu; requiere Node.js 20 o más)
- `npm install` una vez. `npm run importar -- --simulacro` prueba sin guardar. `npm run generar` arma `docs/`.
- Para depurar una ficha: `node scripts/importar.mjs --diagnostico=URL`.

## Seguridad
Los controles de `importar.mjs` frenan la actualización si se leen muy pocas fichas (por ejemplo si cambia la web de Epic) y conservan lo del día anterior.
