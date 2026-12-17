// MoontopiaSMP web tienda — Node sin dependencias.
// Flujo: en Minecraft /web genera código -> el servidor MC lo registra aquí
// (POST /api/link/register con MC_API_SECRET) -> el jugador lo mete en la web
// -> compra -> recibe código /canje -> en el juego /canje valida contra
// POST /api/redeem, cobra, entrega y anuncia en chat. El cobro real pasa en
// el juego, así la web nunca puede duplicar dinero.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const catalog = require('./catalog');

const PORT = process.env.PORT || 3000;
const MC_SECRET = process.env.MC_API_SECRET || '';
const SESSION_SECRET = process.env.SESSION_SECRET || 'dev-only-change-me';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
if (!MC_SECRET) console.warn('AVISO: MC_API_SECRET sin poner; la API de Minecraft queda cerrada.');

let db = { links: {}, players: {}, orders: {} };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch {}
const save = () => { try { fs.writeFileSync(DATA_FILE, JSON.stringify(db)); } catch (e) { console.error('save', e.message); } };

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const now = () => Date.now();
const code = (n=6) => Array.from(crypto.randomBytes(n)).map(b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
const hmac = s => crypto.createHmac('sha256', SESSION_SECRET).update(s).digest('hex');
const sessionFor = name => { const exp = now() + 7*864e5; const p = `${name}.${exp}`; return `${p}.${hmac(p)}`; };
function sessionName(req) {
  const m = (req.headers.cookie || '').match(/moon=([^;]+)/); if (!m) return null;
  const [name, exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!name || !exp || sig !== hmac(`${name}.${exp}`) || +exp < now()) return null;
  return name;
}
const hits = new Map();
function rateLimited(ip, max=60) {
  const t = now(), a = (hits.get(ip) || []).filter(x => t - x < 6e4);
  a.push(t); hits.set(ip, a); return a.length > max;
}
const json = (res, status, obj, extra={}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(JSON.stringify(obj));
};
const body = req => new Promise((resolve, reject) => {
  let s = '', n = 0;
  req.on('data', c => { n += c.length; if (n > 16384) reject(new Error('too big')); else s += c; });
  req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { reject(new Error('bad json')); } });
  req.on('error', reject);
});
const mcAuth = req => MC_SECRET && crypto.timingSafeEqual(
  Buffer.from((req.headers['x-mc-secret'] || '').padEnd(64).slice(0,64)),
  Buffer.from(MC_SECRET.padEnd(64).slice(0,64)));

const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.png':'image/png', '.jpg':'image/jpeg', '.svg':'image/svg+xml', '.ico':'image/x-icon' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress || '?';
  try {
    if (url.pathname.startsWith('/api/') && rateLimited(ip)) return json(res, 429, { error: 'Demasiadas peticiones, espera un minuto.' });

    if (req.method === 'GET' && url.pathname === '/api/catalog') return json(res, 200, { items: catalog });

    if (req.method === 'GET' && url.pathname === '/api/me') {
      const name = sessionName(req);
      if (!name) return json(res, 200, { linked: false });
      const p = db.players[name] || {};
      const orders = Object.values(db.orders).filter(o => o.player === name).sort((a,b)=>b.created-a.created).slice(0,10)
        .map(o => ({ item: o.itemName, pago: o.pago, precio: o.precio, estado: o.estado, codigo: o.estado === 'pendiente' ? o.codigo : null }));
      return json(res, 200, { linked: true, player: name, dinero: p.dinero ?? null, misiones: p.misiones ?? null, rango: p.rango || null, orders });
    }

    // --- API Minecraft (secreto) ---
    if (req.method === 'POST' && url.pathname.startsWith('/api/link/register')) {
      if (!mcAuth(req)) return json(res, 401, { error: 'secreto inválido' });
      const { player, dinero, misiones, rango } = await body(req);
      if (!NAME_RE.test(player || '')) return json(res, 400, { error: 'nombre inválido' });
      const c = code(6);
      db.links[c] = { player, exp: now() + 10*6e4 };
      db.players[player] = { dinero: +dinero || 0, misiones: +misiones || 0, rango: String(rango || ''), updated: now() };
      save(); return json(res, 200, { codigo: c, caducaMin: 10 });
    }
    if (req.method === 'POST' && url.pathname === '/api/player/sync') {
      if (!mcAuth(req)) return json(res, 401, { error: 'secreto inválido' });
      const { player, dinero, misiones, rango } = await body(req);
      if (!NAME_RE.test(player || '')) return json(res, 400, { error: 'nombre inválido' });
      db.players[player] = { dinero: +dinero || 0, misiones: +misiones || 0, rango: String(rango || ''), updated: now() };
      save(); return json(res, 200, { ok: true });
    }
    // El juego pregunta por un código /canje: devuelve qué entregar y cuánto cobrar.
    if (req.method === 'POST' && url.pathname === '/api/redeem') {
      if (!mcAuth(req)) return json(res, 401, { error: 'secreto inválido' });
      const { codigo, player } = await body(req);
      const o = Object.values(db.orders).find(x => x.codigo === String(codigo || '').toUpperCase());
      if (!o) return json(res, 404, { error: 'código no existe' });
      if (o.estado !== 'pendiente') return json(res, 409, { error: 'código ya usado' });
      if (o.player !== player) return json(res, 403, { error: 'ese código es de otro jugador' });
      return json(res, 200, { itemId: o.itemId, itemName: o.itemName, tipo: o.tipo, pago: o.pago, precio: o.precio,
        anuncio: `◆ ${o.player} ha comprado ${o.itemName} en la web de MoontopiaSMP ◆` });
    }
    // El juego confirma tras cobrar+entregar+anunciar.
    if (req.method === 'POST' && url.pathname === '/api/redeem/confirm') {
      if (!mcAuth(req)) return json(res, 401, { error: 'secreto inválido' });
      const { codigo, player } = await body(req);
      const o = Object.values(db.orders).find(x => x.codigo === String(codigo || '').toUpperCase());
      if (!o || o.player !== player) return json(res, 404, { error: 'código no existe' });
      if (o.estado !== 'pendiente') return json(res, 409, { error: 'código ya usado' });
      o.estado = 'entregado'; o.delivered = now(); save();
      return json(res, 200, { ok: true });
    }

    // --- Web jugador ---
    if (req.method === 'POST' && url.pathname === '/api/link') {
      const { player, codigo } = await body(req);
      const link = db.links[String(codigo || '').toUpperCase()];
      if (!NAME_RE.test(player || '') || !link || link.player !== player || link.exp < now())
        return json(res, 400, { error: 'Código no válido o caducado. En Minecraft escribe /web y usa el código nuevo.' });
      delete db.links[String(codigo).toUpperCase()]; save();
      return json(res, 200, { ok: true, player }, {
        'Set-Cookie': `moon=${encodeURIComponent(sessionFor(player))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${req.headers['x-forwarded-proto']==='https' ? '; Secure' : ''}` });
    }
    if (req.method === 'POST' && url.pathname === '/api/buy') {
      const name = sessionName(req);
      if (!name) return json(res, 401, { error: 'Vincula tu cuenta primero con /web en Minecraft.' });
      const { itemId, pago } = await body(req);
      const item = catalog.find(i => i.id === itemId);
      if (!item || !['dinero','misiones'].includes(pago)) return json(res, 400, { error: 'Artículo o pago no válido.' });
      const p = db.players[name];
      if (!p) return json(res, 400, { error: 'Sin datos de tu cuenta: escribe /web en Minecraft para sincronizar.' });
      const precio = item[pago];
      if ((p[pago] ?? 0) < precio) return json(res, 400, { error: `No te llega: tienes ${p[pago]} y cuesta ${precio} (${pago === 'dinero' ? '$ del juego' : 'puntos de misiones'}). El saldo se actualiza al usar /web.` });
      const pendientes = Object.values(db.orders).filter(o => o.player === name && o.estado === 'pendiente').length;
      if (pendientes >= 5) return json(res, 400, { error: 'Tienes 5 compras sin canjear. Usa /canje en el juego antes de comprar más.' });
      const o = { codigo: code(8), player: name, itemId: item.id, itemName: item.nombre, tipo: item.tipo,
                  pago, precio, estado: 'pendiente', created: now() };
      db.orders[o.codigo] = o; save();
      return json(res, 200, { ok: true, codigo: o.codigo, item: item.nombre, precio, pago,
        instruccion: `En Minecraft escribe: /canje ${o.codigo}` });
    }
    if (req.method === 'POST' && url.pathname === '/api/logout')
      return json(res, 200, { ok: true }, { 'Set-Cookie': 'moon=; Path=/; Max-Age=0' });

    // --- Estáticos ---
    if (req.method === 'GET') {
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      const full = path.join(__dirname, 'public', path.normalize(file));
      if (full.startsWith(path.join(__dirname, 'public')) && fs.existsSync(full) && fs.statSync(full).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
        return res.end(fs.readFileSync(full));
      }
    }
    json(res, 404, { error: 'no encontrado' });
  } catch (e) { json(res, 400, { error: e.message }); }
}).listen(PORT, () => console.log(`Moontopia web en http://localhost:${PORT}`));
