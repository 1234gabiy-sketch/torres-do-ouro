/* ============================================================
   main.js - Loop principal do cliente
   Avatares articulados, câmara 3.ª pessoa, controlos (PC/telemóvel),
   física local, HUD e ligação aos eventos do servidor
   ============================================================ */
(() => {
  'use strict';

  const SLOTS = ['block', 'sword', 'snowball', 'bow', 'potion'];
  const ICONS = { block: '🧱', sword: '⚔️', snowball: '❄️', bow: '🏹', potion: '🧪' };
  const NAMES = { block: 'Blocos', sword: 'Bastão de Empurrão', snowball: 'Bola de Neve', bow: 'Arco (flechas)', potion: 'Poção misteriosa' };
  const CAM_DIST = 5.5;
  const REACH = 9;
  const $ = id => document.getElementById(id);

  const canvas = $('game');
  const el = {
    menu: $('menu'), nick: $('nick'), play: $('playBtn'), menuMsg: $('menuMsg'),
    hud: $('hud'), banner: $('banner'), playersTitle: $('playersTitle'), playerList: $('playerList'),
    feed: $('feed'), toasts: $('toasts'), effects: $('effects'), itemLabel: $('itemLabel'),
    itemFill: $('itemFill'), itemTimer: $('itemTimer'), hotbar: $('hotbar'), selName: $('selName'),
    spectate: $('spectate'), lockHint: $('lockHint'), touch: $('touch'),
    joy: $('joy'), knob: $('knob'), look: $('lookzone'),
    btnJump: $('btnJump'), btnUse: $('btnUse'), btnBreak: $('btnBreak'), btnPunch: $('btnPunch'),
    aiBox: $('aiBox'), aiLog: $('aiLog'), aiInput: $('aiInput'), aiSend: $('aiSend'), btnAI: $('btnAI')
  };

  // ---------------- Estado ----------------
  let platform = 'pc';
  let started = false;
  const me = { id: -1, color: 0xffffff, x: 0, y: 12, z: 0, vx: 0, vy: 0, vz: 0, kbx: 0, kbz: 0, ry: 0, onGround: false, alive: false, av: null };
  let yaw = 0, pitch = -0.25;
  let slot = 0, inv = {};
  let phase = 'waiting', count = 0, itemIn = 5, minPlayers = 2, maxPlayers = 12;
  let roster = [];
  const players = new Map();
  let pillarSig = '';
  let lastWinner = null;
  let flashText = '', flashUntil = 0, bannerText = '', effText = '';
  const fx = { speed: 0, jump: 0 };
  const input = { f: 0, b: 0, l: 0, r: 0, jump: false, joyX: 0, joyY: 0 };
  let locked = false, mouseHeld = false;
  const camPos = new THREE.Vector3();
  let spectateId = null;
  const cd = { place: 0, sword: 0, shoot: 0, potion: 0, punch: 0 };
  let faceUntil = 0;
  let lastT = performance.now();

  const clampPitch = p => Math.max(-1.35, Math.min(1.35, p));
  const lerpAngle = (a, b, t) => {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  };
  const lookDir = () => {
    const cp = Math.cos(pitch);
    return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
  };

  // ---------------- Menu ----------------
  document.querySelectorAll('.plat').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.plat').forEach(x => x.classList.remove('selected'));
    b.classList.add('selected');
    platform = b.dataset.p;
  }));
  if ('ontouchstart' in window && window.innerWidth < 1000) {
    const mb = document.querySelector('.plat[data-p="mobile"]');
    if (mb) mb.click();
  }
  el.play.addEventListener('click', start);
  el.nick.addEventListener('keydown', e => { if (e.key === 'Enter') start(); });

  function start() {
    if (started) return;
    started = true;
    const name = (el.nick.value || '').trim() || 'Jogador' + Math.floor(100 + Math.random() * 900);
    document.body.classList.toggle('mobile', platform === 'mobile');
    World.init(canvas, platform === 'mobile');
    buildHotbar();
    el.menuMsg.textContent = 'A ligar ao servidor…';
    Net.connect(name, platform);
    if (platform === 'pc') requestLock();
    else lockLandscape();
    requestAnimationFrame(frame);
  }

  function requestLock() {
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignorar */ }
  }

  // Telemóvel: ecrã inteiro + orientação horizontal automática (onde o navegador permite)
  function lockLandscape() {
    try {
      const fs = document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen() : null;
      Promise.resolve(fs)
        .then(() => (screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : null))
        .catch(() => {});
    } catch (e) { /* ignorar */ }
  }

  // ---------------- Avatares (blocos articulados) ----------------
  function nameSprite(text) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(text, 128, 32);
    g.fillStyle = '#fff'; g.fillText(text, 128, 32);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
    s.scale.set(2, 0.5, 1); s.position.y = 2.2; s.renderOrder = 10;
    return s;
  }

  function makeAvatar(color, name) {
    const group = new THREE.Group();
    const M = c => new THREE.MeshLambertMaterial({ color: c });
    const shirt = M(color), pants = M(0x37474f), skin = M(0xffd9a8), black = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const sh = World.scene && World.camera ? true : true;

    const box = (w, h, d, m, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z); mesh.castShadow = sh;
      return mesh;
    };
    const limb = (w, h, d, m, px, py) => {
      const pivot = new THREE.Group();
      pivot.position.set(px, py, 0);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.y = -h / 2; mesh.castShadow = sh;
      pivot.add(mesh);
      return pivot;
    };

    const head = box(0.5, 0.5, 0.5, skin, 0, 1.55, 0);
    head.add(box(0.1, 0.1, 0.02, black, -0.12, 0.04, 0.26));
    head.add(box(0.1, 0.1, 0.02, black, 0.12, 0.04, 0.26));
    head.add(box(0.2, 0.04, 0.02, black, 0, -0.12, 0.26));
    const torso = box(0.6, 0.7, 0.3, shirt, 0, 0.95, 0);
    const armL = limb(0.2, 0.65, 0.2, skin, -0.4, 1.3);
    const armR = limb(0.2, 0.65, 0.2, skin, 0.4, 1.3);
    const legL = limb(0.28, 0.6, 0.28, pants, -0.15, 0.6);
    const legR = limb(0.28, 0.6, 0.28, pants, 0.15, 0.6);
    group.add(head, torso, armL, armR, legL, legR);
    if (name) group.add(nameSprite(name));
    return { group, armL, armR, legL, legR, phase: 0, swing: 0 };
  }

  function animateAvatar(av, speed, onGround, dt) {
    av.phase += dt * Math.min(speed, 12) * 1.8;
    const amp = Math.min(1, speed / 4) * 0.9;
    const s = Math.sin(av.phase) * amp;
    av.legL.rotation.x = s; av.legR.rotation.x = -s;
    av.armL.rotation.x = -s; av.armR.rotation.x = s;
    if (!onGround) {                                  // salto: braços ao ar
      av.armL.rotation.x = -2.5; av.armR.rotation.x = -2.5;
      av.legL.rotation.x = 0.4; av.legR.rotation.x = -0.3;
    }
    if (av.swing > 0) {                               // golpe / lançamento
      av.swing = Math.max(0, av.swing - dt);
      const pr = 1 - av.swing / 0.3;
      av.armR.rotation.x = -Math.PI * 0.85 * Math.sin(pr * Math.PI) - 0.3;
    }
  }

  // ---------------- Eventos do servidor ----------------
  function syncPillars(list) {
    const sig = JSON.stringify(list.map(p => [p.cx, p.cz, p.r, p.color]));
    if (sig !== pillarSig) { pillarSig = sig; World.buildPillars(list); }
  }

  Net.on('connect_error', () => { el.menuMsg.textContent = 'Não foi possível ligar ao servidor.'; });
  Net.on('disconnect', () => setBanner('Ligação perdida. Recarrega a página.'));

  Net.on('init', d => {
    me.id = d.id; me.color = d.color;
    me.x = d.x; me.y = d.y; me.z = d.z; me.vx = me.vy = me.vz = 0; me.kbx = me.kbz = 0;
    me.av = makeAvatar(d.color, '');
    World.scene.add(me.av.group);
    el.menu.classList.add('hidden');
    el.hud.classList.remove('hidden');
    if (platform === 'mobile') el.touch.classList.remove('hidden');
  });

  Net.on('roomState', s => {
    phase = s.phase; minPlayers = s.min; maxPlayers = s.max;
    roster = s.players;
    const ids = new Set();
    for (const info of s.players) {
      ids.add(info.id);
      if (info.id === me.id) { me.alive = info.alive; continue; }
      let p = players.get(info.id);
      if (!p) {
        p = { id: info.id, av: makeAvatar(info.color, info.name), tx: 0, ty: 0, tz: 0, tr: 0, seen: false, alive: false };
        p.av.group.visible = false;
        World.scene.add(p.av.group);
        players.set(info.id, p);
      }
      p.alive = info.alive;
    }
    for (const [id, p] of players) {
      if (!ids.has(id)) { World.scene.remove(p.av.group); players.delete(id); }
    }
    syncPillars(s.pillars);
    renderPlayerList();
  });

  Net.on('roundStart', d => {
    syncPillars(d.pillars);
    World.clearBlocks();
    const sp = d.spawns[me.id];
    if (sp) {
      me.x = sp[0]; me.y = sp[1]; me.z = sp[2];
      me.vx = me.vy = me.vz = 0; me.kbx = me.kbz = 0;
      if (sp[3] !== undefined) { me.ry = sp[3]; yaw = sp[3]; }
      pitch = -0.25;
    }
    fx.speed = fx.jump = 0;
    for (const p of players.values()) p.seen = false;
    spectateId = null;
    if (!d.lobby) flash('⚔️ Ronda ' + d.round + '! Boa sorte!');
  });

  Net.on('state', s => {
    phase = s.ph; count = s.c; itemIn = s.it;
    for (const q of s.p) {
      if (q[0] === me.id) continue;
      const p = players.get(q[0]);
      if (!p) continue;
      if (!p.seen) {
        p.av.group.position.set(q[1], q[2], q[3]);
        p.av.group.rotation.y = q[4];
        p.seen = true;
      }
      p.tx = q[1]; p.ty = q[2]; p.tz = q[3]; p.tr = q[4];
    }
    World.syncProjectiles(s.b);
  });

  Net.on('blocks', list => World.setBlocks(list));
  Net.on('blockPlaced', b => World.addBlock(b.x, b.y, b.z, b.c));
  Net.on('blockRemoved', b => World.removeBlock(b.x, b.y, b.z));
  Net.on('fx', f => World.spawnFx(f.t, f.x, f.y, f.z));
  Net.on('swing', d => { const p = players.get(d.id); if (p) p.av.swing = 0.3; });

  Net.on('inv', i => { inv = i || {}; refreshHotbar(); });
  Net.on('itemDrop', d => toast(`+${d.n} ${ICONS[d.item]} ${NAMES[d.item]}`));

  Net.on('knockback', k => {
    me.kbx = k.x; me.kbz = k.z;
    me.vy = Math.max(me.vy, k.y);
    me.onGround = false;
  });

  Net.on('effect', e => {
    const until = performance.now() + e.dur * 1000;
    if (e.kind === 'speed') { fx.speed = until; toast('⚡ Poção de velocidade!'); }
    else { fx.jump = until; toast('🦘 Poção de salto!'); }
  });

  Net.on('teleport', t => { me.x = t.x; me.y = t.y; me.z = t.z; me.vx = me.vy = me.vz = 0; });

  Net.on('eliminated', d => {
    if (d.id === me.id) { me.alive = false; spectateId = null; }
    else { const p = players.get(d.id); if (p) p.alive = false; }
    const r = roster.find(x => x.id === d.id);
    if (r) r.alive = false;
    addFeed(d.by ? `⚔️ ${d.by} atirou ${d.name} ao vazio` : `🪂 ${d.name} caiu no vazio`);
    renderPlayerList();
  });

  Net.on('roundEnd', d => { lastWinner = d.winnerName; });
  Net.on('botSay', d => addFeed(d.name + ': ' + d.text));

  // ---------------- HUD ----------------
  function setBanner(txt) {
    if (txt === bannerText) return;
    bannerText = txt;
    el.banner.textContent = txt;
    el.banner.classList.toggle('hidden', !txt);
  }
  function flash(txt) { flashText = txt; flashUntil = performance.now() + 2200; }

  function toast(txt) {
    const d = document.createElement('div');
    d.className = 'toast'; d.textContent = txt;
    el.toasts.appendChild(d);
    while (el.toasts.children.length > 3) el.toasts.removeChild(el.toasts.firstChild);
    setTimeout(() => d.remove(), 2200);
  }

  function addFeed(txt) {
    const d = document.createElement('div');
    d.className = 'feed-item'; d.textContent = txt;
    el.feed.appendChild(d);
    while (el.feed.children.length > 6) el.feed.removeChild(el.feed.firstChild);
    setTimeout(() => d.remove(), 6000);
  }

  function renderPlayerList() {
    const alive = roster.filter(p => p.alive).length;
    el.playersTitle.textContent = (phase === 'playing' || phase === 'ended')
      ? `Vivos: ${alive}/${roster.length}` : `Jogadores: ${roster.length}/${maxPlayers}`;
    el.playerList.innerHTML = '';
    const sorted = [...roster].sort((a, b) => b.wins - a.wins || a.id - b.id);
    for (const p of sorted) {
      const li = document.createElement('li');
      if (!p.alive) li.className = 'dead';
      const dot = document.createElement('span');
      dot.className = 'dot'; dot.style.background = '#' + p.color.toString(16).padStart(6, '0');
      const nm = document.createElement('span');
      nm.className = 'nm'; nm.textContent = p.name + (p.id === me.id ? ' (tu)' : '');
      const w = document.createElement('span');
      w.className = 'wins'; w.textContent = '🏆' + p.wins;
      li.append(dot, nm, w);
      el.playerList.appendChild(li);
    }
  }

  function buildHotbar() {
    el.hotbar.innerHTML = '';
    SLOTS.forEach((s, i) => {
      const d = document.createElement('div');
      d.className = 'slot';
      d.innerHTML = `<span class="key">${i + 1}</span><span class="ico">${ICONS[s]}</span><span class="cnt">0</span>`;
      d.addEventListener('touchstart', e => { e.preventDefault(); selectSlot(i); }, { passive: false });
      el.hotbar.appendChild(d);
    });
    refreshHotbar();
  }
  function refreshHotbar() {
    [...el.hotbar.children].forEach((d, i) => {
      const n = inv[SLOTS[i]] || 0;
      d.querySelector('.cnt').textContent = n;
      d.classList.toggle('sel', i === slot);
      d.classList.toggle('empty', n <= 0);
    });
    el.selName.textContent = NAMES[SLOTS[slot]];
  }
  function selectSlot(i) { slot = (i + SLOTS.length) % SLOTS.length; refreshHotbar(); }

  function updateHud() {
    const now = performance.now();
    let txt = '';
    if (phase === 'waiting') txt = `Aguardar jogadores… (${roster.length}/${minPlayers})`;
    else if (phase === 'countdown') txt = `A partida começa em ${count}`;
    else if (phase === 'ended') txt = (lastWinner ? `🏆 ${lastWinner} venceu a ronda!` : '💀 Empate, ninguém sobreviveu!') + ` Nova ronda em ${count}s`;
    else if (now < flashUntil) txt = flashText;
    setBanner(txt);

    const playing = phase === 'playing';
    el.itemTimer.classList.toggle('hidden', !playing);
    if (playing) {
      const t = Math.max(0, itemIn);
      el.itemLabel.textContent = `Próximo item em ${t.toFixed(1)}s`;
      el.itemFill.style.width = (100 - (t / 5) * 100) + '%';
    }
    el.spectate.classList.toggle('hidden', !(playing && !me.alive));

    const parts = [];
    if (now < fx.speed) parts.push(`⚡ Velocidade ${Math.ceil((fx.speed - now) / 1000)}s`);
    if (now < fx.jump) parts.push(`🦘 Salto ${Math.ceil((fx.jump - now) / 1000)}s`);
    const s = parts.join('   ');
    if (s !== effText) { effText = s; el.effects.textContent = s; }

    el.lockHint.classList.toggle('hidden', !(platform === 'pc' && me.av && !locked));
  }

  // ---------------- Espectador ----------------
  const aliveOthers = () => [...players.values()].filter(p => p.alive && p.seen);
  function spectateTarget() {
    const list = aliveOthers();
    if (!list.length) return null;
    let t = list.find(p => p.id === spectateId);
    if (!t) { t = list[0]; spectateId = t.id; }
    return t;
  }
  function cycleSpectate() {
    const list = aliveOthers();
    if (!list.length) return;
    const i = list.findIndex(p => p.id === spectateId);
    spectateId = list[(i + 1) % list.length].id;
  }

  // ---------------- Mira e ações ----------------
  function aim() {
    const d = lookDir();
    return { d, ray: World.raycast(camPos, d, CAM_DIST + 10) };
  }
  const inReach = c => Math.hypot(c.x + 0.5 - me.x, c.y + 0.5 - (me.y + 1.6), c.z + 0.5 - me.z) <= REACH;

  function useSelected() {
    if (!me.av) return;
    if (!me.alive) { cycleSpectate(); return; }
    if (phase !== 'playing') return;
    const item = SLOTS[slot];
    const now = performance.now();
    if (!(inv[item] > 0)) { punch(now); return; }   // sem item: soco com a mão vazia
    const { d, ray } = aim();

    if (item === 'block') {
      if (now - cd.place < 110) return;
      cd.place = now;
      if (ray && ray.place && inReach(ray.place)) { Net.place(ray.place); faceUntil = now + 400; }
    } else if (item === 'sword') {
      if (now - cd.sword < 450) return;
      cd.sword = now; me.ry = yaw; faceUntil = now + 500; me.av.swing = 0.3;
      Net.sword(me.ry);
    } else if (item === 'snowball' || item === 'bow') {
      if (now - cd.shoot < (item === 'bow' ? 600 : 320)) return;
      cd.shoot = now; me.ry = yaw; faceUntil = now + 500; me.av.swing = 0.3;
      const t = ray ? ray.t : 60;
      const dx = camPos.x + d.x * t - me.x, dy = camPos.y + d.y * t - (me.y + 1.5), dz = camPos.z + d.z * t - me.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      Net.shoot(item === 'bow' ? 'arrow' : 'snowball', dx / l, dy / l, dz / l);
    } else if (item === 'potion') {
      if (now - cd.potion < 600) return;
      cd.potion = now; Net.potion();
    }
  }

  function punch(now) {
    if (now - cd.punch < 450) return;
    cd.punch = now; me.ry = yaw; faceUntil = now + 500; me.av.swing = 0.3;
    Net.punch(me.ry);
  }
  function doPunch() {
    if (!me.alive || phase !== 'playing') return;
    punch(performance.now());
  }

  function breakTarget() {
    if (!me.alive || phase !== 'playing') return;
    const { ray } = aim();
    if (ray && ray.hit && World.hasBlock(ray.hit) && inReach(ray.hit)) Net.breakBlock(ray.hit);
  }

  // ---------------- Controlos: computador ----------------
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) mouseHeld = false;
  });
  document.addEventListener('mousemove', e => {
    if (!locked) return;
    yaw -= e.movementX * 0.0025;
    pitch = clampPitch(pitch - e.movementY * 0.0025);
  });
  canvas.addEventListener('mousedown', e => {
    if (platform !== 'pc') return;
    if (!locked) { requestLock(); return; }
    if (e.button === 0) { mouseHeld = true; useSelected(); }
    else if (e.button === 2) breakTarget();
  });
  window.addEventListener('mouseup', e => { if (e.button === 0) mouseHeld = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('wheel', e => { if (locked) selectSlot(slot + (e.deltaY > 0 ? 1 : -1)); });

  const KEYS = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  window.addEventListener('keydown', e => {
    if (e.target === el.aiInput) {
      if (e.key === 'Enter') sendAsk();
      else if (e.key === 'Escape') closeChat();
      return;
    }
    if (e.target === el.nick) return;
    if (KEYS[e.code]) input[KEYS[e.code]] = 1;
    else if (e.code === 'Space') { input.jump = true; e.preventDefault(); }
    else if (/^Digit[1-5]$/.test(e.code)) selectSlot(parseInt(e.code.slice(5), 10) - 1);
    else if (e.code === 'KeyF') doPunch();
    else if (e.code === 'KeyT' && me.av) { e.preventDefault(); openChat(); }
  });
  window.addEventListener('keyup', e => {
    if (KEYS[e.code]) input[KEYS[e.code]] = 0;
    else if (e.code === 'Space') input.jump = false;
  });
  window.addEventListener('blur', () => { input.f = input.b = input.l = input.r = 0; input.jump = false; mouseHeld = false; });

  // ---------------- Controlos: telemóvel ----------------
  let joyId = null, joyCx = 0, joyCy = 0;
  function moveJoy(t) {
    let dx = t.clientX - joyCx, dy = t.clientY - joyCy;
    const m = 50, l = Math.hypot(dx, dy);
    if (l > m) { dx = dx / l * m; dy = dy / l * m; }
    input.joyX = dx / m; input.joyY = -dy / m;
    el.knob.style.transform = `translate(${dx}px,${dy}px)`;
  }
  el.joy.addEventListener('touchstart', e => {
    e.preventDefault();
    const t = e.changedTouches[0];
    joyId = t.identifier;
    const r = el.joy.getBoundingClientRect();
    joyCx = r.left + r.width / 2; joyCy = r.top + r.height / 2;
    moveJoy(t);
  }, { passive: false });
  el.joy.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === joyId) moveJoy(t);
  }, { passive: false });
  const endJoy = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) { joyId = null; input.joyX = input.joyY = 0; el.knob.style.transform = 'translate(0,0)'; }
    }
  };
  el.joy.addEventListener('touchend', endJoy);
  el.joy.addEventListener('touchcancel', endJoy);

  let lookId = null, lx = 0, ly = 0, lookT = 0, lookMoved = 0;
  el.look.addEventListener('touchstart', e => {
    e.preventDefault();
    const t = e.changedTouches[0];
    lookId = t.identifier; lx = t.clientX; ly = t.clientY; lookT = performance.now(); lookMoved = 0;
  }, { passive: false });
  el.look.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier !== lookId) continue;
      const dx = t.clientX - lx, dy = t.clientY - ly;
      lx = t.clientX; ly = t.clientY; lookMoved += Math.abs(dx) + Math.abs(dy);
      yaw -= dx * 0.006;
      pitch = clampPitch(pitch - dy * 0.006);
    }
  }, { passive: false });
  const endLook = e => {
    for (const t of e.changedTouches) {
      if (t.identifier !== lookId) continue;
      lookId = null;
      if (lookMoved < 10 && performance.now() - lookT < 250 && !me.alive) cycleSpectate();
    }
  };
  el.look.addEventListener('touchend', endLook);
  el.look.addEventListener('touchcancel', endLook);

  function bindBtn(btn, down, up) {
    btn.addEventListener('touchstart', e => { e.preventDefault(); down(); }, { passive: false });
    const u = e => { e.preventDefault(); if (up) up(); };
    btn.addEventListener('touchend', u);
    btn.addEventListener('touchcancel', u);
  }
  bindBtn(el.btnJump, () => { input.jump = true; }, () => { input.jump = false; });
  bindBtn(el.btnUse, () => { mouseHeld = true; useSelected(); }, () => { mouseHeld = false; });
  bindBtn(el.btnBreak, () => breakTarget());
  bindBtn(el.btnPunch, () => doPunch());

  // ---------------- Chat com a IA (Gemini via servidor) ----------------
  const aiPending = [];
  let chatOpen = false, aiHideTimer = null;

  function addAiLine(who, text, cls) {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    d.textContent = who + ' ' + text;
    el.aiLog.appendChild(d);
    while (el.aiLog.children.length > 12) el.aiLog.removeChild(el.aiLog.firstChild);
    el.aiLog.scrollTop = el.aiLog.scrollHeight;
    return d;
  }
  function openChat() {
    chatOpen = true;
    clearTimeout(aiHideTimer);
    el.aiBox.classList.remove('hidden');
    input.f = input.b = input.l = input.r = 0; input.jump = false; mouseHeld = false;
    if (document.pointerLockElement) document.exitPointerLock();
    setTimeout(() => el.aiInput.focus(), 0);
  }
  function closeChat() {
    chatOpen = false;
    el.aiInput.blur();
    el.aiBox.classList.add('hidden');
  }
  function sendAsk() {
    const q = el.aiInput.value.trim();
    if (!q) return;
    el.aiInput.value = '';
    addAiLine('Tu:', q, 'me');
    aiPending.push(addAiLine('🤖', 'a pensar…', 'pending'));
    Net.ask(q);
  }
  el.btnAI.addEventListener('click', () => { if (chatOpen) closeChat(); else openChat(); });
  el.aiSend.addEventListener('click', sendAsk);
  Net.on('aiReply', d => {
    const line = aiPending.shift() || addAiLine('🤖', '', '');
    line.className = '';
    line.textContent = '🤖 ' + (d.error || d.a || '…');
    el.aiLog.scrollTop = el.aiLog.scrollHeight;
    if (!chatOpen) {                       // mostra a resposta e esconde ao fim de 20 s
      el.aiBox.classList.remove('hidden');
      clearTimeout(aiHideTimer);
      aiHideTimer = setTimeout(() => { if (!chatOpen) el.aiBox.classList.add('hidden'); }, 20000);
    }
  });

  // ---------------- Atualização por frame ----------------
  function updateMe(dt) {
    const now = performance.now();
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    let ix = (input.r - input.l) + input.joyX;
    let iz = (input.f - input.b) + input.joyY;
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    const wx = sy * iz - cy * ix;
    const wz = cy * iz + sy * ix;
    const speed = 6.5 * (now < fx.speed ? 1.7 : 1);

    me.vx = wx * speed + me.kbx;
    me.vz = wz * speed + me.kbz;
    const decay = Math.exp(-dt * (me.onGround ? 5 : 1.6));
    me.kbx *= decay; me.kbz *= decay;

    if (input.jump && me.onGround) {
      me.vy = 9.5 * (now < fx.jump ? 1.5 : 1);
      me.onGround = false;
    }
    me.onGround = World.stepBody(me, dt, 28);

    // orientação do corpo
    if (now < faceUntil) me.ry = lerpAngle(me.ry, yaw, 1 - Math.exp(-dt * 25));
    else if (Math.hypot(wx, wz) > 0.1) me.ry = lerpAngle(me.ry, Math.atan2(wx, wz), 1 - Math.exp(-dt * 14));

    const g = me.av.group;
    g.position.set(me.x, me.y, me.z);
    g.rotation.y = me.ry;
    animateAvatar(me.av, Math.hypot(wx, wz) * speed, me.onGround, dt);

    Net.sendMove(me.x, me.y, me.z, me.ry);
  }

  function updateRemotes(dt) {
    const k = 1 - Math.exp(-dt * 16);
    for (const p of players.values()) {
      const g = p.av.group;
      g.visible = p.alive && p.seen;
      if (!g.visible) continue;
      const ox = g.position.x, oy = g.position.y, oz = g.position.z;
      g.position.x += (p.tx - ox) * k;
      g.position.y += (p.ty - oy) * k;
      g.position.z += (p.tz - oz) * k;
      g.rotation.y = lerpAngle(g.rotation.y, p.tr, k);
      const d = Math.max(dt, 0.001);
      const sp = Math.hypot(g.position.x - ox, g.position.z - oz) / d;
      const air = Math.abs(g.position.y - oy) / d > 2.5;
      animateAvatar(p.av, sp, !air, dt);
    }
  }

  function updateCamera() {
    let tx, ty, tz, dist, side;
    if (me.alive) {
      tx = me.x; ty = me.y + 1.6; tz = me.z; dist = CAM_DIST; side = 0.7;
    } else {
      const t = spectateTarget();
      if (t) { const g = t.av.group.position; tx = g.x; ty = g.y + 1.6; tz = g.z; }
      else { tx = 0; ty = 16; tz = 0; }
      dist = 8; side = 0;
    }
    const d = lookDir();
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    const dx = tx - d.x * dist + rx * side;
    const dy = ty - d.y * dist + 0.3;
    const dz = tz - d.z * dist + rz * side;

    // a câmara não atravessa blocos
    let px = tx, py = ty, pz = tz;
    for (let i = 1; i <= 16; i++) {
      const f = i / 16;
      const qx = tx + (dx - tx) * f, qy = ty + (dy - ty) * f, qz = tz + (dz - tz) * f;
      if (World.isSolid(Math.floor(qx), Math.floor(qy), Math.floor(qz))) break;
      px = qx; py = qy; pz = qz;
    }
    camPos.set(px, py, pz);
    const cam = World.camera;
    cam.position.copy(camPos);
    cam.lookAt(px + d.x, py + d.y, pz + d.z);
  }

  function updateHighlight() {
    if (me.alive && phase === 'playing' && SLOTS[slot] === 'block') {
      const { ray } = aim();
      World.setHighlight(ray && ray.place && inReach(ray.place) ? ray.place : null);
    } else World.setHighlight(null);
  }

  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    if (me.av) {
      if (me.alive) {
        me.av.group.visible = true;
        updateMe(dt);
        if (mouseHeld && (SLOTS[slot] === 'block' || !(inv[SLOTS[slot]] > 0))) useSelected();
      } else {
        me.av.group.visible = false;
      }
      updateRemotes(dt);
      updateCamera();
      updateHighlight();
      updateHud();
    }
    World.update(dt);
    World.render();
  }
})();
