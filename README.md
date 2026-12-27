# Entrenacocos

Juegos de lógica (Boomdoku y Sudoku). Web estática sin compilación, con ranking global en Cloudflare D1.
https://entrenacocos.pages.dev/

    public/            lo que se publica
      index.html       portada
      boomdoku/  sudoku/
      theme.css  common.js  ranking.js  404.html
    functions/api/scores.js   API del ranking
    wrangler.jsonc     proyecto y base de datos D1 (binding `entrenacocos`)

## Cloudflare Pages
| Ajuste | Valor |
|---|---|
| Framework preset | None |
| Build command | (vacío) |
| Build output directory | `public` |
| Root directory | (vacío, la raíz del repo) |

El binding de la base de datos sale de `wrangler.jsonc`; no hay que crearlo en el panel.
La tabla se crea sola en la primera petición. Las funciones no funcionan subiendo un zip a mano:
publica desde Git o con `npx wrangler pages deploy`.

## Probar en local (con una base de datos de prueba)
    npx wrangler pages dev

## Moderar el ranking
    npx wrangler d1 execute entrenacocos --remote --command "DELETE FROM scores WHERE name = 'apodo'"

## Límites conocidos
El tiempo lo envía el navegador, así que se puede falsear. No hay filtro de apodos ni límite de peticiones.
