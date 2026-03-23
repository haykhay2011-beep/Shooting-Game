import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import RAPIER from '@dimforge/rapier3d-compat';

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

let world: RAPIER.World;
let gameLoopInterval: NodeJS.Timeout;

interface PlayerState {
    x: number;
    y: number;
    z: number;
    rotation: number;
    health: number;
    isMoving: boolean;
}

interface Pickup {
    id: string;
    type: 'health' | 'speed';
    x: number;
    y: number;
    z: number;
}

const players: { [id: string]: PlayerState } = {};
const playerColliders: { [id: string]: RAPIER.Collider } = {};
const pickups: { [id: string]: Pickup } = {};

let pickupIdCounter = 0;

// Track explosive barrels
const explodedBarrels = new Set<string>();

// Barrel positions (matches client map.ts)
const barrelPositions: Array<{ id: string, x: number, z: number }> = [
    { id: 'barrel_4_-4', x: 4, z: -4 },
    { id: 'barrel_-4_4', x: -4, z: 4 },
    { id: 'barrel_10_5', x: 10, z: 5 },
    { id: 'barrel_-10_-5', x: -10, z: -5 },
    { id: 'barrel_0_-10', x: 0, z: -10 },
];

const PHYSICS_TICK_RATE = 60;
const TICK_SECONDS = 1 / PHYSICS_TICK_RATE;

async function init() {
    await RAPIER.init();
    const gravity = { x: 0.0, y: -9.81, z: 0.0 };
    world = new RAPIER.World(gravity);

    // Ground Plane (100x100 to match expanded client ground)
    const groundColliderDesc = RAPIER.ColliderDesc.cuboid(50, 1, 50);
    world.createCollider(groundColliderDesc);

    console.log('Rapier3D initialized');
    startGameLoop();
}

init();

function startGameLoop() {
    gameLoopInterval = setInterval(() => {
        world.step();

        // Check for pickup collisions
        for (const [playerId, player] of Object.entries(players)) {
            if (player.health <= 0) continue;

            for (const [pickupId, pickup] of Object.entries(pickups)) {
                const dx = player.x - pickup.x;
                const dz = player.z - pickup.z;
                const distSq = dx * dx + dz * dz;

                // Assuming pickup radius is ~1 unit
                if (distSq < 4.0) { // Distance < 2.0
                    if (pickup.type === 'health') {
                        player.health = Math.min(100, player.health + 50);
                        io.emit('healthChanged', { id: playerId, health: player.health });
                    } else if (pickup.type === 'speed') {
                        io.to(playerId).emit('speedBoost');
                    }
                    delete pickups[pickupId];
                    io.emit('pickupCollected', pickupId);
                }
            }
        }

        // Broadcast state to all clients
        io.emit('gameState', { players });
    }, TICK_SECONDS * 1000);

    // Pickup Spawner
    setInterval(() => {
        if (Object.keys(pickups).length < 5) {
            const id = `pickup_${pickupIdCounter++}`;
            const type = Math.random() > 0.5 ? 'health' : 'speed';
            const pickup: Pickup = {
                id,
                type,
                x: Math.random() * 40 - 20,
                y: 1,
                z: Math.random() * 40 - 20
            };
            pickups[id] = pickup;
            io.emit('pickupSpawned', pickup);
        }
    }, 5000);
}

io.on('connection', (socket) => {
    console.log(`Player connected: ${socket.id}`);

    players[socket.id] = { x: 0, y: 0, z: 0, rotation: 0, health: 100, isMoving: false };

    if (world) {
        const colliderDesc = RAPIER.ColliderDesc.capsule(1, 0.5);
        const collider = world.createCollider(colliderDesc);
        collider.setTranslation({ x: 0, y: 6.5, z: 0 });
        playerColliders[socket.id] = collider;
    }

    // Send current players and pickups to the new player
    socket.emit('init', { id: socket.id, players, pickups });

    // Broadcast new player to others
    socket.broadcast.emit('playerJoined', { id: socket.id, state: players[socket.id] });

    socket.on('move', (data) => {
        const player = players[socket.id];
        if (player) {
            const updatedPlayer = { ...player, ...data };
            players[socket.id] = updatedPlayer;
            const collider = playerColliders[socket.id];
            if (collider) {
                collider.setTranslation({
                    x: updatedPlayer.x,
                    y: updatedPlayer.y + 1.5,
                    z: updatedPlayer.z
                });
            }
        }
    });

    socket.on('shoot', (data: { origin: { x: number, y: number, z: number }, dir: { x: number, y: number, z: number } }) => {
        const player = players[socket.id];
        if (!world || !player || player.health <= 0) return;

        // Start ray slightly ahead to avoid hitting oneself
        const spawnOffset = 2.0;
        const origin = {
            x: data.origin.x + data.dir.x * spawnOffset,
            y: data.origin.y + data.dir.y * spawnOffset,
            z: data.origin.z + data.dir.z * spawnOffset
        };
        const ray = new RAPIER.Ray(origin, data.dir);
        const maxToi = 100.0;
        const hit = world.castRay(ray, maxToi, true);

        // Broadcast to clients to draw visual tracer
        io.emit('bulletFired', { origin, dir: data.dir });

        if (hit && hit.collider) {
            for (const [id, collider] of Object.entries(playerColliders)) {
                if (collider === hit.collider && id !== socket.id) {
                    const hitPlayer = players[id];
                    if (!hitPlayer) continue;

                    hitPlayer.health -= 25;
                    if (hitPlayer.health <= 0) {
                        hitPlayer.health = 100;
                        hitPlayer.x = Math.random() * 20 - 10;
                        hitPlayer.z = Math.random() * 20 - 10;
                        hitPlayer.y = 5;

                        collider.setTranslation({
                            x: hitPlayer.x,
                            y: hitPlayer.y + 1.5,
                            z: hitPlayer.z
                        });

                        io.emit('playerRespawned', { id, state: hitPlayer });
                    }
                    io.emit('healthChanged', { id, health: hitPlayer.health });
                    break;
                }
            }
        }
    });

    socket.on('mapColliders', (boxes: Array<{ x: number, y: number, z: number, hw: number, hh: number, hd: number }>) => {
        if (!world) return;
        for (const b of boxes) {
            const desc = RAPIER.ColliderDesc.cuboid(b.hw, b.hh, b.hd);
            const col = world.createCollider(desc);
            col.setTranslation({ x: b.x, y: b.y, z: b.z });
        }
        console.log(`Registered ${boxes.length} building colliders`);
    });

    socket.on('barrelShot', (barrelId: string) => {
        if (explodedBarrels.has(barrelId)) return;
        const barrel = barrelPositions.find(b => b.id === barrelId);
        if (!barrel) return;

        explodedBarrels.add(barrelId);
        io.emit('barrelExploded', barrelId);

        // AoE damage to all players within 4 units
        for (const [id, player] of Object.entries(players)) {
            const dx = player.x - barrel.x;
            const dz = player.z - barrel.z;
            if (dx * dx + dz * dz < 16) { // radius 4
                player.health -= 50;
                if (player.health <= 0) {
                    player.health = 100;
                    player.x = Math.random() * 20 - 10;
                    player.z = Math.random() * 20 - 10;
                    player.y = 5;
                    const col = playerColliders[id];
                    if (col) col.setTranslation({ x: player.x, y: player.y + 1.5, z: player.z });
                    io.emit('playerRespawned', { id, state: player });
                }
                io.emit('healthChanged', { id, health: player.health });
            }
        }
    });

    socket.on('disconnect', () => {
        console.log(`Player disconnected: ${socket.id}`);
        const collider = playerColliders[socket.id];
        if (world && collider) {
            world.removeCollider(collider, false);
            delete playerColliders[socket.id];
        }
        delete players[socket.id];
        io.emit('playerLeft', socket.id);
    });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});
