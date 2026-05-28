# 🚀 Space Fury - 3D Space Shooter

A visually stunning 3D space shooter built with **Three.js**.

## How to Play

### Start the Server
```bash
cd /Users/kenhuang/code/Test
npm start
```
Then open **http://127.0.0.1:8080** in your browser.

### Controls
| Key | Action |
|-----|--------|
| `W` / `↑` | Move up |
| `A` / `←` | Move left |
| `S` / `↓` | Move down |
| `D` / `→` | Move right |
| `Space` or `Z` | Fire lasers |

### Game Features
- **3 enemy types**: Asteroids (brown), Drones (orange), Scouts (green)
- **Power-ups**: Spread shot, Shield, Rapid fire (10% drop chance)
- **Combo system**: Chain kills for multiplied score
- **Wave progression**: Enemies get faster and more frequent
- **Particle effects**: Engine trails, explosions, nebula clouds
- **3 lives** per run

### Project Structure
```
Test/
├── index.html       # Game entry point + HUD
├── game.js          # Game logic (ship, enemies, bullets, particles)
├── three.module.js  # Three.js library (local, offline-ready)
├── server.mjs       # Local HTTP server
├── favicon.ico      # Tab icon
└── package.json     # Project config
```

### Tech Stack
- **Three.js r160** - 3D rendering engine
- **WebGL** - Hardware-accelerated graphics
- **Node.js** - Local development server
- **Zero build step** - Pure JavaScript, no bundler needed
