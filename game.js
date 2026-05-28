// ============================================================
// 3D SPACE SHOOTER - Main Game Logic
// ============================================================

import * as THREE from 'three';

// --- Game State ---
const STATE = {
    score: 0,
    wave: 1,
    lives: 3,
    gameOver: false,
    paused: false,
    started: false,
    speed: 1,
    shake: 0,
    combo: 0,
    comboTimer: 0,
    powerUp: 'normal',
    powerUpTimer: 0,
};

// --- Scene Setup ---
let scene, camera, renderer, clock;
let ship, shipGroup;
let bullets = [], enemies = [], particles = [], stars = [], powerUps = [];
let keys = {};
let mouse = { x: 0, y: 0 };
let shipPos = new THREE.Vector3(0, 0, 0);
let shipTarget = new THREE.Vector3(0, 0, 0);
let lastShot = 0;
let enemySpawnTimer = 0;
let powerUpSpawnTimer = 0;
let engineParticles = [];
let bgMesh;

// --- DOM ---
let scoreEl, waveEl, livesEl, comboEl, powerUpEl;
let startScreen, gameOverScreen, hud;

// --- Touch Controls ---
let touchJoystick = { active: false, id: null, sx: 0, sy: 0, dx: 0, dy: 0 };
let touchFire = { active: false, id: null };
let touchMove = { x: 0, y: 0 }; // Normalized -1..1
let touchFireActive = false;
let isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || window.innerWidth < 768;
function init() {
    clock = new THREE.Clock();
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000011, 0.008);

    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 8, 18);
    camera.lookAt(0, 0, -10);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    document.body.appendChild(renderer.domElement);

    // Lights
    const ambient = new THREE.AmbientLight(0x334466, 0.6);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(5, 15, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    scene.add(dirLight);

    const pointLight = new THREE.PointLight(0x4488ff, 2, 50);
    pointLight.position.set(0, 5, -5);
    scene.add(pointLight);

    createStarField();
    createNebula();
    createShip();
    createHUD();

    // Events
    window.addEventListener('keydown', e => keys[e.code] = true);
    window.addEventListener('keyup', e => keys[e.code] = false);
    window.addEventListener('resize', onResize);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('click', onClick);

    // Touch controls
    if (isMobile) {
        createTouchControls();
        setupTouchEvents();
    }
    // Start button
    startScreen = document.getElementById('start-screen');
    startScreen.addEventListener('click', startGame);

    animate();
}

function createStarField() {
    const geo = new THREE.BufferGeometry();
    const count = 3000;
    const pos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 300;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 200;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 400 - 100;
        sizes[i] = Math.random() * 2 + 0.5;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.8,
        transparent: true,
        opacity: 0.8,
        sizeAttenuation: true,
    });
    stars = new THREE.Points(geo, mat);
    scene.add(stars);
}

function createNebula() {
    // Colored nebula clouds
    const colors = [0xff4488, 0x4488ff, 0x8844ff, 0x44ffaa];
    for (let i = 0; i < 8; i++) {
        const geo = new THREE.SphereGeometry(Math.random() * 30 + 15, 8, 8);
        const mat = new THREE.MeshBasicMaterial({
            color: colors[i % colors.length],
            transparent: true,
            opacity: 0.06,
            side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(
            (Math.random() - 0.5) * 100,
            (Math.random() - 0.5) * 60,
            -Math.random() * 200 - 50
        );
        mesh.userData.rotSpeed = (Math.random() - 0.5) * 0.002;
        scene.add(mesh);
        bgMesh = mesh;
    }
}

function createShip() {
    shipGroup = new THREE.Group();

    // Main body
    const bodyGeo = new THREE.ConeGeometry(0.6, 3, 6);
    bodyGeo.rotateX(Math.PI / 2);
    const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x88aacc,
        metalness: 0.7,
        roughness: 0.3,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    shipGroup.add(body);

    // Wings
    const wingGeo = new THREE.BoxGeometry(3.5, 0.15, 1.2);
    wingGeo.translate(0, -0.2, 0.5);
    const wingMat = new THREE.MeshStandardMaterial({
        color: 0x6688aa,
        metalness: 0.6,
        roughness: 0.4,
    });
    const wings = new THREE.Mesh(wingGeo, wingMat);
    wings.castShadow = true;
    shipGroup.add(wings);

    // Wing tips
    for (let side of [-1, 1]) {
        const tipGeo = new THREE.ConeGeometry(0.25, 1, 4);
        tipGeo.rotateX(Math.PI / 2);
        const tipMat = new THREE.MeshStandardMaterial({
            color: 0xff4444,
            metalness: 0.5,
            roughness: 0.3,
            emissive: 0x441111,
        });
        const tip = new THREE.Mesh(tipGeo, tipMat);
        tip.position.set(side * 1.8, -0.2, 0.8);
        shipGroup.add(tip);
    }

    // Cockpit
    const cockpitGeo = new THREE.SphereGeometry(0.4, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const cockpitMat = new THREE.MeshStandardMaterial({
        color: 0x44ddff,
        metalness: 0.9,
        roughness: 0.1,
        emissive: 0x114466,
        transparent: true,
        opacity: 0.7,
    });
    const cockpit = new THREE.Mesh(cockpitGeo, cockpitMat);
    cockpit.position.set(0, 0.3, -0.3);
    shipGroup.add(cockpit);

    // Engine glow
    const engineGeo = new THREE.SphereGeometry(0.35, 8, 8);
    const engineMat = new THREE.MeshBasicMaterial({
        color: 0x4488ff,
        transparent: true,
        opacity: 0.8,
    });
    const engine = new THREE.Mesh(engineGeo, engineMat);
    engine.position.set(0, 0, 1.6);
    engine.name = 'engine';
    shipGroup.add(engine);

    // Engine light
    const engineLight = new THREE.PointLight(0x4488ff, 3, 8);
    engineLight.position.set(0, 0, 1.8);
    engineLight.name = 'engineLight';
    shipGroup.add(engineLight);

    shipGroup.position.set(0, 0, 0);
    scene.add(shipGroup);
    ship = shipGroup;
}

function createHUD() {
    hud = document.createElement('div');
    hud.id = 'hud';
    hud.innerHTML = `
        <div id="hud-top">
            <div id="score-display">SCORE: <span id="score">0</span></div>
            <div id="combo-display">COMBO x<span id="combo">0</span></div>
            <div id="wave-display">WAVE <span id="wave">1</span></div>
        </div>
        <div id="hud-bottom">
            <div id="lives-display">LIVES: <span id="lives">♥♥♥</span></div>
            <div id="powerup-display"></div>
        </div>
    `;
    document.body.appendChild(hud);

    scoreEl = document.getElementById('score');
    waveEl = document.getElementById('wave');
    livesEl = document.getElementById('lives');
    comboEl = document.getElementById('combo');
    powerUpEl = document.getElementById('powerup-display');
}


// --- Touch Control UI ---
function createTouchControls() {
    // Joystick area (left side)
    const joystick = document.createElement('div');
    joystick.id = 'touch-joystick';
    joystick.innerHTML = '<div id="joystick-knob"></div>';
    document.body.appendChild(joystick);

    // Fire button (right side)
    const fireBtn = document.createElement('div');
    fireBtn.id = 'touch-fire';
    fireBtn.textContent = '🔥';
    document.body.appendChild(fireBtn);
}

function setupTouchEvents() {
    const joystick = document.getElementById('touch-joystick');
    const knob = document.getElementById('joystick-knob');
    const fireBtn = document.getElementById('touch-fire');
    const RADIUS = 50;

    // Joystick touch
    joystick.addEventListener('touchstart', (e) => {
        e.preventDefault();
        const t = e.changedTouches[0];
        touchJoystick.id = t.identifier;
        touchJoystick.active = true;
        const rect = joystick.getBoundingClientRect();
        touchJoystick.sx = rect.left + rect.width / 2;
        touchJoystick.sy = rect.top + rect.height / 2;
        touchJoystick.dx = 0;
        touchJoystick.dy = 0;
    }, { passive: false });

    joystick.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
            if (t.identifier === touchJoystick.id) {
                let dx = t.clientX - touchJoystick.sx;
                let dy = t.clientY - touchJoystick.sy;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > RADIUS) { dx = dx / dist * RADIUS; dy = dy / dist * RADIUS; }
                touchJoystick.dx = dx;
                touchJoystick.dy = dy;
                touchMove.x = dx / RADIUS;
                touchMove.y = dy / RADIUS;
                knob.style.transform = `translate(${dx}px, ${dy}px)`;
            }
        }
    }, { passive: false });

    const endJoystick = (e) => {
        for (const t of e.changedTouches) {
            if (t.identifier === touchJoystick.id) {
                touchJoystick.active = false;
                touchJoystick.dx = 0;
                touchJoystick.dy = 0;
                touchMove.x = 0;
                touchMove.y = 0;
                knob.style.transform = 'translate(0, 0)';
            }
        }
    };
    joystick.addEventListener('touchend', endJoystick);
    joystick.addEventListener('touchcancel', endJoystick);

    // Fire button
    fireBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        touchFireActive = true;
        fireBtn.style.transform = 'scale(0.85)';
        fireBtn.style.opacity = '0.8';
    }, { passive: false });

    const endFire = (e) => {
        e.preventDefault();
        touchFireActive = false;
        fireBtn.style.transform = 'scale(1)';
        fireBtn.style.opacity = '1';
    };
    fireBtn.addEventListener('touchend', endFire);
    fireBtn.addEventListener('touchcancel', endFire);
}
function createEnemy() {
    const type = Math.random();
    let enemy;

    if (type < 0.5) {
        // Asteroid
        const geo = new THREE.DodecahedronGeometry(Math.random() * 1 + 0.8, 1);
        const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(0.3 + Math.random() * 0.3, 0.25 + Math.random() * 0.2, 0.2),
            metalness: 0.3,
            roughness: 0.8,
        });
        enemy = new THREE.Mesh(geo, mat);
        enemy.userData = { type: 'asteroid', hp: 2, speed: 0.05 + STATE.wave * 0.008, rotSpeed: new THREE.Vector3(Math.random() * 0.04, Math.random() * 0.04, Math.random() * 0.04), radius: 1.2 };
    } else if (type < 0.8) {
        // Drone
        const group = new THREE.Group();
        const bodyGeo = new THREE.OctahedronGeometry(0.7, 0);
        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0xff6644,
            metalness: 0.7,
            roughness: 0.3,
            emissive: 0x331100,
        });
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.castShadow = true;
        group.add(body);

        // Drone glow ring
        const ringGeo = new THREE.TorusGeometry(1, 0.08, 8, 16);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xff4422, transparent: true, opacity: 0.6 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2;
        group.add(ring);

        const light = new THREE.PointLight(0xff4422, 1.5, 6);
        group.add(light);

        enemy = group;
        enemy.userData = { type: 'drone', hp: 3, speed: 0.07 + STATE.wave * 0.01, rotSpeed: new THREE.Vector3(0, 0.03, 0), radius: 1.0 };
    } else {
        // Fast scout
        const geo = new THREE.ConeGeometry(0.5, 2, 4);
        geo.rotateX(Math.PI);
        const mat = new THREE.MeshStandardMaterial({
            color: 0x44ff88,
            metalness: 0.8,
            roughness: 0.2,
            emissive: 0x113322,
        });
        enemy = new THREE.Mesh(geo, mat);
        enemy.castShadow = true;
        enemy.userData = { type: 'scout', hp: 1, speed: 0.12 + STATE.wave * 0.012, rotSpeed: new THREE.Vector3(0, 0.05, 0), radius: 0.8 };

        const light = new THREE.PointLight(0x44ff88, 1, 5);
        enemy.add(light);
    }

    enemy.position.set(
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 10 + 2,
        -60 - Math.random() * 20
    );
    enemy.userData.baseSpeed = enemy.userData.speed;
    scene.add(enemy);
    enemies.push(enemy);
}

function createBullet() {
    const group = new THREE.Group();

    // Bullet core
    const coreGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.5, 6);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x88ccff });
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    // Bullet glow
    const glowGeo = new THREE.SphereGeometry(0.2, 6, 6);
    const glowMat = new THREE.MeshBasicMaterial({
        color: 0x4488ff,
        transparent: true,
        opacity: 0.5,
    });
    const glow = new THREE.Mesh(glowGeo, glowMat);
    group.add(glow);

    // Bullet light
    const light = new THREE.PointLight(0x4488ff, 1, 4);
    group.add(light);

    group.position.copy(ship.position);
    group.position.y += 0.3;
    group.position.z -= 2;

    // Spread shot
    if (STATE.powerUp === 'spread') {
        const b2 = group.clone();
        b2.position.x -= 0.5;
        b2.userData = { vx: -0.15, vy: 0, vz: -0.8 };
        scene.add(b2);
        bullets.push(b2);

        const b3 = group.clone();
        b3.position.x += 0.5;
        b3.userData = { vx: 0.15, vy: 0, vz: -0.8 };
        scene.add(b3);
        bullets.push(b3);
    }

    group.userData = { vx: 0, vy: 0, vz: -0.8 };
    scene.add(group);
    bullets.push(group);
}

function createExplosion(position, color = 0xff8844, count = 20) {
    for (let i = 0; i < count; i++) {
        const geo = new THREE.SphereGeometry(Math.random() * 0.3 + 0.1, 4, 4);
        const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color().setHSL(
                Math.random() * 0.15 + (color === 0xff8844 ? 0.06 : 0.55),
                0.8,
                0.5 + Math.random() * 0.3
            ),
            transparent: true,
            opacity: 1,
        });
        const p = new THREE.Mesh(geo, mat);
        p.position.copy(position);
        p.userData = {
            vel: new THREE.Vector3(
                (Math.random() - 0.5) * 0.4,
                (Math.random() - 0.5) * 0.4,
                (Math.random() - 0.5) * 0.4
            ),
            life: 1,
            decay: 0.015 + Math.random() * 0.02,
        };
        scene.add(p);
        particles.push(p);
    }
    // Flash
    const flashGeo = new THREE.SphereGeometry(2, 8, 8);
    const flashMat = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.8,
    });
    const flash = new THREE.Mesh(flashGeo, flashMat);
    flash.position.copy(position);
    flash.userData = { vel: new THREE.Vector3(), life: 1, decay: 0.06 };
    scene.add(flash);
    particles.push(flash);
}

function createPowerUp(position) {
    const types = ['spread', 'shield', 'rapid'];
    const type = types[Math.floor(Math.random() * types.length)];
    const colors = { spread: 0xff8844, shield: 0x44ff88, rapid: 0xff44ff };

    const group = new THREE.Group();
    const geo = new THREE.OctahedronGeometry(0.5, 0);
    const mat = new THREE.MeshStandardMaterial({
        color: colors[type],
        metalness: 0.8,
        roughness: 0.2,
        emissive: colors[type],
        emissiveIntensity: 0.5,
    });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);

    const light = new THREE.PointLight(colors[type], 2, 8);
    group.add(light);

    // Glow ring
    const ringGeo = new THREE.TorusGeometry(0.8, 0.05, 8, 16);
    const ringMat = new THREE.MeshBasicMaterial({
        color: colors[type],
        transparent: true,
        opacity: 0.4,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    group.add(ring);

    group.position.copy(position);
    group.userData = { type: type, speed: 0.04, radius: 0.8 };
    scene.add(group);
    powerUps.push(group);
}

function spawnEngineParticle() {
    if (!ship) return;
    const geo = new THREE.SphereGeometry(0.1 + Math.random() * 0.15, 4, 4);
    const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setHSL(0.58 + Math.random() * 0.1, 0.9, 0.5 + Math.random() * 0.3),
        transparent: true,
        opacity: 0.9,
    });
    const p = new THREE.Mesh(geo, mat);
    p.position.copy(ship.position);
    p.position.z += 1.6;
    p.position.x += (Math.random() - 0.5) * 0.3;
    p.position.y += (Math.random() - 0.5) * 0.3;
    p.userData = {
        vel: new THREE.Vector3(0, 0, 0.15 + Math.random() * 0.1),
        life: 1,
        decay: 0.03 + Math.random() * 0.02,
    };
    scene.add(p);
    engineParticles.push(p);
}

function startGame() {
    document.getElementById('start-screen').style.display = 'none';
    if (gameOverScreen) gameOverScreen.style.display = 'none';
    STATE.score = 0;
    STATE.wave = 1;
    STATE.lives = 3;
    STATE.gameOver = false;
    STATE.started = true;
    STATE.combo = 0;
    STATE.powerUp = 'normal';
    hud.style.display = 'block';
    if (isMobile) {
        document.getElementById('touch-joystick').style.display = 'flex';
        document.getElementById('touch-fire').style.display = 'flex';
    }    updateHUD();
}

function onClick(e) {
    if (!STATE.started && !STATE.gameOver) {
        startGame();
    } else if (STATE.gameOver) {
        // Reset enemies/bullets
        enemies.forEach(e => scene.remove(e));
        bullets.forEach(b => scene.remove(b));
        particles.forEach(p => scene.remove(p));
        enemies = [];
        bullets = [];
        particles = [];
        startGame();
    }
}

function onMouseMove(e) {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
}

function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function updateHUD() {
    scoreEl.textContent = STATE.score;
    waveEl.textContent = STATE.wave;
    livesEl.textContent = '♥'.repeat(Math.max(0, STATE.lives));
    comboEl.textContent = STATE.combo;
    document.getElementById('combo-display').style.opacity = STATE.combo > 1 ? '1' : '0.3';

    if (STATE.powerUp !== 'normal' && STATE.powerUpTimer > 0) {
        powerUpEl.textContent = STATE.powerUp.toUpperCase() + '!';
        powerUpEl.style.opacity = '1';
        powerUpEl.style.color = STATE.powerUp === 'spread' ? '#ff8844' : STATE.powerUp === 'shield' ? '#44ff88' : '#ff44ff';
    } else {
        powerUpEl.style.opacity = '0.3';
    }
}

function checkCollision(a, b, dist) {
    return a.position.distanceTo(b.position) < dist;
}

function takeDamage() {
    if (STATE.powerUp === 'shield') {
        STATE.powerUp = 'normal';
        STATE.shake = 0.3;
        createExplosion(ship.position, 0x44ff88, 15);
        updateHUD();
        return;
    }
    STATE.lives--;
    STATE.combo = 0;
    STATE.shake = 0.5;
    createExplosion(ship.position, 0x4488ff, 25);
    updateHUD();
    if (STATE.lives <= 0) {
        STATE.gameOver = true;
        STATE.started = false;
        showGameOver();
    }
}

function showGameOver() {
    if (gameOverScreen) gameOverScreen.remove();
    gameOverScreen = document.createElement('div');
    gameOverScreen.id = 'game-over';
    gameOverScreen.innerHTML = `
        <h1>GAME OVER</h1>
        <div class="final-score">Final Score: ${STATE.score}</div>
        <div class="final-wave">Wave Reached: ${STATE.wave}</div>
        <div class="restart-btn">Click to Restart</div>
    `;
    gameOverScreen.addEventListener('click', () => {});
    document.body.appendChild(gameOverScreen);
    if (isMobile) {
        document.getElementById('touch-joystick').style.display = 'none';
        document.getElementById('touch-fire').style.display = 'none';
    }}

function update(dt) {
    if (!STATE.started || STATE.gameOver) return;

    const time = clock.getElapsedTime();

    // Ship movement
    const moveSpeed = 0.3;
    if (keys['KeyA'] || keys['ArrowLeft']) shipTarget.x -= moveSpeed;
    if (keys['KeyD'] || keys['ArrowRight']) shipTarget.x += moveSpeed;
    if (keys['KeyW'] || keys['ArrowUp']) shipTarget.y += moveSpeed;
    if (keys['KeyS'] || keys['ArrowDown']) shipTarget.y -= moveSpeed;

    // Touch joystick movement
    if (touchJoystick.active) {
        shipTarget.x += touchMove.x * moveSpeed * 1.5;
        shipTarget.y -= touchMove.y * moveSpeed * 1.5;
    }
    // Clamp position
    shipTarget.x = THREE.MathUtils.clamp(shipTarget.x, -10, 10);
    shipTarget.y = THREE.MathUtils.clamp(shipTarget.y, -4, 5);

    // Smooth movement
    ship.position.x += (shipTarget.x - ship.position.x) * 0.08;
    ship.position.y += (shipTarget.y - ship.position.y) * 0.08;

    // Ship tilt
    ship.rotation.z = THREE.MathUtils.lerp(ship.rotation.z, -shipTarget.x * 0.05, 0.1);
    ship.rotation.x = THREE.MathUtils.lerp(ship.rotation.x, shipTarget.y * 0.03, 0.1);

    // Engine bob
    const engine = ship.getObjectByName('engine');
    if (engine) {
        engine.scale.setScalar(0.8 + Math.sin(time * 10) * 0.2);
        engine.material.color.setHSL(0.58 + Math.sin(time * 5) * 0.05, 0.9, 0.5 + Math.sin(time * 8) * 0.15);
    }
    const engineLight = ship.getObjectByName('engineLight');
    if (engineLight) {
        engineLight.intensity = 2 + Math.sin(time * 10) * 1;
    }

    // Engine particles
    if (Math.random() < 0.6) spawnEngineParticle();

    // Shooting
    const fireRate = STATE.powerUp === 'rapid' ? 80 : 150;
    if (keys['Space'] || keys['KeyZ'] || touchFireActive) {
        const now = performance.now();
        if (now - lastShot > fireRate) {
            createBullet();
            lastShot = now;
        }
    }

    // Update bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.position.x += b.userData.vx || 0;
        b.position.z += b.userData.vz || -0.8;
        if (b.position.z < -80 || Math.abs(b.position.x) > 25) {
            scene.remove(b);
            bullets.splice(i, 1);
        }
    }

    // Spawn enemies
    enemySpawnTimer += dt;
    const spawnRate = Math.max(0.3, 1.5 - STATE.wave * 0.08);
    if (enemySpawnTimer > spawnRate) {
        createEnemy();
        enemySpawnTimer = 0;
    }

    // Update enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        e.position.z += e.userData.speed;
        e.rotation.x += e.userData.rotSpeed.x;
        e.rotation.y += e.userData.rotSpeed.y;
        e.rotation.z += e.userData.rotSpeed.z;

        // Drone sine wave
        if (e.userData.type === 'drone') {
            e.position.x += Math.sin(time * 2 + i) * 0.02;
        }

        // Scout zigzag
        if (e.userData.type === 'scout') {
            e.position.x += Math.sin(time * 4 + i * 2) * 0.05;
        }

        // Remove if passed camera
        if (e.position.z > 25) {
            scene.remove(e);
            enemies.splice(i, 1);
            continue;
        }

        // Collision with ship
        if (checkCollision(ship, e, e.userData.radius + 0.8)) {
            createExplosion(e.position, 0xff8844, 15);
            scene.remove(e);
            enemies.splice(i, 1);
            takeDamage();
            continue;
        }

        // Collision with bullets
        for (let j = bullets.length - 1; j >= 0; j--) {
            if (checkCollision(bullets[j], e, e.userData.radius + 0.3)) {
                e.userData.hp--;
                createExplosion(bullets[j].position, 0x88ccff, 5);
                scene.remove(bullets[j]);
                bullets.splice(j, 1);

                if (e.userData.hp <= 0) {
                    // Score
                    STATE.combo++;
                    STATE.comboTimer = 2;
                    const points = (10 + STATE.combo * 5) * (e.userData.type === 'drone' ? 2 : e.userData.type === 'scout' ? 3 : 1);
                    STATE.score += points;

                    createExplosion(e.position, 0xff8844, 25);
                    STATE.shake = 0.2;

                    // Drop power-up (10% chance)
                    if (Math.random() < 0.1) {
                        createPowerUp(e.position);
                    }

                    scene.remove(e);
                    enemies.splice(i, 1);
                    updateHUD();
                    break;
                }
            }
        }
    }

    // Update power-ups
    for (let i = powerUps.length - 1; i >= 0; i--) {
        const p = powerUps[i];
        p.position.z += p.userData.speed;
        p.rotation.y += 0.03;
        p.children.forEach(c => {
            if (c.geometry && c.geometry.type === 'TorusGeometry') {
                c.rotation.z += 0.05;
            }
        });

        if (p.position.z > 25) {
            scene.remove(p);
            powerUps.splice(i, 1);
            continue;
        }

        if (checkCollision(ship, p, p.userData.radius + 1)) {
            STATE.powerUp = p.userData.type;
            STATE.powerUpTimer = 8;
            createExplosion(p.position, 0xffffff, 10);
            scene.remove(p);
            powerUps.splice(i, 1);
            updateHUD();
        }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.position.add(p.userData.vel);
        p.userData.life -= p.userData.decay;
        p.material.opacity = p.userData.life;
        p.scale.multiplyScalar(1.02);
        if (p.userData.life <= 0) {
            scene.remove(p);
            particles.splice(i, 1);
        }
    }

    // Update engine particles
    for (let i = engineParticles.length - 1; i >= 0; i--) {
        const p = engineParticles[i];
        p.position.add(p.userData.vel);
        p.userData.life -= p.userData.decay;
        p.material.opacity = p.userData.life;
        if (p.userData.life <= 0) {
            scene.remove(p);
            engineParticles.splice(i, 1);
        }
    }

    // Combo timer
    if (STATE.comboTimer > 0) {
        STATE.comboTimer -= dt;
        if (STATE.comboTimer <= 0) {
            STATE.combo = 0;
            updateHUD();
        }
    }

    // Power-up timer
    if (STATE.powerUpTimer > 0) {
        STATE.powerUpTimer -= dt;
        if (STATE.powerUpTimer <= 0) {
            STATE.powerUp = 'normal';
        }
    }

    // Wave progression
    const newWave = Math.floor(STATE.score / 200) + 1;
    if (newWave > STATE.wave) {
        STATE.wave = newWave;
        updateHUD();
    }

    // Screen shake
    if (STATE.shake > 0) {
        camera.position.x = (Math.random() - 0.5) * STATE.shake;
        camera.position.y = 8 + (Math.random() - 0.5) * STATE.shake;
        STATE.shake *= 0.9;
        if (STATE.shake < 0.01) {
            STATE.shake = 0;
            camera.position.x = 0;
            camera.position.y = 8;
        }
    }

    // Animate star field
    stars.rotation.y += 0.0002;
    const starPos = stars.geometry.attributes.position.array;
    for (let i = 0; i < starPos.length; i += 3) {
        starPos[i + 2] += 0.15;
        if (starPos[i + 2] > 150) starPos[i + 2] = -250;
    }
    stars.geometry.attributes.position.needsUpdate = true;
}

function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    update(dt);
    renderer.render(scene, camera);
}

// Start
init();
