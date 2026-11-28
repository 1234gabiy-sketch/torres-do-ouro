/* ============================================================
   world.js - Cena Three.js, pilares, grelha de blocos, física
   de colisão voxel, projéteis e efeitos visuais
   ============================================================ */
const World = (() => {
  const PW = 0.3;            // meia-largura do jogador
  const PH = 1.8;            // altura do jogador
  const PILLAR_TOP = 12;
  const PILLAR_BOTTOM = -40;

  let renderer, scene, camera, sun, hl, cloudGroup, pillarGroup;
  let pillars = [];
  const blocks = new Map();
  const matCache = new Map();
  const projMeshes = new Map();
  const particles = [];
  const fxMats = {};

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const edgeGeo = new THREE.EdgesGeometry(boxGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 });
  const key = (x, y, z) => x + ',' + y + ',' + z;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function mat(c) {
    let m = matCache.get(c);
    if (!m) { m = new THREE.MeshLambertMaterial({ color: c }); matCache.set(c, m); }
    return m;
  }

  // ---------------- Inicialização ----------------
  function init(canvas, low) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !low });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (!low) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    scene = new THREE.Scene();

    // Céu em gradiente vibrante
    const sc = document.createElement('canvas');
    sc.width = 2; sc.height = 256;
    const g = sc.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#2e9bff');
    grad.addColorStop(0.6, '#8fd3ff');
    grad.addColorStop(1, '#d9f3ff');
    g.fillStyle = grad; g.fillRect(0, 0, 2, 256);
    scene.background = new THREE.CanvasTexture(sc);
    scene.fog = new THREE.Fog(0x9bd8ff, 70, 260);

    const fovFor = a => (a < 1 ? 85 : 70);
    camera = new THREE.PerspectiveCamera(fovFor(window.innerWidth / window.innerHeight), window.innerWidth / window.innerHeight, 0.1, 600);
    camera.position.set(0, 20, 30);
    camera.lookAt(0, 8, 0);

    // Iluminação com sombras leves
    scene.add(new THREE.HemisphereLight(0xffffff, 0x7a6bb0, 0.75));
    sun = new THREE.DirectionalLight(0xfff2d0, 0.8);
    sun.position.set(30, 70, 20);
    if (!low) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const s = sun.shadow.camera;
      s.left = -45; s.right = 45; s.top = 45; s.bottom = -45; s.near = 10; s.far = 200;
      sun.shadow.bias = -0.0005;
    }
    scene.add(sun);

    // Abismo (void) roxo lá em baixo
    const voidPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshBasicMaterial({ color: 0x6a3db8 })
    );
    voidPlane.rotation.x = -Math.PI / 2;
    voidPlane.position.y = PILLAR_BOTTOM + 0.01;
    scene.add(voidPlane);

    // Nuvens low-poly
    cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
    for (let i = 0; i < 26; i++) {
      const c = new THREE.Group();
      const parts = 3 + Math.floor(Math.random() * 3);
      for (let k = 0; k < parts; k++) {
        const m = new THREE.Mesh(boxGeo, cloudMat);
        m.scale.set(rnd(5, 10), rnd(1.5, 3), rnd(4, 7));
        m.position.set(k * 4 - parts * 2, rnd(-0.5, 0.5), rnd(-2, 2));
        c.add(m);
      }
      const a = Math.random() * Math.PI * 2, r = rnd(60, 190);
      c.position.set(Math.cos(a) * r, rnd(22, 55), Math.sin(a) * r);
      cloudGroup.add(c);
    }
    scene.add(cloudGroup);

    // Contorno do bloco apontado
    hl = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03)),
      new THREE.LineBasicMaterial({ color: 0xffffff })
    );
    hl.visible = false;
    scene.add(hl);

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.fov = fovFor(camera.aspect);
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  // ---------------- Pilares ----------------
  function buildPillars(list) {
    if (pillarGroup) {
      scene.remove(pillarGroup);
      pillarGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    }
    pillarGroup = new THREE.Group();
    pillars = list.map(p => ({ cx: p.cx, cz: p.cz, r: p.r }));
    const stone = new THREE.MeshLambertMaterial({ color: 0x9fb3c8 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x6d8299 });
    const shadows = renderer.shadowMap.enabled;

    for (const p of list) {
      const w = p.r * 2 + 1;
      const h = PILLAR_TOP - PILLAR_BOTTOM - 0.1;
      const cx = p.cx + 0.5, cz = p.cz + 0.5;

      const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), stone);
      shaft.position.set(cx, PILLAR_BOTTOM + h / 2, cz);
      shaft.castShadow = shadows; shaft.receiveShadow = true;
      pillarGroup.add(shaft);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.1, w + 0.06), mat(p.color));
      cap.position.set(cx, PILLAR_TOP - 0.05, cz);
      cap.receiveShadow = true;
      pillarGroup.add(cap);

      for (let y = PILLAR_TOP - 5; y > PILLAR_BOTTOM; y -= 7) {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.6, w + 0.2), dark);
        ring.position.set(cx, y, cz);
        pillarGroup.add(ring);
      }
    }
    scene.add(pillarGroup);
  }

  // ---------------- Blocos ----------------
  function addBlock(x, y, z, c) {
    removeBlock(x, y, z);
    const m = new THREE.Mesh(boxGeo, mat(c));
    m.position.set(x + 0.5, y + 0.5, z + 0.5);
    m.castShadow = renderer.shadowMap.enabled;
    m.receiveShadow = true;
    m.add(new THREE.LineSegments(edgeGeo, edgeMat));
    scene.add(m);
    blocks.set(key(x, y, z), m);
  }
  function removeBlock(x, y, z) {
    const k = key(x, y, z);
    const m = blocks.get(k);
    if (m) { scene.remove(m); blocks.delete(k); }
  }
  function clearBlocks() {
    for (const m of blocks.values()) scene.remove(m);
    blocks.clear();
  }
  function setBlocks(list) {
    clearBlocks();
    for (const b of list) addBlock(b[0], b[1], b[2], b[3]);
  }
  const hasBlock = c => blocks.has(key(c.x, c.y, c.z));

  function isSolid(x, y, z) {
    if (blocks.has(key(x, y, z))) return true;
    if (y < PILLAR_BOTTOM || y >= PILLAR_TOP) return false;
    for (const p of pillars) {
      if (x >= p.cx - p.r && x <= p.cx + p.r && z >= p.cz - p.r && z <= p.cz + p.r) return true;
    }
    return false;
  }

  // ---------------- Raycast na grelha 3D (DDA) ----------------
  function raycast(o, d, maxDist) {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const sx = d.x > 0 ? 1 : -1, sy = d.y > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1;
    const tdx = d.x !== 0 ? Math.abs(1 / d.x) : Infinity;
    const tdy = d.y !== 0 ? Math.abs(1 / d.y) : Infinity;
    const tdz = d.z !== 0 ? Math.abs(1 / d.z) : Infinity;
    let tmx = d.x > 0 ? (x + 1 - o.x) * tdx : d.x < 0 ? (o.x - x) * tdx : Infinity;
    let tmy = d.y > 0 ? (y + 1 - o.y) * tdy : d.y < 0 ? (o.y - y) * tdy : Infinity;
    let tmz = d.z > 0 ? (z + 1 - o.z) * tdz : d.z < 0 ? (o.z - z) * tdz : Infinity;
    let t = 0, nx = 0, ny = 0, nz = 0, first = true;

    for (let i = 0; i < 120; i++) {
      if (!first && isSolid(x, y, z)) {
        return { hit: { x, y, z }, place: { x: x + nx, y: y + ny, z: z + nz }, t };
      }
      first = false;
      if (tmx <= tmy && tmx <= tmz) {
        t = tmx; if (t > maxDist) return null;
        x += sx; tmx += tdx; nx = -sx; ny = 0; nz = 0;
      } else if (tmy <= tmz) {
        t = tmy; if (t > maxDist) return null;
        y += sy; tmy += tdy; nx = 0; ny = -sy; nz = 0;
      } else {
        t = tmz; if (t > maxDist) return null;
        z += sz; tmz += tdz; nx = 0; ny = 0; nz = -sz;
      }
    }
    return null;
  }

  // ---------------- Física de colisão (AABB vs voxels) ----------------
  function collides(px, py, pz) {
    const x0 = Math.floor(px - PW + 1e-4), x1 = Math.floor(px + PW - 1e-4);
    const y0 = Math.floor(py + 1e-4), y1 = Math.floor(py + PH - 1e-4);
    const z0 = Math.floor(pz - PW + 1e-4), z1 = Math.floor(pz + PW - 1e-4);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++)
          if (isSolid(x, y, z)) return true;
    return false;
  }

  // b = {x,y,z,vx,vy,vz}; devolve true se estiver no chão
  function stepBody(b, dt, gravity) {
    let grounded = false;
    let rem = dt;
    while (rem > 1e-6) {
      const h = Math.min(rem, 0.02);
      rem -= h;
      grounded = false;
      b.vy = Math.max(-40, b.vy - gravity * h);

      b.x += b.vx * h;
      if (collides(b.x, b.y, b.z)) { b.x -= b.vx * h; b.vx = 0; }
      b.z += b.vz * h;
      if (collides(b.x, b.y, b.z)) { b.z -= b.vz * h; b.vz = 0; }

      b.y += b.vy * h;
      if (collides(b.x, b.y, b.z)) {
        if (b.vy <= 0) { b.y = Math.floor(b.y + 1e-4) + 1; grounded = true; }
        else { b.y = Math.floor(b.y + PH - 1e-4) - PH - 1e-3; }
        b.vy = 0;
      }
    }
    return grounded;
  }

  // ---------------- Projéteis ----------------
  function makeProjectile(kind) {
    const g = new THREE.Group();
    if (kind === 1) {                       // flecha
      const shaft = new THREE.Mesh(boxGeo, mat(0x8d6e63));
      shaft.scale.set(0.06, 0.06, 0.8);
      const tip = new THREE.Mesh(boxGeo, mat(0xeeeeee));
      tip.scale.set(0.12, 0.12, 0.18); tip.position.z = 0.45;
      const fl = new THREE.Mesh(boxGeo, mat(0xff5252));
      fl.scale.set(0.16, 0.16, 0.12); fl.position.z = -0.4;
      g.add(shaft, tip, fl);
    } else {                                // bola de neve
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8899aa }));
      g.add(s);
    }
    return g;
  }

  // list = [[id, kind, x, y, z, vx, vy, vz], ...]
  function syncProjectiles(list) {
    const seen = new Set();
    for (const q of list) {
      seen.add(q[0]);
      let m = projMeshes.get(q[0]);
      if (!m) { m = makeProjectile(q[1]); scene.add(m); projMeshes.set(q[0], m); }
      m.position.set(q[2], q[3], q[4]);
      if (q[1] === 1) m.lookAt(q[2] + q[5], q[3] + q[6], q[4] + q[7]);
    }
    for (const [id, m] of projMeshes) {
      if (!seen.has(id)) { scene.remove(m); projMeshes.delete(id); }
    }
  }

  // ---------------- Efeitos de partículas ----------------
  function spawnFx(type, x, y, z) {
    const col = type === 'hit' ? 0xff5252 : type === 'break' ? 0xb0bec5 : type === 'pot' ? 0xe040fb : 0xffffff;
    if (!fxMats[col]) fxMats[col] = new THREE.MeshBasicMaterial({ color: col });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(boxGeo, fxMats[col]);
      const s = rnd(0.1, 0.22);
      m.scale.set(s, s, s);
      m.position.set(x, y, z);
      scene.add(m);
      particles.push({ m, vx: rnd(-4, 4), vy: rnd(1, 6), vz: rnd(-4, 4), life: 0.6, s });
    }
  }

  function setHighlight(c) {
    if (!c) { hl.visible = false; return; }
    hl.position.set(c.x + 0.5, c.y + 0.5, c.z + 0.5);
    hl.visible = true;
  }

  function update(dt) {
    if (cloudGroup) {
      for (const c of cloudGroup.children) {
        c.position.x += dt * 1.2;
        if (c.position.x > 200) c.position.x = -200;
      }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { scene.remove(p.m); particles.splice(i, 1); continue; }
      p.vy -= 15 * dt;
      p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
      const k = p.life / 0.6;
      p.m.scale.set(p.s * k, p.s * k, p.s * k);
    }
  }

  function render() { if (renderer) renderer.render(scene, camera); }

  return {
    init, buildPillars, addBlock, removeBlock, clearBlocks, setBlocks, hasBlock, isSolid,
    raycast, stepBody, syncProjectiles, spawnFx, setHighlight, update, render,
    get scene() { return scene; },
    get camera() { return camera; }
  };
})();
