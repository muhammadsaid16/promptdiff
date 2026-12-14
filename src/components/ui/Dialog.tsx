'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { motion, useIsPresent, useReducedMotion } from 'motion/react';
import { interfaceSpring } from './motion';

export function Dialog({
  children,
  label,
  className = '',
  onClose,
}: {
  children: ReactNode;
  label: string;
  className?: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduceMotion = useReducedMotion();
  const present = useIsPresent();
  useLayoutEffect(() => {
    if (!present) return;
    const dialog = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (!document.querySelector('dialog[open]')) previous?.focus({ preventScroll: true });
    };
  }, [present]);
  return (
    <motion.dialog
      ref={ref}
      aria-label={label}
      className={`modal ${className}`}
      data-exiting={!present}
      inert={!present}
      aria-hidden={!present}
      initial={{ opacity: 0, y: reduceMotion ? 0 : 8, scale: reduceMotion ? 1 : 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: reduceMotion ? 0 : 8, scale: reduceMotion ? 1 : 0.98 }}
      transition={
        reduceMotion ? { duration: 0.12 } : { ...interfaceSpring, opacity: { duration: 0.15 } }
      }
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // The dialog's padding belongs to its surface, not its backdrop.
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.target === event.currentTarget &&
          (event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom)
        )
          onClose();
      }}
    >
      {children}
    </motion.dialog>
  );
}
