import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import * as RAPIER from '@dimforge/rapier3d';
const app = express();
app.use(cors());
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});
let world;
let gameLoopInterval;
const players = {};
const PHYSICS_TICK_RATE = 60;
const TICK_SECONDS = 1 / PHYSICS_TICK_RATE;
function init() {
    const gravity = { x: 0.0, y: -9.81, z: 0.0 };
    world = new RAPIER.World(gravity);
    // Ground Plane
    const groundColliderDesc = RAPIER.ColliderDesc.cuboid(50, 1, 50);
    world.createCollider(groundColliderDesc);
    console.log('Rapier3D initialized');
    startGameLoop();
}
init();
function startGameLoop() {
    gameLoopInterval = setInterval(() => {
        world.step();
        // Broadcast state to all clients
        io.emit('gameState', { players });
    }, TICK_SECONDS * 1000);
}
io.on('connection', (socket) => {
    console.log(`Player connected: ${socket.id}`);
    players[socket.id] = { x: 0, y: 5, z: 0, rotation: 0 };
    // Send current players to the new player
    socket.emit('init', { id: socket.id, players });
    // Broadcast new player to others
    socket.broadcast.emit('playerJoined', { id: socket.id, state: players[socket.id] });
    socket.on('move', (data) => {
        if (players[socket.id]) {
            players[socket.id] = { ...players[socket.id], ...data };
        }
    });
    socket.on('disconnect', () => {
        console.log(`Player disconnected: ${socket.id}`);
        delete players[socket.id];
        io.emit('playerLeft', socket.id);
    });
});
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});
//# sourceMappingURL=index.js.map