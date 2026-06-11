# Space Fury II - Remastered 3D Space Shooter

A fast, mobile-first 3D space shooter built with **Three.js**. Zero build step, zero asset files - all sound and visual effects are generated procedurally at runtime.

## How to Play

### Start the server
```bash
npm start
```
Then open **http://127.0.0.1:8080** in your browser. To play on your phone, open `http://<your-computer-ip>:8080` on the same Wi-Fi network.

### Controls

| Input | Action |
|-------|--------|
| `W` `A` `S` `D` / arrow keys | Move |
| `Space` or `Z` | Fire |
| `P` or `Esc` | Pause / resume |
| `M` | Mute / unmute |
| **Touch (left half)** | Drag to move (dynamic joystick) |
| **Touch (right half)** | Hold to fire |

## What's New in v2

### Gameplay
- **Boss fights** every 5 waves with health bars, weave patterns, radial bullet bursts, and an enrage phase below 50% HP
- **New enemy: Hunter** - holds distance, strafes, and fires aimed shots (from wave 3)
- **Asteroids split** into two fragments when destroyed
- **Enemy bullets** - dodging matters now
- **Weapon upgrade system** - gun levels 1-3 via rare pickups; losing a life drops one level
- **5 power-ups**: spread shot, shield, rapid fire, screen-clearing bomb, gun upgrade
- **Kill-based wave progression** with on-screen wave announcements
- Brief invulnerability window after taking a hit

### Audio (procedural, Web Audio API)
- Laser, hit, explosion, power-up, boss-warning, and game-over sound effects
- Looping synth music (16-step sequencer) - no audio files
- iOS Safari-safe: audio unlocks on first tap, mute persisted across sessions

### Mobile & Safari first
- Dynamic touch joystick that anchors wherever your thumb lands; hold the right half to fire
- Safe-area insets for notched iPhones (`viewport-fit=cover`)
- `visualViewport`-aware resizing (Safari URL bar collapse, orientation change)
- Rubber-band scrolling, pinch zoom, double-tap zoom, and long-press menus suppressed
- Quality tiers: mobile gets capped pixel ratio, no shadows, fewer particles/stars
- Auto-pause when the tab or app goes to background

### Visuals
- Additive glow sprites for fake bloom (cheap on mobile GPUs)
- Explosion shockwave rings and flash effects
- Two-layer parallax star field, sprite-based nebula
- Camera subtly follows the ship; frame-rate independent movement and screen shake

### Persistence
- Top-5 high score table (localStorage) with new-record celebration
- Sound preference remembered between sessions

## Project Structure
```
space-fury/
├── index.html       # Entry point, HUD, screens, mobile-first CSS
├── game.js          # Game logic (ship, enemies, bosses, bullets, particles)
├── audio.js         # Procedural Web Audio engine (SFX + music)
├── three.module.js  # Three.js r160 (local, offline-ready)
├── server.mjs       # Local HTTP server
└── package.json     # Project config
```

## Tech Stack
- **Three.js r160** - 3D rendering
- **Web Audio API** - procedural sound, no asset files
- **Node.js** - local development server
- **Zero build step** - pure ES modules via import map
