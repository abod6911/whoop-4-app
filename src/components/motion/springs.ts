import type { Transition, Variants } from 'framer-motion';

/**
 * Standard WHOOP 4.0 Framer Motion Spring Configurations (Jetpack Compose Fluid Physics)
 */

export const RING_SPRING: Transition = {
  type: 'spring',
  stiffness: 60,
  damping: 15,
  mass: 1,
};

export const SHEET_SPRING: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 34,
  mass: 0.9,
};

export const POP_SPRING: Transition = {
  type: 'spring',
  stiffness: 400,
  damping: 25,
};

export const SMOOTH_EASE: Transition = {
  type: 'tween',
  ease: [0.16, 1, 0.3, 1],
  duration: 0.35,
};

/**
 * High-performance Page & Tab Transition Spring (Zero-Jank Compose Physics)
 */
export const PAGE_TRANSITION_SPRING: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 30,
  mass: 0.8,
};

export const PAGE_VARIANTS: Variants = {
  initial: (direction: number = 1) => ({
    opacity: 0,
    x: direction * 16,
    transition: { duration: 0.15 },
  }),
  animate: {
    opacity: 1,
    x: 0,
    transition: PAGE_TRANSITION_SPRING,
  },
  exit: (direction: number = 1) => ({
    opacity: 0,
    x: -direction * 16,
    transition: { duration: 0.12 },
  }),
};

/**
 * Instant Tactile Feedback Tap State
 */
export const TAP = {
  scale: 0.96,
};

/**
 * Crisp Hardware-Grade Micro-Interaction Springs
 */
export const BUTTON_SPRING: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 28,
  mass: 0.7,
};

export const NAV_PILL_SPRING: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 32,
  mass: 0.8,
};

export const CARD_STAGGER_CONTAINER: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.02,
    },
  },
};

export const CARD_STAGGER_ITEM: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.28,
      ease: [0.22, 1, 0.36, 1],
    },
  },
};

export const HOVER_LIFT = {
  y: -1,
};
