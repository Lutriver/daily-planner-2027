(() => {
  'use strict';

  const BALLOON_COLORS = [
    ['#FF7B72', '#FFF1E0', '#E05A50'], // Coral & Cream
    ['#4ECDC4', '#C7F5EA', '#2A9D8F'], // Turquoise & Mint
    ['#B794F4', '#FBB6CE', '#805AD5'], // Lavender & Pink
    ['#F6AD55', '#FEFCBF', '#DD6B20'], // Golden Yellow & Orange
    ['#63B3ED', '#F7FAFC', '#3182CE']  // Sky Blue & White
  ];

  class KoiPond {
    constructor(canvas, onFishSelect) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onFishSelect = onFishSelect || null;
      this.config = {
        scene: 'koi', // 'koi' | 'moon' | 'firefly' | 'balloon'
        waterColor: '#4E7D73',
        koiColor: '#E86A3C',
        moonSky: '#0B1636',
        moonColor: '#F4F6FC',
        forestBg: '#092216',
        fireflyColor: '#FFE46E',
        balloonSky: '#4FA9DC',
        balloonTint: '#FF7B72',
        rain: false,
        dayNight: 'day'
      };
      this.t = 0;
      this.lastTime = performance.now();
      this.raf = null;
      this.ripples = [];
      this.pellets = [];
      this.pebbles = this.generatePebbles(34);
      this.stars = this.generateStars(160);
      this.shootingStars = [];
      this.asteroids = [];
      this.asteroidSparks = [];
      this.rockets = [];
      this.fireworks = [];
      this.burstFlashes = [];
      this.gatherTarget = null;
      this.pollen = this.generatePollen(22);
      this.fallingLeaves = this.generateLeaves(16);
      this.treeSprites = this.loadTreeSprites();
      this.moonSprite = this.loadMoonSprite();
      this.birds = this.generateBirds(5);
      this.pads = [
        { x: 0.14, y: 0.72, r: 19, rot: 0.4, hasLotus: true },
        { x: 0.85, y: 0.76, r: 15, rot: 2.3, hasLotus: false },
        { x: 0.78, y: 0.24, r: 11, rot: 4.1, hasLotus: false }
      ];
      this.kois = [];
      this.selectedFishId = null;

      this.resize();
      window.addEventListener('resize', () => this.resize());
      if (typeof ResizeObserver !== 'undefined') {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(this.canvas);
      }

      this.canvas.addEventListener('pointerdown', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        let hit = null;
        let bestDist = 30;
        this.kois.forEach((k, idx) => {
          const pos = this.getObjectScreenPos(k, idx);
          const dist = Math.hypot(x - pos.x, y - pos.y);
          if (dist < bestDist) {
            bestDist = dist;
            hit = k;
          }
        });

        const scene = this.config.scene || 'koi';
        if (scene === 'koi') {
          this.addRipple(x, y, 0.9);
        }

        if (hit) {
          this.selectedFishId = hit.id;
          if (this.onFishSelect) this.onFishSelect(hit);
          return;
        }

        this.selectedFishId = null;
        if (this.onFishSelect) this.onFishSelect(null);

        const nx = x / this.w;
        const ny = y / this.h;
        if (scene === 'koi') {
          this.kois.forEach((k) => {
            if (k.dead) return;
            const dx = nx - k.x;
            const dy = ny - k.y;
            if (dx * dx + dy * dy < 0.25) {
              k.angle = Math.atan2(dy, dx);
            }
          });
        } else if (scene === 'moon') {
          // Spawn an asteroid/meteor from the touched spot
          const dir = nx > 0.5 ? -1 : 1;
          this.asteroids.push({
            x: nx,
            y: ny,
            vx: dir * (0.28 + Math.random() * 0.16),
            vy: 0.12 + Math.random() * 0.1,
            r: 3.2 + Math.random() * 1.8,
            rot: 0,
            life: 2.4
          });
        } else if (scene === 'firefly') {
          // Fireflies gently fly toward the touched place
          this.gatherTarget = { x: nx, y: ny, life: 4.0 };
        } else if (scene === 'balloon') {
          // Launch a firework rocket from the ground to the touch point
          this.launchRocket(x, y);
        }
      });
    }

    // Organic deterministic placement & depth (0=far, 1=mid, 2=foreground) per habit
    getObjectScreenPos(k, idx) {
      const scene = this.config.scene || 'koi';
      const depth = k.depth !== undefined ? k.depth : (idx % 3);
      if (scene === 'moon') {
        const nx = 0.08 + (((idx * 0.381966 + 0.17) % 1) * 0.84);
        const ny = depth === 0 ? 0.18 + (idx % 3) * 0.07 : depth === 1 ? 0.32 + (idx % 3) * 0.11 : 0.48 + (idx % 2) * 0.16;
        const driftX = Math.sin(this.t * (0.25 + depth * 0.12) + idx * 1.7) * (1.5 + depth * 1.5);
        const driftY = Math.cos(this.t * (0.35 + depth * 0.15) + idx * 1.1) * (1.5 + depth * 1.2);
        return { x: nx * this.w + driftX, y: ny * this.h + driftY };
      }
      if (scene === 'balloon') {
        const growth = Math.min(1, Math.max(0, (k.totalFed || 0) / 365));
        const nx = 0.09 + (((idx * 0.414213 + 0.11) % 1) * 0.82);
        const sway = Math.sin(this.t * (0.45 + depth * 0.2) + idx * 1.9) * (2.5 + depth * 2.5);
        const baseAlt = k.dead ? 0.82 : (0.78 - growth * 0.56);
        const bob = Math.cos(this.t * (0.7 + depth * 0.25) + idx * 1.3) * (1.5 + depth * 1.4);
        return { x: nx * this.w + sway, y: baseAlt * this.h + bob };
      }
      return { x: k.x * this.w, y: k.y * this.h };
    }

    setHabits(habitList) {
      const patterns = ['kohaku', 'sanke', 'ogon'];
      const existingMap = new Map(this.kois.map((k) => [k.id, k]));

      this.kois = habitList.map((h, idx) => {
        const prev = existingMap.get(h.id);
        const growthRatio = Math.min(1, Math.max(0, (h.totalFed || 0) / 365));
        const len = 18 + growthRatio * 26;
        const depth = idx % 3; // 0: far, 1: mid, 2: foreground
        if (prev) {
          prev.name = h.name;
          prev.emoji = h.emoji;
          prev.color = h.color || '';
          prev.totalFed = h.totalFed;
          prev.fedToday = h.fedToday;
          prev.dead = h.dead;
          prev.reviveRun = h.reviveRun;
          prev.len = len;
          prev.depth = depth;
          return prev;
        }
        return {
          id: h.id,
          name: h.name,
          emoji: h.emoji,
          color: h.color || '',
          totalFed: h.totalFed || 0,
          fedToday: Boolean(h.fedToday),
          dead: Boolean(h.dead),
          reviveRun: h.reviveRun || 0,
          depth,
          flash: 0,
          x: 0.14 + ((idx * 0.23) % 0.72),
          y: 0.22 + ((idx * 0.27) % 0.56),
          angle: (idx * 1.3) % (Math.PI * 2),
          turnRate: 0,
          wander: 0,
          speed: 0.06 + depth * 0.02 + (idx % 2) * 0.015,
          cycleT: 0.5 + (idx % 4) * 0.4,
          bursting: true,
          amp: 2.2,
          bend: 0,
          len,
          phase: idx * 1.4,
          pattern: patterns[idx % patterns.length]
        };
      });
    }

    feedFish(habitId) {
      const idx = this.kois.findIndex((k) => k.id === habitId);
      if (idx === -1) return;
      const fish = this.kois[idx];
      fish.flash = 1.0;

      if (this.config.scene === 'koi') {
        const fx = Math.max(0.15, Math.min(0.85, fish.x + Math.cos(fish.angle) * 0.08));
        const fy = Math.max(0.2, Math.min(0.8, fish.y + Math.sin(fish.angle) * 0.08));
        for (let i = 0; i < 3; i++) {
          this.pellets.push({
            x: fx + (Math.random() - 0.5) * 0.04,
            y: fy + (Math.random() - 0.5) * 0.04,
            targetId: habitId,
            life: 160
          });
        }
        if (!fish.dead) {
          fish.angle = Math.atan2(fy - fish.y, fx - fish.x);
        }
        this.addRipple(fx * this.w, fy * this.h, 0.7);
      } else {
        const pos = this.getObjectScreenPos(fish, idx);
        this.addRipple(pos.x, pos.y, 1.0);
      }
    }

    generatePebbles(count) {
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1),
          y: Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1),
          rx: 4 + (i % 7) * 1.4,
          ry: 3 + (i % 5) * 1.1,
          rot: (i * 1.1) % Math.PI,
          tone: i % 3 === 0 ? '#5C645E' : i % 3 === 1 ? '#787266' : '#464E49'
        });
      }
      return list;
    }

    generateStars(count) {
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: Math.abs((Math.sin(i * 19.31) * 32145.12) % 1),
          y: Math.abs((Math.sin(i * 41.77) * 19283.77) % 1) * 0.88,
          r: i % 14 === 0 ? 1.7 : (i % 4 === 0 ? 1.1 : 0.65),
          halo: i % 14 === 0,
          phase: i * 0.73,
          speed: 1.1 + (i % 5) * 0.45
        });
      }
      return list;
    }

    loadMoonSprite() {
      const state = { canvas: null };
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const off = document.createElement('canvas');
        off.width = size;
        off.height = size;
        const octx = off.getContext('2d');
        // Crop central moon disc (uploaded image has generous white margin around the disc)
        const sw = img.width;
        const sh = img.height;
        const pad = Math.round(Math.min(sw, sh) * 0.22);
        octx.drawImage(img, pad, pad, sw - pad * 2, sh - pad * 2, 0, 0, size, size);
        // Strip pure white outer background corners outside the circular moon
        const im = octx.getImageData(0, 0, size, size);
        const d = im.data;
        const cx = size / 2;
        const rad = size * 0.48;
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const dist = Math.hypot(x - cx, y - cx);
            if (dist > rad) {
              d[idx + 3] = 0;
            } else if (dist > rad - 2) {
              d[idx + 3] = Math.round(d[idx + 3] * ((rad - dist) / 2));
            }
          }
        }
        octx.putImageData(im, 0, 0);
        state.canvas = off;
      };
      img.src = './assets/moon.png';
      return state;
    }

    loadTreeSprites() {
      const specs = [
        { src: './assets/trees/tree1.jpg', bg: 'black' },
        { src: './assets/trees/tree2.png', bg: 'white' },
        { src: './assets/trees/tree3.jpg', bg: 'black' }
      ];
      const sprites = [null, null, null];
      specs.forEach((sp, idx) => {
        const img = new Image();
        img.onload = () => {
          const size = 360;
          const off = document.createElement('canvas');
          off.width = size;
          off.height = size;
          const octx = off.getContext('2d');
          octx.drawImage(img, 0, 0, size, size);
          const im = octx.getImageData(0, 0, size, size);
          const d = im.data;
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
            if (a === 0) continue;
            if (sp.bg === 'black') {
              const lum = r + g + b;
              if (lum < 26) { d[i + 3] = 0; continue; }
              if (lum < 56) d[i + 3] = Math.round(((lum - 26) / 30) * 255);
            } else {
              const minC = Math.min(r, g, b);
              if (minC > 238) { d[i + 3] = 0; continue; }
              if (minC > 212) d[i + 3] = Math.round(((238 - minC) / 26) * 255);
            }
            // Nighttime forest-green blend so photo trees integrate seamlessly at night
            d[i] = Math.round(r * 0.42 + 4);
            d[i + 1] = Math.round(g * 0.56 + 12);
            d[i + 2] = Math.round(b * 0.44 + 8);
          }
          octx.putImageData(im, 0, 0);
          sprites[idx] = off;
        };
        img.src = sp.src;
      });
      return sprites;
    }

    drawSpriteTree(ctx, spriteIdx, baseX, baseY, height, flipX = false, alpha = 1.0, seed = 0) {
      const sp = this.treeSprites && this.treeSprites[spriteIdx];
      if (!sp) return false;
      const sway = Math.sin(this.t * 1.05 + seed) * 0.015;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(baseX, baseY);
      ctx.rotate(sway);
      if (flipX) ctx.scale(-1, 1);
      ctx.drawImage(sp, -height * 0.5, -height, height, height);
      ctx.restore();
      return true;
    }

    generatePollen(count) {
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: Math.abs((Math.sin(i * 23.1) * 19843.2) % 1),
          y: Math.abs((Math.sin(i * 61.7) * 29481.5) % 1),
          r: 0.8 + (i % 3) * 0.45,
          phase: i * 0.9
        });
      }
      return list;
    }

    generateLeaves(count) {
      const tones = ['#2D6A4F', '#40916C', '#52B788', '#74C69D', '#A3B18A'];
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: Math.abs((Math.sin(i * 17.3) * 41234.5) % 1),
          y: Math.abs((Math.sin(i * 53.9) * 18293.1) % 1) * 0.85,
          vy: 0.035 + (i % 4) * 0.012,
          sway: 0.018 + (i % 3) * 0.008,
          phase: i * 1.15,
          size: 2.4 + (i % 3) * 0.8,
          color: tones[i % tones.length]
        });
      }
      return list;
    }

    generateBirds(count) {
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: (i * 0.22) % 1,
          y: 0.14 + (i % 3) * 0.08,
          speed: 0.015 + (i % 3) * 0.006,
          size: 3 + (i % 2) * 1.4,
          phase: i * 1.7
        });
      }
      return list;
    }

    addRipple(x, y, strength = 0.8) {
      this.ripples.push({ x, y, r: 2, maxR: 28 + strength * 18, alpha: 0.65 * strength });
    }

    // 24 real minutes = 24 simulated hours for Balloon Sky
    getBalloonCycle() {
      const cycleMs = 24 * 60 * 1000;
      const frac = (Date.now() % cycleMs) / cycleMs;
      const hour = frac * 24;
      const isNight = hour < 5.5 || hour >= 19.0;
      const isDuskDawn = (hour >= 5.5 && hour < 7.2) || (hour >= 17.5 && hour < 19.0);
      return { hour, frac, isNight, isDuskDawn };
    }

    launchRocket(targetX, targetY) {
      const startX = Math.max(16, Math.min(this.w - 16, targetX + (Math.random() - 0.5) * 28));
      const startY = this.h * 0.94;
      const dx = targetX - startX;
      const dy = targetY - startY;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const speed = 165; // graceful, visible ascent
      const colors = ['#FFD166', '#FF6B6B', '#4ECDC4', '#C084FC', '#38BDF8', '#F472B6'];
      this.rockets.push({
        x: startX,
        y: startY,
        tx: targetX,
        ty: targetY,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed,
        color: colors[Math.floor(Math.random() * colors.length)],
        trail: []
      });
    }

    spawnFirecracker(x, y, isNight) {
      const palettes = [
        ['#FF4D6D', '#FFD60A', '#00F5D4', '#C77DFF', '#3A86FF'],
        ['#FF9F1C', '#FF4D6D', '#FFE66D', '#F72585', '#4CC9F0'],
        ['#00F5D4', '#3A86FF', '#C77DFF', '#FFBE0B', '#FB5607'],
        ['#FF006E', '#8338EC', '#3A86FF', '#06D6A0', '#FFD166']
      ];
      const pal = palettes[Math.floor(Math.random() * palettes.length)];
      const formats = ['sphere3d', 'ring3d', 'double3d', 'star3d'];
      const fmt = formats[Math.floor(Math.random() * formats.length)];
      const count = fmt === 'double3d' ? 44 : 38;

      // Colorful center burst flash
      this.burstFlashes.push({ x, y, r: 46, color: pal[0], life: 1.0 });

      const tiltX = (Math.random() - 0.5) * 0.9;
      for (let i = 0; i < count; i++) {
        // 3D spherical coordinates (theta, phi) for genuine 3D depth
        const theta = Math.random() * Math.PI * 2;
        let phi = Math.acos(2 * Math.random() - 1);
        let spd = 65 + Math.random() * 55;
        let col = pal[i % pal.length];

        if (fmt === 'ring3d') {
          phi = Math.PI / 2 + (Math.random() - 0.5) * 0.14;
          spd = 88 + (Math.random() - 0.5) * 10;
        } else if (fmt === 'double3d') {
          const outer = i < count / 2;
          spd = outer ? (95 + Math.random() * 14) : (48 + Math.random() * 12);
          col = outer ? pal[0] : pal[1];
        } else if (fmt === 'star3d') {
          const ray = (i % 6 === 0) ? 1.35 : 0.72;
          spd = 78 * ray + Math.random() * 14;
        }

        const vx = Math.sin(phi) * Math.cos(theta) * spd;
        let vy = Math.sin(phi) * Math.sin(theta) * spd;
        let vz = Math.cos(phi) * spd;
        if (fmt === 'ring3d') {
          const ny = vy * Math.cos(tiltX) - vz * Math.sin(tiltX);
          const nz = vy * Math.sin(tiltX) + vz * Math.cos(tiltX);
          vy = ny;
          vz = nz;
        }

        this.fireworks.push({
          x, y, z: 0,
          trail: [{ x, y, z: 0 }],
          vx, vy, vz,
          color: col,
          r: isNight ? 1.15 : 1.45,
          twinklePhase: Math.random() * Math.PI * 2,
          isNight,
          life: 1.0
        });
      }

      // Inner crackling glitter sparkles
      for (let s = 0; s < 10; s++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = 20 + Math.random() * 40;
        this.fireworks.push({
          x, y, z: 0,
          trail: [{ x, y, z: 0 }],
          vx: Math.sin(phi) * Math.cos(theta) * spd,
          vy: Math.sin(phi) * Math.sin(theta) * spd,
          vz: Math.cos(phi) * spd,
          color: '#FFFDF0',
          r: 0.95,
          twinklePhase: Math.random() * Math.PI * 2,
          isNight,
          life: 0.9
        });
      }
    }

    resize() {
      if (!this.canvas) return;
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      if (!w || !h) return; // hidden; wait until visible so aspect ratio is never distorted
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (this.w === w && this.h === h && this.canvas.width === Math.round(w * dpr)) return;
      this.w = w;
      this.h = h;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    setConfig(cfg) {
      Object.assign(this.config, cfg);
    }

    isNight() {
      if (this.config.dayNight === 'night') return true;
      if (this.config.dayNight === 'day') return false;
      const hr = new Date().getHours();
      return hr < 6 || hr >= 19;
    }

    start() {
      if (this.raf) return;
      this.lastTime = performance.now();
      const loop = (now) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
        this.lastTime = now;
        this.t += dt;
        this.updateKois(dt);
        this.draw();
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    }

    updateKois(dt) {
      // Shooting stars & touch-spawned asteroids in Moon Garden
      if (this.config.scene === 'moon') {
        if (Math.random() < dt * 0.35 && this.shootingStars.length < 2) {
          this.shootingStars.push({
            x: 0.1 + Math.random() * 0.7,
            y: 0.05 + Math.random() * 0.35,
            vx: 0.45 + Math.random() * 0.25,
            vy: 0.18 + Math.random() * 0.14,
            life: 1.0
          });
        }
        this.shootingStars = this.shootingStars.filter((s) => {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.life -= dt * 1.3;
          return s.life > 0;
        });
        this.asteroids = this.asteroids.filter((a) => {
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          a.rot += dt * 3.5;
          a.life -= dt;
          if (Math.random() < 0.75) {
            this.asteroidSparks.push({
              x: a.x + (Math.random() - 0.5) * 0.015,
              y: a.y + (Math.random() - 0.5) * 0.015,
              r: 1.2 + Math.random() * 1.8,
              color: Math.random() < 0.5 ? '#FFF8D6' : (Math.random() < 0.5 ? '#FFD166' : '#A5F3FC'),
              phase: Math.random() * Math.PI * 2,
              life: 0.75 + Math.random() * 0.45
            });
          }
          return a.life > 0;
        });
        this.asteroidSparks = this.asteroidSparks.filter((sp) => {
          sp.life -= dt * 1.1;
          return sp.life > 0;
        });
      }

      if (this.gatherTarget) {
        this.gatherTarget.life -= dt;
        if (this.gatherTarget.life <= 0) this.gatherTarget = null;
      }

      this.rockets = this.rockets.filter((rk) => {
        rk.trail.push({ x: rk.x, y: rk.y });
        if (rk.trail.length > 14) rk.trail.shift();
        rk.x += rk.vx * dt;
        rk.y += rk.vy * dt;
        const remaining = Math.hypot(rk.tx - rk.x, rk.ty - rk.y);
        if (remaining < 10 || rk.y <= rk.ty) {
          this.spawnFirecracker(rk.tx, rk.ty, this.getBalloonCycle().isNight);
          return false;
        }
        return true;
      });

      this.burstFlashes = this.burstFlashes.filter((bf) => {
        bf.life -= dt * 3.2;
        return bf.life > 0;
      });

      this.fireworks = this.fireworks.filter((fw) => {
        fw.trail.push({ x: fw.x, y: fw.y, z: fw.z || 0 });
        if (fw.trail.length > 7) fw.trail.shift();
        fw.x += fw.vx * dt;
        fw.y += fw.vy * dt;
        fw.z = (fw.z || 0) + (fw.vz || 0) * dt;
        fw.vy += 46 * dt; // gravity
        fw.vx *= 0.945;
        fw.vy *= 0.97;
        fw.vz = (fw.vz || 0) * 0.945;
        fw.life -= dt * (fw.isNight ? 0.65 : 0.78);
        return fw.life > 0;
      });

      // Falling leaves in Firefly Forest
      if (this.config.scene === 'firefly') {
        this.fallingLeaves.forEach((lf) => {
          lf.y += lf.vy * dt;
          if (lf.y > 0.92) {
            lf.y = 0.08 + Math.random() * 0.14;
            lf.x = 0.06 + Math.random() * 0.88;
          }
        });
      }

      // Birds in Balloon Sky
      if (this.config.scene === 'balloon') {
        this.birds.forEach((b) => {
          b.x = (b.x + b.speed * dt) % 1.1;
        });
      }

      this.kois.forEach((k, idx) => {
        if (k.flash > 0) k.flash = Math.max(0, k.flash - dt * 1.4);

        if (k.dead) {
          k.x += Math.sin(this.t * 0.4 + idx) * 0.00012;
          k.y += Math.cos(this.t * 0.35 + idx) * 0.00008;
          return;
        }

        k.wander = (k.wander || 0) + (Math.random() - 0.5) * dt * 2.2;
        k.wander *= 0.985;
        let dx = Math.cos(k.angle + k.wander);
        let dy = Math.sin(k.angle + k.wander);

        if (k.x < 0.06) dx += (0.06 - k.x) * 8.5;
        if (k.x > 0.94) dx -= (k.x - 0.94) * 8.5;
        if (k.y < 0.12) dy += (0.12 - k.y) * 8.5;
        if (k.y > 0.88) dy -= (k.y - 0.88) * 8.5;

        if (this.config.scene === 'firefly' && this.gatherTarget) {
          const gdx = this.gatherTarget.x - k.x;
          const gdy = this.gatherTarget.y - k.y;
          const gd = Math.hypot(gdx, gdy) + 1e-4;
          if (gd > 0.04) {
            dx += (gdx / gd) * 4.2;
            dy += (gdy / gd) * 4.2;
          }
        }

        const food = this.config.scene === 'koi' ? this.pellets.find((p) => p.targetId === k.id) : null;
        if (food) {
          const fdx = food.x - k.x;
          const fdy = food.y - k.y;
          const fd = Math.hypot(fdx, fdy) + 1e-4;
          dx += (fdx / fd) * 4.5;
          dy += (fdy / fd) * 4.5;
          if (fd < 0.035) {
            food.life = 0;
            this.addRipple(k.x * this.w, k.y * this.h, 0.65);
          }
        }

        const wantAngle = Math.atan2(dy, dx);
        let dh = wantAngle - k.angle;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        const maxRate = food ? 3.2 : 1.75;
        const wantRate = Math.max(-maxRate, Math.min(maxRate, dh * 2.4));
        const angAcc = food ? 7.5 : 3.2;
        k.turnRate = (k.turnRate || 0) + Math.max(-angAcc * dt, Math.min(angAcc * dt, wantRate - (k.turnRate || 0)));
        k.angle += k.turnRate * dt;

        k.cycleT = (k.cycleT || 0) - dt;
        if (k.cycleT <= 0) {
          k.bursting = !k.bursting;
          k.cycleT = k.bursting ? (0.7 + Math.random() * 0.8) : (0.9 + Math.random() * 1.4);
        }
        const thrust = food ? 0.17 : (k.bursting ? 0.105 : 0.042);
        k.speed += (thrust - k.speed) * Math.min(1, dt * 2.5);

        const targetAmp = (k.bursting || food ? 2.4 : 1.2) + Math.min(1.6, Math.abs(k.turnRate) * 0.8);
        k.amp = (k.amp || 2.0) + (targetAmp - (k.amp || 2.0)) * Math.min(1, dt * 4);
        const freq = (k.bursting || food ? 1.85 : 0.95) * Math.sqrt(32 / Math.max(18, k.len));
        k.phase += dt * Math.PI * 2 * freq;
        const targetBend = Math.max(-6.5, Math.min(6.5, -k.turnRate * 3.2));
        k.bend = (k.bend || 0) + (targetBend - (k.bend || 0)) * Math.min(1, dt * 5);

        const aspect = this.w / Math.max(1, this.h);
        const depthSpeed = this.config.scene === 'firefly' ? (0.45 + (k.depth || 0) * 0.28) : 1;
        k.x += Math.cos(k.angle) * k.speed * depthSpeed * dt;
        k.y += Math.sin(k.angle) * k.speed * depthSpeed * aspect * dt;

        k.x = Math.max(-0.16, Math.min(1.16, k.x));
        k.y = Math.max(-0.16, Math.min(1.16, k.y));
      });

      this.pellets = this.pellets.filter((p) => {
        p.life -= 1;
        return p.life > 0;
      });
    }

    draw() {
      this.resize();
      if (!this.w || !this.h) return;
      const ctx = this.ctx;
      const scene = this.config.scene || 'koi';

      if (scene === 'moon') {
        this.drawMoonScene(ctx);
      } else if (scene === 'firefly') {
        this.drawFireflyScene(ctx);
      } else if (scene === 'balloon') {
        this.drawBalloonScene(ctx);
      } else {
        this.drawKoiScene(ctx);
      }

      // Rain & Tap Ripples ONLY in Koi Pond
      if (scene === 'koi') {
        if (this.config.rain && Math.random() < 0.28) {
          this.addRipple(Math.random() * this.w, Math.random() * this.h, 0.65);
        }
        ctx.lineWidth = 1.2;
        this.ripples = this.ripples.filter((rp) => {
          rp.r += 0.65;
          rp.alpha -= 0.018;
          if (rp.alpha <= 0 || rp.r > rp.maxR) return false;
          ctx.strokeStyle = `rgba(255, 255, 255, ${rp.alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          ctx.stroke();
          return true;
        });
      } else {
        this.ripples = [];
      }

      // Rockets & 3D-depth multi-format firecracker bursts (Balloon Sky)
      if (scene === 'balloon') {
        this.rockets.forEach((rk) => {
          if (rk.trail.length > 1) {
            for (let i = 1; i < rk.trail.length; i++) {
              const frac = i / rk.trail.length;
              ctx.save();
              ctx.globalAlpha = frac * 0.75;
              ctx.strokeStyle = rk.color;
              ctx.lineWidth = 0.6 + frac * 1.1;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(rk.trail[i - 1].x, rk.trail[i - 1].y);
              ctx.lineTo(rk.trail[i].x, rk.trail[i].y);
              ctx.stroke();
              ctx.restore();
            }
          }
          ctx.fillStyle = '#FFFDF0';
          ctx.beginPath(); ctx.arc(rk.x, rk.y, 1.8, 0, Math.PI * 2); ctx.fill();
        });

        this.burstFlashes.forEach((bf) => {
          const r = bf.r * (1.45 - bf.life * 0.45);
          const g = ctx.createRadialGradient(bf.x, bf.y, 2, bf.x, bf.y, r);
          g.addColorStop(0, '#FFFFFF');
          g.addColorStop(0.3, bf.color);
          g.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.save();
          ctx.globalAlpha = Math.max(0, bf.life * 0.72);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(bf.x, bf.y, r, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        });

        if (this.fireworks.length) {
          ctx.save();
          if (this.fireworks[0].isNight) ctx.globalCompositeOperation = 'lighter';
          ctx.lineCap = 'round';
          for (let i = 0; i < this.fireworks.length; i++) {
            const fw = this.fireworks[i];
            const depthScale = Math.max(0.6, Math.min(1.45, 1 + (fw.z || 0) / 140));
            const twinkle = fw.life < 0.45 ? (0.45 + 0.55 * Math.abs(Math.sin(this.t * 24 + fw.twinklePhase))) : 1;
            const alpha = Math.max(0, fw.life * twinkle * (0.6 + 0.4 * depthScale));

            // Single fast tapered streak from oldest trail point to head
            const tail = fw.trail[0];
            if (tail) {
              ctx.globalAlpha = alpha * 0.72;
              ctx.strokeStyle = fw.color;
              ctx.lineWidth = fw.r * depthScale * 1.2;
              ctx.beginPath();
              ctx.moveTo(tail.x, tail.y);
              ctx.lineTo(fw.x, fw.y);
              ctx.stroke();
            }

            // Fast soft glow halo (no expensive shadowBlur) + bright core
            ctx.globalAlpha = Math.min(1, alpha * 0.32);
            ctx.fillStyle = fw.color;
            ctx.beginPath();
            ctx.arc(fw.x, fw.y, fw.r * depthScale * 2.3, 0, Math.PI * 2);
            ctx.fill();

            ctx.globalAlpha = Math.min(1, alpha);
            ctx.beginPath();
            ctx.arc(fw.x, fw.y, fw.r * depthScale, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      if (this.selectedFishId) {
        const idx = this.kois.findIndex((k) => k.id === this.selectedFishId);
        if (idx !== -1) this.drawObjectLabel(ctx, this.kois[idx], idx);
      }
    }

    // --- SCENE 1: KOI POND (Preserved) ---
    drawKoiScene(ctx) {
      const w = this.w;
      const h = this.h;
      const night = this.isNight();

      const bg = ctx.createRadialGradient(w * 0.45, h * 0.4, 10, w * 0.5, h * 0.5, w * 0.75);
      bg.addColorStop(0, night ? adjustColor(this.config.waterColor, -34) : adjustColor(this.config.waterColor, -10));
      bg.addColorStop(1, night ? '#08131C' : adjustColor(this.config.waterColor, -48));
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      this.pebbles.forEach((p) => {
        const px = p.x * w;
        const py = p.y * h;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(1.5, 2, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.fill();

        const pGrad = ctx.createRadialGradient(-p.rx * 0.3, -p.ry * 0.3, 1, 0, 0, p.rx);
        pGrad.addColorStop(0, night ? '#3F4B4A' : adjustColor(p.tone, 22));
        pGrad.addColorStop(1, night ? '#1B2426' : adjustColor(p.tone, -18));
        ctx.fillStyle = pGrad;
        ctx.globalAlpha = 0.58;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      ctx.globalAlpha = 1;

      this.kois.forEach((k) => this.drawKoi(ctx, k, night, true));
      this.kois.forEach((k) => this.drawKoi(ctx, k, night, false));

      this.pellets.forEach((p) => {
        ctx.fillStyle = '#E8B35A';
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, 2.3, 0, Math.PI * 2);
        ctx.fill();
      });

      const surfaceGrad = ctx.createLinearGradient(0, 0, w, h);
      surfaceGrad.addColorStop(0, night ? 'rgba(10, 25, 42, 0.22)' : 'rgba(255, 255, 255, 0.08)');
      surfaceGrad.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
      ctx.fillStyle = surfaceGrad;
      ctx.fillRect(0, 0, w, h);

      if (night) {
        ctx.fillStyle = 'rgba(255, 245, 200, 0.18)';
        ctx.beginPath();
        ctx.arc(w * 0.86, h * 0.25, 16, 0, Math.PI * 2);
        ctx.fill();
      }

      this.pads.forEach((pad) => this.drawLilyPad(ctx, pad.x * w, pad.y * h, pad.r, pad.rot, pad.hasLotus, night));
    }

    // --- SCENE 2: MOON GARDEN (3-Layer Cosmic Night Sky) ---
    drawMoonScene(ctx) {
      const w = this.w;
      const h = this.h;

      // 1. Deep navy / midnight-blue sky gradient (color-coded by moonSky)
      const skyBase = this.config.moonSky || '#0B1636';
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, adjustColor(skyBase, -24));
      sky.addColorStop(0.55, skyBase);
      sky.addColorStop(1, adjustColor(skyBase, 24));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // 2. Drifting blue/purple nebula haze
      [
        { x: 0.26 + Math.sin(this.t * 0.08) * 0.04, y: 0.35, r: w * 0.36, col: 'rgba(92, 118, 224, 0.16)' },
        { x: 0.74 + Math.cos(this.t * 0.06) * 0.04, y: 0.48, r: w * 0.34, col: 'rgba(138, 86, 204, 0.14)' }
      ].forEach((neb) => {
        const ng = ctx.createRadialGradient(neb.x * w, neb.y * h, 4, neb.x * w, neb.y * h, neb.r);
        ng.addColorStop(0, neb.col);
        ng.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ng;
        ctx.fillRect(0, 0, w, h);
      });

      // 3. Stars + bright haloed stars + sparkling 4-point glints + distant constellation
      this.stars.forEach((st) => {
        const wave = 0.5 + 0.5 * Math.sin(this.t * st.speed + st.phase);
        const a = 0.25 + 0.7 * wave;
        const sx = st.x * w;
        const sy = st.y * h;
        if (st.halo) {
          const hg = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, st.r * 4.5);
          hg.addColorStop(0, `rgba(220, 235, 255, ${(0.5 * a).toFixed(2)})`);
          hg.addColorStop(1, 'rgba(220, 235, 255, 0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(sx, sy, st.r * 4.5, 0, Math.PI * 2);
          ctx.fill();
          // 4-point sparkle flare
          if (wave > 0.55) {
            const sp = (wave - 0.55) * 2.2 * st.r * 3.5;
            ctx.strokeStyle = `rgba(255, 252, 235, ${(0.8 * a).toFixed(2)})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(sx - sp, sy); ctx.lineTo(sx + sp, sy);
            ctx.moveTo(sx, sy - sp); ctx.lineTo(sx, sy + sp);
            ctx.stroke();
          }
        }
        ctx.fillStyle = `rgba(255, 249, 235, ${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Subtle constellation lines
      ctx.strokeStyle = 'rgba(180, 205, 255, 0.13)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * 0.22);
      ctx.lineTo(w * 0.19, h * 0.16);
      ctx.lineTo(w * 0.27, h * 0.25);
      ctx.lineTo(w * 0.34, h * 0.19);
      ctx.stroke();

      // Occasional shooting stars & minimal drifting asteroid
      this.shootingStars.forEach((s) => {
        const sx = s.x * w;
        const sy = s.y * h;
        const grad = ctx.createLinearGradient(sx, sy, sx - 32, sy - 14);
        grad.addColorStop(0, `rgba(255, 252, 235, ${s.life.toFixed(2)})`);
        grad.addColorStop(1, 'rgba(255, 252, 235, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - 32, sy - 14);
        ctx.stroke();
      });

      // Sparkling stardust left behind by asteroids
      this.asteroidSparks.forEach((sp) => {
        const sx = sp.x * w;
        const sy = sp.y * h;
        const tw = 0.5 + 0.5 * Math.abs(Math.sin(this.t * 18 + sp.phase));
        const a = Math.max(0, sp.life * tw);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = sp.color;
        ctx.lineWidth = 0.9;
        const arm = sp.r * 2.2 * tw;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy); ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm); ctx.lineTo(sx, sy + arm);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.arc(sx, sy, sp.r * 0.45, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });

      // Touch-spawned asteroids with fiery trail + core sparkle
      this.asteroids.forEach((ast) => {
        const ax = ast.x * w;
        const ay = ast.y * h;
        const tx = ax - ast.vx * 65;
        const ty = ay - ast.vy * 65;
        const tGrad = ctx.createLinearGradient(ax, ay, tx, ty);
        tGrad.addColorStop(0, `rgba(255, 225, 150, ${Math.min(1, ast.life).toFixed(2)})`);
        tGrad.addColorStop(0.5, `rgba(255, 160, 80, ${(Math.min(1, ast.life) * 0.6).toFixed(2)})`);
        tGrad.addColorStop(1, 'rgba(255, 120, 60, 0)');
        ctx.strokeStyle = tGrad;
        ctx.lineWidth = ast.r * 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(tx, ty); ctx.stroke();

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ast.rot);
        ctx.fillStyle = '#D6CFC4';
        ctx.beginPath();
        ctx.ellipse(0, 0, ast.r, ast.r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Bright 4-point sparkle glint on the asteroid head
        const glint = 0.6 + 0.4 * Math.sin(this.t * 22);
        const gr = ast.r * 2.6 * glint;
        ctx.strokeStyle = `rgba(255, 250, 225, ${Math.min(1, ast.life * 0.9).toFixed(2)})`;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(ax - gr, ay); ctx.lineTo(ax + gr, ay);
        ctx.moveTo(ax, ay - gr); ctx.lineTo(ax, ay + gr);
        ctx.stroke();
      });

      // Minimal drifting distant asteroid with subtle twinkle
      const astX = ((this.t * 0.012 + 0.3) % 1.1) * w;
      const astY = h * 0.2 + Math.sin(this.t * 0.3) * 4;
      const dGlint = 0.4 + 0.6 * Math.abs(Math.sin(this.t * 4));
      ctx.fillStyle = 'rgba(185, 195, 220, 0.45)';
      ctx.beginPath();
      ctx.ellipse(astX, astY, 2.2, 1.4, this.t * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 248, 220, ${(0.55 * dGlint).toFixed(2)})`;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(astX - 4 * dGlint, astY); ctx.lineTo(astX + 4 * dGlint, astY);
      ctx.moveTo(astX, astY - 4 * dGlint); ctx.lineTo(astX, astY + 4 * dGlint);
      ctx.stroke();

      // 4. Layered moons sorted back-to-front (far -> mid -> foreground)
      const ordered = this.kois.map((k, idx) => ({ k, idx })).sort((a, b) => (a.k.depth || 0) - (b.k.depth || 0));
      ordered.forEach(({ k, idx }) => {
        const pos = this.getObjectScreenPos(k, idx);
        const depth = k.depth || 0;
        const growth = Math.min(1, Math.max(0, (k.totalFed || 0) / 365));
        const baseR = depth === 0 ? 7 : depth === 1 ? 11.5 : 16;
        const r = baseR + growth * (depth === 0 ? 2 : depth === 1 ? 3.5 : 5);
        const depthAlpha = depth === 0 ? 0.65 : depth === 1 ? 0.85 : 1.0;
        const brightness = k.dead ? 0.14 : Math.min(1, (0.34 + growth * 0.66 + (k.flash || 0) * 0.25) * depthAlpha);
        const isSel = k.id === this.selectedFishId;

        ctx.save();
        ctx.translate(pos.x, pos.y);

        const mCol = k.color || this.config.moonColor || '#F4F6FC';
        const rgb = hexToRgb(mCol);

        // 1. Dark unlit black-moon sphere FIRST (stays behind; black part does NOT glow)
        ctx.fillStyle = '#090F22';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // 2. Illuminated moon + glow AHEAD of the black part (centered on the lit side)
        if (!k.dead) {
          const litOffset = (1 - growth) * r * 0.55;
          const haloMult = isSel ? 3.4 : (2.3 + growth * 0.6);
          const haloAlpha = isSel ? 0.85 : (0.56 + growth * 0.25) * depthAlpha;
          const halo = ctx.createRadialGradient(litOffset, 0, r * 0.25, litOffset, 0, r * haloMult);
          halo.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(1, haloAlpha).toFixed(2)})`);
          halo.addColorStop(0.42, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(haloAlpha * 0.42).toFixed(2)})`);
          halo.addColorStop(0.75, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(haloAlpha * 0.12).toFixed(2)})`);
          halo.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(litOffset, 0, r * haloMult, 0, Math.PI * 2);
          ctx.fill();

          // Draw illuminated moon texture clipped to the lit crescent/half/gibbous/full region
          ctx.save();
          ctx.beginPath();
          if (growth < 0.92) {
            const shift = (1 - growth) * r * 1.48;
            // Outer moon circle minus the shifted black shadow circle (evenodd)
            ctx.arc(0, 0, r, 0, Math.PI * 2, false);
            ctx.arc(-shift, -1, r * 0.98, 0, Math.PI * 2, true);
            ctx.clip('evenodd');
          } else {
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.clip();
          }

          ctx.globalAlpha = brightness;
          if (this.moonSprite && this.moonSprite.canvas) {
            ctx.drawImage(this.moonSprite.canvas, -r, -r, r * 2, r * 2);
            ctx.globalCompositeOperation = 'multiply';
            ctx.fillStyle = mCol;
            ctx.fillRect(-r, -r, r * 2, r * 2);
            ctx.globalCompositeOperation = 'source-over';
          } else {
            const surf = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.1, 0, 0, r * 1.1);
            surf.addColorStop(0, adjustColor(mCol, 18));
            surf.addColorStop(0.7, mCol);
            surf.addColorStop(1, adjustColor(mCol, -48));
            ctx.fillStyle = surf;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // Luminous rim on the illuminated edge only
          ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(0.5 * brightness).toFixed(2)})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(0, 0, r + 0.5, -Math.PI * 0.48, Math.PI * 0.48);
          ctx.stroke();
        }
        ctx.restore();
      });

      // 5. Foreground distant mountain ridge
      ctx.fillStyle = '#040814';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.92);
      ctx.quadraticCurveTo(w * 0.24, h * 0.80, w * 0.52, h * 0.90);
      ctx.quadraticCurveTo(w * 0.78, h * 0.96, w, h * 0.85);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
    }

    // --- SCENE 3: FIREFLY FOREST (Illustrated 3-Layer Woodland Ecosystem) ---
    drawFireflyScene(ctx) {
      const w = this.w;
      const h = this.h;

      // 1. Deep black-tinted forest night sky (always dark black shade of chosen color)
      const fBase = toDarkNightShade(this.config.forestBg || '#050807');
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#020404');
      sky.addColorStop(0.55, fBase);
      sky.addColorStop(1, adjustColor(fBase, 6));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Subtle moonlight shafts filtering through canopy
      ctx.save();
      const beam = ctx.createLinearGradient(w * 0.25, 0, w * 0.58, h);
      beam.addColorStop(0, 'rgba(185, 235, 215, 0.08)');
      beam.addColorStop(1, 'rgba(185, 235, 215, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(w * 0.22, 0); ctx.lineTo(w * 0.42, 0);
      ctx.lineTo(w * 0.66, h); ctx.lineTo(w * 0.34, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 2. FAR BACKGROUND: distant woodland silhouettes + atmospheric haze (varied heights & spacing)
      const farTrees = [
        { x: 0.05, h: 0.56, type: 'E' }, { x: 0.17, h: 0.44, type: 'E' },
        { x: 0.30, h: 0.60, type: 'E' }, { x: 0.43, h: 0.48, type: 'E' },
        { x: 0.57, h: 0.62, type: 'E' }, { x: 0.71, h: 0.46, type: 'E' },
        { x: 0.85, h: 0.58, type: 'E' }, { x: 0.95, h: 0.50, type: 'E' }
      ];
      ctx.save();
      ctx.globalAlpha = 0.50;
      farTrees.forEach((ft, i) => {
        this.drawIllustratedTree(ctx, ft.x * w, h * 0.92, h * ft.h, ft.type, 0, i);
      });
      ctx.restore();

      // Drifting atmospheric mist between far & mid trees
      const mistShift = Math.sin(this.t * 0.35) * w * 0.04;
      const mist = ctx.createLinearGradient(0, h * 0.46, 0, h * 0.9);
      mist.addColorStop(0, 'rgba(150, 215, 185, 0)');
      mist.addColorStop(0.5, 'rgba(150, 215, 185, 0.08)');
      mist.addColorStop(1, 'rgba(150, 215, 185, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(mistShift - 20, h * 0.46, w + 40, h * 0.44);

      // Far fireflies (behind mid-ground trees)
      const ordered = this.kois.map((k, idx) => ({ k, idx })).sort((a, b) => (a.k.depth || 0) - (b.k.depth || 0));
      ordered.forEach(({ k, idx }) => {
        if ((k.depth || 0) === 0) this.drawSingleFirefly(ctx, k, idx, w, h);
      });

      // 3. MIDDLE GROUND: blend of image trees & animated illustrated trees
      const midLayout = [
        { x: 0.22, h: 0.72, sprite: 0, flip: false, type: 'C' },
        { x: 0.44, h: 0.64, sprite: -1, flip: false, type: 'D' },
        { x: 0.67, h: 0.75, sprite: 1, flip: true, type: 'A' },
        { x: 0.83, h: 0.66, sprite: -1, flip: false, type: 'D' }
      ];
      midLayout.forEach((mt, i) => {
        const drawn = mt.sprite >= 0 && this.drawSpriteTree(ctx, mt.sprite, mt.x * w, h * 0.93, h * mt.h, mt.flip, 0.82, i + 10);
        if (!drawn) {
          this.drawIllustratedTree(ctx, mt.x * w, h * 0.93, h * mt.h, mt.type, 1, i + 10);
        }
      });

      // Mid-ground & Foreground fireflies (main attraction between trees)
      ordered.forEach(({ k, idx }) => {
        if ((k.depth || 0) > 0) this.drawSingleFirefly(ctx, k, idx, w, h);
      });

      // 4. FOREST FLOOR GROUND & DETAILS, then FOREGROUND FRAMING TREES (blending image + animated trees)
      this.drawForestFloor(ctx, w, h);
      if (!this.drawSpriteTree(ctx, 2, w * 0.06, h * 0.98, h * 0.88, false, 0.96, 21)) {
        this.drawIllustratedTree(ctx, w * 0.02, h * 0.95, h * 0.88, 'B', 2, 21);
      }
      if (!this.drawSpriteTree(ctx, 0, w * 0.93, h * 0.97, h * 0.84, true, 0.95, 22)) {
        this.drawIllustratedTree(ctx, w * 0.98, h * 0.95, h * 0.85, 'C', 2, 22);
      }

      // Falling leaves fluttering gently in the breeze
      this.fallingLeaves.forEach((lf) => {
        const lx = (lf.x + Math.sin(this.t * 2.1 + lf.phase) * lf.sway) * w;
        const ly = lf.y * h;
        const rot = Math.sin(this.t * 2.8 + lf.phase) * 0.9;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.fillStyle = lf.color;
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.ellipse(0, 0, lf.size, lf.size * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      ctx.globalAlpha = 1;

      // Floating pollen particles
      this.pollen.forEach((p) => {
        const px = ((p.x + Math.sin(this.t * 0.3 + p.phase) * 0.03) % 1) * w;
        const py = ((p.y + Math.cos(this.t * 0.25 + p.phase) * 0.03) % 1) * h;
        ctx.fillStyle = 'rgba(210, 250, 200, 0.32)';
        ctx.beginPath(); ctx.arc(px, py, p.r, 0, Math.PI * 2); ctx.fill();
      });
    }

    drawSingleFirefly(ctx, k, idx, w, h) {
      const fx = k.x * w;
      const fy = k.y * h;
      const depth = k.depth || 0;
      const scale = depth === 0 ? 0.65 : depth === 1 ? 0.95 : 1.25;
      const growth = Math.min(1, Math.max(0, (k.totalFed || 0) / 365));
      const glowR = k.dead ? 5 : ((10 + growth * 18 + (k.flash || 0) * 12) * scale);
      const blink = 0.65 + 0.35 * Math.sin(this.t * (2.6 + (idx % 3) * 0.8) + idx * 1.5);
      const isSel = k.id === this.selectedFishId;
      const ffCol = k.color || this.config.fireflyColor || '#FFE46E';

      ctx.save();
      ctx.translate(fx, fy);

      if (!k.dead || isSel) {
        const r = isSel ? glowR * 1.45 : glowR;
        const g = ctx.createRadialGradient(0, 0, 1, 0, 0, r);
        g.addColorStop(0, `rgba(255, 236, 130, ${(0.95 * blink).toFixed(2)})`);
        g.addColorStop(0.42, `rgba(245, 183, 0, ${(0.36 * blink).toFixed(2)})`);
        g.addColorStop(1, 'rgba(245, 183, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      }

      const flap = k.dead ? 0.25 : 0.45 + Math.sin(this.t * 24 + idx) * 0.25;
      ctx.fillStyle = 'rgba(220, 248, 235, 0.48)';
      ctx.beginPath();
      ctx.ellipse(-2.5 * scale, -2.5 * scale, 4.2 * scale, 1.8 * scale, -flap, 0, Math.PI * 2);
      ctx.ellipse(2.5 * scale, -2.5 * scale, 4.2 * scale, 1.8 * scale, flap, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1D2B22';
      ctx.beginPath();
      ctx.ellipse(0, -1.5 * scale, 1.8 * scale, 2.2 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = k.dead ? '#4A544E' : ffCol;
      ctx.beginPath();
      ctx.arc(0, 1.8 * scale, (2.3 + growth * 1.5) * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Pointed botanical edge leaf (5-7px) for natural woodland crown detail
    drawTinyLeaf(ctx, x, y, len, wid, angle, col) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.45, -wid, len, 0);
      ctx.quadraticCurveTo(len * 0.45, wid, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Pure organic jagged leaf-cluster (ZERO oval/circular cushions; built from irregular contour + overlapping leaf groups)
    drawFoliageCluster(ctx, cx, cy, rx, ry, fillCol, seed, swayX = 0, withTinyLeaves = false) {
      const x = cx + swayX;
      const y = cy;
      ctx.save();

      // 0. Inner gap-filling soft leaf-masses (tucked behind the jagged outer contour for 2-pattern depth)
      ctx.fillStyle = adjustColor(fillCol, -10);
      [
        { ox: -rx * 0.28, oy: ry * 0.08, sx: 0.54, sy: 0.48 },
        { ox: rx * 0.30, oy: ry * 0.06, sx: 0.52, sy: 0.46 },
        { ox: 0, oy: -ry * 0.12, sx: 0.58, sy: 0.50 }
      ].forEach((m) => {
        ctx.beginPath();
        ctx.ellipse(x + m.ox, y + m.oy, rx * m.sx, ry * m.sy, 0, 0, Math.PI * 2);
        ctx.fill();
      });

      // 1. Irregular, asymmetric foliage boundary (top-lit -> dark underside shadow)
      const grad = ctx.createLinearGradient(x, y - ry, x, y + ry);
      grad.addColorStop(0, adjustColor(fillCol, 15));
      grad.addColorStop(0.5, fillCol);
      grad.addColorStop(1, adjustColor(fillCol, -18));
      ctx.fillStyle = grad;

      const pts = 16;
      ctx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const a = (i / pts) * Math.PI * 2;
        const nextA = ((i + 1) / pts) * Math.PI * 2;
        const midA = (a + nextA) * 0.5;
        const asym = 0.82 + 0.28 * Math.sin(a * 2 + seed * 1.9);
        const notch = (i % 2 === 0 ? 1.06 : 0.72) + 0.14 * Math.cos(seed * 3.3 + i * 2.4);
        const tip = 1.14 + 0.18 * Math.sin(seed * 2.5 + i * 1.7);

        const px = x + Math.cos(a) * rx * asym * notch;
        const py = y + Math.sin(a) * ry * asym * notch;
        const mx = x + Math.cos(midA) * rx * asym * tip;
        const my = y + Math.sin(midA) * ry * asym * tip;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.quadraticCurveTo(mx, my, px, py);
      }
      ctx.closePath();
      ctx.fill();

      // 2. Subtle warm golden light from any nearby firefly
      if (this.kois && this.kois.length) {
        for (let k = 0; k < this.kois.length; k++) {
          const ff = this.kois[k];
          if (ff.dead) continue;
          const fx = ff.x * this.w;
          const fy = ff.y * this.h;
          const d = Math.hypot(fx - x, fy - y);
          if (d < 62) {
            const strength = (1 - d / 62) * 0.18;
            const fg = ctx.createRadialGradient(fx, fy, 1, x, y, Math.max(rx, ry) * 1.1);
            fg.addColorStop(0, `rgba(255, 225, 125, ${strength.toFixed(2)})`);
            fg.addColorStop(1, 'rgba(255, 225, 125, 0)');
            ctx.fillStyle = fg;
            ctx.fill();
            break;
          }
        }
      }

      // 3. Stylised individual pointed leaves around the outer edges & gaps
      const leafCount = withTinyLeaves ? 10 : 5;
      for (let i = 0; i < leafCount; i++) {
        const ang = (i / leafCount) * Math.PI * 2 + seed * 1.3;
        const dist = 0.72 + (i % 3) * 0.14;
        const lx = x + Math.cos(ang) * rx * dist;
        const ly = y + Math.sin(ang) * ry * dist;
        const shade = i % 3 === 0 ? adjustColor(fillCol, 20) : i % 3 === 1 ? adjustColor(fillCol, 8) : adjustColor(fillCol, -10);
        this.drawTinyLeaf(ctx, lx, ly, 5.5 + (i % 3) * 1.4, 2.1, ang + (i % 2 === 0 ? 0.25 : -0.25), shade);
      }
      ctx.restore();
    }

    drawTaperedBranch(ctx, x1, y1, cx, cy, x2, y2, w1, w2, col) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x1 + nx * w1, y1 + ny * w1);
      ctx.quadraticCurveTo(cx + nx * (w1 + w2) * 0.5, cy + ny * (w1 + w2) * 0.5, x2 + nx * w2, y2 + ny * w2);
      ctx.lineTo(x2 - nx * w2, y2 - ny * w2);
      ctx.quadraticCurveTo(cx - nx * (w1 + w2) * 0.5, cy - ny * (w1 + w2) * 0.5, x1 - nx * w1, y1 - ny * w1);
      ctx.closePath();
      ctx.fill();
    }

    drawIllustratedTree(ctx, baseX, baseY, height, type, depth, seed) {
      const baseHalfW = depth === 2 ? (type === 'B' ? 16 : 13) : depth === 1 ? (type === 'D' ? 6 : 8.5) : 4.2;
      const curve = (seed % 2 === 0 ? 1 : -1) * (type === 'C' ? height * 0.08 : type === 'A' ? height * 0.035 : height * 0.045);
      const topX = baseX + curve;
      const topY = baseY - height * 0.68;
      const leafSway = Math.sin(this.t * 1.0 + seed * 0.9) * (depth === 2 ? 2.2 : 1.2);

      const palette = depth === 0
        ? { trunk: '#06160E', back: '#061A10', mid: '#092417', front: '#0D301F' }
        : depth === 1
          ? { trunk: '#151E18', back: '#071E12', mid: '#0D311E', front: '#16462C' }
          : { trunk: '#1A241D', back: '#061B10', mid: '#0F3822', front: '#1C5335' };

      // Varied asymmetric branches starting cleanly in the upper canopy (sy >= 0.56)
      const baseAngles = [
        { sy: 0.56, side: -1, len: 0.15, dy: -0.07, w: 0.36, blob: 0.78 }, // short lower-crown left
        { sy: 0.62, side: 1,  len: 0.27, dy: -0.13, w: 0.44, blob: 1.06 }, // long sweeping right
        { sy: 0.68, side: -1, len: 0.25, dy: -0.14, w: 0.42, blob: 1.02 }, // long left
        { sy: 0.74, side: 1,  len: 0.15, dy: -0.05, w: 0.32, blob: 0.78 }, // short drooping right
        { sy: 0.80, side: -1, len: 0.19, dy: -0.13, w: 0.34, blob: 0.90 }, // medium upper left
        { sy: 0.86, side: 1,  len: 0.20, dy: -0.14, w: 0.30, blob: 0.92 }, // medium-long upper right
        { sy: 0.93, side: -1, len: 0.11, dy: -0.12, w: 0.26, blob: 0.78 }  // short crown fork
      ];
      const count = type === 'D' ? 5 : type === 'E' ? 5 : 7;
      const primarySpecs = baseAngles.slice(0, count).map((b, i) => {
        const flip = (seed % 2 === 1) ? -1 : 1;
        const vLen = b.len * (0.78 + 0.42 * Math.abs(Math.sin(seed * 2.1 + i * 1.7)));
        const vSy = Math.max(0.54, Math.min(0.96, b.sy + Math.cos(seed * 1.3 + i) * 0.03));
        const typeMult = type === 'B' ? 1.18 : type === 'A' ? 0.82 : type === 'C' ? (b.side * flip > 0 ? 1.25 : 0.72) : 1.0;
        return {
          sy: vSy,
          dx: b.side * flip * vLen * typeMult,
          dy: b.dy * (0.8 + 0.35 * Math.abs(Math.cos(seed + i * 2.3))),
          w: b.w,
          blob: b.blob * (0.82 + 0.36 * Math.abs(Math.sin(seed * 1.9 + i * 1.3)))
        };
      });

      const trunkAt = (t) => baseX + curve * t * t;
      const halfWAt = (t) => baseHalfW * (1 - t * 0.8);

      // Compute primary & multiple secondary branch endpoints anchored directly on trunkAt(p.sy)
      const branchNodes = [];
      primarySpecs.forEach((p, pi) => {
        const sx = trunkAt(p.sy);
        const sy = baseY - height * 0.68 * p.sy;
        const ex = sx + p.dx * height + leafSway * 0.25;
        const ey = sy + p.dy * height;
        const bw = Math.max(1.4, halfWAt(p.sy) * p.w * 1.15);

        const sec1x = ex + (p.dx < 0 ? -height * 0.075 : height * 0.075);
        const sec1y = ey - height * (0.04 + (pi % 2) * 0.035);
        const sec2x = sx + (ex - sx) * 0.56 + (p.dx < 0 ? -height * 0.045 : height * 0.045);
        const sec2y = sy + (ey - sy) * 0.56 - height * 0.075;
        const sec3x = sx + (ex - sx) * 0.72 + (p.dx < 0 ? height * 0.03 : -height * 0.03);
        const sec3y = sy + (ey - sy) * 0.72 + height * 0.035;

        branchNodes.push({ sx, sy, ex, ey, bw, blob: p.blob, sec1x, sec1y, sec2x, sec2y, sec3x, sec3y, pi });
      });

      const crownScale = type === 'B' ? 1.06 : type === 'D' ? 0.72 : type === 'A' ? 0.80 : 0.92;
      const rxBase = height * 0.078 * crownScale;
      const ryBase = height * 0.052 * crownScale;

      // 1. BACK FOLIAGE LAYER (behind branches for 3D depth)
      if (depth >= 1) {
        branchNodes.forEach((bn) => {
          this.drawFoliageCluster(ctx, bn.ex, bn.ey, rxBase * 1.1 * bn.blob, ryBase * 1.1 * bn.blob, palette.back, seed + bn.pi + 1, leafSway * 0.6, false);
          this.drawFoliageCluster(ctx, bn.sec2x, bn.sec2y, rxBase * 0.88 * bn.blob, ryBase * 0.88 * bn.blob, palette.back, seed + bn.pi + 5, leafSway * 0.6, false);
        });
        this.drawFoliageCluster(ctx, topX, topY - height * 0.08, rxBase * 1.12, ryBase * 1.06, palette.back, seed + 12, leafSway * 0.5, false);
      }

      // 2. CURVED TAPERED TRUNK FOLLOWING trunkAt(t) EXACTLY (no floating lines)
      const rootW = depth === 2 ? baseHalfW * 2.15 : baseHalfW * 1.35;
      const steps = 8;
      ctx.fillStyle = palette.trunk;
      ctx.beginPath();
      ctx.moveTo(baseX - rootW, baseY);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        ctx.lineTo(trunkAt(t) - halfWAt(t), baseY - height * 0.68 * t);
      }
      for (let i = steps; i >= 1; i--) {
        const t = i / steps;
        ctx.lineTo(trunkAt(t) + halfWAt(t), baseY - height * 0.68 * t);
      }
      ctx.lineTo(baseX + rootW, baseY);
      ctx.closePath();
      ctx.fill();

      // Gnarled foreground roots
      if (depth === 2) {
        [-1, 1].forEach((dir) => {
          this.drawTaperedBranch(
            ctx,
            baseX + dir * baseHalfW * 0.5, baseY - 3,
            baseX + dir * baseHalfW * 1.5, baseY + 1,
            baseX + dir * baseHalfW * 2.4, baseY + 5,
            baseHalfW * 0.35, 1.0, palette.trunk
          );
        });
      }

      // Moonlit rim highlight & bark lines locked strictly inside trunkAt(t)
      if (depth >= 1) {
        ctx.strokeStyle = 'rgba(170, 225, 200, 0.13)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const t = (i / 6) * 0.92;
          const hx = trunkAt(t) + halfWAt(t) * 0.72;
          const hy = baseY - height * 0.68 * t;
          if (i === 0) ctx.moveTo(hx, hy - 3); else ctx.lineTo(hx, hy);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.lineWidth = 0.85;
        for (let b = 0; b < 3; b++) {
          const frac = (b - 1) * 0.34;
          const tStart = 0.08 + b * 0.06;
          const tEnd = 0.32 + b * 0.09;
          ctx.beginPath();
          for (let s = 0; s <= 4; s++) {
            const t = tStart + (tEnd - tStart) * (s / 4);
            const bx = trunkAt(t) + halfWAt(t) * frac;
            const by = baseY - height * 0.68 * t;
            if (s === 0) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
          }
          ctx.stroke();
        }
      }

      // 3. PRIMARY, SECONDARY & TERTIARY BRANCHES (supporting the varied leaf blobs)
      branchNodes.forEach((bn) => {
        this.drawTaperedBranch(ctx, bn.sx, bn.sy, (bn.sx + bn.ex) * 0.5, bn.sy - 3, bn.ex, bn.ey, bn.bw, 1.0, palette.trunk);
        if (depth >= 1) {
          this.drawTaperedBranch(ctx, bn.ex, bn.ey, (bn.ex + bn.sec1x) * 0.5, bn.ey - 2, bn.sec1x, bn.sec1y, 1.1, 0.45, palette.trunk);
          const s2x = bn.sx + (bn.ex - bn.sx) * 0.55;
          const s2y = bn.sy + (bn.ey - bn.sy) * 0.55;
          this.drawTaperedBranch(ctx, s2x, s2y, (s2x + bn.sec2x) * 0.5, s2y - 4, bn.sec2x, bn.sec2y, bn.bw * 0.5, 0.45, palette.trunk);
          if (bn.pi % 2 === 0) {
            const s3x = bn.sx + (bn.ex - bn.sx) * 0.72;
            const s3y = bn.sy + (bn.ey - bn.sy) * 0.72;
            this.drawTaperedBranch(ctx, s3x, s3y, (s3x + bn.sec3x) * 0.5, s3y + 2, bn.sec3x, bn.sec3y, bn.bw * 0.35, 0.35, palette.trunk);
          }
        }
      });

      // 4. MIDDLE & FRONT VARIED LEAF BLOBS (different sizes per branch)
      branchNodes.forEach((bn) => {
        this.drawFoliageCluster(ctx, bn.ex, bn.ey, rxBase * bn.blob, ryBase * bn.blob, palette.mid, seed + bn.pi + 2, leafSway, depth === 2);
        this.drawFoliageCluster(ctx, bn.sec1x, bn.sec1y, rxBase * 0.8 * bn.blob, ryBase * 0.78 * bn.blob, palette.mid, seed + bn.pi + 4, leafSway * 1.05, depth === 2);
        if (depth >= 1) {
          this.drawFoliageCluster(ctx, bn.sec2x, bn.sec2y, rxBase * 0.72 * bn.blob, ryBase * 0.70 * bn.blob, palette.front, seed + bn.pi + 8, leafSway * 1.15, true);
          if (bn.pi % 2 === 0) {
            this.drawFoliageCluster(ctx, bn.sec3x, bn.sec3y, rxBase * 0.58 * bn.blob, ryBase * 0.56 * bn.blob, palette.front, seed + bn.pi + 10, leafSway * 1.1, false);
          }
        }
      });
      this.drawFoliageCluster(ctx, topX, topY - height * 0.08, rxBase * 1.12, ryBase * 1.05, palette.mid, seed + 13, leafSway, depth === 2);
      if (depth >= 1) {
        this.drawFoliageCluster(ctx, topX + 4, topY - height * 0.11, rxBase * 0.76, ryBase * 0.72, palette.front, seed + 17, leafSway * 1.2, true);
      }
    }

    drawForestFloor(ctx, w, h) {
      // Back-depth ground bushes (darker, along the distant ridge)
      [
        { x: 0.14, y: 0.88, rx: 24, ry: 14, s: 31 },
        { x: 0.38, y: 0.87, rx: 28, ry: 15, s: 32 },
        { x: 0.62, y: 0.88, rx: 26, ry: 14, s: 33 },
        { x: 0.86, y: 0.87, rx: 25, ry: 14, s: 34 }
      ].forEach((b, i) => {
        const sw = Math.sin(this.t * 0.9 + i) * 1.0;
        this.drawFoliageCluster(ctx, b.x * w, b.y * h, b.rx, b.ry, '#061A10', b.s, sw, false);
      });

      // Layered dark woodland ground
      ctx.fillStyle = '#04120B';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.89);
      ctx.quadraticCurveTo(w * 0.24, h * 0.83, w * 0.52, h * 0.90);
      ctx.quadraticCurveTo(w * 0.78, h * 0.84, w, h * 0.89);
      ctx.lineTo(w, h); ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Mid-depth ground bushes (medium forest green, overlapping the ridge)
      [
        { x: 0.10, y: 0.90, rx: 22, ry: 13, s: 41 },
        { x: 0.31, y: 0.90, rx: 26, ry: 15, s: 42 },
        { x: 0.52, y: 0.91, rx: 20, ry: 12, s: 43 },
        { x: 0.72, y: 0.89, rx: 25, ry: 14, s: 44 },
        { x: 0.91, y: 0.90, rx: 22, ry: 13, s: 45 }
      ].forEach((b, i) => {
        const sw = Math.sin(this.t * 1.1 + i * 1.2) * 1.3;
        this.drawFoliageCluster(ctx, b.x * w, b.y * h, b.rx, b.ry, '#0B2B1A', b.s, sw, true);
      });

      // Front-depth ground bushes (brighter forest green with outer leaves & firefly light)
      [
        { x: 0.04, y: 0.94, rx: 24, ry: 15, s: 51 },
        { x: 0.45, y: 0.94, rx: 19, ry: 12, s: 52 },
        { x: 0.96, y: 0.94, rx: 24, ry: 15, s: 53 }
      ].forEach((b, i) => {
        const sw = Math.sin(this.t * 1.3 + i * 1.5) * 1.6;
        this.drawFoliageCluster(ctx, b.x * w, b.y * h, b.rx, b.ry, '#123D26', b.s, sw, true);
      });

      // Mossy rocks
      [[0.16, 0.92, 11, 6], [0.64, 0.93, 9, 5], [0.85, 0.91, 12, 6.5]].forEach(([rx, ry, rw, rh]) => {
        const x = rx * w, y = ry * h;
        ctx.fillStyle = '#1E2924';
        ctx.beginPath(); ctx.ellipse(x, y, rw, rh, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#245238';
        ctx.beginPath(); ctx.ellipse(x - 1, y - rh * 0.5, rw * 0.65, rh * 0.35, 0, Math.PI, 0); ctx.fill();
      });

      // Curved woodland ferns
      [[0.12, 0.93, -1], [0.34, 0.92, 1], [0.76, 0.92, -1], [0.88, 0.94, 1]].forEach(([fx, fy, dir], i) => {
        const x = fx * w, y = fy * h;
        const sway = Math.sin(this.t * 1.6 + i) * 1.5;
        ctx.strokeStyle = '#1B5E3A';
        ctx.lineWidth = 1.4;
        for (let f = 0; f < 3; f++) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + dir * (6 + f * 4) + sway, y - 10 - f * 2, x + dir * (12 + f * 5) + sway, y - 4 - f * 2);
          ctx.stroke();
        }
      });

      // Grass tufts
      ctx.strokeStyle = '#184E31';
      ctx.lineWidth = 1.1;
      [0.24, 0.42, 0.54, 0.69].forEach((gx, i) => {
        const x = gx * w, y = h * 0.94;
        const sw = Math.sin(this.t * 1.8 + i) * 1.4;
        [-3, 0, 3].forEach((ox) => {
          ctx.beginPath(); ctx.moveTo(x + ox, y); ctx.lineTo(x + ox * 1.8 + sw, y - 8 - (i % 2) * 3); ctx.stroke();
        });
      });

      // Glowing woodland mushrooms
      [[0.22, 0.90], [0.25, 0.92], [0.73, 0.89]].forEach(([mx, my], i) => {
        const px = mx * w, py = my * h;
        const pulse = 0.75 + 0.25 * Math.sin(this.t * 2 + i);
        const mg = ctx.createRadialGradient(px, py - 3, 1, px, py - 3, 13);
        mg.addColorStop(0, `rgba(135, 245, 195, ${(0.42 * pulse).toFixed(2)})`);
        mg.addColorStop(1, 'rgba(135, 245, 195, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath(); ctx.arc(px, py - 3, 13, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#B4F8D8';
        ctx.fillRect(px - 1, py - 3, 2, 5);
        ctx.beginPath(); ctx.arc(px, py - 3, 4 - (i % 2), Math.PI, 0); ctx.fill();
      });

      // Wildflowers
      [
        [0.14, 0.89, '#F472B6'], [0.37, 0.91, '#C084FC'],
        [0.58, 0.90, '#FDE047'], [0.80, 0.89, '#F472B6']
      ].forEach(([fx, fy, col]) => {
        const x = fx * w, y = fy * h;
        ctx.fillStyle = col;
        for (let p = 0; p < 4; p++) {
          const a = (p * Math.PI) / 2;
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * 2.1, y + Math.sin(a) * 2.1, 1.4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#FFFBEB';
        ctx.beginPath(); ctx.arc(x, y, 1.0, 0, Math.PI * 2); ctx.fill();
      });
    }

    // --- SCENE 4: BALLOON SKY (24-Min = 24-Hr Cycle + Firecrackers + Night Burners) ---
    drawBalloonScene(ctx) {
      const w = this.w;
      const h = this.h;
      const { hour, isNight, isDuskDawn } = this.getBalloonCycle();

      // 1. Sky gradient based on 24-min = 24-hr cycle (color-coded by balloonSky)
      const bSky = this.config.balloonSky || '#4FA9DC';
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      if (isNight) {
        sky.addColorStop(0, '#070E24');
        sky.addColorStop(0.6, '#132044');
        sky.addColorStop(1, '#1E2D58');
      } else if (isDuskDawn) {
        sky.addColorStop(0, '#3C5A99');
        sky.addColorStop(0.55, '#D9827A');
        sky.addColorStop(1, '#FFE0A3');
      } else {
        sky.addColorStop(0, bSky);
        sky.addColorStop(0.55, adjustColor(bSky, 55));
        sky.addColorStop(0.84, adjustColor(bSky, 95));
        sky.addColorStop(1, '#FFF1D2');
      }
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Stars at night
      if (isNight) {
        this.stars.slice(0, 65).forEach((st) => {
          const a = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(this.t * st.speed + st.phase));
          ctx.fillStyle = `rgba(255, 250, 235, ${a.toFixed(2)})`;
          ctx.beginPath(); ctx.arc(st.x * w, st.y * h * 0.78, st.r * 0.85, 0, Math.PI * 2); ctx.fill();
        });
      }

      // Sun (6:00-18:00) or Moon (19:00-5:30) moving smoothly across sky arc
      const arcProgress = isNight
        ? ((hour >= 19 ? hour - 19 : hour + 5) / 10.5)
        : (Math.max(0, Math.min(1, (hour - 5.5) / 13.5)));
      const bodyX = w * (0.12 + arcProgress * 0.76);
      const bodyY = h * (0.42 - Math.sin(arcProgress * Math.PI) * 0.28);

      if (isNight) {
        const mg = ctx.createRadialGradient(bodyX, bodyY, 3, bodyX, bodyY, 38);
        mg.addColorStop(0, 'rgba(245, 248, 255, 0.9)');
        mg.addColorStop(0.4, 'rgba(200, 220, 255, 0.28)');
        mg.addColorStop(1, 'rgba(200, 220, 255, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath(); ctx.arc(bodyX, bodyY, 38, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#F4F7FF';
        ctx.beginPath(); ctx.arc(bodyX, bodyY, 11, 0, Math.PI * 2); ctx.fill();
      } else {
        const sunGlow = ctx.createRadialGradient(bodyX, bodyY, 4, bodyX, bodyY, 54);
        sunGlow.addColorStop(0, 'rgba(255, 245, 195, 0.95)');
        sunGlow.addColorStop(0.35, 'rgba(255, 226, 138, 0.45)');
        sunGlow.addColorStop(1, 'rgba(255, 226, 138, 0)');
        ctx.fillStyle = sunGlow;
        ctx.beginPath(); ctx.arc(bodyX, bodyY, 54, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = 'rgba(255, 248, 210, 0.10)';
        ctx.beginPath();
        ctx.moveTo(bodyX, bodyY); ctx.lineTo(w * 0.35, h); ctx.lineTo(w * 0.58, h);
        ctx.closePath();
        ctx.fill();
      }

      // 2. FAR BACKGROUND: distant flying birds (day) & thin upper clouds
      if (!isNight) {
        ctx.strokeStyle = 'rgba(40, 75, 105, 0.45)';
        ctx.lineWidth = 1.1;
        this.birds.forEach((b) => {
          const bx = b.x * w;
          const by = b.y * h + Math.sin(this.t * 3 + b.phase) * 2;
          const wing = Math.sin(this.t * 7 + b.phase) * 2.2;
          ctx.beginPath();
          ctx.moveTo(bx - b.size, by + wing);
          ctx.quadraticCurveTo(bx - b.size * 0.4, by - 2, bx, by);
          ctx.quadraticCurveTo(bx + b.size * 0.4, by - 2, bx + b.size, by + wing);
          ctx.stroke();
        });
      }

      // Far cloud layer
      this.drawCloudLayer(ctx, w, h, [[0.18, 0.24, 24], [0.64, 0.20, 28]], isNight ? 0.16 : 0.5, 3);

      // 3. Balloons sorted by depth (far -> mid -> foreground)
      const ordered = this.kois.map((k, idx) => ({ k, idx })).sort((a, b) => (a.k.depth || 0) - (b.k.depth || 0));
      ordered.forEach(({ k, idx }) => {
        if (k.depth === 2) return;
        this.drawSingleBalloon(ctx, k, idx, isNight);
      });

      // Middle cloud layer
      this.drawCloudLayer(ctx, w, h, [[0.38, 0.48, 32], [0.82, 0.56, 26]], isNight ? 0.22 : 0.72, 6);

      // Foreground balloons
      ordered.forEach(({ k, idx }) => {
        if (k.depth !== 2) return;
        this.drawSingleBalloon(ctx, k, idx, isNight);
      });

      // 4. Rolling hills at bottom
      ctx.fillStyle = isNight ? '#193326' : '#7FB876';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.91);
      ctx.quadraticCurveTo(w * 0.28, h * 0.82, w * 0.58, h * 0.90);
      ctx.quadraticCurveTo(w * 0.84, h * 0.95, w, h * 0.87);
      ctx.lineTo(w, h); ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
    }

    drawCloudLayer(ctx, w, h, clouds, alpha, speed) {
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      clouds.forEach(([cx, cy, r], i) => {
        const dx = ((cx * w + this.t * (speed + i * 1.5)) % (w + 90)) - 45;
        const y = cy * h;
        ctx.beginPath();
        ctx.ellipse(dx, y, r, r * 0.36, 0, 0, Math.PI * 2);
        ctx.ellipse(dx + r * 0.42, y - 4, r * 0.62, r * 0.32, 0, 0, Math.PI * 2);
        ctx.ellipse(dx - r * 0.38, y - 2, r * 0.5, r * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    drawSingleBalloon(ctx, k, idx, isNight = false) {
      const pos = this.getObjectScreenPos(k, idx);
      const depth = k.depth || 0;
      const growth = Math.min(1, Math.max(0, (k.totalFed || 0) / 365));
      const depthScale = depth === 0 ? 0.55 : depth === 1 ? 0.82 : 1.08;
      const scale = depthScale * (0.85 + growth * 0.32);
      const customCol = k.color || (idx === 0 ? this.config.balloonTint : '');
      const pal = k.dead
        ? ['#9BA3AE', '#CBD5E1', '#64748B']
        : (customCol
            ? [customCol, adjustColor(customCol, 65), adjustColor(customCol, -24)]
            : BALLOON_COLORS[idx % BALLOON_COLORS.length]);
      const isSel = k.id === this.selectedFishId;
      const tilt = Math.sin(this.t * 0.9 + idx * 1.4) * 0.05;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(tilt);
      ctx.scale(scale, scale);
      if (depth === 0) ctx.globalAlpha = 0.78;

      // Nighttime gas burner glow illuminating the balloon
      if (isNight && !k.dead) {
        const flicker = 0.78 + Math.sin(this.t * 14 + idx * 2) * 0.22;
        const burnerGlow = ctx.createRadialGradient(0, 4, 2, 0, -4, 24);
        burnerGlow.addColorStop(0, `rgba(255, 190, 75, ${(0.85 * flicker).toFixed(2)})`);
        burnerGlow.addColorStop(0.5, `rgba(255, 130, 40, ${(0.35 * flicker).toFixed(2)})`);
        burnerGlow.addColorStop(1, 'rgba(255, 130, 40, 0)');
        ctx.fillStyle = burnerGlow;
        ctx.beginPath(); ctx.arc(0, -4, 24, 0, Math.PI * 2); ctx.fill();
      }

      if (isSel) {
        const pulse = 0.75 + Math.sin(this.t * 4) * 0.25;
        const aura = ctx.createRadialGradient(0, -6, 6, 0, -6, 30);
        aura.addColorStop(0, `rgba(255, 240, 190, ${(0.8 * pulse).toFixed(2)})`);
        aura.addColorStop(1, 'rgba(255, 240, 190, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath(); ctx.arc(0, -6, 30, 0, Math.PI * 2); ctx.fill();
      }

      // Main envelope
      ctx.fillStyle = pal[0];
      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.bezierCurveTo(-16, -21, -17, -2, -7, 6);
      ctx.lineTo(7, 6);
      ctx.bezierCurveTo(17, -2, 16, -21, 0, -21);
      ctx.fill();

      // Center fabric panel
      ctx.fillStyle = pal[1];
      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.bezierCurveTo(-7.5, -21, -7.5, -2, -3, 6);
      ctx.lineTo(3, 6);
      ctx.bezierCurveTo(7.5, -2, 7.5, -21, 0, -21);
      ctx.fill();

      // Subtle right-side shading for 3D roundness
      ctx.fillStyle = 'rgba(0, 0, 0, 0.10)';
      ctx.beginPath();
      ctx.moveTo(4, -19);
      ctx.bezierCurveTo(14, -17, 15, -2, 7, 6);
      ctx.lineTo(3, 6);
      ctx.bezierCurveTo(8, -2, 8, -16, 4, -19);
      ctx.fill();

      // Gas burner flame at night
      if (isNight && !k.dead) {
        const f = 0.8 + Math.sin(this.t * 16 + idx) * 0.25;
        ctx.fillStyle = '#FF9F1C';
        ctx.beginPath();
        ctx.ellipse(0, 8.5, 2.2 * f, 3.2 * f, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFF3B0';
        ctx.beginPath();
        ctx.arc(0, 8.8, 1.2 * f, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ropes & basket
      ctx.strokeStyle = '#6E5035';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-5, 6); ctx.lineTo(-3.5, 12);
      ctx.moveTo(5, 6); ctx.lineTo(3.5, 12);
      ctx.stroke();

      ctx.fillStyle = '#9C6B3F';
      ctx.fillRect(-4.5, 12, 9, 5.5);
      ctx.restore();
    }

    drawObjectLabel(ctx, k, idx) {
      const pos = this.getObjectScreenPos(k, idx);
      const label = `${k.emoji || '🌿'} ${k.name || ''}`.trim();
      if (!label) return;
      ctx.save();
      ctx.font = '700 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const textW = ctx.measureText(label).width;
      const padX = 9;
      const boxW = textW + padX * 2;
      const boxH = 22;
      const x = Math.max(8, Math.min(this.w - boxW - 8, pos.x - boxW / 2));
      const y = Math.max(8, pos.y - 34);

      ctx.fillStyle = 'rgba(18, 24, 28, 0.76)';
      ctx.strokeStyle = 'rgba(255, 232, 165, 0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, boxW, boxH, 11); else ctx.rect(x, y, boxW, boxH);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFDF7';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + padX, y + boxH / 2 + 0.5);
      ctx.restore();
    }

    drawKoi(ctx, k, night, shadowPass) {
      const px = k.x * this.w;
      const py = k.y * this.h;
      const segs = 10;
      const segLen = k.len / segs;
      const isSelected = k.id === this.selectedFishId;

      ctx.save();
      ctx.translate(px + (shadowPass ? 4 : 0), py + (shadowPass ? 6 : 0));
      ctx.rotate(k.angle);
      if (k.dead && !shadowPass) ctx.globalAlpha = 0.62;

      const pts = [];
      for (let i = 0; i < segs; i++) {
        const s = i / (segs - 1);
        const wave = k.dead
          ? 0
          : (k.amp || 2.0) * (0.05 + 0.95 * s * s) * Math.sin(s * 5.7 - k.phase) + (k.bend || 0) * (s - 0.3) * (s - 0.3);
        const radius = (i === 0 ? Math.max(2.6, k.len * 0.12) : Math.sin((1 - s * 0.85) * Math.PI * 0.72) * (k.len * 0.165));
        pts.push({ x: -i * segLen, y: wave, r: Math.max(1.0, radius) });
      }

      if (!shadowPass && isSelected) {
        const pulse = 0.72 + Math.sin(this.t * 4) * 0.28;
        const cx = -k.len * 0.42;
        const glowR = k.len * 0.72;
        const aura = ctx.createRadialGradient(cx, 0, k.len * 0.12, cx, 0, glowR);
        aura.addColorStop(0, `rgba(255, 240, 190, ${(0.48 * pulse).toFixed(2)})`);
        aura.addColorStop(0.55, `rgba(255, 215, 130, ${(0.22 * pulse).toFixed(2)})`);
        aura.addColorStop(1, 'rgba(255, 215, 130, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, 0, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      const tail = pts[pts.length - 1];
      ctx.fillStyle = shadowPass ? 'rgba(0,0,0,0.26)' : (k.dead ? 'rgba(210,215,215,0.7)' : 'rgba(255, 255, 255, 0.78)');
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(tail.x - k.len * 0.24, tail.y - k.len * 0.16);
      ctx.lineTo(tail.x - k.len * 0.15, tail.y);
      ctx.lineTo(tail.x - k.len * 0.24, tail.y + k.len * 0.16);
      ctx.closePath();
      ctx.fill();

      const p2 = pts[2];
      ctx.fillStyle = shadowPass ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.65)';
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.ellipse(p2.x, p2.y + side * (p2.r + 1.5), k.len * 0.12, k.len * 0.06, side * 0.6, 0, Math.PI * 2);
        ctx.fill();
      });

      for (let i = segs - 1; i >= 0; i--) {
        const pt = pts[i];
        if (shadowPass) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
        } else if (k.dead) {
          ctx.fillStyle = '#B7C0C2';
        } else {
          let baseCol = k.color || this.config.koiColor;
          if (k.pattern === 'kohaku' && (i === 1 || i === 4 || i === 5 || i === 8)) baseCol = '#FFFFFF';
          if (k.pattern === 'sanke' && (i === 2 || i === 6)) baseCol = '#FFFFFF';
          if (k.pattern === 'sanke' && i === 4) baseCol = '#252629';
          if (k.pattern === 'ogon') baseCol = adjustColor(this.config.koiColor, 26);

          const g = ctx.createRadialGradient(pt.x - pt.r * 0.2, pt.y - pt.r * 0.35, 0.4, pt.x, pt.y, pt.r * 1.2);
          g.addColorStop(0, night ? adjustColor(baseCol, -12) : adjustColor(baseCol, 28));
          g.addColorStop(1, night ? adjustColor(baseCol, -52) : adjustColor(baseCol, -24));
          ctx.fillStyle = g;
        }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!shadowPass) {
        const head = pts[0];
        const eyeOff = Math.max(1.6, k.len * 0.068);
        ctx.fillStyle = k.dead ? '#636B6E' : '#181818';
        ctx.beginPath();
        ctx.arc(head.x + 1.2, head.y - eyeOff, 1.0, 0, Math.PI * 2);
        ctx.arc(head.x + 1.2, head.y + eyeOff, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawLilyPad(ctx, x, y, r, rot, hasLotus, night) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.beginPath();
      ctx.moveTo(2, 3);
      ctx.arc(2, 3, r, 0.22, Math.PI * 2 - 0.22);
      ctx.closePath();
      ctx.fill();

      const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 2, 0, 0, r);
      g.addColorStop(0, night ? '#386A50' : '#6AA87B');
      g.addColorStop(1, night ? '#1E3D2D' : '#3C754F');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, 0.22, Math.PI * 2 - 0.22);
      ctx.closePath();
      ctx.fill();

      if (hasLotus) {
        for (let i = 0; i < 6; i++) {
          ctx.save();
          ctx.rotate((i * Math.PI) / 3);
          ctx.fillStyle = night ? '#C98A9E' : '#F8C6D6';
          ctx.beginPath();
          ctx.ellipse(4, 0, 5, 2.3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#F5C451';
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return { r: 244, g: 246, b: 252 };
    const num = parseInt(clean, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function toDarkNightShade(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return '#050807';
    const num = parseInt(clean, 16);
    const r = Math.min(20, Math.round(((num >> 16) & 0xff) * 0.08));
    const g = Math.min(24, Math.round(((num >> 8) & 0xff) * 0.095));
    const b = Math.min(22, Math.round((num & 0xff) * 0.085));
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  }

  function adjustColor(hex, amt) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return hex;
    const num = parseInt(clean, 16);
    const r = Math.max(0, Math.min(255, (num >> 16) + amt));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + amt));
    const b = Math.max(0, Math.min(255, (num & 0xff) + amt));
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  }

  window.KoiPond = KoiPond;
})();
