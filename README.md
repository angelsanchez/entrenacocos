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

## Boomdoku: tableros
| Nivel | Tamaño | Origen |
|---|---|---|
| Fácil | 5 × 5 | se genera al momento |
| Media | 10 × 10 | banco `boards.js` |
| Difícil | 12 × 12 | banco `boards.js` |

Todos tienen un color de una sola casilla y se resuelven sin suposiciones: casilla única, color encerrado
en una línea, casilla que dejaría sin sitio a un color pequeño y grupos de 2 o 3 colores y líneas.
Las reglas de cada nivel están en `LEVELS`, al principio de `generator.js`; si las cambias, hay que
regenerar `boards.js`. La espera para ofrecer la pista es `HINT_AFTER`, al principio de `game.js`.

## Perfiles y récords
La portada de cada juego muestra el récord global y el personal del nivel elegido. Cada jugador elige un
animal y un apodo; la lista de animales está en `public/ranking.js` y en `functions/api/scores.js`
(hay que cambiarla en los dos sitios). La columna `avatar` se añade sola a una base de datos ya creada.

## Límites conocidos
El tiempo lo envía el navegador, así que se puede falsear. No hay filtro de apodos ni límite de peticiones.
