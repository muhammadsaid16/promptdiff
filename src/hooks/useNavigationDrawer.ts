'use client';
import { useEffect, useRef, type PointerEvent } from 'react';
import {
  animate,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  type PanInfo,
} from 'motion/react';
import { interfaceSpring, projectMomentum } from '@/components/ui/motion';
import { useMediaQuery } from './useMediaQuery';

export function useNavigationDrawer(open: boolean, onDismiss: () => void) {
  const ref = useRef<HTMLElement>(null);
  const desktop = useMediaQuery('(min-width: 1024px)');
  const reduceMotion = useReducedMotion();
  const controls = useDragControls();
  const x = useMotionValue(-260);
  const opacity = useMotionValue(1);
  const releaseVelocity = useRef<number | undefined>(undefined);
  useEffect(() => {
    const width = ref.current?.offsetWidth ?? 260;
    const velocity = releaseVelocity.current;
    releaseVelocity.current = undefined;
    const movement = animate(
      x,
      desktop || open || reduceMotion ? 0 : -width,
      reduceMotion
        ? { duration: 0 }
        : { ...interfaceSpring, ...(velocity === undefined ? {} : { velocity }) },
    );
    const fade = animate(opacity, !desktop && !open && reduceMotion ? 0 : 1, {
      duration: reduceMotion ? 0.12 : 0,
    });
    return () => {
      movement.stop();
      fade.stop();
    };
  }, [desktop, open, reduceMotion, x, opacity]);

  useEffect(() => {
    if (desktop || !open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = ref.current;
    const focusable = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not([hidden]), [tabindex="0"]',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0);
    focusable()[0]?.focus({ preventScroll: true });
    function keydown(event: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismiss();
      }
      if (event.key !== 'Tab') return;
      const items = focusable(),
        first = items[0],
        last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('keydown', keydown);
      if (!document.querySelector('dialog[open]') && previous?.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [desktop, open, onDismiss]);

  function start(event: PointerEvent<HTMLElement>) {
    if (desktop || !open || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    controls.start(event, { distanceThreshold: 8 });
  }
  function release(event: MouseEvent | TouchEvent | globalThis.PointerEvent, info: PanInfo) {
    const width = ref.current?.offsetWidth ?? 260;
    if (
      event.type !== 'pointercancel' &&
      x.get() + projectMomentum(info.velocity.x) < -width * 0.45
    ) {
      // Drag's internal constraint animation must not reset the release momentum.
      releaseVelocity.current = info.velocity.x;
      onDismiss();
    } else {
      animate(
        x,
        0,
        reduceMotion ? { duration: 0 } : { ...interfaceSpring, velocity: info.velocity.x },
      );
    }
  }
  return { ref, desktop, reduceMotion, x, opacity, controls, start, release };
}
