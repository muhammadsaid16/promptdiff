import type { EvaluationCriterion, Experiment } from '@/types/experiment';

export function calculateScores(criteria: EvaluationCriterion[]) {
  const totalWeight = criteria.reduce((sum, c) => sum + c.weight, 0);
  const scoreA = totalWeight
    ? criteria.reduce((sum, c) => sum + c.weight * c.scoreA, 0) / totalWeight
    : 0;
  const scoreB = totalWeight
    ? criteria.reduce((sum, c) => sum + c.weight * c.scoreB, 0) / totalWeight
    : 0;
  const winner: 'A' | 'B' | 'tie' =
    Math.abs(scoreA - scoreB) < 1e-9 ? 'tie' : scoreA > scoreB ? 'A' : 'B';
  return { scoreA, scoreB, totalWeight, winner };
}

export function effectiveWinner(experiment: Experiment) {
  return (
    experiment.winner ??
    (experiment.criteria.length ? calculateScores(experiment.criteria).winner : null)
  );
}
