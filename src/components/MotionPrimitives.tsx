import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useThemePreference } from '../utils/theme';

export function spawnButtonRipple(event: React.MouseEvent<HTMLElement>) {
  const target = event.currentTarget;
  if (!target || target.hasAttribute('disabled')) return;
  if (document.documentElement.classList.contains('reduce-motion')) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const rect = target.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height, 44);
  const x = event.clientX ? event.clientX - rect.left : rect.width / 2;
  const y = event.clientY ? event.clientY - rect.top : rect.height / 2;

  const ripple = document.createElement('span');
  ripple.className = 'pv-ripple-circle';
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  target.appendChild(ripple);
  window.setTimeout(() => {
    ripple.remove();
  }, 540);
}

export function AnimatedMetricValue({
  value,
  unavailableLabel = 'TIDAK TERSEDIA',
}: {
  value: number | null | undefined;
  unavailableLabel?: string;
}) {
  const { reduceMotion } = useThemePreference();
  const [displayValue, setDisplayValue] = useState<number>(value ?? 0);
  const prevRef = useRef<number>(0);

  useEffect(() => {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      prevRef.current = 0;
      return;
    }

    if (reduceMotion) {
      prevRef.current = value;
      setDisplayValue(value);
      return;
    }

    const from = prevRef.current;
    const to = value;
    if (from === to) {
      setDisplayValue(to);
      return;
    }

    const duration = 360;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(Math.round(from + (to - from) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = to;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, reduceMotion]);

  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span>{unavailableLabel}</span>;
  }

  return <span>{new Intl.NumberFormat('id-ID').format(displayValue)}</span>;
}

export function IndeterminateShimmerBar({
  accent = 'blue',
}: {
  accent?: 'blue' | 'violet' | 'cyan';
}) {
  const barGradient =
    accent === 'violet'
      ? 'from-violet-600 via-blue-500 to-cyan-400'
      : accent === 'cyan'
      ? 'from-cyan-500 via-blue-500 to-fuchsia-500'
      : 'from-blue-600 via-cyan-500 to-blue-500';

  return (
    <div
      className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden pv-shimmer-track"
      role="progressbar"
      aria-busy="true"
    >
      <div
        className={`h-full w-full rounded-full bg-gradient-to-r ${barGradient} pv-shimmer-bar relative opacity-90`}
      />
    </div>
  );
}

export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-slate-200/80 dark:bg-slate-800/75 pv-skeleton ${className}`}
      aria-hidden="true"
    />
  );
}

export function AnimatedCard({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const { reduceMotion } = useThemePreference();

  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
