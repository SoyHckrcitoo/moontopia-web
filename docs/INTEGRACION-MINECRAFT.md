# Integración con MoontopiaSMP

La web expone una API para el servidor. Todas las llamadas del juego llevan la
cabecera `x-mc-secret: <MC_API_SECRET>` (el mismo valor que en Render).

## Endpoints

### `POST /api/link/register` — lo llama `/web`
Body: `{ "player": "SoyHckrcitoo", "dinero": 12345, "misiones": 320, "rango": "owner" }`
Devuelve: `{ "codigo": "ABC234", "caducaMin": 10 }` → se le enseña al jugador
en el chat con el enlace de la tienda. También sincroniza su saldo.

### `POST /api/player/sync`
Mismo body, sin código: refresca saldo/puntos/rango (p. ej. al entrar).

### `POST /api/redeem` — lo llama `/canje CODIGO`
Body: `{ "codigo": "ABCD2345", "player": "SoyHckrcitoo" }`
Devuelve: `{ itemId, itemName, tipo, pago, precio, anuncio }` o error
(no existe / ya usado / es de otro jugador).

### `POST /api/redeem/confirm`
Tras cobrar + entregar + anunciar. Marca el código como entregado (un solo uso).

## Qué tiene que hacer el servidor

`/web`:
1. Leer saldo Vault/Essentials y puntos de misiones del jugador.
2. `POST /api/link/register` y enseñarle el código + URL de la tienda.

`/canje <codigo>`:
1. `POST /api/redeem`. Si error, enseñarlo y parar.
2. Comprobar saldo real en el juego; si no llega, avisar y NO confirmar
   (el código sigue válido para cuando tenga saldo).
3. Cobrar (`pago` = `dinero` o `misiones`, cantidad `precio`).
4. Entregar según `itemId`:
   - `rango-*`: LuckPerms `parent add` del grupo + quitar rangos comprables
     inferiores y default (igual que `rangos_tienda.sk`, sin tocar staff).
   - `kit-*`: entregar el kit de ese rango sin cooldown.
   - `key-*`: dar la llave de crate correspondiente.
5. Anunciar en chat el texto `anuncio` que devuelve la API.
6. `POST /api/redeem/confirm`.

## Requisito honesto

Skript vanilla no puede hacer peticiones HTTP. Para que `/web` y `/canje`
hablen con la web hace falta una de estas:
- addon de Skript con HTTP (p. ej. reqn), o
- un plugin pequeño propio (Java) que haga las 4 llamadas.

Sin eso, la web funciona pero el vínculo/canje no se completa. No hay atajo:
cualquier código que se invente en el juego sin validar contra la web se
puede falsificar.
