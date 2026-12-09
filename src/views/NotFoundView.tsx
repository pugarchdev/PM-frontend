import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass, RotateCcw, Sparkles, Waves } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  gold: boolean;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface WaveColumn {
  targetHeight: number;
  height: number;
  velocity: number;
}

interface Droplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Bubble {
  x: number;
  y: number;
  vy: number;
  r: number;
  wobble: number;
  alpha: number;
}

interface Fish {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseSpeed: number;
  size: number;
  tailPhase: number;
  bodyColor: string;
  accentColor: string;
  scaredTimer: number;
}

interface SeaStar {
  xFrac: number;
  yOffset: number;
  size: number;
  rot: number;
  phase: number;
  color: string;
}

interface DriftStar {
  x: number;
  y: number;
  vy: number;
  bobPhase: number;
  r: number;
  settled: boolean;
  pulse: number;
}

interface SparkleBurst {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
}

interface DigitBody {
  char: '4' | '0';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angVel: number;
  radius: number;
  isDragging: boolean;
  wasInWater: boolean;
  dragOffsetX: number;
  dragOffsetY: number;
  lastPointerX: number;
  lastPointerY: number;
  throwVx: number;
  throwVy: number;
}

const COLUMN_COUNT = 104;
const SPRING_K = 0.026;
const DAMPING = 0.036;
const SPREAD = 0.24;
const GRAVITY = 0.48;

export const NotFoundView: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser, isSuperAdmin } = useAuth();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [starsCaught, setStarsCaught] = useState(0);
  const [splashCount, setSplashCount] = useState(0);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [cursorMode, setCursorMode] = useState<'default' | 'grab' | 'grabbing'>('default');
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Mutable simulation state stored in ref for 60fps loop without React re-renders
  const simRef = useRef<{
    width: number;
    height: number;
    waterTop: number;
    time: number;
    stars: Star[];
    shootingStars: ShootingStar[];
    columns: WaveColumn[];
    droplets: Droplet[];
    bubbles: Bubble[];
    fishes: Fish[];
    seaStars: SeaStar[];
    driftStars: DriftStar[];
    sparkles: SparkleBurst[];
    digits: DigitBody[];
    activeDigitIndex: number | null;
    isPointerWaterDragging: boolean;
    lastWaterX: number;
    lastWaterY: number;
    nextDriftStarTimer: number;
    nextShootingStarTimer: number;
  } | null>(null);

  const primaryCta = !currentUser
    ? { label: 'Back to Sign In', path: '/login' }
    : isSuperAdmin
      ? { label: 'Return to Companies', path: '/super-admin/companies' }
      : { label: 'Return to Workspace', path: '/' };

  const initDigits = useCallback((w: number, h: number): DigitBody[] => {
    const waterTop = h * 0.56;
    const spacing = Math.min(138, Math.max(82, w * 0.14));
    const cx = w * 0.5;
    const radius = Math.min(54, Math.max(36, w * 0.055));
    const chars: Array<'4' | '0'> = ['4', '0', '4'];
    return chars.map((char, idx) => ({
      char,
      x: cx + (idx - 1) * spacing,
      y: waterTop - radius * 0.25 + (idx === 1 ? -10 : 4),
      vx: 0,
      vy: 0,
      angle: (idx - 1) * 0.06,
      angVel: 0,
      radius,
      isDragging: false,
      wasInWater: true,
      dragOffsetX: 0,
      dragOffsetY: 0,
      lastPointerX: 0,
      lastPointerY: 0,
      throwVx: 0,
      throwVy: 0,
    }));
  }, []);

  const handleReset = useCallback(() => {
    setStarsCaught(0);
    setSplashCount(0);
    const sim = simRef.current;
    if (!sim) return;
    sim.digits = initDigits(sim.width, sim.height);
    sim.activeDigitIndex = null;
    sim.columns.forEach((col) => {
      col.height = sim.waterTop;
      col.targetHeight = sim.waterTop;
      col.velocity = 0;
    });
    sim.droplets = [];
    sim.sparkles = [];
  }, [initDigits]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let disposed = false;

    const createStars = (w: number, h: number): Star[] => {
      const count = 78;
      const list: Star[] = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: Math.random() * w,
          y: Math.random() * (h * 0.52),
          r: 0.7 + Math.random() * 1.6,
          phase: Math.random() * Math.PI * 2,
          speed: 0.015 + Math.random() * 0.035,
          gold: Math.random() < 0.28,
        });
      }
      return list;
    };

    const createFishes = (w: number, h: number, waterTop: number): Fish[] => {
      const palette = [
        { body: '#D49446', accent: '#F5F1F4' },
        { body: '#A8245B', accent: '#E0A458' },
        { body: '#D84326', accent: '#F5F1F4' },
        { body: '#BC8341', accent: '#F5F1F4' },
      ];
      const count = 8;
      const fishes: Fish[] = [];
      for (let i = 0; i < count; i++) {
        const colors = palette[i % palette.length];
        const dir = Math.random() < 0.5 ? 1 : -1;
        const baseSpeed = (0.45 + Math.random() * 0.65) * dir;
        fishes.push({
          x: Math.random() * w,
          y: waterTop + 45 + Math.random() * Math.max(60, h - waterTop - 95),
          vx: baseSpeed,
          vy: 0,
          baseSpeed,
          size: 11 + Math.random() * 10,
          tailPhase: Math.random() * Math.PI * 2,
          bodyColor: colors.body,
          accentColor: colors.accent,
          scaredTimer: 0,
        });
      }
      return fishes;
    };

    const createSeaStars = (): SeaStar[] => [
      { xFrac: 0.16, yOffset: 34, size: 13, rot: 0.3, phase: 0.2, color: '#D49446' },
      { xFrac: 0.52, yOffset: 24, size: 11, rot: -0.4, phase: 1.9, color: '#A8245B' },
      { xFrac: 0.83, yOffset: 38, size: 14, rot: 0.8, phase: 3.4, color: '#D84326' },
    ];

    const createDriftStar = (w: number): DriftStar => ({
      x: Math.max(48, Math.min(w - 48, 60 + Math.random() * (w - 120))),
      y: -24,
      vy: 1.1 + Math.random() * 0.7,
      bobPhase: Math.random() * Math.PI * 2,
      r: 12,
      settled: false,
      pulse: Math.random() * Math.PI * 2,
    });

    const setupSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const waterTop = h * 0.56;
      if (!simRef.current) {
        const columns: WaveColumn[] = Array.from({ length: COLUMN_COUNT }, () => ({
          targetHeight: waterTop,
          height: waterTop,
          velocity: 0,
        }));
        simRef.current = {
          width: w,
          height: h,
          waterTop,
          time: 0,
          stars: createStars(w, h),
          shootingStars: [],
          columns,
          droplets: [],
          bubbles: Array.from({ length: 14 }, () => ({
            x: Math.random() * w,
            y: waterTop + Math.random() * (h - waterTop),
            vy: 0.35 + Math.random() * 0.6,
            r: 1.5 + Math.random() * 2.5,
            wobble: Math.random() * Math.PI * 2,
            alpha: 0.25 + Math.random() * 0.35,
          })),
          fishes: createFishes(w, h, waterTop),
          seaStars: createSeaStars(),
          driftStars: [createDriftStar(w)],
          sparkles: [],
          digits: initDigits(w, h),
          activeDigitIndex: null,
          isPointerWaterDragging: false,
          lastWaterX: 0,
          lastWaterY: 0,
          nextDriftStarTimer: 160,
          nextShootingStarTimer: 220,
        };
      } else {
        const sim = simRef.current;
        const prevW = sim.width || w;
        sim.width = w;
        sim.height = h;
        sim.waterTop = waterTop;
        sim.stars = createStars(w, h);
        sim.columns.forEach((col) => {
          col.targetHeight = waterTop;
          col.height = waterTop;
          col.velocity = 0;
        });
        sim.digits.forEach((d) => {
          d.x = (d.x / prevW) * w;
          d.x = Math.max(d.radius + 8, Math.min(w - d.radius - 8, d.x));
          d.y = Math.min(h - d.radius - 12, d.y);
        });
      }
    };

    setupSize();
    window.addEventListener('resize', setupSize);

    const getWaveHeightAt = (x: number): { y: number; slope: number } => {
      const sim = simRef.current!;
      const colW = sim.width / (COLUMN_COUNT - 1);
      const exactIdx = Math.max(0, Math.min(COLUMN_COUNT - 1, x / colW));
      const i0 = Math.floor(exactIdx);
      const i1 = Math.min(COLUMN_COUNT - 1, i0 + 1);
      const frac = exactIdx - i0;
      const y = sim.columns[i0].height * (1 - frac) + sim.columns[i1].height * frac;
      const left = sim.columns[Math.max(0, i0 - 1)].height;
      const right = sim.columns[Math.min(COLUMN_COUNT - 1, i0 + 1)].height;
      const slope = (right - left) / (colW * 2);
      return { y, slope };
    };

    const triggerSplash = (x: number, strength: number, countSplashMetric = false) => {
      const sim = simRef.current;
      if (!sim) return;
      const colW = sim.width / (COLUMN_COUNT - 1);
      const centerIdx = Math.round(x / colW);
      const radiusCols = 4;
      for (let i = centerIdx - radiusCols; i <= centerIdx + radiusCols; i++) {
        if (i >= 0 && i < COLUMN_COUNT) {
          const dist = Math.abs(i - centerIdx);
          const falloff = 1 - dist / (radiusCols + 1);
          sim.columns[i].velocity += strength * falloff;
        }
      }

      // Spawn glowing droplets
      const dropletCount = Math.min(18, Math.max(5, Math.floor(Math.abs(strength) * 0.9)));
      const { y: surfaceY } = getWaveHeightAt(x);
      for (let i = 0; i < dropletCount; i++) {
        const spread = (Math.random() - 0.5) * 6;
        const up = -(2.5 + Math.random() * Math.min(7.5, Math.abs(strength) * 0.38));
        sim.droplets.push({
          x: x + (Math.random() - 0.5) * 20,
          y: surfaceY - 2,
          vx: spread,
          vy: up,
          r: 1.6 + Math.random() * 2.8,
          life: 0,
          maxLife: 34 + Math.random() * 20,
          color: Math.random() < 0.5 ? '#D49446' : '#A8245B',
        });
      }

      // Scare nearby fish
      sim.fishes.forEach((f) => {
        const dx = f.x - x;
        const dy = f.y - surfaceY;
        if (Math.hypot(dx, dy) < 190) {
          f.scaredTimer = 55;
          const awayDir = dx >= 0 ? 1 : -1;
          f.vx = awayDir * (3.6 + Math.random() * 1.4);
          f.vy = (Math.random() - 0.5) * 1.8;
          for (let b = 0; b < 3; b++) {
            sim.bubbles.push({
              x: f.x + (Math.random() - 0.5) * 10,
              y: f.y + (Math.random() - 0.5) * 6,
              vy: 0.8 + Math.random() * 0.7,
              r: 1.5 + Math.random() * 2,
              wobble: Math.random() * Math.PI * 2,
              alpha: 0.6,
            });
          }
        }
      });

      if (countSplashMetric) {
        setSplashCount((c) => c + 1);
      }
    };

    const collectDriftStar = (starIndex: number) => {
      const sim = simRef.current;
      if (!sim) return;
      const star = sim.driftStars[starIndex];
      if (!star) return;
      for (let i = 0; i < 16; i++) {
        const angle = (Math.PI * 2 * i) / 16 + Math.random() * 0.2;
        const speed = 1.6 + Math.random() * 3.4;
        sim.sparkles.push({
          x: star.x,
          y: star.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: 1.8 + Math.random() * 2.4,
          life: 0,
          maxLife: 28 + Math.random() * 14,
          color: i % 2 === 0 ? '#D49446' : '#F5F1F4',
        });
      }
      sim.driftStars.splice(starIndex, 1);
      setStarsCaught((s) => s + 1);
    };

    const onPointerDown = (e: PointerEvent) => {
      const sim = simRef.current;
      if (!sim) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      setHasInteracted(true);

      // 1. Check digits top-down (reverse order)
      for (let i = sim.digits.length - 1; i >= 0; i--) {
        const d = sim.digits[i];
        if (Math.hypot(px - d.x, py - d.y) <= d.radius + 12) {
          d.isDragging = true;
          d.dragOffsetX = d.x - px;
          d.dragOffsetY = d.y - py;
          d.lastPointerX = px;
          d.lastPointerY = py;
          d.throwVx = 0;
          d.throwVy = 0;
          sim.activeDigitIndex = i;
          setCursorMode('grabbing');
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            // ignore synthetic events
          }
          return;
        }
      }

      // 2. Check direct tap on a Drift Star
      for (let i = sim.driftStars.length - 1; i >= 0; i--) {
        const st = sim.driftStars[i];
        if (Math.hypot(px - st.x, py - st.y) <= st.r + 18) {
          collectDriftStar(i);
          return;
        }
      }

      // 3. Otherwise disturb water / scare nearby fish
      const { y: surfaceY } = getWaveHeightAt(px);
      if (py >= surfaceY - 40) {
        sim.isPointerWaterDragging = true;
        sim.lastWaterX = px;
        sim.lastWaterY = py;
        triggerSplash(px, 14, true);
      } else {
        // Gentle ripple even on sky tap if near horizon
        triggerSplash(px, 6, false);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const sim = simRef.current;
      if (!sim) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      if (sim.activeDigitIndex !== null) {
        const d = sim.digits[sim.activeDigitIndex];
        const nextX = Math.max(d.radius + 8, Math.min(sim.width - d.radius - 8, px + d.dragOffsetX));
        const nextY = Math.max(d.radius + 8, Math.min(sim.height - d.radius - 8, py + d.dragOffsetY));
        d.throwVx = (px - d.lastPointerX) * 0.65;
        d.throwVy = (py - d.lastPointerY) * 0.65;
        d.lastPointerX = px;
        d.lastPointerY = py;
        d.x = nextX;
        d.y = nextY;
        d.vx = 0;
        d.vy = 0;
        d.angle = Math.max(-0.35, Math.min(0.35, d.throwVx * 0.03));
        return;
      }

      if (sim.isPointerWaterDragging) {
        const speed = Math.hypot(px - sim.lastWaterX, py - sim.lastWaterY);
        if (speed > 6) {
          triggerSplash(px, Math.min(18, 6 + speed * 0.25), false);
          sim.lastWaterX = px;
          sim.lastWaterY = py;
        }
        return;
      }

      // Hover cursor check
      const overDigit = sim.digits.some(
        (d) => Math.hypot(px - d.x, py - d.y) <= d.radius + 10
      );
      setCursorMode(overDigit ? 'grab' : 'default');
    };

    const onPointerUp = (e: PointerEvent) => {
      const sim = simRef.current;
      if (!sim) return;
      if (sim.activeDigitIndex !== null) {
        const d = sim.digits[sim.activeDigitIndex];
        d.isDragging = false;
        d.vx = Math.max(-18, Math.min(18, d.throwVx));
        d.vy = Math.max(-18, Math.min(18, d.throwVy));
        sim.activeDigitIndex = null;
        setCursorMode('grab');
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
      sim.isPointerWaterDragging = false;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const drawStarShape = (
      cx: number,
      cy: number,
      spikes: number,
      outerR: number,
      innerR: number,
      rot: number
    ) => {
      let angle = rot - Math.PI / 2;
      const step = Math.PI / spikes;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        angle += step;
      }
      ctx.closePath();
    };

    const tick = () => {
      if (disposed) return;
      const sim = simRef.current;
      if (!sim) {
        animId = requestAnimationFrame(tick);
        return;
      }

      const { width: w, height: h, waterTop } = sim;
      sim.time += 1;

      // ─── 1. Update 1D Spring-Wave Physics ──────────────────────────────────
      // Ambient gentle swell on edge columns
      const ambientWave = Math.sin(sim.time * 0.032) * 0.22;
      sim.columns[1].velocity += ambientWave;
      sim.columns[COLUMN_COUNT - 2].velocity += Math.cos(sim.time * 0.027) * 0.18;

      for (let i = 0; i < COLUMN_COUNT; i++) {
        const col = sim.columns[i];
        const displacement = col.height - col.targetHeight;
        const accel = -SPRING_K * displacement - DAMPING * col.velocity;
        col.velocity += accel;
        col.height += col.velocity;
      }

      const leftDeltas = new Float32Array(COLUMN_COUNT);
      const rightDeltas = new Float32Array(COLUMN_COUNT);
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < COLUMN_COUNT; i++) {
          if (i > 0) {
            leftDeltas[i] = SPREAD * (sim.columns[i].height - sim.columns[i - 1].height);
            sim.columns[i - 1].velocity += leftDeltas[i];
          }
          if (i < COLUMN_COUNT - 1) {
            rightDeltas[i] = SPREAD * (sim.columns[i].height - sim.columns[i + 1].height);
            sim.columns[i + 1].velocity += rightDeltas[i];
          }
        }
        for (let i = 0; i < COLUMN_COUNT; i++) {
          if (i > 0) sim.columns[i - 1].height += leftDeltas[i];
          if (i < COLUMN_COUNT - 1) sim.columns[i + 1].height += rightDeltas[i];
        }
      }

      // ─── 2. Update Digits (Buoyancy, Gravity, Toss, Collisions) ────────────
      sim.digits.forEach((d) => {
        if (!d.isDragging) {
          const { y: surfY, slope } = getWaveHeightAt(d.x);
          const inWater = d.y + d.radius * 0.45 > surfY;

          if (inWater && !d.wasInWater) {
            const impact = Math.min(26, Math.max(6, Math.abs(d.vy) * 2.1));
            triggerSplash(d.x, impact, true);
          }
          d.wasInWater = inWater;

          if (inWater) {
            // Archimedes buoyancy + water drag + wave slope tilt
            const submerged = Math.min(2.2, (d.y + d.radius * 0.45 - surfY) / d.radius);
            const buoyancy = -GRAVITY * 1.85 * submerged;
            d.vy += GRAVITY + buoyancy;
            d.vy *= 0.89;
            d.vx *= 0.94;
            const targetAngle = Math.atan(slope) * 0.85;
            d.angVel += (targetAngle - d.angle) * 0.09;
            d.angVel *= 0.82;
            d.angle += d.angVel;
          } else {
            d.vy += GRAVITY;
            d.vx *= 0.995;
            d.angle += d.vx * 0.008;
            d.angle *= 0.985;
          }

          d.x += d.vx;
          d.y += d.vy;

          // Viewport horizontal soft wall bounce
          if (d.x < d.radius + 8) {
            d.x = d.radius + 8;
            d.vx = Math.abs(d.vx) * 0.65;
          } else if (d.x > w - d.radius - 8) {
            d.x = w - d.radius - 8;
            d.vx = -Math.abs(d.vx) * 0.65;
          }
          // Seabed floor bounce
          if (d.y > h - d.radius - 10) {
            d.y = h - d.radius - 10;
            d.vy = -Math.abs(d.vy) * 0.45;
          }
        } else {
          const { y: surfY } = getWaveHeightAt(d.x);
          d.wasInWater = d.y + d.radius * 0.45 > surfY;
        }
      });

      // ─── 3. Update Drift Stars & Digit/Star Catch Check ───────────────────
      sim.nextDriftStarTimer -= 1;
      if (sim.nextDriftStarTimer <= 0 && sim.driftStars.length < 3) {
        sim.driftStars.push(createDriftStar(w));
        sim.nextDriftStarTimer = 190 + Math.random() * 140;
      }

      for (let i = sim.driftStars.length - 1; i >= 0; i--) {
        const st = sim.driftStars[i];
        st.pulse += 0.07;
        st.bobPhase += 0.04;
        const { y: surfY } = getWaveHeightAt(st.x);
        if (!st.settled) {
          st.y += st.vy;
          if (st.y >= surfY + 10) {
            st.settled = true;
            triggerSplash(st.x, 5, false);
          }
        } else {
          st.y = surfY + 12 + Math.sin(st.bobPhase) * 6;
        }

        // Check collision with any digit
        const hit = sim.digits.some(
          (d) => Math.hypot(d.x - st.x, d.y - st.y) <= d.radius + st.r + 4
        );
        if (hit) {
          collectDriftStar(i);
        }
      }

      // ─── 4. Update Droplets, Bubbles, Sparkles, Shooting Stars, Fish ─────
      for (let i = sim.droplets.length - 1; i >= 0; i--) {
        const dr = sim.droplets[i];
        dr.vy += 0.25;
        dr.x += dr.vx;
        dr.y += dr.vy;
        dr.life += 1;
        if (dr.life >= dr.maxLife) sim.droplets.splice(i, 1);
      }

      for (let i = sim.sparkles.length - 1; i >= 0; i--) {
        const sp = sim.sparkles[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.94;
        sp.vy *= 0.94;
        sp.life += 1;
        if (sp.life >= sp.maxLife) sim.sparkles.splice(i, 1);
      }

      sim.bubbles.forEach((b) => {
        b.wobble += 0.06;
        b.x += Math.sin(b.wobble) * 0.35;
        b.y -= b.vy;
        const { y: surfY } = getWaveHeightAt(b.x);
        if (b.y <= surfY + 4) {
          b.x = Math.random() * w;
          b.y = h - 10 - Math.random() * 30;
        }
      });

      sim.fishes.forEach((f) => {
        f.tailPhase += f.scaredTimer > 0 ? 0.45 : 0.16;
        if (f.scaredTimer > 0) {
          f.scaredTimer -= 1;
          f.vx *= 0.97;
          f.vy *= 0.95;
          if (f.scaredTimer === 0) {
            const dir = f.vx >= 0 ? 1 : -1;
            f.vx = Math.abs(f.baseSpeed) * dir;
            f.vy = 0;
          }
        } else {
          f.vy = Math.sin(sim.time * 0.03 + f.tailPhase * 0.2) * 0.15;
        }
        f.x += f.vx;
        f.y += f.vy;

        const { y: surfY } = getWaveHeightAt(f.x);
        const minY = surfY + 26;
        const maxY = h - 24;
        if (f.y < minY) f.y = minY;
        if (f.y > maxY) f.y = maxY;

        if (f.x < -30) f.x = w + 30;
        if (f.x > w + 30) f.x = -30;
      });

      sim.nextShootingStarTimer -= 1;
      if (sim.nextShootingStarTimer <= 0) {
        sim.shootingStars.push({
          x: Math.random() * w * 0.8 + w * 0.1,
          y: Math.random() * (h * 0.25) + 12,
          vx: (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 4),
          vy: 2 + Math.random() * 2,
          life: 0,
          maxLife: 28,
        });
        sim.nextShootingStarTimer = 240 + Math.random() * 260;
      }
      for (let i = sim.shootingStars.length - 1; i >= 0; i--) {
        const ss = sim.shootingStars[i];
        ss.x += ss.vx;
        ss.y += ss.vy;
        ss.life += 1;
        if (ss.life >= ss.maxLife) sim.shootingStars.splice(i, 1);
      }

      // ─── RENDER ────────────────────────────────────────────────────────────
      // A. Twilight Sky Gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, waterTop + 30);
      skyGrad.addColorStop(0, '#09070B');
      skyGrad.addColorStop(0.55, '#1B1024');
      skyGrad.addColorStop(0.84, '#4B0E3A');
      skyGrad.addColorStop(1, '#7D1E4B');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // Soft Sunset Horizon Band
      const horizonGlow = ctx.createRadialGradient(
        w * 0.5,
        waterTop + 8,
        20,
        w * 0.5,
        waterTop + 8,
        Math.max(w * 0.65, 420)
      );
      horizonGlow.addColorStop(0, 'rgba(212, 148, 70, 0.28)');
      horizonGlow.addColorStop(0.35, 'rgba(216, 67, 38, 0.20)');
      horizonGlow.addColorStop(0.7, 'rgba(168, 36, 91, 0.14)');
      horizonGlow.addColorStop(1, 'rgba(9, 7, 11, 0)');
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, w, waterTop + 60);

      // B. Twinkling Stars
      sim.stars.forEach((st) => {
        st.phase += st.speed;
        const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(st.phase));
        ctx.fillStyle = st.gold
          ? `rgba(212, 148, 70, ${alpha})`
          : `rgba(245, 241, 244, ${alpha})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Shooting stars
      sim.shootingStars.forEach((ss) => {
        const alpha = 1 - ss.life / ss.maxLife;
        const grad = ctx.createLinearGradient(ss.x, ss.y, ss.x - ss.vx * 6, ss.y - ss.vy * 6);
        grad.addColorStop(0, `rgba(245, 241, 244, ${alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(212, 148, 70, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ss.x, ss.y);
        ctx.lineTo(ss.x - ss.vx * 6, ss.y - ss.vy * 6);
        ctx.stroke();
      });

      // C. Back Wave Layer (Deeper Plum Parallax Sine)
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 18) {
        const y =
          waterTop -
          12 +
          Math.sin(x * 0.011 + sim.time * 0.022) * 7 +
          Math.cos(x * 0.023 - sim.time * 0.016) * 4;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = '#1E0B1F';
      ctx.fill();

      // D. Build Foreground Spring-Wave Water Polygon
      const buildWaterPath = () => {
        const colW = w / (COLUMN_COUNT - 1);
        ctx.beginPath();
        ctx.moveTo(0, sim.columns[0].height);
        for (let i = 0; i < COLUMN_COUNT - 1; i++) {
          const x0 = i * colW;
          const y0 = sim.columns[i].height;
          const x1 = (i + 1) * colW;
          const y1 = sim.columns[i + 1].height;
          const cx = (x0 + x1) * 0.5;
          const cy = (y0 + y1) * 0.5;
          ctx.quadraticCurveTo(x0, y0, cx, cy);
        }
        ctx.lineTo(w, sim.columns[COLUMN_COUNT - 1].height);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
      };

      // Draw Foreground Water Body
      buildWaterPath();
      const waterGrad = ctx.createLinearGradient(0, waterTop - 20, 0, h);
      waterGrad.addColorStop(0, 'rgba(168, 36, 91, 0.36)');
      waterGrad.addColorStop(0.28, 'rgba(75, 14, 58, 0.72)');
      waterGrad.addColorStop(0.75, 'rgba(18, 14, 21, 0.94)');
      waterGrad.addColorStop(1, '#09070B');
      ctx.fillStyle = waterGrad;
      ctx.fill();

      // E. Underwater Life Clipped Strictly Inside Foreground Water Polygon
      ctx.save();
      buildWaterPath();
      ctx.clip();

      // Sea-stars near seabed
      sim.seaStars.forEach((ss) => {
        const sx = ss.xFrac * w;
        const sy = h - ss.yOffset + Math.sin(sim.time * 0.02 + ss.phase) * 2;
        ctx.save();
        ctx.globalAlpha = 0.62;
        ctx.fillStyle = ss.color;
        ctx.shadowColor = ss.color;
        ctx.shadowBlur = 10;
        drawStarShape(sx, sy, 5, ss.size, ss.size * 0.45, ss.rot);
        ctx.fill();
        ctx.restore();
      });

      // Rising micro-bubbles
      sim.bubbles.forEach((b) => {
        ctx.fillStyle = `rgba(245, 241, 244, ${b.alpha})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Swimming stylized glowing fish
      sim.fishes.forEach((f) => {
        const dir = f.vx >= 0 ? 1 : -1;
        const tailWag = Math.sin(f.tailPhase) * (f.size * 0.36);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(dir, 1);

        ctx.shadowColor = f.bodyColor;
        ctx.shadowBlur = 10;

        // Tail fin
        ctx.fillStyle = f.accentColor;
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.moveTo(-f.size * 0.6, 0);
        ctx.lineTo(-f.size * 1.25, -f.size * 0.42 + tailWag * 0.5);
        ctx.lineTo(-f.size * 1.25, f.size * 0.42 + tailWag * 0.5);
        ctx.closePath();
        ctx.fill();

        // Body
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = f.bodyColor;
        ctx.beginPath();
        ctx.ellipse(0, 0, f.size * 0.75, f.size * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();

        // Eye
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#09070B';
        ctx.beginPath();
        ctx.arc(f.size * 0.35, -f.size * 0.08, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      ctx.restore();

      // F. Specular Glowing Crest Line Along Foreground Water Surface
      ctx.save();
      const colW = w / (COLUMN_COUNT - 1);
      ctx.beginPath();
      ctx.moveTo(0, sim.columns[0].height);
      for (let i = 0; i < COLUMN_COUNT - 1; i++) {
        const x0 = i * colW;
        const y0 = sim.columns[i].height;
        const x1 = (i + 1) * colW;
        const y1 = sim.columns[i + 1].height;
        ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
      }
      ctx.lineTo(w, sim.columns[COLUMN_COUNT - 1].height);
      const crestGrad = ctx.createLinearGradient(0, 0, w, 0);
      crestGrad.addColorStop(0, 'rgba(168, 36, 91, 0.75)');
      crestGrad.addColorStop(0.5, 'rgba(212, 148, 70, 0.95)');
      crestGrad.addColorStop(1, 'rgba(168, 36, 91, 0.75)');
      ctx.strokeStyle = crestGrad;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = 'rgba(212, 148, 70, 0.6)';
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.restore();

      // G. Drift Stars (Gamification Targets)
      sim.driftStars.forEach((st) => {
        const glowR = st.r + Math.sin(st.pulse) * 2.5;
        ctx.save();
        ctx.shadowColor = '#D49446';
        ctx.shadowBlur = 18;
        ctx.fillStyle = '#E0A458';
        drawStarShape(st.x, st.y, 5, glowR, glowR * 0.45, st.pulse * 0.25);
        ctx.fill();
        ctx.fillStyle = '#F5F1F4';
        drawStarShape(st.x, st.y, 5, glowR * 0.45, glowR * 0.2, st.pulse * 0.25);
        ctx.fill();
        ctx.restore();
      });

      // H. Buoyant Draggable 4, 0, 4 Digits + Subtle Water Reflection
      sim.digits.forEach((d) => {
        const { y: surfY } = getWaveHeightAt(d.x);
        const fontSize = Math.round(d.radius * 2.05);

        // Reflection underneath when near water
        if (d.y > surfY - d.radius * 2.1) {
          ctx.save();
          ctx.translate(d.x, surfY + (surfY - d.y) * 0.25 + d.radius * 0.65);
          ctx.scale(1, -0.45);
          ctx.rotate(-d.angle);
          ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(212, 148, 70, 0.16)';
          ctx.fillText(d.char, 0, 0);
          ctx.restore();
        }

        // Main sculpted digit
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.angle);
        if (d.isDragging) ctx.scale(1.06, 1.06);

        ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const textGrad = ctx.createLinearGradient(0, -d.radius, 0, d.radius);
        textGrad.addColorStop(0, '#F5F1F4');
        textGrad.addColorStop(0.55, '#E0A458');
        textGrad.addColorStop(1, '#A8245B');

        ctx.shadowColor = d.isDragging
          ? 'rgba(212, 148, 70, 0.72)'
          : 'rgba(168, 36, 91, 0.48)';
        ctx.shadowBlur = d.isDragging ? 26 : 16;
        ctx.fillStyle = textGrad;
        ctx.fillText(d.char, 0, 0);

        ctx.shadowBlur = 0;
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(245, 241, 244, 0.42)';
        ctx.strokeText(d.char, 0, 0);
        ctx.restore();
      });

      // I. Droplets & Sparkle Bursts
      sim.droplets.forEach((dr) => {
        const alpha = 1 - dr.life / dr.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = dr.color;
        ctx.beginPath();
        ctx.arc(dr.x, dr.y, dr.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      sim.sparkles.forEach((sp) => {
        const alpha = 1 - sp.life / sp.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = sp.color;
        ctx.shadowColor = sp.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', setupSize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [initDigits, reducedMotion]);

  return (
    <div
      data-theme="dark"
      className="relative min-h-[100dvh] w-full overflow-hidden bg-canvas select-none"
    >
      {reducedMotion ? (
        /* Calm static twilight ocean scene for prefers-reduced-motion */
        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col justify-between pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, #09070B 0%, #1B1024 34%, #4B0E3A 56%, #1E0B1F 62%, #09070B 100%)',
          }}
        >
          <div className="flex-1 flex items-end justify-center pb-8">
            <div className="flex items-center gap-6 sm:gap-10 font-display font-extrabold text-7xl sm:text-8xl tracking-tight">
              <span className="text-ink drop-shadow-[0_0_18px_rgba(168,36,91,0.45)]">4</span>
              <span className="text-accent drop-shadow-[0_0_18px_rgba(212,148,70,0.45)]">0</span>
              <span className="text-ink drop-shadow-[0_0_18px_rgba(168,36,91,0.45)]">4</span>
            </div>
          </div>
          <div
            className="h-[42%] w-full border-t-2 border-accent/60"
            style={{
              background:
                'linear-gradient(180deg, rgba(168,36,91,0.28) 0%, rgba(75,14,58,0.65) 45%, #09070B 100%)',
            }}
          />
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 w-full h-full touch-none ${
            cursorMode === 'grabbing'
              ? 'cursor-grabbing'
              : cursorMode === 'grab'
                ? 'cursor-grab'
                : 'cursor-default'
          }`}
        />
      )}

      {/* Top-Right Mini-Game Score HUD */}
      {!reducedMotion && (
        <div className="pointer-events-none fixed top-4 right-4 z-20 flex items-center gap-2">
          <div className="pointer-events-auto flex items-center gap-3 px-3.5 py-2 rounded-xl bg-surface/75 backdrop-blur-md border border-line/80 text-xs font-medium text-ink shadow-lg">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              <span className="text-muted">Stars:</span>
              <strong className="text-ink font-semibold">{starsCaught}</strong>
            </span>
            <span className="h-3.5 w-px bg-line" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Waves className="w-3.5 h-3.5 text-brand-hover" />
              <span className="text-muted">Splashes:</span>
              <strong className="text-ink font-semibold">{splashCount}</strong>
            </span>
            <button
              type="button"
              onClick={handleReset}
              title="Reset digits & score"
              aria-label="Reset digits and score"
              className="ml-1 p-1 rounded-lg text-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking Top-Center Executive HUD Card */}
      <div className="pointer-events-none relative z-10 flex flex-col items-center pt-16 sm:pt-10 px-4">
        <div className="pointer-events-auto w-full max-w-md bg-surface/75 backdrop-blur-md border border-line/80 rounded-2xl px-6 py-5 shadow-2xl text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-soft border border-accent-border text-accent text-[11px] uppercase tracking-wider font-semibold">
            <Compass className="w-3.5 h-3.5" />
            <span>404 • Lost at Sea</span>
          </div>

          <h1 className="font-display text-xl sm:text-2xl font-semibold text-ink tracking-tight">
            This page drifted off course
          </h1>

          <p className="text-xs sm:text-sm text-muted leading-relaxed">
            The route you requested doesn&apos;t exist or has been moved.
          </p>

          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate(primaryCta.path)}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold crest-btn-primary cursor-pointer"
            >
              {primaryCta.label}
            </button>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-surface-subtle hover:bg-surface-hover border border-line text-ink-secondary hover:text-ink transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Go Back</span>
            </button>
          </div>
        </div>

        {/* First-load micro-hint */}
        {!reducedMotion && (
          <p
            className={`mt-3 text-[11px] text-muted/80 tracking-wide transition-opacity duration-500 ${
              hasInteracted ? 'opacity-0' : 'opacity-100'
            }`}
          >
            Drag &amp; toss the 404 digits or tap the water
          </p>
        )}
      </div>
    </div>
  );
};
