(() => {
  "use strict";

  const CANVAS_W = 960;
  const CANVAS_H = 540;
  const HOUSE_BREACH_X = 94;
  const TOMB_X = 876;
  const LANE_Y = [372, 430, 492];
  const LANE_SCALE = [0.88, 0.96, 1.05];
  const MAX_LIVES = 5;
  const HIGH_SCORE_KEY = "plantas4d_highscore_v1";

  // =========================================================================
  // 1. MOTOR DE AUDIO RETRO (Web Audio API - sin archivos externos)
  // =========================================================================
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.bgmTimer = null;
      this.bgmStep = 0;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playTone({
      freq = 440,
      endFreq = null,
      type = "square",
      duration = 0.1,
      gain = 0.09,
      delay = 0,
    }) {
      if (this.muted) return;
      this.ensureContext();
      if (!this.ctx) return;

      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const vol = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }

      vol.gain.setValueAtTime(gain, now);
      vol.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(vol);
      vol.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    }

    playNoise(duration = 0.08, gain = 0.07) {
      if (this.muted) return;
      this.ensureContext();
      if (!this.ctx) return;

      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * duration);
      const buffer = this.ctx.createBuffer(1, len, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }

      const src = this.ctx.createBufferSource();
      const vol = this.ctx.createGain();
      src.buffer = buffer;
      vol.gain.setValueAtTime(gain, this.ctx.currentTime);
      vol.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

      src.connect(vol);
      vol.connect(this.ctx.destination);
      src.start();
    }

    sfx(name) {
      switch (name) {
        case "shoot":
          this.playTone({ freq: 620, endFreq: 260, type: "square", duration: 0.07, gain: 0.06 });
          break;
        case "shootFire":
          this.playTone({ freq: 440, endFreq: 160, type: "sawtooth", duration: 0.1, gain: 0.07 });
          break;
        case "jump":
          this.playTone({ freq: 240, endFreq: 560, type: "triangle", duration: 0.12, gain: 0.09 });
          break;
        case "lane":
          this.playTone({ freq: 330, endFreq: 420, type: "sine", duration: 0.06, gain: 0.05 });
          break;
        case "shift4d":
          this.playTone({ freq: 320, endFreq: 760, type: "sawtooth", duration: 0.18, gain: 0.07 });
          this.playTone({ freq: 640, endFreq: 980, type: "triangle", duration: 0.18, gain: 0.06, delay: 0.04 });
          break;
        case "hit":
          this.playTone({ freq: 220, endFreq: 120, type: "square", duration: 0.06, gain: 0.06 });
          break;
        case "hitArmor":
          this.playTone({ freq: 880, endFreq: 520, type: "triangle", duration: 0.07, gain: 0.07 });
          break;
        case "zombieDie":
          this.playNoise(0.11, 0.08);
          this.playTone({ freq: 260, endFreq: 90, type: "sawtooth", duration: 0.14, gain: 0.07 });
          break;
        case "pickup":
          this.playTone({ freq: 523, type: "square", duration: 0.07, gain: 0.07 });
          this.playTone({ freq: 659, type: "square", duration: 0.07, gain: 0.07, delay: 0.06 });
          this.playTone({ freq: 784, type: "square", duration: 0.12, gain: 0.08, delay: 0.12 });
          break;
        case "hurt":
          this.playNoise(0.14, 0.1);
          this.playTone({ freq: 180, endFreq: 70, type: "sawtooth", duration: 0.2, gain: 0.1 });
          break;
        case "breach":
          this.playTone({ freq: 200, endFreq: 130, type: "sawtooth", duration: 0.16, gain: 0.11 });
          this.playTone({ freq: 160, endFreq: 90, type: "sawtooth", duration: 0.22, gain: 0.11, delay: 0.15 });
          break;
        case "levelClear":
          [523, 659, 784, 1046].forEach((f, idx) => {
            this.playTone({ freq: f, type: "square", duration: 0.12, gain: 0.08, delay: idx * 0.09 });
          });
          break;
        case "victory":
          [523, 659, 784, 1046, 987, 1046, 1318].forEach((f, idx) => {
            this.playTone({ freq: f, type: "square", duration: 0.14, gain: 0.08, delay: idx * 0.11 });
          });
          break;
        case "defeat":
          [392, 349, 311, 261, 196].forEach((f, idx) => {
            this.playTone({ freq: f, type: "sawtooth", duration: 0.18, gain: 0.08, delay: idx * 0.14 });
          });
          break;
      }
    }

    startMusic() {
      if (this.bgmTimer) return;
      const bassPattern = [130.8, 0, 164.8, 196, 146.8, 0, 174.6, 220];
      this.bgmTimer = window.setInterval(() => {
        if (this.muted || !this.ctx || this.ctx.state !== "running") return;
        const note = bassPattern[this.bgmStep % bassPattern.length];
        this.bgmStep++;
        if (note > 0) {
          this.playTone({ freq: note, type: "triangle", duration: 0.12, gain: 0.025 });
        }
      }, 240);
    }

    stopMusic() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
  }

  // =========================================================================
  // 2. MATEMÁTICA 4D (Proyección en tiempo real de Hipercubo / Teseracto)
  // =========================================================================
  class Tesseract4D {
    constructor() {
      this.vertices = [];
      for (let i = 0; i < 16; i++) {
        this.vertices.push([
          i & 1 ? 1 : -1,
          i & 2 ? 1 : -1,
          i & 4 ? 1 : -1,
          i & 8 ? 1 : -1,
        ]);
      }
      this.edges = [];
      for (let i = 0; i < 16; i++) {
        for (let b = 0; b < 4; b++) {
          const j = i ^ (1 << b);
          if (i < j) this.edges.push([i, j]);
        }
      }
      this.angleXW = 0;
      this.angleYW = 0;
      this.angleXZ = 0;
    }

    update(dt, speedMultiplier = 1) {
      this.angleXW += dt * 0.72 * speedMultiplier;
      this.angleYW += dt * 0.51 * speedMultiplier;
      this.angleXZ += dt * 0.38 * speedMultiplier;
    }

    projectPoint(v, cx, cy, scale) {
      let [x, y, z, w] = v;

      // Rotación en plano XW (4ª dimensión)
      const cosXW = Math.cos(this.angleXW);
      const sinXW = Math.sin(this.angleXW);
      const x1 = x * cosXW - w * sinXW;
      const w1 = x * sinXW + w * cosXW;

      // Rotación en plano YW
      const cosYW = Math.cos(this.angleYW);
      const sinYW = Math.sin(this.angleYW);
      const y1 = y * cosYW - w1 * sinYW;
      const w2 = y * sinYW + w1 * cosYW;

      // Rotación en plano XZ (3D)
      const cosXZ = Math.cos(this.angleXZ);
      const sinXZ = Math.sin(this.angleXZ);
      const x2 = x1 * cosXZ - z * sinXZ;
      const z1 = x1 * sinXZ + z * cosXZ;

      // Proyección 4D -> 3D -> 2D
      const dist4 = 3.1;
      const proj4 = 1 / (dist4 - w2);
      const px3 = x2 * proj4;
      const py3 = y1 * proj4;
      const pz3 = z1 * proj4;

      const dist3 = 2.6;
      const proj3 = 1 / (dist3 - pz3);

      return {
        x: cx + px3 * proj3 * scale,
        y: cy + py3 * proj3 * scale,
        depth: w2,
      };
    }

    draw(ctx, cx, cy, scale, isHyper) {
      const projected = this.vertices.map((v) => this.projectPoint(v, cx, cy, scale));
      ctx.save();
      ctx.lineWidth = isHyper ? 2 : 1.5;

      for (const [a, b] of this.edges) {
        const pa = projected[a];
        const pb = projected[b];
        const avgW = (pa.depth + pb.depth) * 0.5;
        ctx.strokeStyle = avgW > 0
          ? (isHyper ? "rgba(56, 246, 255, 0.85)" : "rgba(56, 246, 255, 0.45)")
          : (isHyper ? "rgba(255, 79, 216, 0.85)" : "rgba(255, 79, 216, 0.4)");
        ctx.beginPath();
        ctx.moveTo(Math.round(pa.x), Math.round(pa.y));
        ctx.lineTo(Math.round(pb.x), Math.round(pb.y));
        ctx.stroke();
      }

      for (const p of projected) {
        ctx.fillStyle = p.depth > 0 ? "#38f6ff" : "#ff4fd8";
        ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 4, 4);
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // 3. GENERADOR DE SPRITES PIXEL ART RETRO
  // =========================================================================
  function makeSprite(grid, palette, pixelSize = 3) {
    const h = grid.length;
    const w = grid[0].length;
    const c = document.createElement("canvas");
    c.width = w * pixelSize;
    c.height = h * pixelSize;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;

    for (let y = 0; y < h; y++) {
      const row = grid[y];
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        if (ch !== "." && palette[ch]) {
          g.fillStyle = palette[ch];
          g.fillRect(x * pixelSize, y * pixelSize, pixelSize, pixelSize);
        }
      }
    }
    return c;
  }

  function createSpriteBank() {
    // Héroe: Capitán Brote (2 frames de caminar + salto)
    const heroPal = {
      K: "#100c1c",
      G: "#4cf25d",
      D: "#23a83b",
      L: "#a7ff9e",
      C: "#38f6ff",
      S: "#ffe478",
      B: "#7a4424",
      W: "#ffffff",
      T: "#2b59c3",
    };

    const heroRun1 = [
      "....KKKK....",
      "...KLLLLK...",
      "..KGGGGGGK..",
      ".KGKCCCCKGK.",
      ".KGKWWWWKGK.",
      "..KDDDDDDK..",
      ".KKTTTTTTKK.",
      "KGGTTTTTTDDK",
      "K.KTTTTTTK.K",
      "..KBBBBBBK..",
      "..KBB..BBK..",
      ".KBBK..KBBK.",
      ".KKK....KKK.",
    ];

    const heroRun2 = [
      "...KKKK.....",
      "..KLLLLK....",
      "..KGGGGGGK..",
      ".KGKCCCCKGK.",
      ".KGKWWWWKGK.",
      "..KDDDDDDK..",
      ".KKTTTTTTKK.",
      "KGGTTTTTTDDK",
      "K.KTTTTTTK.K",
      "..KBBBBBBK..",
      "...KBBBBK...",
      "..KBB..BBK..",
      "..KKK..KKK..",
    ];

    const heroJump = [
      "....KKKK....",
      "...KLLLLK...",
      "..KGGGGGGK..",
      ".KGKCCCCKGK.",
      ".KGKWWWWKGK.",
      "..KDDDDDDK..",
      "KKKTTTTTTKKK",
      "KGGTTTTTTGGK",
      "..KTTTTTTK..",
      "..KBBBBBBK..",
      ".KBBK..KBBK.",
      ".KKK....KKK.",
      "............",
    ];

    // Zombi Caminante
    const walkerPal = {
      K: "#120c1c",
      Z: "#74d652",
      D: "#448a34",
      E: "#ffe657",
      R: "#ff4b5c",
      P: "#664085",
      M: "#422759",
      B: "#3a2e3f",
    };
    const walker1 = [
      "...KKKKKK...",
      "..KZZZZZZK..",
      "..KZEKKEZK..",
      "..KZZZZZZK..",
      "..KZZRRZZK..",
      "...KDDDDK...",
      "KKKKPPPPKK..",
      "KZZKPPPPPK..",
      "K..KMMMMMK..",
      "...KBBBBBK..",
      "...KBB.BBK..",
      "..KBBK.KBBK.",
      "..KKK...KKK.",
    ];
    const walker2 = [
      "...KKKKKK...",
      "..KZZZZZZK..",
      "..KZEKKEZK..",
      "..KZZZZZZK..",
      "..KZZRRZZK..",
      "...KDDDDK...",
      "KKKKPPPPKK..",
      "KZZKPPPPPK..",
      "K..KMMMMMK..",
      "...KBBBBBK..",
      "....KBBBK...",
      "...KBB.BBK..",
      "...KKK.KKK..",
    ];

    // Zombi Velocista (Corredor)
    const runnerPal = {
      K: "#120c1c",
      Z: "#5ce6c8",
      D: "#2a9d8f",
      H: "#ff3b6b",
      E: "#ffffff",
      P: "#d946ef",
      B: "#251c3d",
    };
    const runner1 = [
      "...KKKKKK...",
      "..KHHHHHHK..",
      "..KZKEKEZK..",
      "..KZZZZZZK..",
      "...KDDDDK...",
      ".KKKPPPPKK..",
      "KZZKPPPPPK..",
      "...KPPPPPK..",
      "...KBBBBBK..",
      "..KBB..BBK..",
      ".KBBK..KBBK.",
      ".KKK....KKK.",
    ];
    const runner2 = [
      "...KKKKKK...",
      "..KHHHHHHK..",
      "..KZKEKEZK..",
      "..KZZZZZZK..",
      "...KDDDDK...",
      ".KKKPPPPKK..",
      "KZZKPPPPPK..",
      "...KPPPPPK..",
      "...KBBBBBK..",
      "...KBBBBK...",
      "..KBB..BBK..",
      "..KKK..KKK.",
    ];

    // Zombi Blindado (Cubo metálico)
    const armorPal = {
      K: "#120c1c",
      M: "#b8c7d9",
      S: "#748499",
      L: "#eef6ff",
      Z: "#63b349",
      E: "#ff4b5c",
      A: "#4b5563",
      B: "#2c3440",
    };
    const armor1 = [
      "..KKKKKKKK..",
      ".KLLLLLLLLK.",
      ".KMMMMMMMMK.",
      ".KSSSSSSSSK.",
      "..KZZEEZZK..",
      "..KZZZZZZK..",
      "KKKAAAAAAKK.",
      "KMMKAAAAAMK.",
      "K..KAAAAAK..",
      "..KBBBBBBK..",
      "..KBB..BBK..",
      ".KBBK..KBBK.",
      ".KKK....KKK.",
    ];

    // Zombi Saltarín
    const jumperPal = {
      K: "#120c1c",
      Z: "#ffb703",
      D: "#fb8500",
      E: "#ffffff",
      R: "#ff2a55",
      P: "#4361ee",
      S: "#38f6ff",
    };
    const jumper1 = [
      "...KKKKKK...",
      "..KZZZZZZK..",
      "..KZEKKEZK..",
      "..KZZZZZZK..",
      "...KDDDDK...",
      ".KKKPPPPKK..",
      "KZZKPPPPPK..",
      "...KPPPPPK..",
      "...KSSSSSK..",
      "..KSS..SSK..",
      ".KRRK..KRRK.",
      ".KKK....KKK.",
    ];

    // Zombi Espectral 4D
    const phantomPal = {
      K: "#120c1c",
      C: "#38f6ff",
      M: "#ff4fd8",
      V: "#7209b7",
      W: "#ffffff",
    };
    const phantom1 = [
      "...KKKKKK...",
      "..KCCCCCCK..",
      "..KCWKKWCK..",
      "..KCCCCCCK..",
      "..KCMMMMCK..",
      "...KVVVVK...",
      ".KKKVVVVKK..",
      "KCCKMMMMMK..",
      "K..KVVVVK...",
      "...KC.C.CK..",
      "..KM..M..MK.",
      "............",
    ];

    // Jefe Mega-Zombi Gargantúa 4D
    const bossPal = {
      K: "#090612",
      Z: "#7b2cbf",
      L: "#c77dff",
      C: "#38f6ff",
      M: "#ff4fd8",
      E: "#ffe14d",
      A: "#240046",
      B: "#10002b",
    };
    const boss1 = [
      "..KKKKKKKKKK..",
      ".KCCCCCCCCCCK.",
      ".KLLLLLLLLLLK.",
      "KKZZKEKKKEZZKK",
      "KZZZZZZZZZZZZK",
      "KZZMMMMMMMMZZK",
      ".KKKAAAAAAKKK.",
      "KLLKAAACCAAKLL",
      "KZZKAAACCAAKZZ",
      "K..KAAAAAAAK..",
      "...KBBBBBBBK..",
      "..KBBB...BBBK.",
      ".KBBBK...KBBBK",
      ".KKKK.....KKKK",
    ];

    // Tumba
    const tombGrid = [
      "...KKKKKK...",
      "..KMMMMMMK..",
      ".KMMLLLLMMK.",
      ".KMMKCKCMMK.",
      ".KMMMMMMMMK.",
      ".KMMKMMKMMK.",
      ".KMMDDDDMMK.",
      "KKDDDDDDDDKK",
      "KBBBBBBBBBBK",
    ];
    const tombPal = {
      K: "#100c1c",
      M: "#7b8294",
      L: "#aeb6c7",
      D: "#4f5566",
      C: "#38f6ff",
      B: "#5c3d28",
    };

    return {
      heroRun: [makeSprite(heroRun1, heroPal, 3), makeSprite(heroRun2, heroPal, 3)],
      heroJump: makeSprite(heroJump, heroPal, 3),
      walker: [makeSprite(walker1, walkerPal, 3), makeSprite(walker2, walkerPal, 3)],
      runner: [makeSprite(runner1, runnerPal, 3), makeSprite(runner2, runnerPal, 3)],
      armored: [makeSprite(armor1, armorPal, 4)],
      jumper: [makeSprite(jumper1, jumperPal, 3)],
      phantom4d: [makeSprite(phantom1, phantomPal, 3)],
      boss: [makeSprite(boss1, bossPal, 5)],
      tomb: makeSprite(tombGrid, tombPal, 4),
    };
  }

  // =========================================================================
  // 4. CONFIGURACIÓN DE LOS 5 NIVELES PROGRESIVOS
  // =========================================================================
  const LEVELS = [
    {
      num: 1,
      name: "Amanecer en el Jardín",
      skyTop: "#2b67d9",
      skyBottom: "#7bdff2",
      sunColor: "#ffe14d",
      isNight: false,
      totalZombies: 10,
      spawnInterval: 2.25,
      types: ["walker", "walker", "runner"],
      platforms: [
        { x: 250, y: 286, w: 130, h: 16, dimReq: null },
        { x: 480, y: 245, w: 140, h: 16, dimReq: null },
        { x: 660, y: 295, w: 110, h: 16, dimReq: 1 },
      ],
    },
    {
      num: 2,
      name: "Tarde de Tumbas",
      skyTop: "#f97316",
      skyBottom: "#fde047",
      sunColor: "#fff1a8",
      isNight: false,
      totalZombies: 15,
      spawnInterval: 1.95,
      types: ["walker", "runner", "armored"],
      platforms: [
        { x: 205, y: 292, w: 120, h: 16, dimReq: null },
        { x: 400, y: 230, w: 150, h: 16, dimReq: null },
        { x: 615, y: 278, w: 130, h: 16, dimReq: null },
        { x: 380, y: 155, w: 110, h: 14, dimReq: 1 },
      ],
    },
    {
      num: 3,
      name: "Crepúsculo Saltarín",
      skyTop: "#5b189a",
      skyBottom: "#ff5c8a",
      sunColor: "#ff9e5e",
      isNight: false,
      totalZombies: 20,
      spawnInterval: 1.7,
      types: ["walker", "runner", "armored", "jumper"],
      platforms: [
        { x: 190, y: 285, w: 125, h: 16, dimReq: null },
        { x: 375, y: 225, w: 130, h: 16, dimReq: null },
        { x: 565, y: 270, w: 135, h: 16, dimReq: null },
        { x: 500, y: 160, w: 120, h: 14, dimReq: 1 },
      ],
    },
    {
      num: 4,
      name: "Noche de Eclipse 4D",
      skyTop: "#090a29",
      skyBottom: "#2a1b66",
      sunColor: "#d9f9ff",
      isNight: true,
      totalZombies: 24,
      spawnInterval: 1.5,
      types: ["walker", "runner", "armored", "jumper", "phantom4d"],
      platforms: [
        { x: 200, y: 295, w: 115, h: 16, dimReq: null },
        { x: 365, y: 238, w: 120, h: 16, dimReq: 1 },
        { x: 530, y: 280, w: 125, h: 16, dimReq: null },
        { x: 685, y: 225, w: 110, h: 16, dimReq: null },
        { x: 260, y: 168, w: 115, h: 14, dimReq: 1 },
      ],
    },
    {
      num: 5,
      name: "Invasión Hiperdimensional",
      skyTop: "#13072e",
      skyBottom: "#3e1163",
      sunColor: "#38f6ff",
      isNight: true,
      totalZombies: 26,
      hasBoss: true,
      spawnInterval: 1.38,
      types: ["walker", "runner", "armored", "jumper", "phantom4d"],
      platforms: [
        { x: 185, y: 285, w: 120, h: 16, dimReq: null },
        { x: 370, y: 220, w: 135, h: 16, dimReq: null },
        { x: 575, y: 268, w: 135, h: 16, dimReq: null },
        { x: 270, y: 155, w: 110, h: 14, dimReq: 1 },
        { x: 530, y: 155, w: 110, h: 14, dimReq: 1 },
      ],
    },
  ];

  const ZOMBIE_STATS = {
    walker: { name: "Caminante", hp: 3, speed: 44, score: 100, w: 34, h: 42 },
    runner: { name: "Velocista", hp: 2.5, speed: 92, score: 150, w: 34, h: 40 },
    armored: { name: "Blindado", hp: 7.5, speed: 32, score: 250, w: 46, h: 50 },
    jumper: { name: "Saltarín", hp: 4, speed: 58, score: 200, w: 34, h: 40 },
    phantom4d: { name: "Espectral 4D", hp: 5, speed: 66, score: 350, w: 36, h: 38 },
    boss: { name: "Gargantúa 4D", hp: 46, speed: 24, score: 1500, w: 66, h: 72 },
  };

  // =========================================================================
  // 5. MOTOR PRINCIPAL DEL VIDEOJUEGO
  // =========================================================================
  class Plantas4DGame {
    constructor() {
      this.canvas = document.getElementById("gameCanvas");
      this.ctx = this.canvas.getContext("2d");
      this.ctx.imageSmoothingEnabled = false;

      this.audio = new AudioEngine();
      this.tesseract = new Tesseract4D();
      this.sprites = createSpriteBank();

      // Elementos del DOM
      this.dom = {
        hudLives: document.getElementById("hudLives"),
        hudScore: document.getElementById("hudScore"),
        hudCombo: document.getElementById("hudCombo"),
        comboBadge: document.getElementById("comboBadge"),
        hudLevelTitle: document.getElementById("hudLevelTitle"),
        hudWaveFill: document.getElementById("hudWaveFill"),
        hudDimText: document.getElementById("hudDimText"),
        btnShift4D: document.getElementById("btnShift4D"),
        hudWeapon: document.getElementById("hudWeapon"),
        btnMute: document.getElementById("btnMute"),
        btnPause: document.getElementById("btnPause"),
        levelBanner: document.getElementById("levelBanner"),
        bannerKicker: document.getElementById("bannerKicker"),
        bannerTitle: document.getElementById("bannerTitle"),
        bannerSubtitle: document.getElementById("bannerSubtitle"),
        startScreen: document.getElementById("startScreen"),
        startHighScore: document.getElementById("startHighScore"),
        pauseScreen: document.getElementById("pauseScreen"),
        victoryScreen: document.getElementById("victoryScreen"),
        defeatScreen: document.getElementById("defeatScreen"),
        victoryScore: document.getElementById("victoryScore"),
        victoryHighScore: document.getElementById("victoryHighScore"),
        victoryKills: document.getElementById("victoryKills"),
        victoryLives: document.getElementById("victoryLives"),
        defeatReason: document.getElementById("defeatReason"),
        defeatLevel: document.getElementById("defeatLevel"),
        defeatScore: document.getElementById("defeatScore"),
        defeatHighScore: document.getElementById("defeatHighScore"),
        defeatKills: document.getElementById("defeatKills"),
      };

      this.state = "menu"; // menu | playing | level_transition | paused | victory | defeat
      this.highScore = this.loadHighScore();
      this.dom.startHighScore.textContent = String(this.highScore);

      // Estado de entrada
      this.keys = new Set();
      this.mouse = { x: 640, y: 360, down: false, active: false };
      this.time = 0;

      // Decoración de fondo (nubes, estrellas, flores)
      this.clouds = Array.from({ length: 6 }, (_, i) => ({
        x: i * 175 + Math.random() * 50,
        y: 35 + (i % 3) * 38,
        w: 58 + (i % 3) * 20,
        speed: 8 + (i % 3) * 4,
      }));
      this.stars = Array.from({ length: 55 }, () => ({
        x: Math.floor(Math.random() * CANVAS_W),
        y: Math.floor(Math.random() * 255),
        phase: Math.random() * Math.PI * 2,
      }));
      this.flowers = Array.from({ length: 18 }, (_, i) => ({
        x: 135 + i * 40 + (i % 3) * 5,
        lane: i % 3,
        color: ["#ff5964", "#ffe14d", "#38f6ff", "#ff6be4"][i % 4],
      }));

      this.resetRunState();
      this.bindEvents();
      this.updateHUD();

      this.lastFrame = performance.now();
      requestAnimationFrame((ts) => this.loop(ts));
    }

    loadHighScore() {
      try {
        return Math.max(0, parseInt(localStorage.getItem(HIGH_SCORE_KEY) || "0", 10) || 0);
      } catch {
        return 0;
      }
    }

    saveHighScore(val) {
      if (val > this.highScore) {
        this.highScore = val;
        try {
          localStorage.setItem(HIGH_SCORE_KEY, String(val));
        } catch {
          // Ignorar si localStorage está restringido
        }
      }
    }

    resetRunState() {
      this.score = 0;
      this.lives = MAX_LIVES;
      this.kills = 0;
      this.combo = 1;
      this.comboTimer = 0;
      this.levelIndex = 0;
      this.dimW = 0; // 0 = Solar, 1 = Hiper-4D
      this.dimCooldown = 0;
      this.shakeTimer = 0;
      this.flashRedTimer = 0;
      this.transitionTimer = 0;

      this.hero = {
        x: 195,
        y: LANE_Y[1],
        vx: 0,
        vy: 0,
        zLane: 1,
        zVisual: 1,
        facing: 1,
        onGround: true,
        onPlatform: false,
        jumpsLeft: 2,
        fireCooldown: 0,
        invulnTimer: 0,
        weapon: "NORMAL", // NORMAL | TRIPLE | FIRE | CHRONO
        weaponTimer: 0,
        animTime: 0,
        afterimages: [],
      };

      this.projectiles = [];
      this.zombies = [];
      this.pickups = [];
      this.particles = [];
      this.floatingTexts = [];
      this.tombFlashes = [0, 0, 0];

      this.setupLevel(0, false);
    }

    setupLevel(idx, showBanner = true) {
      this.levelIndex = idx;
      const cfg = LEVELS[idx];
      this.waveSpawned = 0;
      this.waveDefeated = 0;
      this.bossSpawned = false;
      this.spawnTimer = 0.9;
      this.pickupTimer = 6.5;

      if (showBanner) {
        this.dom.bannerKicker.textContent = idx === 0 ? "¡COMIENZA LA DEFENSA!" : "¡OLEADA SUPERADA!";
        this.dom.bannerTitle.textContent = `NIVEL ${cfg.num}`;
        this.dom.bannerSubtitle.textContent = cfg.name;
        this.dom.levelBanner.classList.remove("hidden");
      }
      this.updateHUD();
    }

    bindEvents() {
      // Botones principales de UI
      document.getElementById("btnPlay").addEventListener("click", () => this.startGame());
      document.getElementById("btnResume").addEventListener("click", () => this.togglePause());
      document.getElementById("btnRestartFromPause").addEventListener("click", () => this.startGame());
      document.getElementById("btnMenuFromPause").addEventListener("click", () => this.goToMenu());
      document.getElementById("btnPlayAgainVictory").addEventListener("click", () => this.startGame());
      document.getElementById("btnMenuVictory").addEventListener("click", () => this.goToMenu());
      document.getElementById("btnRetryDefeat").addEventListener("click", () => this.startGame());
      document.getElementById("btnMenuDefeat").addEventListener("click", () => this.goToMenu());

      this.dom.btnMute.addEventListener("click", () => {
        const m = this.audio.toggleMute();
        this.dom.btnMute.textContent = m ? "🔇" : "🔊";
        this.dom.btnMute.blur();
      });

      this.dom.btnPause.addEventListener("click", () => {
        if (this.state === "playing" || this.state === "paused") {
          this.togglePause();
        }
        this.dom.btnPause.blur();
      });

      this.dom.btnShift4D.addEventListener("click", () => {
        if (this.state === "playing" || this.state === "level_transition") {
          this.triggerDimensionShift();
        }
        this.dom.btnShift4D.blur();
      });

      const touchShift = document.getElementById("touchShift4D");
      if (touchShift) {
        touchShift.addEventListener("click", () => {
          if (this.state === "playing") this.triggerDimensionShift();
        });
      }

      // Teclado
      window.addEventListener("keydown", (e) => {
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", " "].includes(e.key) || e.code === "Space") {
          e.preventDefault();
        }

        if (e.repeat) return;

        if (e.code === "KeyM") {
          const m = this.audio.toggleMute();
          this.dom.btnMute.textContent = m ? "🔇" : "🔊";
          return;
        }
        if (e.code === "KeyP" || e.code === "Escape") {
          if (this.state === "playing" || this.state === "paused") {
            this.togglePause();
          }
          return;
        }

        if (this.state !== "playing" && this.state !== "level_transition") return;

        this.keys.add(e.code);

        // Cambio discreto de carril 3D con Arriba / Abajo (también W / S opcional)
        if (e.code === "ArrowUp" || e.code === "KeyW") {
          this.changeLane(-1);
        } else if (e.code === "ArrowDown" || e.code === "KeyS") {
          this.changeLane(1);
        } else if (e.code === "Space") {
          this.tryJump();
        } else if (e.code === "KeyE" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
          this.triggerDimensionShift();
        }
      });

      window.addEventListener("keyup", (e) => {
        this.keys.delete(e.code);
      });

      window.addEventListener("blur", () => {
        this.keys.clear();
        this.mouse.down = false;
      });

      // Ratón (Clic izquierdo para disparar semillas)
      const updatePointerPos = (clientX, clientY) => {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        this.mouse.x = ((clientX - rect.left) / rect.width) * CANVAS_W;
        this.mouse.y = ((clientY - rect.top) / rect.height) * CANVAS_H;
        this.mouse.active = true;
      };

      this.canvas.addEventListener("mousemove", (e) => {
        updatePointerPos(e.clientX, e.clientY);
      });

      this.canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        updatePointerPos(e.clientX, e.clientY);
        this.mouse.down = true;
        if (this.state === "playing") {
          this.tryShoot();
        }
      });

      window.addEventListener("mouseup", (e) => {
        if (e.button === 0) this.mouse.down = false;
      });

      // Soporte táctil sobre el canvas para apuntar y disparar
      this.canvas.addEventListener("touchstart", (e) => {
        if (this.state !== "playing") return;
        const touch = e.touches[0];
        if (touch) {
          updatePointerPos(touch.clientX, touch.clientY);
          this.mouse.down = true;
          this.tryShoot();
        }
      }, { passive: true });

      this.canvas.addEventListener("touchmove", (e) => {
        const touch = e.touches[0];
        if (touch) updatePointerPos(touch.clientX, touch.clientY);
      }, { passive: true });

      this.canvas.addEventListener("touchend", () => {
        this.mouse.down = false;
      });

      // Botones táctiles direccionales / salto
      document.querySelectorAll(".touch-btn[data-key]").forEach((btn) => {
        const code = btn.getAttribute("data-key");
        const press = (ev) => {
          ev.preventDefault();
          if (this.state !== "playing") return;
          this.keys.add(code);
          if (code === "ArrowUp") this.changeLane(-1);
          if (code === "ArrowDown") this.changeLane(1);
          if (code === "Space") this.tryJump();
        };
        const release = (ev) => {
          ev.preventDefault();
          this.keys.delete(code);
        };
        btn.addEventListener("pointerdown", press);
        btn.addEventListener("pointerup", release);
        btn.addEventListener("pointerleave", release);
        btn.addEventListener("pointercancel", release);
      });
    }

    hideAllScreens() {
      this.dom.startScreen.classList.add("hidden");
      this.dom.pauseScreen.classList.add("hidden");
      this.dom.victoryScreen.classList.add("hidden");
      this.dom.defeatScreen.classList.add("hidden");
      this.dom.levelBanner.classList.add("hidden");
    }

    startGame() {
      if (document.activeElement && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
      this.audio.ensureContext();
      this.audio.startMusic();
      this.hideAllScreens();
      this.resetRunState();
      this.state = "playing";
      this.setupLevel(0, true);
      this.transitionTimer = 1.65;
      this.state = "level_transition";
      this.audio.sfx("pickup");
    }

    goToMenu() {
      this.audio.stopMusic();
      this.hideAllScreens();
      this.dom.startHighScore.textContent = String(this.highScore);
      this.dom.startScreen.classList.remove("hidden");
      this.state = "menu";
    }

    togglePause() {
      if (this.state === "playing") {
        this.state = "paused";
        this.dom.pauseScreen.classList.remove("hidden");
      } else if (this.state === "paused") {
        this.dom.pauseScreen.classList.add("hidden");
        this.state = "playing";
      }
    }

    changeLane(delta) {
      const nextLane = Math.max(0, Math.min(2, this.hero.zLane + delta));
      if (nextLane !== this.hero.zLane) {
        this.hero.zLane = nextLane;
        this.audio.sfx("lane");
        this.spawnAfterimage();
        this.spawnBurst(this.hero.x, this.hero.y - 16, "#38f6ff", 6);
      }
    }

    tryJump() {
      if (this.hero.jumpsLeft > 0) {
        this.hero.vy = this.hero.jumpsLeft === 2 ? -550 : -485;
        this.hero.onGround = false;
        this.hero.onPlatform = false;
        this.hero.jumpsLeft--;
        this.audio.sfx("jump");
        this.spawnBurst(this.hero.x, this.hero.y, "#59ff66", 7);
      }
    }

    triggerDimensionShift() {
      if (this.dimCooldown > 0) return;
      this.dimW = this.dimW === 0 ? 1 : 0;
      this.dimCooldown = 0.45;
      this.audio.sfx("shift4d");
      this.spawnRing(this.hero.x, this.hero.y - 22, this.dimW === 1 ? "#38f6ff" : "#ffe14d");
      this.addFloatingText(
        this.hero.x,
        this.hero.y - 52,
        this.dimW === 1 ? "¡HIPER-4D!" : "MODO SOLAR",
        this.dimW === 1 ? "#38f6ff" : "#ffe14d"
      );
      this.updateHUD();
    }

    tryShoot() {
      if (this.hero.fireCooldown > 0) return;

      const muzzleX = this.hero.x + this.hero.facing * 14;
      const muzzleY = this.hero.y - 24;
      const dx = this.mouse.x - muzzleX;
      const dy = this.mouse.y - muzzleY;
      const baseAngle = Math.atan2(dy, dx);
      this.hero.facing = dx >= 0 ? 1 : -1;

      const weapon = this.hero.weapon;
      let angles = [baseAngle];
      let speed = 640;
      let dmg = 1;
      let pierce = 0;
      let cooldown = 0.21;

      if (weapon === "TRIPLE") {
        angles = [baseAngle - 0.16, baseAngle, baseAngle + 0.16];
        cooldown = 0.23;
      } else if (weapon === "FIRE") {
        dmg = 2;
        speed = 690;
        cooldown = 0.2;
      } else if (weapon === "CHRONO") {
        dmg = 1.6;
        speed = 730;
        pierce = 1;
        cooldown = 0.17;
      }

      for (const a of angles) {
        this.projectiles.push({
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          radius: weapon === "FIRE" ? 7 : 5,
          damage: dmg,
          pierce,
          weapon,
          lane: this.hero.zLane,
          hitIds: new Set(),
        });
      }

      this.hero.fireCooldown = cooldown;
      this.audio.sfx(weapon === "FIRE" ? "shootFire" : "shoot");
      this.spawnBurst(muzzleX, muzzleY, weapon === "FIRE" ? "#ff922b" : "#9cff78", 4);
    }

    spawnZombie(forcedType = null) {
      const cfg = LEVELS[this.levelIndex];
      const type = forcedType || cfg.types[Math.floor(Math.random() * cfg.types.length)];
      const stats = ZOMBIE_STATS[type];
      const lane = type === "boss" ? 1 : Math.floor(Math.random() * 3);
      const startY = LANE_Y[lane];

      this.tombFlashes[lane] = 0.5;
      this.spawnBurst(TOMB_X, startY - 8, "#8c6239", 10);

      this.zombies.push({
        id: Math.random().toString(36).slice(2),
        type,
        lane,
        x: TOMB_X - 8,
        y: startY,
        vy: 0,
        hp: stats.hp,
        maxHp: stats.hp,
        speed: stats.speed * (0.94 + Math.random() * 0.14),
        score: stats.score,
        w: stats.w,
        h: stats.h,
        animTime: Math.random() * 4,
        hitFlash: 0,
        jumpCooldown: 1.2 + Math.random() * 1.4,
        phaseTimer: Math.random() * 3,
        warpCooldown: 3.0,
        bossTimer: 4.5,
      });
    }

    spawnPickup(x = null, y = null, lane = null) {
      const cfg = LEVELS[this.levelIndex];
      const onPlat = x === null && cfg.platforms.length > 0 && Math.random() < 0.35;
      const chosenLane = lane !== null ? lane : Math.floor(Math.random() * 3);
      let px = x !== null ? x : 200 + Math.random() * 520;
      let py = y !== null ? y : LANE_Y[chosenLane] - 28;
      if (onPlat) {
        const solidPlats = cfg.platforms.filter((pl) => pl.dimReq === null || pl.dimReq === this.dimW);
        if (solidPlats.length > 0) {
          const pl = solidPlats[Math.floor(Math.random() * solidPlats.length)];
          px = pl.x + 20 + Math.random() * Math.max(10, pl.w - 40);
          py = pl.y - 22;
        }
      }
      const roll = Math.random();
      let kind = "SUN";
      if (roll < 0.36) kind = "SUN";
      else if (roll < 0.56) kind = "TRIPLE";
      else if (roll < 0.74) kind = "FIRE";
      else if (roll < 0.9) kind = "CHRONO";
      else kind = "HEART";

      this.pickups.push({
        x: px,
        y: py,
        lane: chosenLane,
        kind,
        life: 11,
        bob: Math.random() * Math.PI * 2,
      });
    }

    spawnAfterimage() {
      this.hero.afterimages.push({
        x: this.hero.x,
        y: this.hero.y,
        facing: this.hero.facing,
        alpha: 0.65,
      });
    }

    spawnBurst(x, y, color, count = 8) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * 140;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 35,
          size: 3 + Math.floor(Math.random() * 3),
          color,
          life: 0.25 + Math.random() * 0.3,
          maxLife: 0.55,
          kind: "square",
        });
      }
    }

    spawnRing(x, y, color) {
      this.particles.push({
        x,
        y,
        r: 8,
        maxR: 64,
        color,
        life: 0.38,
        maxLife: 0.38,
        kind: "ring",
      });
    }

    addFloatingText(x, y, text, color = "#ffe14d") {
      this.floatingTexts.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
    }

    damageHero(reasonText) {
      if (this.hero.invulnTimer > 0) return;
      this.lives = Math.max(0, this.lives - 1);
      this.combo = 1;
      this.comboTimer = 0;
      this.hero.invulnTimer = 1.35;
      this.flashRedTimer = 0.28;
      this.shakeTimer = 0.25;
      this.audio.sfx("hurt");
      this.spawnBurst(this.hero.x, this.hero.y - 20, "#ff4b5c", 14);
      this.addFloatingText(this.hero.x, this.hero.y - 45, "-1 ♥", "#ff4b5c");
      this.updateHUD();

      if (this.lives <= 0) {
        this.triggerDefeat(reasonText);
      }
    }

    triggerVictory() {
      this.state = "victory";
      this.score += this.lives * 250;
      this.saveHighScore(this.score);
      this.audio.sfx("victory");
      this.dom.victoryScore.textContent = String(this.score);
      this.dom.victoryHighScore.textContent = String(this.highScore);
      this.dom.victoryKills.textContent = String(this.kills);
      this.dom.victoryLives.textContent = String(this.lives);
      this.dom.victoryScreen.classList.remove("hidden");
      this.updateHUD();
    }

    triggerDefeat(reason) {
      this.state = "defeat";
      this.saveHighScore(this.score);
      this.audio.sfx("defeat");
      this.dom.defeatReason.textContent = reason;
      this.dom.defeatLevel.textContent = `${this.levelIndex + 1} (${LEVELS[this.levelIndex].name})`;
      this.dom.defeatScore.textContent = String(this.score);
      this.dom.defeatHighScore.textContent = String(this.highScore);
      this.dom.defeatKills.textContent = String(this.kills);
      this.dom.defeatScreen.classList.remove("hidden");
      this.updateHUD();
    }

    updateHUD() {
      // Vidas (corazones)
      let heartsHtml = "";
      for (let i = 0; i < MAX_LIVES; i++) {
        heartsHtml += i < this.lives
          ? '<span class="heart-full">♥</span>'
          : '<span class="heart-empty">♥</span>';
      }
      this.dom.hudLives.innerHTML = heartsHtml;
      this.dom.hudScore.textContent = String(this.score);
      this.dom.hudCombo.textContent = `x${this.combo}`;
      this.dom.comboBadge.classList.toggle("combo-hot", this.combo >= 3);

      const cfg = LEVELS[this.levelIndex];
      this.dom.hudLevelTitle.textContent = `NIVEL ${cfg.num}`;
      const totalNeeded = cfg.totalZombies + (cfg.hasBoss ? 1 : 0);
      const pct = Math.min(100, Math.round((this.waveDefeated / totalNeeded) * 100));
      this.dom.hudWaveFill.style.width = `${pct}%`;

      const isHyper = this.dimW === 1;
      this.dom.hudDimText.textContent = isHyper ? "4D: HIPER" : "4D: SOLAR";
      this.dom.btnShift4D.classList.toggle("is-hyper", isHyper);

      const weaponNames = {
        NORMAL: "SEMILLA",
        TRIPLE: "TRIPLE",
        FIRE: "FUEGO",
        CHRONO: "CRONO 4D",
      };
      this.dom.hudWeapon.textContent = weaponNames[this.hero.weapon] || "SEMILLA";
    }

    loop(now) {
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.time += dt;

      // Siempre animar el teseracto y nubes para un fondo vivo
      this.tesseract.update(dt, this.dimW === 1 ? 1.85 : 1);
      for (const cl of this.clouds) {
        cl.x += cl.speed * dt;
        if (cl.x > CANVAS_W + 90) cl.x = -110;
      }

      if (this.state === "level_transition") {
        this.transitionTimer -= dt;
        this.updateHero(dt, LEVELS[this.levelIndex]);
        this.updateParticles(dt);
        if (this.transitionTimer <= 0) {
          this.dom.levelBanner.classList.add("hidden");
          this.state = "playing";
        }
      } else if (this.state === "playing") {
        this.updateGameplay(dt);
      }

      this.render();
      requestAnimationFrame((ts) => this.loop(ts));
    }

    updateGameplay(dt) {
      const cfg = LEVELS[this.levelIndex];

      // Temporizadores globales
      if (this.dimCooldown > 0) this.dimCooldown -= dt;
      if (this.shakeTimer > 0) this.shakeTimer -= dt;
      if (this.flashRedTimer > 0) this.flashRedTimer -= dt;
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          this.combo = 1;
          this.updateHUD();
        }
      }
      for (let i = 0; i < 3; i++) {
        if (this.tombFlashes[i] > 0) this.tombFlashes[i] -= dt;
      }

      this.updateHero(dt, cfg);
      this.updateSpawning(dt, cfg);
      this.updateProjectiles(dt);
      this.updateZombies(dt);
      this.updatePickups(dt);
      this.updateParticles(dt);

      // Comprobar fin de nivel
      const totalNeeded = cfg.totalZombies + (cfg.hasBoss ? 1 : 0);
      if (this.waveDefeated >= totalNeeded && this.zombies.length === 0) {
        const bonus = 300 + this.lives * 100;
        this.score += bonus;
        this.saveHighScore(this.score);
        this.audio.sfx("levelClear");

        if (this.levelIndex + 1 >= LEVELS.length) {
          this.triggerVictory();
        } else {
          this.setupLevel(this.levelIndex + 1, true);
          this.transitionTimer = 2.1;
          this.state = "level_transition";
          this.addFloatingText(CANVAS_W / 2, 180, `+${bonus} BONUS DE NIVEL`, "#59ff66");
        }
      }
    }

    updateHero(dt, cfg) {
      const h = this.hero;
      if (h.fireCooldown > 0) h.fireCooldown -= dt;
      if (h.invulnTimer > 0) h.invulnTimer -= dt;
      if (h.weaponTimer > 0) {
        h.weaponTimer -= dt;
        if (h.weaponTimer <= 0) {
          h.weapon = "NORMAL";
          this.updateHUD();
        }
      }

      // Disparo continuo si se mantiene pulsado clic izquierdo
      if (this.mouse.down) {
        this.tryShoot();
      }

      // Movimiento horizontal (Flechas izq/der o A/D opcional)
      const moveLeft = this.keys.has("ArrowLeft") || this.keys.has("KeyA");
      const moveRight = this.keys.has("ArrowRight") || this.keys.has("KeyD");
      const moveSpeed = 275;
      h.vx = 0;
      if (moveLeft) {
        h.vx = -moveSpeed;
        if (!this.mouse.down) h.facing = -1;
      }
      if (moveRight) {
        h.vx = moveSpeed;
        if (!this.mouse.down) h.facing = 1;
      }

      if (this.dimW === 1 && Math.abs(h.vx) > 0 && Math.random() < 0.25) {
        this.spawnAfterimage();
      }

      h.x = Math.max(HOUSE_BREACH_X + 20, Math.min(TOMB_X - 38, h.x + h.vx * dt));
      if (Math.abs(h.vx) > 0) h.animTime += dt * 10;

      // Interpolación suave de carril Z
      const zDiff = h.zLane - h.zVisual;
      h.zVisual += zDiff * Math.min(1, dt * 14);
      const laneGroundY = this.getInterpolatedGroundY(h.zVisual);

      // Física vertical & plataformas
      const prevY = h.y;
      if (!h.onGround) {
        h.vy += 1380 * dt;
        h.y += h.vy * dt;
      } else if (!h.onPlatform) {
        h.y = laneGroundY;
      }

      // Comprobar si sigue encima de una plataforma sólida
      let landedPlatform = null;
      if (h.vy >= 0) {
        for (const p of cfg.platforms) {
          const isSolid = p.dimReq === null || p.dimReq === this.dimW;
          if (!isSolid) continue;
          const withinX = h.x >= p.x - 10 && h.x <= p.x + p.w + 10;
          if (withinX && prevY <= p.y + 6 && h.y >= p.y) {
            landedPlatform = p;
            break;
          }
        }
      }

      if (landedPlatform) {
        h.y = landedPlatform.y;
        h.vy = 0;
        h.onGround = true;
        h.onPlatform = true;
        h.jumpsLeft = 2;
      } else {
        // Si estaba en una plataforma y se salió por el borde, empieza a caer
        if (h.onPlatform) {
          let stillOnAny = false;
          for (const p of cfg.platforms) {
            const isSolid = p.dimReq === null || p.dimReq === this.dimW;
            if (isSolid && Math.abs(h.y - p.y) < 4 && h.x >= p.x - 10 && h.x <= p.x + p.w + 10) {
              stillOnAny = true;
              break;
            }
          }
          if (!stillOnAny) {
            h.onGround = false;
            h.onPlatform = false;
          }
        }

        if (h.y >= laneGroundY) {
          h.y = laneGroundY;
          h.vy = 0;
          h.onGround = true;
          h.onPlatform = false;
          h.jumpsLeft = 2;
        }
      }

      // Estelas 4D
      for (let i = h.afterimages.length - 1; i >= 0; i--) {
        h.afterimages[i].alpha -= dt * 2.4;
        if (h.afterimages[i].alpha <= 0) h.afterimages.splice(i, 1);
      }
    }

    getInterpolatedGroundY(zVis) {
      const clamped = Math.max(0, Math.min(2, zVis));
      const i0 = Math.floor(clamped);
      const i1 = Math.min(2, i0 + 1);
      const t = clamped - i0;
      return LANE_Y[i0] * (1 - t) + LANE_Y[i1] * t;
    }

    updateSpawning(dt, cfg) {
      if (this.waveSpawned < cfg.totalZombies) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnZombie();
          this.waveSpawned++;
          this.spawnTimer = cfg.spawnInterval * (0.75 + Math.random() * 0.5);
        }
      } else if (cfg.hasBoss && !this.bossSpawned && this.zombies.length <= 2) {
        this.bossSpawned = true;
        this.spawnZombie("boss");
        this.addFloatingText(CANVAS_W / 2, 190, "¡JEFE: GARGANTÚA 4D!", "#ff4fd8");
        this.shakeTimer = 0.45;
      }

      // Aparición periódica de soles / poderes en el jardín
      this.pickupTimer -= dt;
      if (this.pickupTimer <= 0) {
        this.spawnPickup();
        this.pickupTimer = 7.5 + Math.random() * 3.5;
      }
    }

    updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;

        if (pr.x < -30 || pr.x > CANVAS_W + 30 || pr.y < -30 || pr.y > CANVAS_H + 30) {
          this.projectiles.splice(i, 1);
          continue;
        }

        // Colisión con zombis
        let removed = false;
        for (let j = this.zombies.length - 1; j >= 0; j--) {
          const z = this.zombies[j];
          if (pr.hitIds.has(z.id)) continue;

          const left = z.x - z.w / 2;
          const right = z.x + z.w / 2;
          const top = z.y - z.h;
          const bottom = z.y;

          if (
            pr.x + pr.radius >= left &&
            pr.x - pr.radius <= right &&
            pr.y + pr.radius >= top &&
            pr.y - pr.radius <= bottom
          ) {
            pr.hitIds.add(z.id);

            let dmg = pr.damage;
            const sameLane = z.lane === pr.lane;
            if (sameLane) dmg *= 1.35;

            // Zombi Espectral 4D: más vulnerable en Dimensión 4D
            const isPhasedOut = z.type === "phantom4d" && this.dimW === 0 && Math.sin(z.phaseTimer * 3.2) < -0.2;
            if (z.type === "phantom4d") {
              if (this.dimW === 1) dmg *= 1.65;
              else if (isPhasedOut) dmg *= 0.65;
            }

            z.hp -= dmg;
            z.hitFlash = 0.12;
            z.x = Math.min(TOMB_X - 10, z.x + (z.type === "boss" ? 3 : 9));

            if (z.type === "armored") {
              this.audio.sfx("hitArmor");
              this.spawnBurst(pr.x, pr.y, "#d0ebff", 5);
            } else {
              this.audio.sfx("hit");
              this.spawnBurst(pr.x, pr.y, pr.weapon === "FIRE" ? "#ff922b" : "#74d652", 5);
            }

            if (sameLane && pr.weapon !== "NORMAL") {
              this.addFloatingText(z.x, z.y - z.h - 6, "¡CRÍTICO 4D!", "#38f6ff");
            }

            if (z.hp <= 0) {
              this.defeatZombie(j);
            }

            if (pr.pierce > 0) {
              pr.pierce--;
            } else {
              this.projectiles.splice(i, 1);
              removed = true;
              break;
            }
          }
        }
        if (removed) continue;
      }
    }

    defeatZombie(index) {
      const z = this.zombies[index];
      this.zombies.splice(index, 1);
      this.kills++;
      this.waveDefeated++;

      const pts = Math.round(z.score * this.combo);
      this.score += pts;
      this.saveHighScore(this.score);
      this.combo = Math.min(4, this.combo + 0.5);
      this.comboTimer = 3.2;

      this.audio.sfx("zombieDie");
      this.spawnBurst(z.x, z.y - z.h * 0.5, z.type === "phantom4d" ? "#38f6ff" : "#59ff66", 14);
      this.addFloatingText(z.x, z.y - z.h - 10, `+${pts}`, "#ffe14d");

      // Probabilidad de soltar objeto
      if (Math.random() < (z.type === "boss" ? 1 : 0.24)) {
        this.spawnPickup(z.x, z.y - 24, z.lane);
      }

      this.updateHUD();
    }

    updateZombies(dt) {
      const timeScale = this.dimW === 1 ? 0.84 : 1;

      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        z.animTime += dt * (z.speed / 12);
        z.phaseTimer += dt;
        if (z.hitFlash > 0) z.hitFlash -= dt;

        // Movimiento hacia la casa (izquierda)
        z.x -= z.speed * timeScale * dt;

        // Comportamientos especiales por tipo
        const laneGround = LANE_Y[z.lane];
        if (z.type === "jumper") {
          z.jumpCooldown -= dt * timeScale;
          if (z.jumpCooldown <= 0 && z.y >= laneGround - 2) {
            z.vy = -420;
            z.jumpCooldown = 1.6 + Math.random() * 1.1;
            this.spawnBurst(z.x, z.y, "#ffb703", 5);
          }
        } else if (z.type === "phantom4d") {
          z.warpCooldown -= dt;
          if (z.warpCooldown <= 0) {
            z.warpCooldown = 2.8 + Math.random() * 1.2;
            z.x -= 28;
            this.spawnRing(z.x, z.y - 22, "#ff4fd8");
          }
        } else if (z.type === "boss") {
          z.bossTimer -= dt;
          if (z.bossTimer <= 0) {
            z.bossTimer = 5.0;
            this.shakeTimer = 0.22;
            this.spawnRing(z.x, z.y - 20, "#ff4fd8");
            // El jefe avanza un poco más rápido tras rugir
            z.x -= 16;
          }
        }

        // Gravedad para zombis saltarines
        if (z.y < laneGround || z.vy !== 0) {
          z.vy += 1050 * dt;
          z.y += z.vy * dt;
          if (z.y >= laneGround) {
            z.y = laneGround;
            z.vy = 0;
          }
        }

        // Colisión con el jugador (mismo carril o muy cerca verticalmente)
        const h = this.hero;
        const laneClose = Math.abs(h.zVisual - z.lane) < 0.45;
        if (
          laneClose &&
          Math.abs(h.x - z.x) < z.w * 0.48 + 12 &&
          h.y > z.y - z.h + 6 &&
          h.y - 38 < z.y
        ) {
          this.damageHero("¡Un zombi te atrapó en el jardín!");
          z.x += 24;
        }

        // Invasión a la Casa (límite izquierdo)
        if (z.x <= HOUSE_BREACH_X) {
          this.zombies.splice(i, 1);
          this.waveDefeated++;
          this.audio.sfx("breach");
          this.spawnBurst(HOUSE_BREACH_X, z.y - 20, "#ff4b5c", 16);
          this.damageHero("¡Los zombis invadieron la casa!");
        }
      }
    }

    updatePickups(dt) {
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const p = this.pickups[i];
        p.life -= dt;
        p.bob += dt * 4;
        if (p.life <= 0) {
          this.pickups.splice(i, 1);
          continue;
        }

        const h = this.hero;
        const dx = Math.abs(h.x - p.x);
        const dy = Math.abs(h.y - 20 - p.y);
        if (dx < 28 && dy < 34) {
          this.audio.sfx("pickup");
          if (p.kind === "SUN") {
            this.score += 120;
            this.addFloatingText(p.x, p.y - 16, "+120 SOL", "#ffe14d");
          } else if (p.kind === "HEART") {
            if (this.lives < MAX_LIVES) {
              this.lives++;
              this.addFloatingText(p.x, p.y - 16, "+1 VIDA ♥", "#ff6b81");
            } else {
              this.score += 200;
              this.addFloatingText(p.x, p.y - 16, "+200 BONUS", "#ffe14d");
            }
          } else {
            this.hero.weapon = p.kind;
            this.hero.weaponTimer = 11;
            const labels = {
              TRIPLE: "¡SEMILLA TRIPLE!",
              FIRE: "¡SEMILLA ÍGNEA!",
              CHRONO: "¡CRONO 4D!",
            };
            this.addFloatingText(p.x, p.y - 16, labels[p.kind], "#38f6ff");
            if (p.kind === "CHRONO" && this.dimW === 0) {
              this.triggerDimensionShift();
            }
          }
          this.spawnBurst(p.x, p.y, "#ffe14d", 10);
          this.pickups.splice(i, 1);
          this.updateHUD();
        }
      }
    }

    updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        if (pt.kind === "ring") {
          pt.r += 145 * dt;
        } else {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 320 * dt;
        }
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life -= dt;
        ft.y -= 32 * dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    // =======================================================================
    // RENDERIZADO RETRO PIXEL ART
    // =======================================================================
    render() {
      const ctx = this.ctx;
      const cfg = LEVELS[this.levelIndex];

      ctx.save();
      if (this.shakeTimer > 0) {
        const mag = 5;
        ctx.translate(
          Math.round((Math.random() * 2 - 1) * mag),
          Math.round((Math.random() * 2 - 1) * mag)
        );
      }

      this.drawSkyAndBackground(ctx, cfg);
      this.drawGardenLanes(ctx);
      this.drawHouse(ctx);
      this.drawTombstones(ctx);
      this.drawPlatforms(ctx, cfg);
      this.drawEntitiesSortedByDepth(ctx);
      this.drawProjectiles(ctx);
      this.drawParticlesAndTexts(ctx);

      if (this.dimW === 1) {
        this.drawHyperOverlay(ctx);
      }
      if (this.flashRedTimer > 0) {
        ctx.fillStyle = `rgba(255, 45, 70, ${this.flashRedTimer * 1.1})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }
      if (this.state === "playing" && this.mouse.active) {
        this.drawCrosshair(ctx, this.mouse.x, this.mouse.y);
      }

      ctx.restore();
    }

    drawSkyAndBackground(ctx, cfg) {
      const grad = ctx.createLinearGradient(0, 0, 0, 340);
      grad.addColorStop(0, cfg.skyTop);
      grad.addColorStop(1, cfg.skyBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, 340);

      // Estrellas nocturnas o en modo Hiper-4D
      if (cfg.isNight || this.dimW === 1) {
        for (const s of this.stars) {
          const alpha = 0.4 + 0.6 * Math.abs(Math.sin(this.time * 2.2 + s.phase));
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
          ctx.fillRect(s.x, s.y, 2, 2);
        }
      }

      // Sol o Luna pixelada
      ctx.fillStyle = cfg.sunColor;
      ctx.fillRect(760, 44, 44, 44);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(754, 38, 56, 56);

      // Teseracto 4D vivo en el cielo
      this.tesseract.draw(ctx, 480, 92, 62, this.dimW === 1);

      // Nubes pixeladas
      ctx.fillStyle = cfg.isNight ? "rgba(130, 120, 210, 0.35)" : "rgba(255, 255, 255, 0.85)";
      for (const cl of this.clouds) {
        const cx = Math.round(cl.x);
        const cy = Math.round(cl.y);
        ctx.fillRect(cx, cy, cl.w, 14);
        ctx.fillRect(cx + 10, cy - 8, cl.w - 20, 8);
      }

      // Colinas lejanas
      ctx.fillStyle = cfg.isNight ? "#1b2845" : "#2b8a3e";
      ctx.fillRect(0, 290, CANVAS_W, 55);
      ctx.fillStyle = cfg.isNight ? "#22345c" : "#37b24d";
      for (let x = 0; x < CANVAS_W; x += 120) {
        ctx.fillRect(x + 15, 276, 80, 16);
      }

      // Valla blanca del jardín
      ctx.fillStyle = "#e9ecef";
      ctx.fillRect(105, 314, CANVAS_W - 115, 5);
      for (let x = 110; x < CANVAS_W; x += 24) {
        ctx.fillStyle = "#f8f9fa";
        ctx.fillRect(x, 296, 10, 36);
        ctx.fillStyle = "#ced4da";
        ctx.fillRect(x + 8, 296, 2, 36);
      }
    }

    drawGardenLanes(ctx) {
      const bandTops = [332, 396, 458];
      const bandHeights = [64, 62, 82];
      const colorsA = ["#2b9348", "#38b000", "#55d43f"];
      const colorsB = ["#24823d", "#309900", "#46bd31"];

      for (let lane = 0; lane < 3; lane++) {
        const top = bandTops[lane];
        const h = bandHeights[lane];
        const tileW = 48;
        for (let col = 0; col < Math.ceil(CANVAS_W / tileW); col++) {
          ctx.fillStyle = (col + lane) % 2 === 0 ? colorsA[lane] : colorsB[lane];
          ctx.fillRect(col * tileW, top, tileW, h);
        }

        // Resalte sutil del carril donde está el jugador
        if (this.hero.zLane === lane && this.state === "playing") {
          ctx.fillStyle = "rgba(56, 246, 255, 0.12)";
          ctx.fillRect(HOUSE_BREACH_X, top, CANVAS_W - HOUSE_BREACH_X, h);
        }
      }

      // Flores decorativas que se mecen
      for (const fl of this.flowers) {
        const fy = LANE_Y[fl.lane] - 10;
        const sway = Math.round(Math.sin(this.time * 3 + fl.x * 0.05) * 2);
        ctx.fillStyle = "#1b5e20";
        ctx.fillRect(fl.x, fy, 3, 8);
        ctx.fillStyle = fl.color;
        ctx.fillRect(fl.x - 2 + sway, fy - 4, 7, 5);
      }
    }

    drawHouse(ctx) {
      // Cuerpo de la casa en el lado izquierdo
      ctx.fillStyle = "#f4e1c1";
      ctx.fillRect(0, 260, 96, 265);
      ctx.fillStyle = "#d9be94";
      ctx.fillRect(82, 260, 14, 265);

      // Tejado rojo pixelado
      ctx.fillStyle = "#c92a2a";
      ctx.fillRect(0, 212, 108, 52);
      ctx.fillStyle = "#e03131";
      ctx.fillRect(0, 224, 102, 24);
      ctx.fillStyle = "#8a1c1c";
      ctx.fillRect(0, 256, 108, 8);

      // Chimenea + humo
      ctx.fillStyle = "#7f5539";
      ctx.fillRect(28, 184, 20, 30);
      const smokeOffset = Math.round((this.time * 18) % 24);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(32, 170 - smokeOffset, 10, 8);

      // Ventana iluminada
      ctx.fillStyle = "#3b2314";
      ctx.fillRect(20, 286, 36, 36);
      ctx.fillStyle = "#ffe066";
      ctx.fillRect(24, 290, 28, 28);
      ctx.fillStyle = "#3b2314";
      ctx.fillRect(37, 290, 2, 28);
      ctx.fillRect(24, 303, 28, 2);

      // Puerta de entrada
      ctx.fillStyle = "#6f4518";
      ctx.fillRect(36, 376, 44, 92);
      ctx.fillStyle = "#ffe066";
      ctx.fillRect(70, 420, 6, 6);

      // Línea sutil de defensa
      ctx.fillStyle = "rgba(255, 225, 77, 0.35)";
      ctx.fillRect(HOUSE_BREACH_X - 2, 332, 3, 208);
    }

    drawTombstones(ctx) {
      for (let lane = 0; lane < 3; lane++) {
        const y = LANE_Y[lane];
        if (this.tombFlashes[lane] > 0) {
          ctx.fillStyle = "rgba(56, 246, 255, 0.35)";
          ctx.fillRect(TOMB_X - 18, y - 36, 46, 40);
        }
        ctx.drawImage(this.sprites.tomb, TOMB_X - 12, y - 32);
      }
    }

    drawPlatforms(ctx, cfg) {
      for (const p of cfg.platforms) {
        const isHyperPlat = p.dimReq === 1;
        const active = !isHyperPlat || this.dimW === 1;

        if (!active) {
          // Silueta holográfica 4D cuando está en modo Solar
          ctx.save();
          ctx.strokeStyle = "rgba(56, 246, 255, 0.6)";
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 2;
          ctx.strokeRect(p.x, p.y, p.w, p.h);
          ctx.restore();
          continue;
        }

        // Plataforma sólida pixelada
        ctx.fillStyle = "#100c1c";
        ctx.fillRect(p.x - 2, p.y - 2, p.w + 4, p.h + 4);
        ctx.fillStyle = isHyperPlat ? "#3a0ca3" : "#8b5a2b";
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = isHyperPlat ? "#38f6ff" : "#59ff66";
        ctx.fillRect(p.x, p.y, p.w, 5);
      }
    }

    drawEntitiesSortedByDepth(ctx) {
      const renderList = [];

      // Héroe
      renderList.push({
        depth: this.hero.zVisual,
        draw: () => this.drawHero(ctx),
      });

      // Zombis
      for (const z of this.zombies) {
        renderList.push({
          depth: z.lane,
          draw: () => this.drawZombie(ctx, z),
        });
      }

      // Objetos coleccionables
      for (const pk of this.pickups) {
        renderList.push({
          depth: pk.lane,
          draw: () => this.drawPickup(ctx, pk),
        });
      }

      renderList.sort((a, b) => a.depth - b.depth);
      for (const item of renderList) item.draw();
    }

    drawHero(ctx) {
      const h = this.hero;
      const scale = LANE_SCALE[Math.round(h.zVisual)] || 1;

      // Sombra en el suelo
      const groundY = this.getInterpolatedGroundY(h.zVisual);
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(Math.round(h.x - 14), Math.round(groundY - 4), 28, 6);

      // Estelas 4D
      for (const af of h.afterimages) {
        ctx.save();
        ctx.globalAlpha = af.alpha * 0.65;
        ctx.fillStyle = "#38f6ff";
        ctx.fillRect(Math.round(af.x - 14), Math.round(af.y - 36), 28, 36);
        ctx.restore();
      }

      if (h.invulnTimer > 0 && Math.floor(this.time * 18) % 2 === 0) return;

      const sprite = !h.onGround
        ? this.sprites.heroJump
        : this.sprites.heroRun[Math.abs(h.vx) > 0 ? Math.floor(h.animTime) % 2 : 0];

      const drawW = Math.round(sprite.width * scale);
      const drawH = Math.round(sprite.height * scale);

      ctx.save();
      ctx.translate(Math.round(h.x), Math.round(h.y));
      ctx.scale(h.facing, 1);
      ctx.drawImage(sprite, Math.round(-drawW / 2), -drawH, drawW, drawH);

      // Cañón lanzasemillas
      ctx.fillStyle = "#2b9348";
      ctx.fillRect(8, -26, 12, 7);
      ctx.fillStyle = "#ffe14d";
      ctx.fillRect(18, -25, 4, 5);
      ctx.restore();
    }

    drawZombie(ctx, z) {
      const scale = LANE_SCALE[z.lane] || 1;
      const groundY = LANE_Y[z.lane];

      // Sombra
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(Math.round(z.x - z.w * 0.4), groundY - 4, Math.round(z.w * 0.8), 6);

      let sprite;
      if (z.type === "walker") sprite = this.sprites.walker[Math.floor(z.animTime) % 2];
      else if (z.type === "runner") sprite = this.sprites.runner[Math.floor(z.animTime) % 2];
      else if (z.type === "armored") sprite = this.sprites.armored[0];
      else if (z.type === "jumper") sprite = this.sprites.jumper[0];
      else if (z.type === "phantom4d") sprite = this.sprites.phantom4d[0];
      else sprite = this.sprites.boss[0];

      const dw = Math.round(sprite.width * scale);
      const dh = Math.round(sprite.height * scale);
      const bobY = Math.round(Math.sin(z.animTime * 2) * 1.5);

      ctx.save();
      if (z.type === "phantom4d" && this.dimW === 0 && Math.sin(z.phaseTimer * 3.2) < -0.2) {
        ctx.globalAlpha = 0.45;
      }
      if (z.hitFlash > 0) {
        ctx.filter = "brightness(2.2)";
      }

      ctx.drawImage(sprite, Math.round(z.x - dw / 2), Math.round(z.y - dh + bobY), dw, dh);
      ctx.restore();

      // Barra de vida si está dañado o es Jefe
      if (z.hp < z.maxHp || z.type === "boss") {
        const barW = z.type === "boss" ? 64 : 32;
        const bx = Math.round(z.x - barW / 2);
        const by = Math.round(z.y - dh - 10);
        ctx.fillStyle = "#100c1c";
        ctx.fillRect(bx - 1, by - 1, barW + 2, 6);
        ctx.fillStyle = z.type === "boss" ? "#ff4fd8" : "#59ff66";
        ctx.fillRect(bx, by, Math.max(0, Math.round((z.hp / z.maxHp) * barW)), 4);
      }
    }

    drawPickup(ctx, pk) {
      const py = Math.round(pk.y + Math.sin(pk.bob) * 4);
      const px = Math.round(pk.x);

      ctx.save();
      ctx.fillStyle = "#100c1c";
      ctx.fillRect(px - 11, py - 11, 22, 22);

      if (pk.kind === "SUN") {
        ctx.fillStyle = "#ffe14d";
        ctx.fillRect(px - 8, py - 8, 16, 16);
        ctx.fillStyle = "#fff9db";
        ctx.fillRect(px - 4, py - 4, 8, 8);
      } else if (pk.kind === "HEART") {
        ctx.fillStyle = "#ff4b5c";
        ctx.fillRect(px - 8, py - 7, 16, 14);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(px - 4, py - 4, 3, 3);
      } else if (pk.kind === "TRIPLE") {
        ctx.fillStyle = "#59ff66";
        ctx.fillRect(px - 8, py - 8, 16, 16);
        ctx.fillStyle = "#100c1c";
        ctx.fillRect(px - 5, py - 2, 3, 3);
        ctx.fillRect(px - 1, py - 5, 3, 3);
        ctx.fillRect(px + 3, py - 2, 3, 3);
      } else if (pk.kind === "FIRE") {
        ctx.fillStyle = "#ff6b1a";
        ctx.fillRect(px - 8, py - 8, 16, 16);
        ctx.fillStyle = "#ffe14d";
        ctx.fillRect(px - 4, py - 4, 8, 8);
      } else {
        ctx.fillStyle = "#38f6ff";
        ctx.fillRect(px - 8, py - 8, 16, 16);
        ctx.fillStyle = "#ff4fd8";
        ctx.fillRect(px - 4, py - 4, 8, 8);
      }
      ctx.restore();
    }

    drawProjectiles(ctx) {
      for (const pr of this.projectiles) {
        const px = Math.round(pr.x);
        const py = Math.round(pr.y);
        const r = pr.radius;

        ctx.fillStyle = "#100c1c";
        ctx.fillRect(px - r - 1, py - r - 1, (r + 1) * 2, (r + 1) * 2);

        if (pr.weapon === "FIRE") {
          ctx.fillStyle = "#ff5400";
          ctx.fillRect(px - r, py - r, r * 2, r * 2);
          ctx.fillStyle = "#ffe14d";
          ctx.fillRect(px - 2, py - 2, 4, 4);
        } else if (pr.weapon === "CHRONO") {
          ctx.fillStyle = "#38f6ff";
          ctx.fillRect(px - r, py - r, r * 2, r * 2);
          ctx.fillStyle = "#ff4fd8";
          ctx.fillRect(px - 2, py - 2, 4, 4);
        } else {
          ctx.fillStyle = "#70ff4d";
          ctx.fillRect(px - r, py - r, r * 2, r * 2);
          ctx.fillStyle = "#d8ffbd";
          ctx.fillRect(px - 2, py - 2, 4, 4);
        }
      }
    }

    drawParticlesAndTexts(ctx) {
      for (const pt of this.particles) {
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (pt.kind === "ring") {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
        }
        ctx.restore();
      }

      ctx.save();
      ctx.font = "900 14px 'Courier New', monospace";
      ctx.textAlign = "center";
      for (const ft of this.floatingTexts) {
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.fillStyle = "#090614";
        ctx.fillText(ft.text, Math.round(ft.x) + 2, Math.round(ft.y) + 2);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
      }
      ctx.restore();
    }

    drawHyperOverlay(ctx) {
      ctx.save();
      ctx.strokeStyle = "rgba(56, 246, 255, 0.14)";
      ctx.lineWidth = 1;
      for (let x = 0; x < CANVAS_W; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_H);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(255, 79, 216, 0.45)";
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, CANVAS_W - 4, CANVAS_H - 4);
      ctx.restore();
    }

    drawCrosshair(ctx, mx, my) {
      const x = Math.round(mx);
      const y = Math.round(my);
      ctx.save();
      ctx.fillStyle = "#100c1c";
      ctx.fillRect(x - 8, y - 2, 16, 4);
      ctx.fillRect(x - 2, y - 8, 4, 16);
      ctx.fillStyle = this.dimW === 1 ? "#38f6ff" : "#ffe14d";
      ctx.fillRect(x - 7, y - 1, 14, 2);
      ctx.fillRect(x - 1, y - 7, 2, 14);
      ctx.restore();
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    window.__plantas4DGame = new Plantas4DGame();
  });
})();
