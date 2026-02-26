'use client';

import { useEffect, useRef } from 'react';

type OrbState = 'idle' | 'thinking' | 'speaking';

interface AIOrbProps {
  state: OrbState;
  className?: string;
}

export default function AIOrb({ state, className = '' }: AIOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ring1Ref = useRef<HTMLDivElement>(null);
  const ring2Ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ring1 = ring1Ref.current;
    const ring2 = ring2Ref.current;
    if (!canvas || !ring1 || !ring2) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const SIZE = 600;
    canvas.width = SIZE;
    canvas.height = SIZE;
    const CX = SIZE / 2;
    const CY = SIZE / 2;
    const R = SIZE * 0.42;

    let intensity = 0.12;
    let time = 0;
    let colorBlend = 0;
    let targetColorBlend = 0;
    let animationFrameId: number;

    const STATES = {
      idle: { target: 0.12, speed: 0.008, blend: 0, blendSpeed: 0.008 },
      thinking: { target: 0.55, speed: 0.015, blend: 0.5, blendSpeed: 0.012 },
      speaking: { target: 1.0, speed: 0.03, blend: 1.0, blendSpeed: 0.020 },
    };

    const PAL_BLACK = [
      { t: 0, r: 5, g: 5, b: 5 },
      { t: 0.35, r: 18, g: 18, b: 18 },
      { t: 0.65, r: 38, g: 38, b: 38 },
      { t: 0.85, r: 60, g: 60, b: 60 },
      { t: 1, r: 90, g: 90, b: 90 },
    ];

    const PAL_GREEN = [
      { t: 0, r: 2, g: 12, b: 4 },
      { t: 0.30, r: 5, g: 40, b: 10 },
      { t: 0.58, r: 10, g: 80, b: 20 },
      { t: 0.78, r: 20, g: 120, b: 35 },
      { t: 1, r: 50, g: 170, b: 70 },
    ];

    const PAL_PURPLE = [
      { t: 0, r: 15, g: 5, b: 40 },
      { t: 0.35, r: 60, g: 10, b: 140 },
      { t: 0.65, r: 140, g: 30, b: 220 },
      { t: 0.85, r: 180, g: 80, b: 255 },
      { t: 1, r: 210, g: 200, b: 255 },
    ];

    const NUM_PARTICLES = 260;
    const particles = Array.from({ length: NUM_PARTICLES }, () => ({
      theta: Math.random() * Math.PI * 2,
      phi: Math.acos(2 * Math.random() - 1),
      dTheta: (Math.random() - 0.5) * 0.003,
      dPhi: (Math.random() - 0.5) * 0.002,
      size: 0.4 + Math.random() * 1.4,
      band: Math.random(),
    }));

    function samplePalette(pal: any[], t: number) {
      let lo = pal[0], hi = pal[pal.length - 1];
      for (let i = 0; i < pal.length - 1; i++) {
        if (t >= pal[i].t && t <= pal[i + 1].t) { lo = pal[i]; hi = pal[i + 1]; break; }
      }
      const f = (t - lo.t) / (hi.t - lo.t + 1e-5);
      return [
        lo.r + (hi.r - lo.r) * f,
        lo.g + (hi.g - lo.g) * f,
        lo.b + (hi.b - lo.b) * f,
      ];
    }

    function lerpColor(t: number) {
      let r, g, b;
      if (colorBlend <= 0.5) {
        const f = colorBlend / 0.5;
        const [r0, g0, b0] = samplePalette(PAL_BLACK, t);
        const [r1, g1, b1] = samplePalette(PAL_GREEN, t);
        r = r0 + (r1 - r0) * f;
        g = g0 + (g1 - g0) * f;
        b = b0 + (b1 - b0) * f;
      } else {
        const f = (colorBlend - 0.5) / 0.5;
        const [r0, g0, b0] = samplePalette(PAL_GREEN, t);
        const [r1, g1, b1] = samplePalette(PAL_PURPLE, t);
        r = r0 + (r1 - r0) * f;
        g = g0 + (g1 - g0) * f;
        b = b0 + (b1 - b0) * f;
      }
      return [Math.round(r), Math.round(g), Math.round(b)];
    }

    function surfaceDisplace(theta: number, phi: number, t: number, amp: number) {
      return (
        Math.sin(theta * 3 + t * 0.7) * 0.4 +
        Math.sin(phi * 4 + t * 0.5) * 0.3 +
        Math.sin(theta * 7 - phi * 3 + t * 1.1) * 0.2 +
        Math.sin(theta * 2 + phi * 6 + t * 0.3) * 0.1
      ) * amp;
    }

    function coreColor(alpha: string) {
      if (colorBlend <= 0.5) {
        const f = colorBlend / 0.5;
        return `rgba(${Math.round(f * 20)},${Math.round(f * 100)},${Math.round(f * 20)},${alpha})`;
      } else {
        const f = (colorBlend - 0.5) / 0.5;
        return `rgba(${Math.round(20 + f * 80)},${Math.round(100 - f * 60)},${Math.round(f * 200)},${alpha})`;
      }
    }

    function updateRings(currentState: OrbState) {
      if (!ring1 || !ring2) return;
      
      if (currentState === 'idle') {
        ring1.style.boxShadow = '0 0 40px 2px rgba(30,30,30,0.10), inset 0 0 40px 2px rgba(20,20,20,0.05)';
        ring2.style.boxShadow = '0 0 80px 4px rgba(15,15,15,0.06), inset 0 0 80px 4px rgba(10,10,10,0.03)';
      } else if (currentState === 'thinking') {
        ring1.style.boxShadow = '0 0 40px 2px rgba(20,100,20,0.22), inset 0 0 40px 2px rgba(20,80,20,0.10)';
        ring2.style.boxShadow = '0 0 80px 4px rgba(10,60,10,0.12), inset 0 0 80px 4px rgba(10,50,10,0.06)';
      } else {
        ring1.style.boxShadow = '0 0 40px 2px rgba(80,20,180,0.22), inset 0 0 40px 2px rgba(80,20,180,0.10)';
        ring2.style.boxShadow = '0 0 80px 4px rgba(40,10,120,0.10), inset 0 0 80px 4px rgba(40,10,120,0.05)';
      }
    }

    function draw() {
      if (!ctx) return;
      
      const st = STATES[state];
      targetColorBlend = st.blend;
      
      intensity += (st.target - intensity) * st.speed;
      colorBlend += (targetColorBlend - colorBlend) * (st.blendSpeed || 0.01);
      time += 0.016 + intensity * 0.04;

      ctx.clearRect(0, 0, SIZE, SIZE);

      // Background
      const [bgR, bgG, bgB] = lerpColor(0.05);
      const bg = ctx.createRadialGradient(CX, CY, 0, CX, CY, R);
      bg.addColorStop(0, `rgba(${bgR + 3},${bgG + 2},${bgB + 5},${0.88 + intensity * 0.1})`);
      bg.addColorStop(0.6, `rgba(${Math.round(bgR / 2)},${Math.round(bgG / 2)},${Math.round(bgB / 2)},0.96)`);
      bg.addColorStop(1, 'rgba(1,1,1,1)');
      ctx.beginPath();
      ctx.arc(CX, CY, R + 2, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();

      // Wave bands
      const BANDS = 54;
      for (let b = 0; b < BANDS; b++) {
        const phi = (b / BANDS) * Math.PI;
        const sinPhi = Math.sin(phi);
        const cosPhi = Math.cos(phi);
        const bandR = R * sinPhi;
        const bandY = CY + R * cosPhi * (1 - intensity * 0.04);
        if (bandR < 1) continue;

        const STEPS = Math.max(60, Math.round(bandR * 0.8));
        for (let s = 0; s < STEPS; s++) {
          const theta = (s / STEPS) * Math.PI * 2;
          const disp = surfaceDisplace(theta, phi, time, intensity * 28 + 6);
          const r = bandR + disp;
          const x = CX + r * Math.cos(theta);
          const y = bandY + disp * 0.25;

          const z = Math.cos(theta) * sinPhi;
          const depth = (z + 1) / 2;
          const colorT = (b / BANDS) * 0.7 + depth * 0.3;
          const [cr, cg, cb] = lerpColor(colorT);
          const alpha = (0.08 + depth * 0.55) * (0.4 + intensity * 0.6);
          const pointSize = 0.6 + depth * 1.2 + intensity * 1.0;

          ctx.beginPath();
          ctx.arc(x, y, pointSize, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha.toFixed(3)})`;
          ctx.fill();
        }
      }

      // Particles
      for (const p of particles) {
        p.theta += p.dTheta * (1 + intensity * 3);
        p.phi += p.dPhi * (1 + intensity * 2);

        const disp = surfaceDisplace(p.theta, p.phi, time, intensity * 24 + 4);
        const r = R * (1 + disp / R * 0.12) * Math.sin(p.phi);
        const x = CX + r * Math.cos(p.theta);
        const y = CY + R * Math.cos(p.phi) + disp * 0.18;
        const z = Math.cos(p.theta) * Math.sin(p.phi);
        const depth = (z + 1) / 2;
        const colorT = p.band * 0.6 + depth * 0.4;
        const [cr, cg, cb] = lerpColor(colorT);
        const alpha = (0.3 + depth * 0.7) * (0.2 + intensity * 0.8) * 0.7;

        ctx.beginPath();
        ctx.arc(x, y, p.size + intensity * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha.toFixed(3)})`;
        ctx.fill();
      }

      // Rim glow
      const rimAlpha = (0.04 + intensity * 0.20).toFixed(3);
      let rimR, rimG, rimB;
      if (colorBlend <= 0.5) {
        const f = colorBlend / 0.5;
        rimR = Math.round(f * 30); rimG = Math.round(f * 110); rimB = Math.round(f * 30);
      } else {
        const f = (colorBlend - 0.5) / 0.5;
        rimR = Math.round(30 + f * 100); rimG = Math.round(110 - f * 60); rimB = Math.round(f * 225);
      }
      const rim = ctx.createRadialGradient(CX, CY, R * 0.78, CX, CY, R * 1.04);
      rim.addColorStop(0, 'rgba(0,0,0,0)');
      rim.addColorStop(0.7, 'rgba(0,0,0,0)');
      rim.addColorStop(0.88, `rgba(${rimR},${rimG},${rimB},${rimAlpha})`);
      rim.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(CX, CY, R * 1.04, 0, Math.PI * 2);
      ctx.fillStyle = rim;
      ctx.fill();

      // Core glow
      if (intensity > 0.05) {
        const core = ctx.createRadialGradient(CX, CY, 0, CX, CY, R * 0.7);
        core.addColorStop(0, coreColor((intensity * 0.14).toFixed(3)));
        core.addColorStop(0.5, coreColor((intensity * 0.06).toFixed(3)));
        core.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.beginPath();
        ctx.arc(CX, CY, R * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = core;
        ctx.fill();
      }

      // Vignette
      const vig = ctx.createRadialGradient(CX, CY, R * 0.5, CX, CY, R);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(1,0,4,0.55)');
      ctx.beginPath();
      ctx.arc(CX, CY, R, 0, Math.PI * 2);
      ctx.fillStyle = vig;
      ctx.fill();

      animationFrameId = requestAnimationFrame(draw);
    }

    updateRings(state);
    draw();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [state]);

  return (
    <div className={`relative w-[min(60vw,60vh)] h-[min(60vw,60vh)] ${className}`}>
      <div 
        ref={ring2Ref} 
        className="absolute inset-[-18%] rounded-full pointer-events-none transition-shadow duration-[1.2s] ease-in-out animate-[ringPulse_3s_ease-in-out_infinite_0.5s]" 
      />
      <div 
        ref={ring1Ref} 
        className="absolute inset-[-8%] rounded-full pointer-events-none transition-shadow duration-[1.2s] ease-in-out animate-[ringPulse_3s_ease-in-out_infinite]" 
      />
      <canvas 
        ref={canvasRef} 
        className="w-full h-full rounded-full mix-blend-screen"
      />
    </div>
  );
}
