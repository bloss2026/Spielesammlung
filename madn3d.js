(function (global) {
    'use strict';

    const GRID_SPACING = 0.78;
    const GRID_CENTER = 5;

    function create(canvas, trackCoords, playerDefs, muehleNodes, muehleEdges) {
        const THREE = global.THREE;
        if (!THREE) throw new Error('Three.js konnte nicht geladen werden.');

        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
        const target = new THREE.Vector3(0, 0.15, 0);
        const orbit = { azimuth: 0, polar: 0, distance: 16 };
        let autoRotate = false;
        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();

        scene.add(new THREE.HemisphereLight(0xfff0d2, 0x293526, 1.65));
        const sunlight = new THREE.DirectionalLight(0xfff5df, 2.6);
        sunlight.position.set(-5, 16, 6);
        sunlight.castShadow = true;
        sunlight.shadow.mapSize.set(1024, 1024);
        sunlight.shadow.radius = 4;
        sunlight.shadow.camera.left = -7;
        sunlight.shadow.camera.right = 7;
        sunlight.shadow.camera.top = 7;
        sunlight.shadow.camera.bottom = -7;
        sunlight.shadow.bias = -0.0004;
        scene.add(sunlight);

        const makeMaterial = (color, extra) => new THREE.MeshStandardMaterial(Object.assign({
            color,
            roughness: 0.72,
            metalness: 0.02
        }, extra || {}));
        const wood = makeMaterial('#754820');
        const woodTop = makeMaterial('#c29162');
        const railWood = makeMaterial('#8b5a2b');
        const madnFelt = makeMaterial('#20483a', { roughness: 0.96 });
        const boardInlay = makeMaterial('#d9b675', { roughness: 0.5, metalness: 0.12 });
        const medallionBase = makeMaterial('#744a20', { roughness: 0.48, metalness: 0.16 });
        const medallionTop = makeMaterial('#e6c77e', { roughness: 0.36, metalness: 0.24 });
        const trackMaterial = makeMaterial('#f5eddf');
        const seatMaterials = playerDefs.map(def => ({
            home: makeMaterial(def.dark),
            tile: makeMaterial(def.color),
            light: makeMaterial(def.light),
            pawn: makeMaterial(def.color, { roughness: 0.35, metalness: 0.08 }),
            pawnLight: makeMaterial(def.light, { roughness: 0.32, metalness: 0.06 })
        }));

        function addBox(parent, x, y, z, width, height, depth, material) {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
            mesh.position.set(x, y, z);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            parent.add(mesh);
            return mesh;
        }

        function gridToWorld(point) {
            return {
                x: (point.x - GRID_CENTER) * GRID_SPACING,
                z: (point.y - GRID_CENTER) * GRID_SPACING
            };
        }

        const board = new THREE.Group();
        scene.add(board);
        addBox(board, 0, -0.28, 0, 9.25, 0.56, 9.25, wood);
        addBox(board, 0, 0.015, 0, 8.72, 0.06, 8.72, madnFelt);
        addBox(board, 0, 0.062, -4.27, 8.52, 0.025, 0.025, boardInlay);
        addBox(board, 0, 0.062, 4.27, 8.52, 0.025, 0.025, boardInlay);
        addBox(board, -4.27, 0.062, 0, 0.025, 0.025, 8.52, boardInlay);
        addBox(board, 4.27, 0.062, 0, 0.025, 0.025, 8.52, boardInlay);
        addBox(board, 0, 0.06, -4.43, 9.3, 0.13, 0.18, railWood);
        addBox(board, 0, 0.06, 4.43, 9.3, 0.13, 0.18, railWood);
        addBox(board, -4.43, 0.06, 0, 0.18, 0.13, 9.3, railWood);
        addBox(board, 4.43, 0.06, 0, 0.18, 0.13, 9.3, railWood);

        const cylinderGeometry = (top, bottom, height, segments = 28) =>
            new THREE.CylinderGeometry(top, bottom, height, segments);
        const trackBaseGeometry = cylinderGeometry(0.33, 0.33, 0.12);
        const trackTopGeometry = cylinderGeometry(0.285, 0.285, 0.1);
        const homeSocketGeometry = cylinderGeometry(0.31, 0.31, 0.08);
        const goalTileGeometry = cylinderGeometry(0.3, 0.3, 0.1);

        playerDefs.forEach(def => {
            const materials = seatMaterials[def.id];
            const houseCenter = def.houseCoords.reduce((sum, point) => {
                const world = gridToWorld(point);
                return { x: sum.x + world.x / 4, z: sum.z + world.z / 4 };
            }, { x: 0, z: 0 });
            addBox(board, houseCenter.x, 0.065, houseCenter.z, 1.65, 0.08, 1.65, materials.home);
            const frameOffset = 0.82;
            const frameWidth = 1.65;
            [
                addBox(board, houseCenter.x, 0.12, houseCenter.z - frameOffset, frameWidth, 0.025, 0.025, boardInlay),
                addBox(board, houseCenter.x, 0.12, houseCenter.z + frameOffset, frameWidth, 0.025, 0.025, boardInlay),
                addBox(board, houseCenter.x - frameOffset, 0.12, houseCenter.z, 0.025, 0.025, frameWidth, boardInlay),
                addBox(board, houseCenter.x + frameOffset, 0.12, houseCenter.z, 0.025, 0.025, frameWidth, boardInlay)
            ].forEach(frame => { frame.castShadow = false; });
            def.houseCoords.forEach(point => {
                const world = gridToWorld(point);
                const socket = new THREE.Mesh(homeSocketGeometry, materials.tile);
                socket.position.set(world.x, 0.13, world.z);
                socket.castShadow = false;
                board.add(socket);
            });
            def.goalCoords.forEach(point => {
                const world = gridToWorld(point);
                const tile = new THREE.Mesh(goalTileGeometry, materials.tile);
                tile.position.set(world.x, 0.1, world.z);
                tile.castShadow = false;
                tile.receiveShadow = true;
                board.add(tile);
            });
        });

        trackCoords.forEach((point, index) => {
            const world = gridToWorld(point);
            const start = playerDefs.find(def => def.startOffset === index);
            const base = new THREE.Mesh(trackBaseGeometry, wood);
            base.position.set(world.x, 0.06, world.z);
            base.castShadow = false;
            board.add(base);
            const top = new THREE.Mesh(trackTopGeometry, start ? seatMaterials[start.id].tile : trackMaterial);
            top.position.set(world.x, 0.17, world.z);
            top.castShadow = false;
            top.receiveShadow = true;
            board.add(top);
        });

        const centerWedges = [
            { color: playerDefs[0].color, points: [[-0.8, -0.4], [-0.8, 0.4], [0, 0]] },
            { color: playerDefs[1].color, points: [[0.4, -0.8], [-0.4, -0.8], [0, 0]] },
            { color: playerDefs[2].color, points: [[0.8, 0.4], [0.8, -0.4], [0, 0]] },
            { color: playerDefs[3].color, points: [[-0.4, 0.8], [0.4, 0.8], [0, 0]] }
        ];
        centerWedges.forEach(wedge => {
            const geometry = new THREE.BufferGeometry();
            const vertices = new Float32Array(wedge.points.flatMap(point => [point[0], 0.12, point[1]]));
            geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
            const triangle = new THREE.Mesh(geometry, makeMaterial(wedge.color, { side: THREE.DoubleSide }));
            triangle.receiveShadow = true;
            board.add(triangle);
        });
        const medallion = new THREE.Mesh(
            cylinderGeometry(0.27, 0.27, 0.075, 40),
            medallionBase
        );
        medallion.position.y = 0.17;
        medallion.castShadow = true;
        medallion.receiveShadow = true;
        board.add(medallion);
        const medallionFace = new THREE.Mesh(
            cylinderGeometry(0.225, 0.225, 0.035, 40),
            medallionTop
        );
        medallionFace.position.y = 0.22;
        medallionFace.castShadow = true;
        medallionFace.receiveShadow = true;
        board.add(medallionFace);

        const pawnBaseGeometry = new THREE.CylinderGeometry(0.24, 0.26, 0.16, 24);
        const pawnBodyGeometry = new THREE.CylinderGeometry(0.115, 0.2, 0.34, 24);
        const pawnCollarGeometry = new THREE.CylinderGeometry(0.14, 0.14, 0.09, 24);
        const pawnHeadGeometry = new THREE.SphereGeometry(0.16, 16, 12);
        const pawnShadowGeometry = new THREE.CircleGeometry(0.29, 24);
        const selectionRingGeometry = new THREE.TorusGeometry(0.33, 0.035, 8, 32);
        const selectionMaterial = makeMaterial('#fff0a6', { emissive: '#b38b19', emissiveIntensity: 0.25 });
        const pieceGroups = new Map();
        const selectableGroups = [];

        playerDefs.forEach(def => {
            const materials = seatMaterials[def.id];
            for (let pieceId = 0; pieceId < 4; pieceId++) {
                const group = new THREE.Group();
                group.userData.pick = null;
                const shadow = new THREE.Mesh(pawnShadowGeometry, new THREE.MeshBasicMaterial({
                    color: '#000000', transparent: true, opacity: 0.15, depthWrite: false
                }));
                shadow.rotation.x = -Math.PI / 2;
                shadow.position.y = 0.018;
                group.add(shadow);

                const base = new THREE.Mesh(pawnBaseGeometry, materials.pawn);
                base.position.y = 0.08;
                const body = new THREE.Mesh(pawnBodyGeometry, materials.pawn);
                body.position.y = 0.32;
                const collar = new THREE.Mesh(pawnCollarGeometry, materials.pawnLight);
                collar.position.y = 0.53;
                const head = new THREE.Mesh(pawnHeadGeometry, materials.pawnLight);
                head.position.y = 0.72;
                [base, body, collar, head].forEach(mesh => {
                    mesh.castShadow = false;
                    mesh.receiveShadow = true;
                    group.add(mesh);
                });

                const ring = new THREE.Mesh(selectionRingGeometry, selectionMaterial);
                ring.rotation.x = Math.PI / 2;
                ring.position.y = 0.035;
                ring.visible = false;
                group.add(ring);
                group.userData.selectionRing = ring;
                group.visible = false;
                scene.add(group);
                pieceGroups.set(`${def.id}-${pieceId}`, group);
            }
        });

        const targetGroup = new THREE.Group();
        scene.add(targetGroup);
        const targetGeometry = new THREE.CylinderGeometry(0.31, 0.31, 0.025, 28);
        const targetRingGeometry = new THREE.TorusGeometry(0.32, 0.035, 8, 28);
        const moveMaterial = makeMaterial('#fef08a', {
            transparent: true, opacity: 0.68, emissive: '#a88012', emissiveIntensity: 0.2, depthWrite: false
        });
        const captureMaterial = makeMaterial('#ef4444', {
            transparent: true, opacity: 0.72, emissive: '#8f1111', emissiveIntensity: 0.25, depthWrite: false
        });
        const targetMarkers = Array.from({ length: 16 }, () => {
            const marker = new THREE.Group();
            marker.userData.pick = null;
            const disc = new THREE.Mesh(targetGeometry, moveMaterial);
            disc.position.y = 0.205;
            const ring = new THREE.Mesh(targetRingGeometry, moveMaterial);
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.224;
            marker.add(disc, ring);
            marker.visible = false;
            targetGroup.add(marker);
            return marker;
        });

        const muehlePickables = [];
        const damePickables = [];
        const muehleGroup = new THREE.Group();
        const dameGroup = new THREE.Group();
        scene.add(muehleGroup, dameGroup);
        muehleGroup.visible = false;
        dameGroup.visible = false;

        function addClassicBase(parent) {
            addBox(parent, 0, -0.28, 0, 9.25, 0.56, 9.25, wood);
            addBox(parent, 0, 0.015, 0, 8.72, 0.06, 8.72, woodTop);
            addBox(parent, 0, 0.06, -4.43, 9.3, 0.13, 0.18, railWood);
            addBox(parent, 0, 0.06, 4.43, 9.3, 0.13, 0.18, railWood);
            addBox(parent, -4.43, 0.06, 0, 0.18, 0.13, 9.3, railWood);
            addBox(parent, 4.43, 0.06, 0, 0.18, 0.13, 9.3, railWood);
        }

        addClassicBase(muehleGroup);
        addClassicBase(dameGroup);

        const muehleNodeMeshes = new Map();
        const muehlePieceGroups = new Map();
        const muehleNodeGeometry = cylinderGeometry(0.31, 0.31, 0.1);
        const muehleLight = makeMaterial('#f8fafc', { roughness: 0.3, metalness: 0.12 });
        const muehleDark = makeMaterial('#1e293b', { roughness: 0.3, metalness: 0.16 });
        const muehleDarkLight = makeMaterial('#475569', { roughness: 0.32, metalness: 0.12 });
        if (muehleNodes && muehleEdges) {
            muehleEdges.forEach(([a, b]) => {
                const pa = muehleNodes[a];
                const pb = muehleNodes[b];
                const x1 = (pa.gx - 3) * 1.25;
                const z1 = (pa.gy - 3) * 1.25;
                const x2 = (pb.gx - 3) * 1.25;
                const z2 = (pb.gy - 3) * 1.25;
                addBox(
                    muehleGroup,
                    (x1 + x2) / 2,
                    0.075,
                    (z1 + z2) / 2,
                    Math.max(0.07, Math.abs(x2 - x1)),
                    0.055,
                    Math.max(0.07, Math.abs(z2 - z1)),
                    railWood
                );
            });
            muehleNodes.forEach(node => {
                const marker = new THREE.Mesh(muehleNodeGeometry, trackMaterial);
                marker.position.set((node.gx - 3) * 1.25, 0.12, (node.gy - 3) * 1.25);
                marker.userData.pick = { type: 'muehle-node', nodeId: node.id };
                marker.castShadow = true;
                marker.receiveShadow = true;
                muehleGroup.add(marker);
                muehleNodeMeshes.set(node.id, marker);
                muehlePickables.push(marker);

                const piece = new THREE.Group();
                piece.userData.pick = { type: 'muehle-node', nodeId: node.id };
                const base = new THREE.Mesh(cylinderGeometry(0.29, 0.29, 0.14, 32), muehleLight);
                base.position.y = 0.22;
                const top = new THREE.Mesh(cylinderGeometry(0.23, 0.23, 0.06, 32), muehleLight);
                top.position.y = 0.32;
                const rim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.025, 8, 32), muehleDark);
                rim.rotation.x = Math.PI / 2;
                rim.position.y = 0.295;
                [base, top, rim].forEach(mesh => {
                    mesh.castShadow = true;
                    mesh.receiveShadow = true;
                    piece.add(mesh);
                });
                piece.position.set((node.gx - 3) * 1.25, 0, (node.gy - 3) * 1.25);
                piece.visible = false;
                muehleGroup.add(piece);
                muehlePieceGroups.set(node.id, piece);
                muehlePickables.push(piece);
            });
        }

        const dameSquares = [];
        const damePieces = [];
        const dameTileMaterials = [
            makeMaterial('#e6c79e'),
            makeMaterial('#5c3718')
        ];
        const damePieceMaterials = [
            null,
            { pawn: muehleLight, pawnLight: muehleLight },
            { pawn: muehleDark, pawnLight: muehleDarkLight }
        ];
        const damePieceGeometry = {
            base: cylinderGeometry(0.39, 0.39, 0.16, 32),
            top: cylinderGeometry(0.33, 0.33, 0.1, 32),
            king: cylinderGeometry(0.29, 0.29, 0.1, 32),
            crown: new THREE.TorusGeometry(0.17, 0.035, 8, 24)
        };
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) {
                const x = (col - 3.5) * 1.0;
                const z = (row - 3.5) * 1.0;
                const pick = { type: 'dame-square', row, col };
                const tile = addBox(
                    dameGroup,
                    x,
                    0.09,
                    z,
                    1,
                    0.08,
                    1,
                    dameTileMaterials[(row + col) % 2]
                );
                tile.userData.pick = pick;
                dameSquares.push({ tile, pick });
                damePickables.push(tile);

                const piece = new THREE.Group();
                piece.userData.pick = pick;
                const base = new THREE.Mesh(damePieceGeometry.base, muehleDark);
                base.position.y = 0.2;
                const top = new THREE.Mesh(damePieceGeometry.top, muehleDark);
                top.position.y = 0.32;
                const king = new THREE.Mesh(damePieceGeometry.king, muehleDark);
                king.position.y = 0.43;
                const crown = new THREE.Mesh(damePieceGeometry.crown, makeMaterial('#fde68a', { metalness: 0.3 }));
                crown.rotation.x = Math.PI / 2;
                crown.position.y = 0.51;
                [base, top, king, crown].forEach(mesh => {
                    mesh.castShadow = true;
                    mesh.receiveShadow = true;
                    piece.add(mesh);
                });
                king.visible = false;
                crown.visible = false;
                piece.position.set(x, 0, z);
                piece.visible = false;
                dameGroup.add(piece);
                damePieces.push(piece);
                damePickables.push(piece);
            }
        }

        function updateCamera() {
            const sinPolar = Math.sin(orbit.polar);
            camera.up.set(0, orbit.polar === 0 ? 0 : 1, orbit.polar === 0 ? -1 : 0);
            camera.position.set(
                orbit.distance * sinPolar * Math.sin(orbit.azimuth),
                orbit.distance * Math.cos(orbit.polar),
                orbit.distance * sinPolar * Math.cos(orbit.azimuth)
            );
            camera.lookAt(target);
        }

        let currentMode = 'madn';
        function setBoardMode(mode) {
            currentMode = mode;
            board.visible = mode === 'madn';
            muehleGroup.visible = mode === 'muehle';
            dameGroup.visible = mode === 'dame';
            targetGroup.visible = mode === 'madn';
            pieceGroups.forEach(group => { group.visible = mode === 'madn' && group.visible; });
        }

        function setCameraPreset(preset) {
            if (preset !== 'top') return;
            orbit.azimuth = 0;
            orbit.polar = 0;
            orbit.distance = 16;
            updateCamera();
            renderer.render(scene, camera);
        }

        function stopAutoRotate() {
            autoRotate = false;
        }

        function toggleAutoRotate() {
            stopAutoRotate();
            return false;
        }

        updateCamera();

        function render(state) {
            setBoardMode('madn');
            const pieces = state && state.pieces ? state.pieces : [];
            pieceGroups.forEach(group => {
                group.visible = false;
                group.userData.pick = null;
                group.userData.selectionRing.visible = false;
            });
            selectableGroups.length = 0;
            pieces.forEach(piece => {
                const group = pieceGroups.get(`${piece.playerId}-${piece.pieceId}`);
                if (!group) return;
                const worldX = (piece.x - GRID_CENTER) * GRID_SPACING;
                const worldZ = (piece.y - GRID_CENTER) * GRID_SPACING;
                group.position.set(worldX, 0.18 + (piece.lift || 0) * GRID_SPACING, worldZ);
                group.visible = true;
                group.userData.selectionRing.visible = !!piece.selectable;
                if (piece.selectable) {
                    group.userData.pick = { type: 'piece', pieceId: piece.pieceId };
                    selectableGroups.push(group);
                }
            });

            const targetObjects = [];
            const seenTargets = new Set();
            let markerIndex = 0;
            targetMarkers.forEach(marker => {
                marker.visible = false;
                marker.userData.pick = null;
            });
            (state && state.destinations ? state.destinations : []).forEach(destination => {
                const key = `${destination.x}:${destination.y}`;
                if (seenTargets.has(key)) return;
                seenTargets.add(key);
                const marker = targetMarkers[markerIndex++];
                if (!marker) return;
                const worldX = (destination.x - GRID_CENTER) * GRID_SPACING;
                const worldZ = (destination.y - GRID_CENTER) * GRID_SPACING;
                const material = destination.captured ? captureMaterial : moveMaterial;
                marker.userData.pick = { type: 'destination', x: destination.x, y: destination.y };
                marker.position.set(worldX, 0, worldZ);
                marker.children.forEach(child => { child.material = material; });
                marker.visible = true;
                targetObjects.push(marker);
            });

            renderer.render(scene, camera);
            return targetObjects;
        }

        function renderMuehle(state) {
            setBoardMode('muehle');
            muehleNodeMeshes.forEach((marker, nodeId) => {
                marker.material = state.interactiveNodes.includes(nodeId) ? moveMaterial : trackMaterial;
            });
            muehlePieceGroups.forEach((piece, nodeId) => {
                const owner = state.board[nodeId];
                piece.visible = owner !== 0;
                if (owner) {
                    const material = owner === 1 ? muehleLight : muehleDark;
                    piece.children.forEach(mesh => { mesh.material = material; });
                }
            });
            renderer.render(scene, camera);
        }

        function renderDame(state) {
            setBoardMode('dame');
            const highlighted = new Map(state.highlighted.map(move => [
                `${move.row}:${move.col}`,
                move.captured ? captureMaterial : moveMaterial
            ]));
            dameSquares.forEach(({ tile, pick }) => {
                tile.material = highlighted.get(`${pick.row}:${pick.col}`) ||
                    dameTileMaterials[(pick.row + pick.col) % 2];
            });
            damePieces.forEach((piece, index) => {
                const row = Math.floor(index / 8);
                const col = index % 8;
                const value = state.board[row][col];
                piece.visible = value !== 0;
                if (!value) return;
                const owner = value === 1 || value === 3 ? 1 : 2;
                const materials = damePieceMaterials[owner];
                piece.children[0].material = materials.pawn;
                piece.children[1].material = materials.pawnLight;
                piece.children[2].material = materials.pawn;
                piece.children[2].visible = value === 3 || value === 4;
                piece.children[3].visible = value === 3 || value === 4;
                piece.userData.pick = { type: 'dame-square', row, col };
            });
            renderer.render(scene, camera);
        }

        let currentTargets = [];
        const originalRender = render;
        function renderBoard(state) {
            currentTargets = originalRender(state);
        }

        function resize(width, height, pixelRatio) {
            const ratio = Math.min(pixelRatio || 1, 2);
            renderer.setPixelRatio(ratio);
            renderer.setSize(Math.max(1, width), Math.max(1, height), false);
            camera.aspect = Math.max(1, width) / Math.max(1, height);
            camera.updateProjectionMatrix();
            renderer.render(scene, camera);
        }

        function pick(event) {
            const rect = canvas.getBoundingClientRect();
            pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
            raycaster.setFromCamera(pointer, camera);
            const modePickables = currentMode === 'muehle'
                ? muehlePickables
                : currentMode === 'dame'
                    ? damePickables
                    : [];
            const hits = raycaster.intersectObjects(
                selectableGroups.concat(currentTargets, modePickables),
                true
            );
            for (const hit of hits) {
                let object = hit.object;
                while (object && !object.userData.pick) object = object.parent;
                if (object && object.userData.pick) {
                    canvas.dispatchEvent(new CustomEvent('madn3dselect', { detail: object.userData.pick }));
                    return;
                }
            }
        }

        canvas.addEventListener('pointerup', event => {
            pick(event);
        });

        return {
            render: renderBoard,
            renderMuehle,
            renderDame,
            resize,
            setCameraPreset,
            toggleAutoRotate
        };
    }

    global.Madn3D = { create };
})(window);
