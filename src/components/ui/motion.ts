// Critically damped: re-targeting preserves the current position and velocity.
export const interfaceSpring = { type: 'spring', stiffness: 400, damping: 40, mass: 1 } as const;

export function projectMomentum(velocity: number, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}
