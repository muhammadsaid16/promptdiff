export interface EvaluationCriterion {
  id: string;
  label: string;
  weight: number;
  scoreA: number;
  scoreB: number;
}

export interface VariantData {
  title: string;
  promptText: string;
  outputText: string;
  notes?: string;
}

export interface Experiment {
  id: string;
  title: string;
  tags: string[];
  variantA: VariantData;
  variantB: VariantData;
  criteria: EvaluationCriterion[];
  winner: 'A' | 'B' | 'tie' | null;
  createdAt: number;
  updatedAt: number;
}

export type ComparisonTarget = 'promptText' | 'outputText';
export type WorkspaceTab = 'compare' | 'rubric' | 'export';
