import type { EvaluationCriterion, Experiment } from '@/types/experiment';

export type TemplateId = 'blank' | 'review' | 'prd' | 'json' | 'summary';
export const templates: { id: TemplateId; title: string; description: string; tag: string }[] = [
  {
    id: 'review',
    title: 'Code review',
    description: 'Compare open-ended reviews with actionable, structured feedback.',
    tag: 'engineering',
  },
  {
    id: 'prd',
    title: 'PRD generator',
    description: 'Turn a rough product brief into a testable product specification.',
    tag: 'product',
  },
  {
    id: 'json',
    title: 'JSON extractor',
    description: 'Evaluate schema adherence and extraction accuracy.',
    tag: 'structured-output',
  },
  {
    id: 'summary',
    title: 'Summarization',
    description: 'Find the balance between brevity and useful detail.',
    tag: 'writing',
  },
];

export function defaultCriteria(): EvaluationCriterion[] {
  return ['Clarity', 'Constraint adherence', 'Signal-to-noise'].map((label, i) => ({
    id: crypto.randomUUID(),
    label,
    weight: i === 1 ? 3 : 2,
    scoreA: 3,
    scoreB: 3,
  }));
}

const reviewA = `You are a senior software engineer.\nReview the following code for bugs and improvements.\n\nFocus on:\n- Code quality and readability\n- Potential bugs\n- Performance issues\n\nExplain your suggestions clearly.\n\nCode:\n{{code}}`;
const reviewB = `You are a senior software engineer reviewing a pull request.\nReview the following code for correctness, security, and maintainability.\n\nFor each finding, include:\n- Severity: critical, warning, or suggestion\n- The affected line or function\n- Why it matters and a concrete fix\n\nPrioritize actionable issues. Avoid stylistic preferences.\nIf no issues are found, say so. Do not invent findings.\n\nReturn a Markdown table: Severity | Location | Finding | Fix.\n\nCode:\n{{code}}`;
const content: Record<
  Exclude<TemplateId, 'blank'>,
  { title: string; a: string; b: string; outputA: string; outputB: string }
> = {
  review: {
    title: 'Code Review Prompt v1 vs v2',
    a: reviewA,
    b: reviewB,
    outputA: `The code is generally readable, but there are some improvements to consider.\n\n1. Add error handling for the API request.\n2. Consider using more descriptive variable names.\n3. You might want to cache the results for better performance.\n4. Add comments to explain the logic.`,
    outputB: `| Severity | Location | Finding | Fix |\n| --- | --- | --- | --- |\n| Critical | getUser(), line 12 | User input is interpolated into a SQL query, allowing injection. | Use a parameterized query. |\n| Warning | fetchProfile(), line 28 | Failed requests leave the loading state active. | Reset loading in a finally block. |\n\nNo other correctness or security issues were found in the supplied code.`,
  },
  prd: {
    title: 'PRD Extraction Comparison',
    a: `Extract a product requirements document from this brief.\nInclude the main features and who the product is for.\n\nBrief:\n{{brief}}`,
    b: `Act as a product manager. Extract a PRD from the brief below.\n\nUse these sections:\n1. Problem and target audience\n2. User stories with testable acceptance criteria\n3. In scope and out of scope\n4. Success metrics\n5. Open questions\n\nDo not invent requirements. Mark missing information as "Unspecified".\n\nBrief:\n{{brief}}`,
    outputA: `# Team bookmarks\nA tool for teams to save and organize links.\n\nFeatures:\n- Save links\n- Search saved links\n- Share collections with colleagues\n- AI recommendations`,
    outputB: `# Team bookmarks\n\n## Problem and audience\nSmall engineering teams lose useful links across chat threads.\n\n## User stories\n- As an engineer, I can save a URL with a title and tags.\n  Acceptance: saved links appear in the shared collection immediately.\n- As a teammate, I can search by title or tag.\n  Acceptance: matching links are returned as I type.\n\n## Scope\nIn scope: shared collections, tags, search.\nOut of scope: Unspecified.\n\n## Success metrics\nUnspecified.\n\n## Open questions\nWho can edit or delete a shared link?`,
  },
  json: {
    title: 'JSON extraction experiment',
    a: 'Extract the name, email, and company from this text as JSON.\n\n{{text}}',
    b: 'Extract contact details from the text. Return only valid JSON matching:\n{"name": string | null, "email": string | null, "company": string | null}\nUse null for missing fields. Do not infer values. No Markdown fences.\n\n{{text}}',
    outputA: '',
    outputB: '',
  },
  summary: {
    title: 'Summarization experiment',
    a: 'Summarize the following meeting transcript.\n\n{{transcript}}',
    b: 'Summarize this meeting for a teammate who could not attend.\nUse three sections: Decisions, Action items (owner and due date), Open questions.\nKeep it under 200 words. Mark missing owners or dates as unspecified.\n\n{{transcript}}',
    outputA: '',
    outputB: '',
  },
};

export function createExperiment(template: TemplateId = 'blank'): Experiment {
  const source = template === 'blank' ? null : content[template];
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    title: source?.title ?? 'Untitled experiment',
    tags: template === 'blank' ? [] : [templates.find((t) => t.id === template)!.tag],
    variantA: {
      title: 'Baseline',
      promptText: source?.a ?? '',
      outputText: source?.outputA ?? '',
      notes: '',
    },
    variantB: {
      title: 'Refined',
      promptText: source?.b ?? '',
      outputText: source?.outputB ?? '',
      notes: '',
    },
    criteria: defaultCriteria(),
    winner: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function demoExperiments(): Experiment[] {
  return (['review', 'prd'] as const).map((template, i) => {
    const experiment = createExperiment(template);
    experiment.id = `demo-${template}`;
    experiment.tags.push('demo');
    experiment.createdAt -= (i + 1) * 86400000;
    experiment.updatedAt -= i * 3600000;
    experiment.criteria = experiment.criteria.map((c, n) => ({
      ...c,
      scoreA: n === 1 ? 2 : 3,
      scoreB: n === 2 ? 4 : 5,
    }));
    return experiment;
  });
}
