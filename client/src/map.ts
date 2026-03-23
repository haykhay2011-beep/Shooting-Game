import * as THREE from 'three';

// ==========================================
//  MAP BUILDING UTILITIES
// ==========================================

function makeMaterial(color: number, roughness = 0.8, metalness = 0.1): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

// ==========================================
//  BUILDINGS
// ==========================================

function addBuilding(
    scene: THREE.Scene,
    colliderBoxes: Array<{ x: number, y: number, z: number, hw: number, hh: number, hd: number }>,
    x: number, z: number,
    width: number, height: number, depth: number,
    color: number
) {
    const group = new THREE.Group();

    // Main structure
    const wallMat = makeMaterial(color);
    const roofMat = makeMaterial(0x3a2a1a);
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x88ccff, roughness: 0.1, metalness: 0.3 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
    body.position.y = height / 2;
    group.add(body);

    // Roof
    const roofHeight = 1.0;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, roofHeight, depth + 0.3), roofMat);
    roof.position.y = height + roofHeight / 2;
    group.add(roof);

    // Windows
    const winW = 0.8, winH = 0.8, winD = 0.05;
    const windowPositions = [
        { axis: 'z', side: depth / 2 + 0.01 },
        { axis: 'z', side: -depth / 2 - 0.01 },
        { axis: 'x', side: width / 2 + 0.01 },
        { axis: 'x', side: -width / 2 - 0.01 },
    ];
    const numWinX = Math.max(1, Math.floor(width / 2.5));
    const numFloors = Math.max(1, Math.floor(height / 3));

    for (const wp of windowPositions) {
        const isZSide = wp.axis === 'z';
        const count = isZSide ? numWinX : Math.max(1, Math.floor(depth / 2.5));
        const span = isZSide ? width : depth;

        for (let floor = 0; floor < numFloors; floor++) {
            const yPos = 1.5 + floor * 3;
            for (let i = 0; i < count; i++) {
                const offset = (i + 0.5) * span / count - span / 2;
                const win = new THREE.Mesh(new THREE.BoxGeometry(
                    isZSide ? winW : winD, winH, isZSide ? winD : winW
                ), windowMat);
                win.position.set(
                    isZSide ? offset : wp.side,
                    yPos,
                    isZSide ? wp.side : offset
                );
                group.add(win);
            }
        }
    }

    // Door
    const doorMat = makeMaterial(0x5c3d1e);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.1), doorMat);
    door.position.set(0, 1.1, depth / 2 + 0.05);
    group.add(door);

    group.position.set(x, 0, z);
    group.castShadow = true;
    scene.add(group);

    // Server-side collider registration
    colliderBoxes.push({ x, y: height / 2, z, hw: width / 2, hh: height / 2, hd: depth / 2 });
}

function addWatchTower(
    scene: THREE.Scene,
    colliderBoxes: Array<{ x: number, y: number, z: number, hw: number, hh: number, hd: number }>,
    x: number, z: number
) {
    const group = new THREE.Group();
    const wallMat = makeMaterial(0x777777);
    const platformMat = makeMaterial(0x5a4a3a);

    // 3-story tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 9, 3), wallMat);
    tower.position.y = 4.5;
    group.add(tower);

    // Top platform overhang
    const platform = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 5), platformMat);
    platform.position.y = 9.2;
    group.add(platform);

    // Railings
    const railMat = makeMaterial(0x333333);
    for (let i = 0; i < 4; i++) {
        const railing = new THREE.Mesh(new THREE.BoxGeometry(i % 2 === 0 ? 5 : 0.15, 1, i % 2 === 0 ? 0.15 : 5), railMat);
        const side = 2.4;
        railing.position.set(i < 2 ? (i === 0 ? side : -side) : 0, 9.9, i >= 2 ? (i === 2 ? side : -side) : 0);
        group.add(railing);
    }

    // Ladder rungs
    const rungMat = makeMaterial(0x888888, 0.5, 0.6);
    for (let i = 0; i < 9; i++) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.1), rungMat);
        rung.position.set(0, i + 0.5, 1.6);
        group.add(rung);
    }

    group.position.set(x, 0, z);
    scene.add(group);

    colliderBoxes.push({ x, y: 4.5, z, hw: 1.5, hh: 4.5, hd: 1.5 });
}

// ==========================================
//  TREES
// ==========================================

function addTree(scene: THREE.Scene, x: number, z: number, height = 5) {
    const group = new THREE.Group();
    const trunkMat = makeMaterial(0x5c3317, 0.9, 0.05);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1a5c1a, roughness: 0.95 });
    const foliageMatDark = new THREE.MeshStandardMaterial({ color: 0x124012, roughness: 0.95 });

    // Trunk
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, height * 0.45, 8), trunkMat);
    trunk.position.y = height * 0.225;
    group.add(trunk);

    // Layered foliage cones
    const layers = 4;
    for (let i = 0; i < layers; i++) {
        const t = i / (layers - 1);
        const coneH = height * 0.45 * (1 - t * 0.5);
        const coneR = height * 0.25 * (1 - t * 0.6);
        const yPos = height * 0.4 + t * height * 0.5;
        const mat = i % 2 === 0 ? foliageMat : foliageMatDark;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(coneR, coneH, 8), mat);
        cone.position.y = yPos;
        group.add(cone);
    }

    group.position.set(x, 0, z);
    group.rotation.y = Math.random() * Math.PI * 2;
    scene.add(group);
}

// ==========================================
//  ROCKS
// ==========================================

function addRockCluster(scene: THREE.Scene, cx: number, cz: number, count = 3) {
    const rockMat = makeMaterial(0x888888, 0.95, 0.05);

    for (let i = 0; i < count; i++) {
        const radius = 0.3 + Math.random() * 0.8;
        const geo = new THREE.IcosahedronGeometry(radius, 1);
        // Randomize vertices for organic look
        const pos = geo.attributes.position;
        for (let v = 0; v < pos.count; v++) {
            pos.setXYZ(v,
                pos.getX(v) * (1 + (Math.random() - 0.5) * 0.4),
                pos.getY(v) * (1 + (Math.random() - 0.5) * 0.4),
                pos.getZ(v) * (1 + (Math.random() - 0.5) * 0.4)
            );
        }
        geo.computeVertexNormals();

        const rock = new THREE.Mesh(geo, rockMat);
        rock.position.set(
            cx + (Math.random() - 0.5) * 4,
            radius * 0.6,
            cz + (Math.random() - 0.5) * 4
        );
        rock.rotation.set(Math.random(), Math.random(), Math.random());
        scene.add(rock);
    }
}

// ==========================================
//  CRATES
// ==========================================

function addCrateCluster(scene: THREE.Scene, cx: number, cz: number) {
    const woodMat = makeMaterial(0x8b6914, 0.9, 0.01);
    const darkWoodMat = makeMaterial(0x5c4410, 0.95, 0.01);

    const positions = [
        { x: 0, z: 0, stack: 2 },
        { x: 1.2, z: 0, stack: 1 },
        { x: 0, z: 1.2, stack: 1 },
        { x: 1.2, z: 1.2, stack: 2 },
    ];

    for (const p of positions) {
        for (let s = 0; s < p.stack; s++) {
            const size = 0.9 + Math.random() * 0.2;
            const box = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), s % 2 === 0 ? woodMat : darkWoodMat);
            box.position.set(cx + p.x, size * (s + 0.5), cz + p.z);
            box.rotation.y = Math.random() * 0.3;

            // Crate planks
            const plankMat = makeMaterial(0x5c4410, 1, 0.0);
            const h = new THREE.Mesh(new THREE.BoxGeometry(size + 0.02, 0.08, 0.08), plankMat);
            const v = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, size + 0.02), plankMat);
            h.position.y = 0; v.position.y = 0;
            const group = new THREE.Group();
            group.add(box); group.add(h); group.add(v);
            group.position.set(cx + p.x, size * (s + 0.5), cz + p.z);
            group.rotation.y = box.rotation.y;
            scene.add(group);
        }
    }
}

// ==========================================
//  EXPLOSIVE BARRELS
// ==========================================

export interface BarrelInfo {
    id: string;
    mesh: THREE.Mesh;
    x: number;
    z: number;
    exploded: boolean;
}

export const barrels: BarrelInfo[] = [];

function addBarrel(scene: THREE.Scene, x: number, z: number): BarrelInfo {
    const group = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcc2200, roughness: 0.6, metalness: 0.6 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5, metalness: 0.8 });
    const labelMat = new THREE.MeshStandardMaterial({ color: 0xffdd00, roughness: 1 });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.2, 16), metalMat);
    body.position.y = 0.6;
    group.add(body);

    // Bands
    for (const yBand of [0.3, 0.9]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16), bandMat);
        band.position.y = yBand;
        group.add(band);
    }

    // Warning label
    const label = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.05), labelMat);
    label.position.set(0, 0.6, 0.41);
    group.add(label);

    // Top cap
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16), bandMat);
    cap.position.y = 1.25;
    group.add(cap);

    group.position.set(x, 0, z);
    scene.add(group);

    const barrelInfo: BarrelInfo = {
        id: `barrel_${x}_${z}`,
        mesh: body,
        x, z,
        exploded: false
    };
    barrels.push(barrelInfo);
    return barrelInfo;
}

// ==========================================
//  FOUNTAIN
// ==========================================

function addFountain(scene: THREE.Scene) {
    const stoneMat = makeMaterial(0xaaaaaa, 0.85, 0.1);
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x3399ff, roughness: 0.0, metalness: 0.2, transparent: true, opacity: 0.8 });

    // Base ring
    const base = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.0, 0.6, 20), stoneMat);
    base.position.y = 0.3;
    scene.add(base);

    // Inner wall
    const wall = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.5, 20), stoneMat);
    wall.rotation.x = -Math.PI / 2;
    wall.position.y = 0.8;
    scene.add(wall);

    // Center pillar
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 1.5, 12), stoneMat);
    pillar.position.y = 0.75;
    scene.add(pillar);

    // Water surface
    const water = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.1, 20), waterMat);
    water.position.y = 0.65;
    scene.add(water);

    // Top bowl
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.3, 0.3, 12), stoneMat);
    bowl.position.y = 1.65;
    scene.add(bowl);
}

// ==========================================
//  FENCE LINE
// ==========================================

function addFence(scene: THREE.Scene) {
    const postMat = makeMaterial(0x666666, 0.7, 0.5);
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.5, metalness: 0.7 });

    const size = 48;
    const spacing = 4;

    for (let x = -size / 2; x <= size / 2; x += spacing) {
        for (const z of [-size / 2, size / 2]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.5, 6), postMat);
            post.position.set(x, 1.25, z);
            scene.add(post);
        }
    }
    for (let z = -size / 2; z <= size / 2; z += spacing) {
        for (const x of [-size / 2, size / 2]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.5, 6), postMat);
            post.position.set(x, 1.25, z);
            scene.add(post);
        }
    }

    // Wire runs (horizontal rods along each side)
    for (const h of [0.8, 1.5, 2.2]) {
        for (const side of [-size / 2, size / 2]) {
            const wireH = new THREE.Mesh(new THREE.BoxGeometry(size, 0.05, 0.05), wireMat);
            wireH.position.set(0, h, side);
            scene.add(wireH);
            const wireV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, size), wireMat);
            wireV.position.set(side, h, 0);
            scene.add(wireV);
        }
    }
}

// ==========================================
//  GROUND DETAILS
// ==========================================

function addGroundDetail(scene: THREE.Scene) {
    // Dirt path across the center
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xb8987a, roughness: 1 });
    const pathH = new THREE.Mesh(new THREE.PlaneGeometry(4, 50), pathMat);
    pathH.rotation.x = -Math.PI / 2;
    pathH.position.y = 0.01;
    scene.add(pathH);
    const pathV = new THREE.Mesh(new THREE.PlaneGeometry(50, 4), pathMat);
    pathV.rotation.x = -Math.PI / 2;
    pathV.position.y = 0.01;
    scene.add(pathV);
}

// ==========================================
//  MAIN BUILD FUNCTION
// ==========================================

export interface MapData {
    colliderBoxes: Array<{ x: number, y: number, z: number, hw: number, hh: number, hd: number }>;
    barrels: BarrelInfo[];
}

export function buildMap(scene: THREE.Scene): MapData {
    const colliderBoxes: MapData['colliderBoxes'] = [];

    // Ground details (paths)
    addGroundDetail(scene);

    // Central fountain
    addFountain(scene);

    // ---- BUILDINGS ----
    // Barracks A (NW)
    addBuilding(scene, colliderBoxes, -12, -14, 10, 5, 6, 0x8a7060);
    // Barracks B (SW)
    addBuilding(scene, colliderBoxes, -12, 14, 10, 5, 6, 0x8a7060);
    // Warehouse (W) — wide single-floor
    addBuilding(scene, colliderBoxes, -18, 0, 6, 4, 14, 0x706050);
    // Watch Tower (E)
    addWatchTower(scene, colliderBoxes, 16, 0);
    // Small outpost (NE)
    addBuilding(scene, colliderBoxes, 12, -16, 6, 4, 6, 0x7a6050);
    // Small outpost (SE)
    addBuilding(scene, colliderBoxes, 12, 16, 6, 4, 6, 0x7a6050);

    // ---- TREES ----
    const treePositions = [
        [-6, -22], [0, -22], [6, -22],
        [-6, 22], [0, 22], [6, 22],
        [-22, -6], [-22, 0], [-22, 6],
        [22, -8], [22, 0], [22, 8],
        [-8, -8], [8, 8],
        [-20, -20], [20, -20], [-20, 20], [20, 20],
    ];
    for (const [tx, tz] of treePositions) {
        addTree(scene, tx, tz, 4 + Math.random() * 4);
    }

    // ---- ROCKS ----
    addRockCluster(scene, -5, -12, 4);
    addRockCluster(scene, 5, 12, 3);
    addRockCluster(scene, 14, -10, 3);
    addRockCluster(scene, -15, 10, 4);

    // ---- CRATES ----
    addCrateCluster(scene, 6, -6);
    addCrateCluster(scene, -6, 6);
    addCrateCluster(scene, 2, 8);

    // ---- EXPLOSIVE BARRELS ----
    addBarrel(scene, 4, -4);
    addBarrel(scene, -4, 4);
    addBarrel(scene, 10, 5);
    addBarrel(scene, -10, -5);
    addBarrel(scene, 0, -10);

    // ---- FENCE ----
    addFence(scene);

    return { colliderBoxes, barrels };
}
