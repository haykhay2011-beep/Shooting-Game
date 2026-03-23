import './style.css';
import * as THREE from 'three';
import { io } from 'socket.io-client';
import { buildMap, barrels } from './map';
import { loadFBX } from './loaders';

// --------------
// Network Setup
// --------------
const socket = io('http://localhost:3001');

// --------------
// Scene Setup
// --------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x8aaabb, 30, 120);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(0, 12, 18);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.getElementById('app')?.appendChild(renderer.domElement);

// Focus canvas so keyboard works immediately
renderer.domElement.setAttribute('tabindex', '0');
renderer.domElement.style.outline = 'none';
renderer.domElement.focus();
window.addEventListener('click', () => renderer.domElement.focus());

// --------------
// UI
// --------------
const healthUI = document.createElement('div');
healthUI.style.cssText = 'position:absolute;bottom:20px;left:20px;color:#ff4444;font-size:24px;font-weight:bold;font-family:monospace;text-shadow:1px 1px 3px #000;';
healthUI.innerHTML = '❤️ 100';
document.body.appendChild(healthUI);

const hintUI = document.createElement('div');
hintUI.style.cssText = 'position:absolute;top:16px;left:50%;transform:translateX(-50%);color:#fff;font-size:14px;font-family:monospace;background:rgba(0,0,0,0.45);padding:6px 18px;border-radius:8px;pointer-events:none;white-space:nowrap;';
hintUI.innerHTML = 'WASD / Arrows = Walk &nbsp;|&nbsp; Shift = Run &nbsp;|&nbsp; Click = Shoot';
document.body.appendChild(hintUI);

// Fortnite-style crosshair
const crosshairDot = document.createElement('div');
crosshairDot.style.cssText = 'position:absolute;top:50%;left:50%;width:4px;height:4px;background:white;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 2px rgba(0,0,0,0.8);pointer-events:none;';
document.body.appendChild(crosshairDot);

const createCrosshairLine = (w: string, h: string, tx: string, ty: string) => {
  const line = document.createElement('div');
  line.style.cssText = `position:absolute;top:50%;left:50%;width:${w};height:${h};background:white;transform:translate(-50%,-50%) translate(${tx},${ty});box-shadow:0 0 2px rgba(0,0,0,0.8);pointer-events:none;`;
  document.body.appendChild(line);
};

// 4 lines around the center dot
createCrosshairLine('2px', '10px', '0', '-14px'); // Top
createCrosshairLine('2px', '10px', '0', '14px');  // Bottom
createCrosshairLine('10px', '2px', '-14px', '0'); // Left
createCrosshairLine('10px', '2px', '14px', '0');  // Right

// --------------
// Lighting
// --------------
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.2);
directionalLight.position.set(20, 40, 20);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.set(2048, 2048);
directionalLight.shadow.camera.near = 0.5;
directionalLight.shadow.camera.far = 200;
directionalLight.shadow.camera.left = -60;
directionalLight.shadow.camera.right = 60;
directionalLight.shadow.camera.top = 60;
directionalLight.shadow.camera.bottom = -60;
scene.add(directionalLight);
scene.add(new THREE.HemisphereLight(0x87ceeb, 0x556644, 0.5));

// --------------
// Ground
// --------------
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(100, 100),
  new THREE.MeshStandardMaterial({ color: 0x3d6b35, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Build the world map
const mapData = buildMap(scene);
socket.emit('mapColliders', mapData.colliderBoxes);

// --------------
// Character Mesh Factory
// --------------
function makeCharacterMesh(isLocal: boolean): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: isLocal ? 0x4488ff : 0xff3333 });
  const headMat = new THREE.MeshStandardMaterial({ color: isLocal ? 0xaad4ff : 0xff9999 });
  // Body
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.2, 10), bodyMat);
  body.position.y = 0.6;
  body.castShadow = true;
  g.add(body);
  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), headMat);
  head.position.y = 1.55;
  head.castShadow = true;
  g.add(head);
  // Eyes
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
  for (const sx of [-0.11, 0.11]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
    eye.position.set(sx, 1.58, 0.26);
    g.add(eye);
  }
  // Gun (simple box)
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8 });
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.6), gunMat);
  gun.position.set(0.42, 0.8, -0.2);
  g.add(gun);
  return g;
}

// --------------
// Game State
// --------------
interface Player {
  group: THREE.Group;
  isMoving?: boolean;
  currentActionName?: string;
  mixer?: THREE.AnimationMixer;
  actions?: Record<string, THREE.AnimationAction>;
  isFBX?: boolean;
}

interface Pickup {
  id: string;
  type: 'health' | 'speed';
  x: number;
  y: number;
  z: number;
  mesh?: THREE.Mesh;
}

const players: Record<string, Player> = {};
const pickups: Record<string, Pickup> = {};

const healthPickupGeo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
const healthPickupMat = new THREE.MeshStandardMaterial({ color: 0x00ff00, emissive: 0x00ff00, emissiveIntensity: 0.5 });
const speedPickupGeo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
const speedPickupMat = new THREE.MeshStandardMaterial({ color: 0x2255ff, emissive: 0x2255ff, emissiveIntensity: 0.5 });

let localPlayerId: string | null = null;
let localHealth = 100;
let speedBoostActive = false;

// --------------
// Pickup helpers
// --------------
function addPickup(pickup: Pickup) {
  const mesh = new THREE.Mesh(
    pickup.type === 'health' ? healthPickupGeo : speedPickupGeo,
    pickup.type === 'health' ? healthPickupMat : speedPickupMat
  );
  mesh.position.set(pickup.x, 1.2, pickup.z);
  pickup.mesh = mesh;
  pickups[pickup.id] = pickup;
  scene.add(mesh);
}

// --------------
// Player helpers
// --------------
function addPlayer(id: string, state: any) {
  const isLocal = id === localPlayerId;
  const group = new THREE.Group();
  
  // Example usage for FBX (if model exists):
  // const modelPath = '/models/player.fbx';
  // loadFBX(modelPath).then(({ group: fbx, mixer, actions }) => {
  //   group.add(fbx);
  //   players[id].mixer = mixer;
  //   players[id].actions = actions;
  //   players[id].isFBX = true;
  // }).catch(() => {
  //   group.add(makeCharacterMesh(isLocal));
  // });

  group.add(makeCharacterMesh(isLocal));
  group.position.set(state.x, state.y, state.z);
  group.rotation.y = state.rotation ?? 0;
  scene.add(group);
  players[id] = { group };
}


// --------------
// Socket events
// --------------
socket.on('init', (data: { id: string; players: Record<string, any>; pickups?: Record<string, Pickup> }) => {
  localPlayerId = data.id;
  for (const [id, state] of Object.entries(data.players)) {
    addPlayer(id, state);
  }
  if (data.pickups) {
    for (const pickup of Object.values(data.pickups)) {
      addPickup(pickup);
    }
  }
});

socket.on('playerJoined', (data: { id: string; state: any }) => {
  addPlayer(data.id, data.state);
});

socket.on('playerLeft', (id: string) => {
  if (players[id]) {
    scene.remove(players[id].group);
    delete players[id];
  }
});

socket.on('gameState', (data: { players: Record<string, any> }) => {
  for (const [id, state] of Object.entries(data.players)) {
    if (players[id] && id !== localPlayerId) {
      players[id].group.position.set(state.x, state.y, state.z);
      players[id].group.rotation.y = state.rotation;
    }
  }
});

socket.on('healthChanged', (data: { id: string; health: number }) => {
  if (data.id === localPlayerId) {
    localHealth = data.health;
    healthUI.innerHTML = `❤️ ${localHealth}`;
  }
});

socket.on('playerRespawned', (data: { id: string; state: any }) => {
  if (data.id === localPlayerId) {
    localHealth = data.state.health;
    healthUI.innerHTML = `❤️ ${localHealth}`;
  }
  if (players[data.id]) {
    players[data.id].group.position.set(data.state.x, data.state.y, data.state.z);
  }
});

socket.on('pickupSpawned', (pickup: Pickup) => { addPickup(pickup); });

socket.on('pickupCollected', (id: string) => {
  if (pickups[id]?.mesh) {
    scene.remove(pickups[id].mesh!);
    delete pickups[id];
  }
});

socket.on('speedBoost', () => {
  speedBoostActive = true;
  setTimeout(() => { speedBoostActive = false; }, 5000);
});

socket.on('barrelExploded', (barrelId: string) => {
  const barrel = barrels.find(b => b.id === barrelId);
  if (barrel && !barrel.exploded) {
    barrel.exploded = true;
    const parent = barrel.mesh.parent;
    if (parent) {
      (barrel.mesh.material as THREE.MeshStandardMaterial).color.set(0xff6600);
      (barrel.mesh.material as THREE.MeshStandardMaterial).emissive.set(0xff3300);
      (barrel.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 3;
      setTimeout(() => scene.remove(parent), 300);
    }
  }
});

// --------------
// Visual Bullets 
// --------------
interface Bullet {
  mesh: THREE.Mesh;
  dir: THREE.Vector3;
  life: number;
}
const bullets: Bullet[] = [];
const bulletGeo = new THREE.CylinderGeometry(0.04, 0.04, 2, 8);
bulletGeo.rotateX(Math.PI / 2); // align Z axis
const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffff00 });

socket.on('bulletFired', (data: { origin: { x: number, y: number, z: number }, dir: { x: number, y: number, z: number } }) => {
  const mesh = new THREE.Mesh(bulletGeo, bulletMat);
  mesh.position.set(data.origin.x, data.origin.y, data.origin.z);
  const d = new THREE.Vector3(data.dir.x, data.dir.y, data.dir.z);
  if (d.lengthSq() > 0.001) {
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize());
  }
  scene.add(mesh);
  bullets.push({ mesh, dir: d, life: 1.0 }); // live for 1s max
});

// ============================
// INPUT
// ============================
const keys: Record<string, boolean> = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// ============================
// MOUSE LOOK + POINTER LOCK
// ============================
let cameraYaw = 0;    // horizontal angle (radians) — what the camera rotates around player
let cameraPitch = 0.4; // vertical tilt angle (radians, clamped)
let pointerLocked = false;

// Click anywhere to lock pointer (Fortnite/CoD style)
renderer.domElement.addEventListener('click', () => {
  renderer.domElement.requestPointerLock();
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
  hintUI.innerHTML = pointerLocked
    ? 'WASD = Move &nbsp;|&nbsp; Shift = Run &nbsp;|&nbsp; Mouse = Look &nbsp;|&nbsp; Left Click = Shoot &nbsp;|&nbsp; ESC = Release'
    : '🖱️ Click game to start | WASD to move';
});

window.addEventListener('mousemove', (e) => {
  if (!pointerLocked) return;
  const sens = 0.002;
  cameraYaw -= e.movementX * sens;
  cameraPitch += e.movementY * sens; // mouse down = positive Y = pitch increases (looks down)
  // Clamp pitch: -0.3 (looking up, near ground) to 1.4 (looking almost straight down from above)
  cameraPitch = Math.max(-0.3, Math.min(1.4, cameraPitch));
});

// Shoot on left-click (when pointer is locked)
window.addEventListener('mousedown', (e) => {
  if (!pointerLocked || e.button !== 0) return;
  if (!localPlayerId || localHealth <= 0 || !players[localPlayerId]) return;
  const lp = players[localPlayerId];

  // The camera's center is the crosshair. Pick a point far along the camera's sightline.
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  const aimPoint = camera.position.clone().add(camDir.multiplyScalar(100));

  // The bullet originates from the player's head/gun level and travels exactly toward the aimPoint.
  const origin = lp.group.position.clone().add(new THREE.Vector3(0, 1.5, 0));
  const shotDir = aimPoint.clone().sub(origin).normalize();

  socket.emit('shoot', { origin, dir: { x: shotDir.x, y: shotDir.y, z: shotDir.z } });
});

// ============================
// PHYSICS / MOVEMENT STATE
// ============================
const velocity = new THREE.Vector2(0, 0); // x, z velocity
const WALK_ACCEL = 0.012;
const RUN_ACCEL = 0.022;
const MAX_WALK = 0.12;
const MAX_RUN = 0.22;
const FRICTION = 0.82; // multiplied each frame — creates natural deceleration

// ============================
// CAMERA STATE
// ============================
const camOffset = new THREE.Vector3();
const camLookAt = new THREE.Vector3();
let camSnapped = false;

// ============================
// GAME LOOP
// ============================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05); // cap delta so big lag spikes don't teleport

  // --- Animate pickups (float + spin) ---
  for (const p of Object.values(pickups)) {
    if (p.mesh) {
      p.mesh.rotation.y += delta * 1.8;
      p.mesh.position.y = 1.2 + Math.sin(Date.now() * 0.002) * 0.18;
    }
  }

  // --- Animate bullets ---
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= delta;
    if (b.life <= 0) {
      scene.remove(b.mesh);
      bullets.splice(i, 1);
    } else {
      b.mesh.position.addScaledVector(b.dir, delta * 80); // speed 80 u/s
    }
  }

  if (localPlayerId && players[localPlayerId]) {
    const lp = players[localPlayerId];

    const isRunning = keys['ShiftLeft'] || keys['ShiftRight'];
    const accel = isRunning ? RUN_ACCEL : WALK_ACCEL;
    const maxSpd = isRunning ? (speedBoostActive ? MAX_RUN * 1.5 : MAX_RUN) : (speedBoostActive ? MAX_WALK * 1.5 : MAX_WALK);

    // Build the desired movement direction relative to the CAMERA
    let wishX = 0, wishZ = 0;
    if (keys['KeyW'] || keys['ArrowUp']) { wishZ -= 1; }
    if (keys['KeyS'] || keys['ArrowDown']) { wishZ += 1; }
    if (keys['KeyA'] || keys['ArrowLeft']) { wishX -= 1; }
    if (keys['KeyD'] || keys['ArrowRight']) { wishX += 1; }

    // Rotate wish vector by camera yaw
    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    const worldX = wishX * cos + wishZ * sin;
    const worldZ = wishX * -sin + wishZ * cos;

    const hasInput = wishX !== 0 || wishZ !== 0;

    // Normalise diagonal movement
    const inputLen = Math.sqrt(worldX * worldX + worldZ * worldZ);
    const normX = inputLen > 0 ? worldX / inputLen : 0;
    const normZ = inputLen > 0 ? worldZ / inputLen : 0;

    // Accelerate velocity toward desired direction
    if (hasInput) {
      velocity.x += normX * accel;
      velocity.y += normZ * accel;
    }

    // Clamp to max speed
    const curSpd = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y);
    if (curSpd > maxSpd) {
      const scale = maxSpd / curSpd;
      velocity.x *= scale;
      velocity.y *= scale;
    }

    // Apply friction (drag)
    velocity.x *= FRICTION;
    velocity.y *= FRICTION;

    // Move player
    lp.group.position.x += velocity.x;
    lp.group.position.z += velocity.y;

    const isMoving = curSpd > 0.005;

    // Always rotate player to face the crosshair (camera forward)
    const targetAngle = cameraYaw + Math.PI;
    let diff = targetAngle - lp.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    lp.group.rotation.y += diff * 0.25;

    // Visual body tilt
    const body = lp.group.children[0]?.children[0];
    if (body) body.rotation.x = isMoving ? (isRunning ? 0.22 : 0.1) : 0;

    // Emit to server
    if (isMoving || lp.isMoving !== isMoving) {
      lp.isMoving = isMoving;
      socket.emit('move', {
        x: lp.group.position.x,
        y: lp.group.position.y,
        z: lp.group.position.z,
        rotation: lp.group.rotation.y,
        isMoving,
      });
    }

    // === THIRD-PERSON CAMERA (orbits player) ===
    const camDistBase = 10;
    const center = lp.group.position.clone().add(new THREE.Vector3(0, 1.5, 0)); // head level

    // Fortnite right-shoulder offset
    const shoulderOffset = 1.8;
    center.x += Math.cos(cameraYaw) * shoulderOffset;
    center.z += -Math.sin(cameraYaw) * shoulderOffset;

    // Spherical orbit calculation
    const camDist = camDistBase * Math.cos(cameraPitch);
    const camHeight = camDistBase * Math.sin(cameraPitch);

    // Camera orbits at cameraYaw around the player
    const camX = center.x + Math.sin(cameraYaw) * camDist;
    const camZ = center.z + Math.cos(cameraYaw) * camDist;
    let camY = center.y + camHeight;

    // Prevent camera from clipping below the map floor (ground is at 0)
    camY = Math.max(0.6, camY);

    camOffset.set(camX, camY, camZ);
    camLookAt.copy(center);

    if (!camSnapped) {
      camera.position.copy(camOffset);
      camSnapped = true;
    } else {
      camera.position.lerp(camOffset, 0.15);
    }
    camera.lookAt(camLookAt);
  }

  for (const p of Object.values(players)) {
    if (p.mixer) p.mixer.update(delta);
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Update initial hint before pointer is locked
hintUI.innerHTML = '🖱️ Click to start — then WASD to move, mouse to look';

animate();


