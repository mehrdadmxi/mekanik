import React, { useEffect, useRef } from 'react';

export const Visualizer: React.FC<{ active: boolean }> = ({ active }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animationId: number;
    let time = 0;

    const draw = () => {
      time += prefersReducedMotion ? 0 : 0.08;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const centerY = canvas.height / 2;

      if (active) {
        const gradient = ctx.createLinearGradient(0, 0, canvas.width, 0);
        gradient.addColorStop(0, '#2F6BFF');
        gradient.addColorStop(0.5, '#5A4CF5');
        gradient.addColorStop(1, '#38BDF8');

        ctx.strokeStyle = gradient;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < canvas.width; i++) {
          const amplitude = prefersReducedMotion ? 8 : 26;
          const frequency = 0.045;
          const y = centerY + Math.sin(i * frequency + time) * amplitude * Math.sin((i / canvas.width) * Math.PI);
          if (i === 0) ctx.moveTo(i, y);
          else ctx.lineTo(i, y);
        }
        ctx.stroke();

        // Harmonic violet echo wave
        ctx.strokeStyle = 'rgba(124, 72, 240, 0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < canvas.width; i++) {
          const amplitude = prefersReducedMotion ? 5 : 16;
          const y = centerY + Math.sin(i * 0.055 + time - 0.65) * amplitude * Math.sin((i / canvas.width) * Math.PI);
          if (i === 0) ctx.moveTo(i, y);
          else ctx.lineTo(i, y);
        }
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#2A2A2A';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, centerY);
        ctx.lineTo(canvas.width, centerY);
        ctx.stroke();
      }

      if (!prefersReducedMotion) {
        animationId = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      if (animationId) cancelAnimationFrame(animationId);
    };
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      width={440}
      height={88}
      className="w-full h-22 bg-[#151515]/80 border border-[#242424] rounded-xl"
    />
  );
};