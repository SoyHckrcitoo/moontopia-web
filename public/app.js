const $ = s => document.querySelector(s);
const fmt = n => n.toLocaleString('es-ES');
let items = [], me = { linked: false }, tab = 'rango';

async function api(path, opts) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Error ' + r.status);
  return data;
}
function renderCuenta() {
  $('#cuenta').innerHTML = me.linked
    ? `<span>👤 <b>${me.player}</b> · 💰 ${me.dinero == null ? '?' : fmt(me.dinero) + '$'} · ⭐ ${me.misiones == null ? '?' : fmt(me.misiones)}</span>
       <button class="ghost" id="salir">Salir</button>`
    : '<span>Sin vincular</span>';
  const salir = $('#salir');
  if (salir) salir.onclick = async () => { await api('/api/logout', { method: 'POST' }); location.reload(); };
  $('#vincular').hidden = me.linked;
  $('#mis-compras').hidden = !me.linked || !me.orders?.length;
  if (me.orders?.length) $('#orders').innerHTML = me.orders.map(o =>
    `<div>${o.item} — ${fmt(o.precio)} ${o.pago === 'dinero' ? '$' : '⭐'} · ${o.estado}` +
    (o.codigo ? ` · en el juego: <code>/canje ${o.codigo}</code>` : '') + '</div>').join('');
}
function renderGrid() {
  $('#grid').innerHTML = items.filter(i => i.tipo === tab).map(i => `
    <article class="item"><h3>${i.nombre}</h3><p>${i.desc}</p>
      <div class="precios">
        <button data-buy="${i.id}" data-pago="dinero" ${me.linked ? '' : 'disabled title="Vincula tu cuenta primero"'}>💰 ${fmt(i.dinero)}$</button>
        <button class="alt" data-buy="${i.id}" data-pago="misiones" ${me.linked ? '' : 'disabled title="Vincula tu cuenta primero"'}>⭐ ${fmt(i.misiones)}</button>
      </div></article>`).join('');
  document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => comprar(b.dataset.buy, b.dataset.pago));
}
async function comprar(itemId, pago) {
  const item = items.find(i => i.id === itemId);
  if (!confirm(`¿Comprar ${item.nombre} por ${fmt(item[pago])} ${pago === 'dinero' ? '$ del juego' : 'puntos de misiones'}?\nSe cobra al canjearlo en Minecraft.`)) return;
  try {
    const r = await api('/api/buy', { method: 'POST', body: JSON.stringify({ itemId, pago }) });
    $('#modal-box').innerHTML = `<h2>✅ ${r.item}</h2><p>Entra a MoontopiaSMP y escribe:</p>
      <div class="big">/canje ${r.codigo}</div>
      <p>Ahí se te cobra, se te entrega y sale en el chat.</p>
      <button onclick="document.querySelector('#modal').hidden=true">Vale</button>`;
    $('#modal').hidden = false;
    me = await api('/api/me'); renderCuenta();
  } catch (e) { alert(e.message); }
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  tab = b.dataset.t;
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  renderGrid();
});
$('#form-link').onsubmit = async e => {
  e.preventDefault();
  const msg = $('#link-msg'); msg.className = 'msg'; msg.textContent = 'Vinculando…';
  try {
    await api('/api/link', { method: 'POST', body: JSON.stringify({ player: $('#player').value.trim(), codigo: $('#codigo').value.trim() }) });
    me = await api('/api/me'); renderCuenta(); renderGrid();
  } catch (err) { msg.textContent = err.message; }
};
(async () => {
  items = (await api('/api/catalog')).items;
  me = await api('/api/me');
  renderCuenta(); renderGrid();
})();
