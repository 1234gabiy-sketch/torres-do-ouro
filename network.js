/* ============================================================
   network.js - Comunicação Socket.IO do cliente
   Envia: movimento, colocar/partir blocos, espada, projéteis, poção
   Recebe: estado da sala, blocos, inventário, knockback, eliminações...
   ============================================================ */
const Net = (() => {
  let socket = null;
  const listeners = {};
  let lastMove = 0;

  const EVENTS = [
    'init', 'roomState', 'blocks', 'roundStart', 'state', 'inv', 'itemDrop',
    'knockback', 'effect', 'eliminated', 'blockPlaced', 'blockRemoved',
    'fx', 'swing', 'roundEnd', 'teleport', 'aiReply', 'botSay', 'connect_error', 'disconnect'
  ];

  function on(ev, fn) {
    (listeners[ev] = listeners[ev] || []).push(fn);
  }
  function dispatch(ev, data) {
    (listeners[ev] || []).forEach(fn => fn(data));
  }

  function connect(name, platform) {
    socket = io();
    EVENTS.forEach(ev => socket.on(ev, data => dispatch(ev, data)));
    socket.on('connect', () => socket.emit('join', { name, platform }));
  }

  // Movimento limitado a ~20 envios por segundo
  function sendMove(x, y, z, ry) {
    if (!socket) return;
    const now = performance.now();
    if (now - lastMove < 50) return;
    lastMove = now;
    socket.emit('move', { x, y, z, ry });
  }

  const place = c => socket && socket.emit('place', { x: c.x, y: c.y, z: c.z });
  const breakBlock = c => socket && socket.emit('breakBlock', { x: c.x, y: c.y, z: c.z });
  const sword = ry => socket && socket.emit('sword', { ry });
  const shoot = (kind, dx, dy, dz) => socket && socket.emit('shoot', { kind, dx, dy, dz });
  const potion = () => socket && socket.emit('potion');
  const punch = ry => socket && socket.emit('punch', { ry });
  const ask = q => socket && socket.emit('ask', { q });

  return { connect, on, sendMove, place, breakBlock, sword, punch, shoot, potion, ask };
})();
