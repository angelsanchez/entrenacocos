# Entrenacocos

Juegos de lógica (Boomdoku y Sudoku). Web estática sin compilación, con ranking global en Cloudflare D1.
https://entrenacocos.pages.dev/

    public/            lo que se publica
      index.html       portada
      boomdoku/  sudoku/
      theme.css  common.js  ui.js  ranking.js  howto.js  404.html
                   (los pasos de "Cómo se juega" están en el steps.js de cada juego)
      fonts/       tipografías (licencia OFL, ver fonts/LICENSE.txt)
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
Las tablas se crean solas en la primera petición. Las funciones no funcionan subiendo un zip a mano:
publica desde Git o con `npx wrangler pages deploy`.

## Probar en local (con una base de datos de prueba)
    npx wrangler pages dev

## Moderar el ranking
    npx wrangler d1 execute entrenacocos --remote --command "DELETE FROM records WHERE name_key = 'apodo en minúsculas'"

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

## Ranking
Funciona como el de una máquina recreativa. Todos los tiempos viven en la base de datos; en el dispositivo
solo se recuerda el apodo y el avatar (además de la partida a medias y los ajustes de sonido y vibración).

- Un jugador es su apodo, sin distinguir mayúsculas. El avatar no cuenta.
- Hay un solo registro por apodo, juego y nivel: el mejor tiempo.
- La portada y la pantalla de victoria muestran el podio; el top 20 está en una ventana aparte.
- El apodo y el avatar se piden al ganar la primera partida y se cambian desde la cabecera.

La tabla es `records`. La primera petición importa los tiempos de la tabla antigua `scores`
(el mejor de cada apodo) y la deja intacta como copia de seguridad.
La lista de animales está en `public/ranking.js` y en `functions/api/scores.js` (cambiarla en los dos).

## Límites conocidos
El tiempo lo envía el navegador, así que se puede falsear. No hay filtro de apodos ni límite de peticiones.
Sin contraseñas: quien escriba un apodo que ya existe juega como ese jugador (puede mejorar su marca
y cambiar su avatar). Si al ganar no hay conexión y se sale de la pantalla, ese tiempo se pierde.
