// ============================================================
// SPACE FURY II - Remastered 3D Space Shooter
// Mobile/Safari-first: capped pixel ratio, quality tiers,
// dynamic touch joystick, gesture-gated audio, safe-area UI.
// ============================================================

import * as THREE from 'three';
import { audio } from './audio.js';

// ------------------------------------------------------------
// Device / quality detection
// ------------------------------------------------------------
const IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
    || (IS_TOUCH && Math.min(window.innerWidth, window.innerHeight) < 820);

const QUALITY = IS_MOBILE ? {
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    shadows: false,
    starCount: 1200,
    nebulaCount: 4,
    maxParticles: 120,
    explosionParticles: 10,
    engineRate: 0.3,
} : {
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    shadows: true,
    starCount: 3000,
    nebulaCount: 8,
    maxParticles: 400,
    explosionParticles: 22,
    engineRate: 0.6,
};

// ------------------------------------------------------------
// Persistence
// ------------------------------------------------------------
const STORE_SCORES = 'sf2.highscores';
const STORE_SETTINGS = 'sf2.settings';

function loadScores() {
    try { return JSON.parse(localStorage.getItem(STORE_SCORES)) || []; }
    catch { return []; }
}
function saveScore(score, wave) {
    const scores = loadScores();
    scores.push({ score, wave, date: Date.now() });
    scores.sort((a, b) => b.score - a.score);
    const top = scores.slice(0, 5);
    try { localStorage.setItem(STORE_SCORES, JSON.stringify(top)); } catch { /* private mode */ }
    return top;
}
function loadSettings() {
    try { return JSON.parse(localStorage.getItem(STORE_SETTINGS)) || {}; }
    catch { return {}; }
}
function saveSettings(s) {
    try { localStorage.setItem(STORE_SETTINGS, JSON.stringify(s)); } catch { /* private mode */ }
}

// ------------------------------------------------------------
// Game state
// ------------------------------------------------------------
const PLAY_X = 11, PLAY_Y_MIN = -4.5, PLAY_Y_MAX = 5.5;

const STATE = {
    mode: 'menu',          // menu | playing | paused | gameover
    score: 0,
    wave: 1,
    lives: 3,
    combo: 0,
    comboTimer: 0,
    weaponLevel: 1,        // 1..3
    powerUp: 'normal',     // normal | spread | shield | rapid
    powerUpTimer: 0,
    shake: 0,
    killsThisWave: 0,
    killTarget: 8,
    bossActive: false,
    boss: null,
    invuln: 0,             // post-hit invulnerability seconds
};

const settings = Object.assign({ muted: false }, loadSettings());
audio.muted = settings.muted;

// ------------------------------------------------------------
// Scene globals
// ------------------------------------------------------------
let scene, camera, renderer, clock;
let ship;
let bullets = [], enemyBullets = [], enemies = [], particles = [], powerUps = [];
let starsNear, starsFar;
let keys = {};
let shipTarget = new THREE.Vector3(0, 0, 0);
let lastShot = 0;
let enemySpawnTimer = 0;
let elapsed = 0;
let glowTexture;

// Touch state
let joyTouchId = null, fireTouchId = null;
let joyOrigin = { x: 0, y: 0 };
let touchMove = { x: 0, y: 0 };
let touchFireActive = false;

// DOM refs
const $ = (id) => document.getElementById(id);
let dom = {};

// ------------------------------------------------------------
// Init
// ------------------------------------------------------------
function showWebGLError() {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;'
        + 'background:#000011;color:#88aacc;font-size:1.1em;text-align:center;padding:24px;';
    el.textContent = 'Space Fury II needs WebGL, which your browser could not provide. '
        + 'Try updating your browser or enabling hardware acceleration.';
    document.body.appendChild(el);
    const start = document.getElementById('start-screen');
    if (start) start.classList.add('hidden');
}

function init() {
    clock = new THREE.Clock();
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000011, 0.008);

    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 8, 18);
    camera.lookAt(0, 0, -10);

    try {
        renderer = new THREE.WebGLRenderer({ antialias: !IS_MOBILE, alpha: false, powerPreference: 'high-performance' });
    } catch (err) {
        showWebGLError();
        throw err;
    }
    sizeRenderer();
    renderer.setPixelRatio(QUALITY.pixelRatio);
    if (QUALITY.shadows) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    document.body.appendChild(renderer.domElement);

    glowTexture = makeGlowTexture();

    // Lights
    scene.add(new THREE.AmbientLight(0x334466, 0.7));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(5, 15, 10);
    if (QUALITY.shadows) {
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.set(1024, 1024);
    }
    scene.add(dirLight);
    const pointLight = new THREE.PointLight(0x4488ff, 2, 50);
    pointLight.position.set(0, 5, -5);
    scene.add(pointLight);

    createStarFields();
    createNebula();
    ship = createShip();
    ship.visible = false; // hidden until gameplay starts
    scene.add(ship);

    if (IS_TOUCH) document.body.classList.add('touch');

    cacheDom();
    bindEvents();
    updateHiScoreUI();

    animate();

    // Dev/test hook: ?autostart skips the menu.
    if (new URLSearchParams(location.search).has('autostart')) startGame();
}

function sizeRenderer() {
    // Safari iOS: visualViewport tracks the real visible area (URL bar collapse etc).
    const vv = window.visualViewport;
    const w = vv ? Math.round(vv.width) : window.innerWidth;
    const h = vv ? Math.round(vv.height) : window.innerHeight;
    if (camera) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }
    renderer.setSize(w, h);
}

function cacheDom() {
    dom = {
        startScreen: $('start-screen'), pauseScreen: $('pause-screen'), gameOverScreen: $('game-over-screen'),
        hud: $('hud'), score: $('score'), hiscore: $('hiscore'), wave: $('wave'), lives: $('lives'),
        combo: $('combo'), comboDisplay: $('combo-display'), weapon: $('weapon'),
        powerupDisplay: $('powerup-display'), bossBar: $('boss-bar'), bossFill: $('boss-fill'),
        bossName: $('boss-name'), waveAnnounce: $('wave-announce'),
        startHiscore: $('start-hiscore'), finalScore: $('final-score'), finalWave: $('final-wave'),
        newRecord: $('new-record'), scoreTable: $('score-table'),
        joystick: $('touch-joystick'), knob: $('joystick-knob'), touchHint: $('touch-hint'),
        muteBtn: $('mute-btn'), muteBtnMenu: $('mute-btn-menu'), pauseBtn: $('pause-btn'),
    };
}

// ------------------------------------------------------------
// Procedural textures (fake bloom via additive sprites - cheap on mobile)
// ------------------------------------------------------------
function makeGlowTexture() {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    return tex;
}

function makeGlowSprite(color, scale) {
    const mat = new THREE.SpriteMaterial({
        map: glowTexture, color, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(scale);
    return s;
}

// ------------------------------------------------------------
// Environment
// ------------------------------------------------------------
function makeStarLayer(count, size, opacity, spread) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * spread;
        pos[i * 3 + 1] = (Math.random() - 0.5) * spread * 0.6;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 400 - 100;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
        color: 0xffffff, size, transparent: true, opacity, sizeAttenuation: true,
        map: glowTexture, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    return pts;
}

function createStarFields() {
    starsNear = makeStarLayer(Math.floor(QUALITY.starCount * 0.4), 1.0, 0.9, 260);
    starsFar = makeStarLayer(Math.floor(QUALITY.starCount * 0.6), 0.6, 0.5, 360);
}

function createNebula() {
    const colors = [0xff4488, 0x4488ff, 0x8844ff, 0x44ffaa];
    for (let i = 0; i < QUALITY.nebulaCount; i++) {
        const s = makeGlowSprite(colors[i % colors.length], Math.random() * 70 + 40);
        s.material.opacity = 0.10;
        s.position.set(
            (Math.random() - 0.5) * 120,
            (Math.random() - 0.5) * 70,
            -Math.random() * 220 - 60
        );
        scene.add(s);
    }
}

// ------------------------------------------------------------
// Ship
// ------------------------------------------------------------
function createShip() {
    const group = new THREE.Group();

    const bodyGeo = new THREE.ConeGeometry(0.6, 3, 6);
    bodyGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({
        color: 0x88aacc, metalness: 0.7, roughness: 0.3,
    }));
    body.castShadow = QUALITY.shadows;
    group.add(body);

    const wingGeo = new THREE.BoxGeometry(3.5, 0.15, 1.2);
    wingGeo.translate(0, -0.2, 0.5);
    const wings = new THREE.Mesh(wingGeo, new THREE.MeshStandardMaterial({
        color: 0x6688aa, metalness: 0.6, roughness: 0.4,
    }));
    wings.castShadow = QUALITY.shadows;
    group.add(wings);

    for (const side of [-1, 1]) {
        const tipGeo = new THREE.ConeGeometry(0.25, 1, 4);
        tipGeo.rotateX(Math.PI / 2);
        const tip = new THREE.Mesh(tipGeo, new THREE.MeshStandardMaterial({
            color: 0xff4444, metalness: 0.5, roughness: 0.3, emissive: 0x441111,
        }));
        tip.position.set(side * 1.8, -0.2, 0.8);
        group.add(tip);
    }

    const cockpit = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({
            color: 0x44ddff, metalness: 0.9, roughness: 0.1,
            emissive: 0x114466, transparent: true, opacity: 0.7,
        })
    );
    cockpit.position.set(0, 0.3, -0.3);
    group.add(cockpit);

    const engineGlow = makeGlowSprite(0x4488ff, 1.6);
    engineGlow.position.set(0, 0, 1.8);
    engineGlow.name = 'engineGlow';
    group.add(engineGlow);

    const engineLight = new THREE.PointLight(0x4488ff, 3, 8);
    engineLight.position.set(0, 0, 1.8);
    engineLight.name = 'engineLight';
    group.add(engineLight);

    // Shield bubble (hidden unless active)
    const shield = new THREE.Mesh(
        new THREE.SphereGeometry(2.4, 16, 12),
        new THREE.MeshBasicMaterial({
            color: 0x44ff88, transparent: true, opacity: 0.18,
            blending: THREE.AdditiveBlending, depthWrite: false,
        })
    );
    shield.name = 'shield';
    shield.visible = false;
    group.add(shield);

    return group;
}

// ------------------------------------------------------------
// Enemies
// ------------------------------------------------------------
function spawnPosition() {
    return new THREE.Vector3(
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 9 + 1,
        -65 - Math.random() * 20
    );
}

function createAsteroid(big = true, pos = null) {
    const r = big ? Math.random() * 0.6 + 1.0 : 0.55;
    const geo = new THREE.DodecahedronGeometry(r, 0);
    const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0.3 + Math.random() * 0.3, 0.25 + Math.random() * 0.2, 0.2),
        metalness: 0.3, roughness: 0.8, flatShading: true,
    });
    const e = new THREE.Mesh(geo, mat);
    e.userData = {
        type: big ? 'asteroid' : 'asteroidSmall',
        hp: big ? 2 : 1,
        speed: (big ? 5 : 8) + STATE.wave * 0.5,
        rotSpeed: new THREE.Vector3(Math.random() * 2, Math.random() * 2, Math.random() * 2),
        radius: r * 1.1, points: big ? 10 : 5,
    };
    e.position.copy(pos || spawnPosition());
    scene.add(e);
    enemies.push(e);
    return e;
}

function createDrone() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.7, 0),
        new THREE.MeshStandardMaterial({ color: 0xff6644, metalness: 0.7, roughness: 0.3, emissive: 0x331100 })
    );
    group.add(body);
    const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.08, 6, 14),
        new THREE.MeshBasicMaterial({ color: 0xff4422, transparent: true, opacity: 0.6 })
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    group.add(makeGlowSprite(0xff4422, 2.4));

    group.userData = {
        type: 'drone', hp: 3, speed: 7 + STATE.wave * 0.6,
        rotSpeed: new THREE.Vector3(0, 1.6, 0), radius: 1.0, points: 20,
    };
    group.position.copy(spawnPosition());
    scene.add(group);
    enemies.push(group);
}

function createScout() {
    const geo = new THREE.ConeGeometry(0.5, 2, 4);
    geo.rotateX(Math.PI);
    const e = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: 0x44ff88, metalness: 0.8, roughness: 0.2, emissive: 0x113322,
    }));
    e.add(makeGlowSprite(0x44ff88, 1.8));
    e.userData = {
        type: 'scout', hp: 1, speed: 12 + STATE.wave * 0.8,
        rotSpeed: new THREE.Vector3(0, 2.5, 0), radius: 0.8, points: 30,
    };
    e.position.copy(spawnPosition());
    scene.add(e);
    enemies.push(e);
}

function createHunter() {
    const group = new THREE.Group();
    const bodyGeo = new THREE.ConeGeometry(0.7, 2.4, 5);
    bodyGeo.rotateX(Math.PI);
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({
        color: 0xaa44ff, metalness: 0.8, roughness: 0.25, emissive: 0x220044,
    }));
    group.add(body);
    const wingGeo = new THREE.BoxGeometry(2.6, 0.12, 0.8);
    const wing = new THREE.Mesh(wingGeo, new THREE.MeshStandardMaterial({
        color: 0x8833cc, metalness: 0.7, roughness: 0.3,
    }));
    group.add(wing);
    group.add(makeGlowSprite(0xaa44ff, 2.2));

    group.userData = {
        type: 'hunter', hp: 4, speed: 5.5 + STATE.wave * 0.4,
        rotSpeed: new THREE.Vector3(0, 0, 0), radius: 1.1, points: 50,
        fireTimer: 1.5 + Math.random(), strafeDir: Math.random() < 0.5 ? -1 : 1,
        holdZ: -28 - Math.random() * 10,  // hunters stop at distance and strafe+shoot
    };
    group.position.copy(spawnPosition());
    scene.add(group);
    enemies.push(group);
}

function createEnemy() {
    const w = STATE.wave;
    const roll = Math.random();
    // Hunters appear from wave 3.
    if (w >= 3 && roll < 0.12 + Math.min(0.1, w * 0.01)) createHunter();
    else if (roll < 0.45) createAsteroid(true);
    else if (roll < 0.75) createDrone();
    else createScout();
}

// ------------------------------------------------------------
// Boss
// ------------------------------------------------------------
const BOSS_NAMES = ['DREADNOUGHT', 'VOID REAPER', 'STAR EATER', 'OBLIVION CORE', 'FURY PRIME'];

function createBoss() {
    const group = new THREE.Group();
    const tier = Math.floor(STATE.wave / 5);

    const hull = new THREE.Mesh(
        new THREE.IcosahedronGeometry(2.6, 0),
        new THREE.MeshStandardMaterial({
            color: 0xcc2244, metalness: 0.8, roughness: 0.25,
            emissive: 0x440011, flatShading: true,
        })
    );
    group.add(hull);

    const ring = new THREE.Mesh(
        new THREE.TorusGeometry(3.6, 0.22, 8, 24),
        new THREE.MeshStandardMaterial({ color: 0x882233, metalness: 0.9, roughness: 0.3, emissive: 0x330808 })
    );
    ring.rotation.x = Math.PI / 2.4;
    ring.name = 'bossRing';
    group.add(ring);

    const core = new THREE.Mesh(
        new THREE.SphereGeometry(1.0, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xff4466 })
    );
    core.name = 'bossCore';
    group.add(core);
    group.add(makeGlowSprite(0xff2244, 9));

    const light = new THREE.PointLight(0xff2244, 3, 30);
    group.add(light);

    const maxHp = 50 + tier * 35;
    group.userData = {
        type: 'boss', hp: maxHp, maxHp,
        radius: 3.2, points: 500 + tier * 250,
        fireTimer: 1.2, burstTimer: 5, t: 0,
        name: BOSS_NAMES[Math.min(tier - 1, BOSS_NAMES.length - 1)] || BOSS_NAMES[0],
    };
    group.position.set(0, 1.5, -70);
    scene.add(group);

    STATE.boss = group;
    STATE.bossActive = true;
    dom.bossName.textContent = group.userData.name;
    dom.bossFill.style.width = '100%';
    dom.bossBar.style.display = 'block';
    announceWave(group.userData.name, true);
    audio.bossWarn();
}

// ------------------------------------------------------------
// Bullets
// ------------------------------------------------------------
function makePlayerBullet(offsetX, vx, vz) {
    const group = new THREE.Group();
    const coreGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.5, 5);
    coreGeo.rotateX(Math.PI / 2);
    group.add(new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: 0x88ccff })));
    group.add(makeGlowSprite(0x4488ff, 1.0));

    group.position.copy(ship.position);
    group.position.x += offsetX;
    group.position.y += 0.3;
    group.position.z -= 2;
    group.userData = { vx, vy: 0, vz };
    scene.add(group);
    bullets.push(group);
}

function firePlayerGuns() {
    const SPEED = -55;
    const lv = STATE.weaponLevel;
    if (lv === 1) makePlayerBullet(0, 0, SPEED);
    else if (lv === 2) { makePlayerBullet(-0.45, 0, SPEED); makePlayerBullet(0.45, 0, SPEED); }
    else { makePlayerBullet(-0.55, 0, SPEED); makePlayerBullet(0, 0, SPEED); makePlayerBullet(0.55, 0, SPEED); }

    if (STATE.powerUp === 'spread') {
        makePlayerBullet(-0.7, -9, SPEED * 0.9);
        makePlayerBullet(0.7, 9, SPEED * 0.9);
    }
    audio.laser(lv);
}

function fireEnemyBullet(from, aimed = true, angleOffset = 0) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xff6644 })
    );
    group.add(core);
    group.add(makeGlowSprite(0xff4422, 1.2));
    group.position.copy(from);

    const SPEED = 16 + STATE.wave * 0.6;
    let dir;
    if (aimed) {
        dir = new THREE.Vector3().subVectors(ship.position, from).normalize();
    } else {
        dir = new THREE.Vector3(0, 0, 1);
    }
    if (angleOffset !== 0) {
        dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), angleOffset);
    }
    group.userData = { vel: dir.multiplyScalar(SPEED), radius: 0.35 };
    scene.add(group);
    enemyBullets.push(group);
    audio.enemyShot();
}

// ------------------------------------------------------------
// Particles & effects
// ------------------------------------------------------------
function createExplosion(position, color = 0xff8844, count = QUALITY.explosionParticles, big = false) {
    const budget = QUALITY.maxParticles - particles.length;
    count = Math.max(0, Math.min(count, budget));
    for (let i = 0; i < count; i++) {
        const p = makeGlowSprite(color, Math.random() * 0.7 + 0.3);
        p.position.copy(position);
        p.userData = {
            vel: new THREE.Vector3(
                (Math.random() - 0.5) * (big ? 28 : 18),
                (Math.random() - 0.5) * (big ? 28 : 18),
                (Math.random() - 0.5) * (big ? 28 : 18)
            ),
            life: 1, decay: 1.2 + Math.random() * 1.4, grow: 1.5,
        };
        scene.add(p);
        particles.push(p);
    }
    // Shockwave ring
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.4, 0.6, 24),
        new THREE.MeshBasicMaterial({
            color, transparent: true, opacity: 0.8, side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending, depthWrite: false,
        })
    );
    ring.position.copy(position);
    ring.lookAt(camera.position);
    ring.userData = { vel: new THREE.Vector3(), life: 1, decay: 2.2, grow: big ? 22 : 12, isRing: true };
    scene.add(ring);
    particles.push(ring);

    // Flash sprite
    const flash = makeGlowSprite(color, big ? 8 : 4);
    flash.position.copy(position);
    flash.userData = { vel: new THREE.Vector3(), life: 1, decay: 4, grow: 4 };
    scene.add(flash);
    particles.push(flash);
}

function spawnEngineParticle() {
    if (particles.length >= QUALITY.maxParticles) return;
    const p = makeGlowSprite(0x44aaff, 0.3 + Math.random() * 0.3);
    p.position.copy(ship.position);
    p.position.z += 1.7;
    p.position.x += (Math.random() - 0.5) * 0.3;
    p.position.y += (Math.random() - 0.5) * 0.3;
    p.userData = {
        vel: new THREE.Vector3(0, 0, 9 + Math.random() * 5),
        life: 0.8, decay: 2.5, grow: 0,
    };
    scene.add(p);
    particles.push(p);
}

// ------------------------------------------------------------
// Power-ups
// ------------------------------------------------------------
const PU_COLORS = { spread: 0xff8844, shield: 0x44ff88, rapid: 0xff44ff, bomb: 0xffee44, upgrade: 0x44aaff };

function createPowerUp(position) {
    // Weighted: upgrade is the rarest, bomb uncommon.
    const roll = Math.random();
    let type;
    if (roll < 0.26) type = 'spread';
    else if (roll < 0.52) type = 'shield';
    else if (roll < 0.78) type = 'rapid';
    else if (roll < 0.92) type = 'bomb';
    else type = 'upgrade';
    if (type === 'upgrade' && STATE.weaponLevel >= 3) type = 'bomb';

    const color = PU_COLORS[type];
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.5, 0),
        new THREE.MeshStandardMaterial({
            color, metalness: 0.8, roughness: 0.2, emissive: color, emissiveIntensity: 0.5,
        })
    );
    group.add(mesh);
    group.add(makeGlowSprite(color, 2.2));
    group.position.copy(position);
    group.userData = { type, speed: 4, radius: 0.9 };
    scene.add(group);
    powerUps.push(group);
}

function applyPowerUp(type) {
    if (type === 'bomb') {
        // Clear all regular enemies + enemy bullets; damage boss.
        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            createExplosion(e.position, 0xffee44, 8);
            addScore(e.userData.points, false);
            scene.remove(e);
            enemies.splice(i, 1);
        }
        for (let i = enemyBullets.length - 1; i >= 0; i--) {
            scene.remove(enemyBullets[i]);
            enemyBullets.splice(i, 1);
        }
        if (STATE.boss) damageBoss(10);
        STATE.shake = 0.6;
        audio.explosion(true);
    } else if (type === 'upgrade') {
        STATE.weaponLevel = Math.min(3, STATE.weaponLevel + 1);
        audio.upgrade();
    } else {
        STATE.powerUp = type;
        STATE.powerUpTimer = 8;
        audio.powerup();
    }
    updateHUD();
}

// ------------------------------------------------------------
// Scoring / waves
// ------------------------------------------------------------
function addScore(points, countCombo = true) {
    if (countCombo) {
        STATE.combo++;
        STATE.comboTimer = 2;
        points = Math.round(points * (1 + STATE.combo * 0.1));
    }
    STATE.score += points;
}

function onEnemyKilled(e) {
    addScore(e.userData.points);
    createExplosion(e.position, 0xff8844, QUALITY.explosionParticles);
    STATE.shake = Math.min(0.35, STATE.shake + 0.15);
    audio.explosion(false);

    // Asteroids split
    if (e.userData.type === 'asteroid') {
        for (let k = 0; k < 2; k++) {
            const child = createAsteroid(false, e.position.clone());
            child.position.x += (k === 0 ? -0.8 : 0.8);
            child.userData.speed = e.userData.speed * 1.3;
        }
    }

    if (Math.random() < 0.1) createPowerUp(e.position);

    STATE.killsThisWave++;
    checkWaveProgress();
    updateHUD();
}

function checkWaveProgress() {
    if (STATE.bossActive) return;
    if (STATE.killsThisWave >= STATE.killTarget) {
        STATE.wave++;
        STATE.killsThisWave = 0;
        STATE.killTarget = 8 + STATE.wave * 2;
        if (STATE.wave % 5 === 0) {
            createBoss();
        } else {
            announceWave('WAVE ' + STATE.wave, false);
            audio.waveUp();
        }
    }
}

function damageBoss(dmg) {
    const boss = STATE.boss;
    if (!boss) return;
    boss.userData.hp -= dmg;
    dom.bossFill.style.width = Math.max(0, (boss.userData.hp / boss.userData.maxHp) * 100) + '%';
    if (boss.userData.hp <= 0) {
        createExplosion(boss.position, 0xff4466, QUALITY.explosionParticles * 2, true);
        createExplosion(boss.position, 0xffee44, QUALITY.explosionParticles, true);
        addScore(boss.userData.points);
        scene.remove(boss);
        STATE.boss = null;
        STATE.bossActive = false;
        STATE.shake = 0.8;
        dom.bossBar.style.display = 'none';
        audio.bossDeath();

        STATE.wave++;
        STATE.killsThisWave = 0;
        STATE.killTarget = 8 + STATE.wave * 2;
        announceWave('WAVE ' + STATE.wave, false);
        updateHUD();
    }
}

let announceTimer = null;
function announceWave(text, isBoss) {
    dom.waveAnnounce.textContent = text;
    dom.waveAnnounce.classList.toggle('boss', isBoss);
    dom.waveAnnounce.style.opacity = '1';
    if (announceTimer) clearTimeout(announceTimer);
    announceTimer = setTimeout(() => { dom.waveAnnounce.style.opacity = '0'; }, 1800);
}

// ------------------------------------------------------------
// Damage / lives
// ------------------------------------------------------------
function takeDamage() {
    if (STATE.invuln > 0) return;
    if (STATE.powerUp === 'shield') {
        STATE.powerUp = 'normal';
        STATE.powerUpTimer = 0;
        STATE.shake = 0.3;
        STATE.invuln = 1;
        createExplosion(ship.position, 0x44ff88, 12);
        audio.shieldHit();
        updateHUD();
        return;
    }
    STATE.lives--;
    STATE.combo = 0;
    STATE.shake = 0.5;
    STATE.invuln = 2;
    STATE.weaponLevel = Math.max(1, STATE.weaponLevel - 1);
    createExplosion(ship.position, 0x4488ff, QUALITY.explosionParticles);
    audio.playerHit();
    updateHUD();
    if (STATE.lives <= 0) {
        gameOver();
    }
}

// ------------------------------------------------------------
// Game flow
// ------------------------------------------------------------
function resetWorld() {
    for (const arr of [enemies, bullets, enemyBullets, particles, powerUps]) {
        arr.forEach(o => scene.remove(o));
        arr.length = 0;
    }
    if (STATE.boss) { scene.remove(STATE.boss); STATE.boss = null; }
    STATE.bossActive = false;
    dom.bossBar.style.display = 'none';
    ship.position.set(0, 0, 0);
    shipTarget.set(0, 0, 0);
    ship.visible = false;
}

function startGame() {
    resetWorld();
    Object.assign(STATE, {
        mode: 'playing', score: 0, wave: 1, lives: 3, combo: 0, comboTimer: 0,
        weaponLevel: 1, powerUp: 'normal', powerUpTimer: 0, shake: 0,
        killsThisWave: 0, killTarget: 10, invuln: 0,
    });
    enemySpawnTimer = 0;
    ship.visible = true;
    dom.startScreen.classList.add('hidden');
    dom.gameOverScreen.classList.add('hidden');
    dom.pauseScreen.classList.add('hidden');
    dom.hud.style.display = 'block';
    if (IS_TOUCH) {
        dom.touchHint.style.display = 'block';
        setTimeout(() => { dom.touchHint.style.display = 'none'; }, 4000);
    }
    audio.startMusic();
    announceWave('WAVE 1', false);
    updateHUD();
}

function gameOver() {
    STATE.mode = 'gameover';
    audio.stopMusic();
    audio.gameOver();
    const prevBest = loadScores()[0]?.score || 0;
    const top = saveScore(STATE.score, STATE.wave);
    const isRecord = STATE.score > 0 && STATE.score >= prevBest && STATE.score >= (top[0]?.score || 0);

    dom.finalScore.textContent = 'Score: ' + STATE.score;
    dom.finalWave.textContent = 'Wave ' + STATE.wave;
    dom.newRecord.classList.toggle('hidden', !isRecord);
    dom.scoreTable.innerHTML = top.map((s, i) => {
        const current = s.score === STATE.score && s.wave === STATE.wave;
        return `<tr class="${current ? 'current' : ''}"><td>${i + 1}.</td><td>${s.score}</td><td>wave ${s.wave}</td></tr>`;
    }).join('');

    dom.hud.style.display = 'none';
    dom.gameOverScreen.classList.remove('hidden');
    updateHiScoreUI();
}

function pauseGame() {
    if (STATE.mode !== 'playing') return;
    STATE.mode = 'paused';
    audio.stopMusic();
    dom.pauseScreen.classList.remove('hidden');
}

function resumeGame() {
    if (STATE.mode !== 'paused') return;
    STATE.mode = 'playing';
    clock.getDelta(); // swallow time spent paused
    audio.startMusic();
    dom.pauseScreen.classList.add('hidden');
}

function quitToMenu() {
    STATE.mode = 'menu';
    audio.stopMusic();
    resetWorld();
    dom.pauseScreen.classList.add('hidden');
    dom.hud.style.display = 'none';
    dom.startScreen.classList.remove('hidden');
    updateHiScoreUI();
}

// ------------------------------------------------------------
// HUD
// ------------------------------------------------------------
function updateHUD() {
    dom.score.textContent = STATE.score;
    dom.hiscore.textContent = Math.max(STATE.score, loadScores()[0]?.score || 0);
    dom.wave.textContent = STATE.wave;
    dom.lives.innerHTML = '&hearts;'.repeat(Math.max(0, STATE.lives)) || '&mdash;';
    dom.combo.textContent = STATE.combo;
    dom.comboDisplay.style.opacity = STATE.combo > 1 ? '1' : '0.3';
    dom.weapon.textContent = STATE.weaponLevel;

    if (STATE.powerUp !== 'normal' && STATE.powerUpTimer > 0) {
        dom.powerupDisplay.textContent = STATE.powerUp.toUpperCase() + '!';
        dom.powerupDisplay.style.opacity = '1';
        dom.powerupDisplay.style.color = '#' + PU_COLORS[STATE.powerUp].toString(16).padStart(6, '0');
    } else {
        dom.powerupDisplay.style.opacity = '0';
    }
}

function updateHiScoreUI() {
    const best = loadScores()[0];
    dom.startHiscore.textContent = best ? `BEST: ${best.score} (WAVE ${best.wave})` : '';
}

function updateMuteUI() {
    dom.muteBtn.innerHTML = settings.muted ? '&#x1F507;' : '&#x1F50A;';
    dom.muteBtnMenu.textContent = settings.muted ? 'SOUND: OFF' : 'SOUND: ON';
}

function toggleMute() {
    settings.muted = !settings.muted;
    saveSettings(settings);
    audio.setMuted(settings.muted);
    updateMuteUI();
}

// ------------------------------------------------------------
// Events
// ------------------------------------------------------------
function bindEvents() {
    window.addEventListener('keydown', (e) => {
        keys[e.code] = true;
        if (e.code === 'Space') e.preventDefault(); // stop page scroll
        if (e.code === 'KeyP' || e.code === 'Escape') {
            if (STATE.mode === 'playing') pauseGame();
            else if (STATE.mode === 'paused') resumeGame();
        }
        if (e.code === 'KeyM') toggleMute();
        if ((e.code === 'Enter' || e.code === 'Space')) {
            if (STATE.mode === 'menu' || STATE.mode === 'gameover') { audio.unlock(); startGame(); }
        }
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });

    // Resize: Safari fires visualViewport resize when the URL bar collapses.
    window.addEventListener('resize', sizeRenderer);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', sizeRenderer);
    window.addEventListener('orientationchange', () => setTimeout(sizeRenderer, 250));

    // Auto-pause when tab/app goes to background (also stops audio battery drain).
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && STATE.mode === 'playing') pauseGame();
    });

    // Buttons. Audio must be unlocked inside the gesture handler for iOS.
    const press = (el, fn) => {
        el.addEventListener('click', (e) => { e.stopPropagation(); audio.unlock(); fn(); });
    };
    press($('start-btn'), startGame);
    press($('restart-btn'), startGame);
    press($('resume-btn'), resumeGame);
    press($('quit-btn'), quitToMenu);
    press(dom.muteBtn, toggleMute);
    press(dom.muteBtnMenu, toggleMute);
    press(dom.pauseBtn, pauseGame);
    press(dom.startScreen, startGame);

    // Block iOS Safari pinch/double-tap zoom & long-press menu inside the game.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => {
        if (e.target.closest && e.target.closest('.screen')) return; // allow menus
        e.preventDefault();
    }, { passive: false });

    if (IS_TOUCH) bindTouch();

    updateMuteUI();
}

function bindTouch() {
    const canvas = renderer.domElement;
    const JOY_RADIUS = 55;

    canvas.addEventListener('touchstart', (e) => {
        if (STATE.mode !== 'playing') return;
        audio.unlock();
        for (const t of e.changedTouches) {
            if (t.clientX < window.innerWidth / 2 && joyTouchId === null) {
                // Dynamic joystick: anchor where the thumb lands.
                joyTouchId = t.identifier;
                joyOrigin.x = t.clientX;
                joyOrigin.y = t.clientY;
                touchMove.x = 0; touchMove.y = 0;
                dom.joystick.style.left = t.clientX + 'px';
                dom.joystick.style.top = t.clientY + 'px';
                dom.joystick.style.display = 'block';
                dom.knob.style.transform = 'translate(0,0)';
            } else if (t.clientX >= window.innerWidth / 2 && fireTouchId === null) {
                fireTouchId = t.identifier;
                touchFireActive = true;
            }
        }
        e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
        for (const t of e.changedTouches) {
            if (t.identifier === joyTouchId) {
                let dx = t.clientX - joyOrigin.x;
                let dy = t.clientY - joyOrigin.y;
                const dist = Math.hypot(dx, dy);
                if (dist > JOY_RADIUS) { dx = dx / dist * JOY_RADIUS; dy = dy / dist * JOY_RADIUS; }
                touchMove.x = dx / JOY_RADIUS;
                touchMove.y = dy / JOY_RADIUS;
                dom.knob.style.transform = `translate(${dx}px, ${dy}px)`;
            }
        }
        e.preventDefault();
    }, { passive: false });

    const endTouch = (e) => {
        for (const t of e.changedTouches) {
            if (t.identifier === joyTouchId) {
                joyTouchId = null;
                touchMove.x = 0; touchMove.y = 0;
                dom.joystick.style.display = 'none';
            }
            if (t.identifier === fireTouchId) {
                fireTouchId = null;
                touchFireActive = false;
            }
        }
    };
    canvas.addEventListener('touchend', endTouch);
    canvas.addEventListener('touchcancel', endTouch);
}

// ------------------------------------------------------------
// Update loop (dt in seconds, frame-rate independent)
// ------------------------------------------------------------
function update(dt) {
    if (STATE.mode !== 'playing') return;
    elapsed += dt;
    const time = elapsed;

    // --- Ship movement ---
    const moveSpeed = 16 * dt;
    if (keys['KeyA'] || keys['ArrowLeft']) shipTarget.x -= moveSpeed;
    if (keys['KeyD'] || keys['ArrowRight']) shipTarget.x += moveSpeed;
    if (keys['KeyW'] || keys['ArrowUp']) shipTarget.y += moveSpeed;
    if (keys['KeyS'] || keys['ArrowDown']) shipTarget.y -= moveSpeed;
    if (joyTouchId !== null) {
        shipTarget.x += touchMove.x * moveSpeed * 1.4;
        shipTarget.y -= touchMove.y * moveSpeed * 1.4;
    }
    shipTarget.x = THREE.MathUtils.clamp(shipTarget.x, -PLAY_X, PLAY_X);
    shipTarget.y = THREE.MathUtils.clamp(shipTarget.y, PLAY_Y_MIN, PLAY_Y_MAX);

    const lerp = 1 - Math.pow(0.001, dt); // frame-rate independent smoothing
    ship.position.x += (shipTarget.x - ship.position.x) * lerp;
    ship.position.y += (shipTarget.y - ship.position.y) * lerp;
    ship.rotation.z = THREE.MathUtils.lerp(ship.rotation.z, (ship.position.x - shipTarget.x) * 0.18, 0.2);
    ship.rotation.x = THREE.MathUtils.lerp(ship.rotation.x, (shipTarget.y - ship.position.y) * 0.1, 0.2);

    // Invulnerability blink
    if (STATE.invuln > 0) {
        STATE.invuln -= dt;
        ship.visible = Math.floor(time * 12) % 2 === 0;
        if (STATE.invuln <= 0) ship.visible = true;
    }

    // Shield bubble
    const shield = ship.getObjectByName('shield');
    shield.visible = STATE.powerUp === 'shield';
    if (shield.visible) shield.material.opacity = 0.14 + Math.sin(time * 6) * 0.06;

    // Engine FX
    const engineGlow = ship.getObjectByName('engineGlow');
    if (engineGlow) engineGlow.scale.setScalar(1.3 + Math.sin(time * 10) * 0.35);
    const engineLight = ship.getObjectByName('engineLight');
    if (engineLight) engineLight.intensity = 2 + Math.sin(time * 10);
    if (Math.random() < QUALITY.engineRate) spawnEngineParticle();

    // --- Shooting ---
    const fireRate = STATE.powerUp === 'rapid' ? 80 : 150;
    if (keys['Space'] || keys['KeyZ'] || touchFireActive) {
        const now = performance.now();
        if (now - lastShot > fireRate) {
            firePlayerGuns();
            lastShot = now;
        }
    }

    // --- Player bullets ---
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.position.x += (b.userData.vx || 0) * dt;
        b.position.z += b.userData.vz * dt;
        if (b.position.z < -85 || Math.abs(b.position.x) > 28) {
            scene.remove(b);
            bullets.splice(i, 1);
        }
    }

    // --- Enemy bullets ---
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
        const b = enemyBullets[i];
        b.position.addScaledVector(b.userData.vel, dt);
        if (b.position.z > 25 || Math.abs(b.position.x) > 40 || Math.abs(b.position.y) > 30) {
            scene.remove(b);
            enemyBullets.splice(i, 1);
            continue;
        }
        if (b.position.distanceTo(ship.position) < b.userData.radius + 1.0) {
            scene.remove(b);
            enemyBullets.splice(i, 1);
            takeDamage();
        }
    }

    // --- Spawn enemies (paused during boss fights) ---
    if (!STATE.bossActive) {
        enemySpawnTimer += dt;
        const spawnRate = Math.max(0.35, 1.5 - STATE.wave * 0.08);
        if (enemySpawnTimer > spawnRate) {
            createEnemy();
            enemySpawnTimer = 0;
        }
    }

    // --- Enemies ---
    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        const d = e.userData;

        if (d.type === 'hunter') {
            // Advance, then hold distance and strafe while firing.
            if (e.position.z < d.holdZ) e.position.z += d.speed * dt;
            else {
                e.position.x += d.strafeDir * 4 * dt;
                if (Math.abs(e.position.x) > 12) d.strafeDir *= -1;
            }
            d.fireTimer -= dt;
            if (d.fireTimer <= 0) {
                fireEnemyBullet(e.position, true);
                d.fireTimer = Math.max(1.1, 2.4 - STATE.wave * 0.06);
            }
            e.lookAt(ship.position);
        } else {
            e.position.z += d.speed * dt;
            e.rotation.x += d.rotSpeed.x * dt;
            e.rotation.y += d.rotSpeed.y * dt;
            e.rotation.z += d.rotSpeed.z * dt;
            if (d.type === 'drone') e.position.x += Math.sin(time * 2 + i) * 1.2 * dt;
            if (d.type === 'scout') e.position.x += Math.sin(time * 4 + i * 2) * 3 * dt;
        }

        if (e.position.z > 25) {
            scene.remove(e);
            enemies.splice(i, 1);
            continue;
        }

        // Ship collision
        if (STATE.invuln <= 0 && e.position.distanceTo(ship.position) < d.radius + 0.8) {
            createExplosion(e.position, 0xff8844, 10);
            scene.remove(e);
            enemies.splice(i, 1);
            takeDamage();
            continue;
        }

        // Player bullet collisions
        for (let j = bullets.length - 1; j >= 0; j--) {
            if (bullets[j].position.distanceTo(e.position) < d.radius + 0.3) {
                d.hp--;
                createExplosion(bullets[j].position, 0x88ccff, 3);
                audio.hit();
                scene.remove(bullets[j]);
                bullets.splice(j, 1);
                if (d.hp <= 0) {
                    scene.remove(e);
                    enemies.splice(i, 1);
                    onEnemyKilled(e);
                    break;
                }
            }
        }
    }

    // --- Boss ---
    if (STATE.boss) {
        const boss = STATE.boss;
        const bd = boss.userData;
        bd.t += dt;

        // Entrance, then weave.
        if (boss.position.z < -32) boss.position.z += 10 * dt;
        else {
            boss.position.x = Math.sin(bd.t * 0.6) * 9;
            boss.position.y = 1.5 + Math.sin(bd.t * 0.9) * 2.5;
        }
        boss.rotation.y += dt * 0.8;
        const ring = boss.getObjectByName('bossRing');
        if (ring) ring.rotation.z += dt * 1.5;
        const core = boss.getObjectByName('bossCore');
        if (core) core.scale.setScalar(1 + Math.sin(bd.t * 8) * 0.15);

        const enraged = bd.hp < bd.maxHp * 0.5;
        if (boss.position.z >= -34) {
            bd.fireTimer -= dt;
            if (bd.fireTimer <= 0) {
                fireEnemyBullet(boss.position, true);
                bd.fireTimer = enraged ? 0.7 : 1.2;
            }
            bd.burstTimer -= dt;
            if (bd.burstTimer <= 0) {
                // Radial burst
                const n = enraged ? 7 : 5;
                for (let k = 0; k < n; k++) {
                    fireEnemyBullet(boss.position, false, ((k / (n - 1)) - 0.5) * 1.2);
                }
                bd.burstTimer = enraged ? 3.2 : 5;
            }
        }

        // Bullet hits on boss
        for (let j = bullets.length - 1; j >= 0; j--) {
            if (bullets[j].position.distanceTo(boss.position) < bd.radius + 0.3) {
                createExplosion(bullets[j].position, 0xff6688, 3);
                audio.hit();
                scene.remove(bullets[j]);
                bullets.splice(j, 1);
                damageBoss(1);
                if (!STATE.boss) break;
            }
        }
        // Ram damage
        if (STATE.boss && STATE.invuln <= 0 && boss.position.distanceTo(ship.position) < bd.radius + 1) {
            takeDamage();
        }
    }

    // --- Power-ups ---
    for (let i = powerUps.length - 1; i >= 0; i--) {
        const p = powerUps[i];
        p.position.z += p.userData.speed * dt;
        p.rotation.y += 2 * dt;
        if (p.position.z > 25) {
            scene.remove(p);
            powerUps.splice(i, 1);
            continue;
        }
        if (p.position.distanceTo(ship.position) < p.userData.radius + 1.1) {
            createExplosion(p.position, PU_COLORS[p.userData.type], 8);
            applyPowerUp(p.userData.type);
            scene.remove(p);
            powerUps.splice(i, 1);
        }
    }

    // --- Particles ---
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        const ud = p.userData;
        p.position.addScaledVector(ud.vel, dt);
        ud.life -= ud.decay * dt;
        if (ud.isRing) {
            const s = 1 + (1 - ud.life) * ud.grow;
            p.scale.setScalar(s);
            p.material.opacity = Math.max(0, ud.life * 0.8);
        } else {
            p.material.opacity = Math.max(0, ud.life);
            if (ud.grow) p.scale.multiplyScalar(1 + ud.grow * dt);
        }
        if (ud.life <= 0) {
            scene.remove(p);
            particles.splice(i, 1);
        }
    }

    // --- Timers ---
    if (STATE.comboTimer > 0) {
        STATE.comboTimer -= dt;
        if (STATE.comboTimer <= 0) {
            STATE.combo = 0;
            updateHUD();
        }
    }
    if (STATE.powerUpTimer > 0) {
        STATE.powerUpTimer -= dt;
        if (STATE.powerUpTimer <= 0) {
            STATE.powerUp = 'normal';
            updateHUD();
        }
    }

    // --- Camera: subtle follow + shake ---
    const camX = ship.position.x * 0.25;
    const camY = 8 + ship.position.y * 0.1;
    if (STATE.shake > 0) {
        camera.position.x = camX + (Math.random() - 0.5) * STATE.shake;
        camera.position.y = camY + (Math.random() - 0.5) * STATE.shake;
        STATE.shake *= Math.pow(0.001, dt);
        if (STATE.shake < 0.01) STATE.shake = 0;
    } else {
        camera.position.x += (camX - camera.position.x) * lerp * 0.5;
        camera.position.y += (camY - camera.position.y) * lerp * 0.5;
    }

    // --- Star parallax ---
    scrollStars(starsNear, 9 * dt);
    scrollStars(starsFar, 4 * dt);
}

function scrollStars(stars, dz) {
    const pos = stars.geometry.attributes.position.array;
    for (let i = 2; i < pos.length; i += 3) {
        pos[i] += dz;
        if (pos[i] > 150) pos[i] = -250;
    }
    stars.geometry.attributes.position.needsUpdate = true;
}

// ------------------------------------------------------------
// Main loop
// ------------------------------------------------------------
function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    update(dt);
    renderer.render(scene, camera);
}

init();
