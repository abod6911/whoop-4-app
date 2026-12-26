import React, { useEffect, useState, useRef, memo } from 'react';
import { motion, useSpring, useTransform } from 'framer-motion';

export interface AnimatedStepCounterProps {
  value: number;
  className?: string;
  durationMs?: number;
  isPulsing?: boolean;
  resetKey?: string | number;
  formatter?: (val: number) => string;
}

/**
 * AnimatedStepCounter
 * Real-time Physical Counter with RAF-batched Spring Micro-Interpolation.
 * Memoized to prevent parent tree re-rendering cascades during high-cadence walking/running.
 */
const AnimatedStepCounterComponent: React.FC<AnimatedStepCounterProps> = ({
  value,
  className = '',
  formatter = (v) => Math.round(v).toLocaleString(),
}) => {
  const sanitized = Math.max(0, Math.round(value || 0));
  const [displayValue, setDisplayValue] = useState(sanitized);
  const prevValueRef = useRef(sanitized);
  const rafIdRef = useRef<number | null>(null);

  const spring = useSpring(sanitized, {
    stiffness: 140,
    damping: 26,
    mass: 0.7,
  });

  const formatted = useTransform(spring, (latest) => Math.round(latest));

  useEffect(() => {
    const diff = Math.abs(sanitized - prevValueRef.current);
    prevValueRef.current = sanitized;

    if (diff > 300) {
      // Large jump: set immediately
      spring.set(sanitized);
      setDisplayValue(sanitized);
    } else {
      spring.set(sanitized);
    }
  }, [sanitized, spring]);

  useEffect(() => {
    return formatted.on('change', (latest) => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = requestAnimationFrame(() => {
        setDisplayValue(latest);
      });
    });
  }, [formatted]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  return (
    <motion.span className={`tabular-nums ${className}`}>
      {formatter(displayValue)}
    </motion.span>
  );
};

export const AnimatedStepCounter = memo(AnimatedStepCounterComponent, (prev, next) => {
  return prev.value === next.value && prev.className === next.className;
});
