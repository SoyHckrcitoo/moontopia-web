# MoontopiaSMP — Tienda web

Tienda de SoyHckrcitoo para MoontopiaSMP: rangos, kits y llaves pagando con
dinero del juego o puntos de misiones. Sin dinero real y sin dependencias
(Node >= 18, solo librería estándar).

## Cómo funciona

1. En Minecraft el jugador escribe `/web`: el servidor genera un código y lo
   registra en esta web (`POST /api/link/register`, con secreto).
2. El jugador mete su nombre + código en la web y queda vinculado (cookie).
3. Compra un artículo → la web le da un código de canje.
4. En el juego escribe `/canje CODIGO`: el servidor valida el código contra
   `POST /api/redeem`, **cobra ahí** (dinero o puntos), entrega el rango/kit/
   llave, lo anuncia en el chat y confirma con `POST /api/redeem/confirm`.

El cobro pasa en el juego a propósito: la web solo guarda una foto del saldo,
así nunca se puede duplicar dinero desde el navegador.

## Local

```bash
cp .env.example .env   # pon tus secretos
MC_API_SECRET=... SESSION_SECRET=... npm start
```

## Publicar

- **GitHub** (cuenta SoyHckrcitoo): crear repo público `moontopia-web` y subir
  esta carpeta. No subir `.env` ni `data.json` (ya están en `.gitignore`).
- **Render**: New → Blueprint (usa `render.yaml`) o Web Service desde el repo,
  build `npm install --omit=dev`, start `npm start`. Render genera
  `MC_API_SECRET` y `SESSION_SECRET` solo; el valor de `MC_API_SECRET` hay que
  copiarlo también en la config del servidor de Minecraft.
- Ojo: en el plan gratis de Render el disco es efímero: `data.json` se pierde
  al redeploy/reinicio (vínculos y códigos pendientes). Para producción de
  verdad, mover `DATA_FILE` a un disco persistente o base de datos.

## Integración Minecraft

Ver `docs/INTEGRACION-MINECRAFT.md`: endpoints, secreto y qué tienen que hacer
`/web` y `/canje` en el servidor (Skript vanilla no hace HTTP: hace falta un
addon tipo reqn o un plugin pequeño; está explicado ahí, sin vender humo).
