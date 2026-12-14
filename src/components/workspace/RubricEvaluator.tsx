'use client';
import { MAX_TEXT_LENGTH } from '@/lib/limits';
import { Plus, Scale, Sparkles, Trash2, Trophy } from 'lucide-react';
import type { EvaluationCriterion, Experiment } from '@/types/experiment';
import { calculateScores } from '@/lib/scoring';
import { Button } from '@/components/ui/Button';
function Rating({
  value,
  label,
  onChange,
}: {
  value: number;
  label: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="rating" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          aria-pressed={value === n}
          aria-label={`${label}: ${n} of 5`}
          className={value === n ? 'selected' : ''}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
export function RubricEvaluator({
  experiment,
  onUpdate,
}: {
  experiment: Experiment;
  onUpdate: (patch: Partial<Experiment>) => void;
}) {
  const { scoreA, scoreB, winner, totalWeight } = calculateScores(experiment.criteria);
  function updateCriterion(id: string, patch: Partial<EvaluationCriterion>) {
    onUpdate({ criteria: experiment.criteria.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  }
  return (
    <div className="rubric-workspace">
      <div className="tab-introduction">
        <span className="eyebrow">Define what better means</span>
        <h2 className="heading-5">Less guesswork. A clearer winner.</h2>
        <p>Score each variant from 1 to 5. Give the criteria that matter more a higher weight.</p>
      </div>
      <div className="score-cards">
        {(['A', 'B'] as const).map((side) => {
          const score = side === 'A' ? scoreA : scoreB;
          return (
            <div className={`score-card score-${side.toLowerCase()}`} key={side}>
              <div>
                <span className={`variant-badge ${side.toLowerCase()}`}>{side}</span>
                <span>{side === 'A' ? experiment.variantA.title : experiment.variantB.title}</span>
                {winner === side && experiment.criteria.length > 0 && <Trophy size={18} />}
              </div>
              <strong>
                {score.toFixed(1)}
                <span>/ 5.0</span>
              </strong>
              <div className="score-track">
                <span style={{ width: `${score * 20}%` }} />
              </div>
              <small>Weighted average · {totalWeight} total weight</small>
            </div>
          );
        })}
      </div>
      <div className="rubric-table-wrap">
        <table className="rubric-table">
          <caption className="sr-only">Weighted evaluation criteria</caption>
          <thead>
            <tr>
              <th>Evaluation criterion</th>
              <th>Weight</th>
              <th>
                <span className="variant-letter a">A</span> Variant A
              </th>
              <th>
                <span className="variant-letter b">B</span> Variant B
              </th>
              <th>
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {experiment.criteria.map((c) => (
              <tr key={c.id}>
                <td>
                  <input
                    aria-label="Criterion label"
                    value={c.label}
                    maxLength={200}
                    onChange={(e) => updateCriterion(c.id, { label: e.target.value })}
                    placeholder="Name this criterion"
                  />
                </td>
                <td>
                  <select
                    aria-label={`Weight for ${c.label}`}
                    value={c.weight}
                    onChange={(e) => updateCriterion(c.id, { weight: Number(e.target.value) })}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}×
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <Rating
                    label={`${c.label} variant A`}
                    value={c.scoreA}
                    onChange={(scoreA) => updateCriterion(c.id, { scoreA })}
                  />
                </td>
                <td>
                  <Rating
                    label={`${c.label} variant B`}
                    value={c.scoreB}
                    onChange={(scoreB) => updateCriterion(c.id, { scoreB })}
                  />
                </td>
                <td>
                  <Button
                    variant="ghost"
                    aria-label={`Remove ${c.label}`}
                    onClick={() =>
                      onUpdate({ criteria: experiment.criteria.filter((row) => row.id !== c.id) })
                    }
                  >
                    <Trash2 size={15} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {experiment.criteria.length === 0 && (
          <div className="diff-empty-state">
            <Scale size={26} />
            <strong>Set your own standard.</strong>
            <p>Add a criterion to start evaluating both variants.</p>
          </div>
        )}
        <div className="rubric-table-footer">
          <Button
            variant="ghost"
            disabled={experiment.criteria.length >= 100}
            onClick={() =>
              onUpdate({
                criteria: [
                  ...experiment.criteria,
                  {
                    id: crypto.randomUUID(),
                    label: 'New criterion',
                    weight: 1,
                    scoreA: 3,
                    scoreB: 3,
                  },
                ],
              })
            }
          >
            <Plus size={15} />
            Add criterion
          </Button>
          <span>Score × weight ÷ total weight</span>
        </div>
      </div>
      <div className="recommendation">
        <div className="recommendation-icon">
          <Sparkles size={21} />
        </div>
        <div>
          <strong>
            {experiment.criteria.length === 0
              ? 'Add criteria to get a recommendation'
              : winner === 'tie'
                ? 'Both variants are equally matched'
                : `Variant ${winner} is the recommended winner`}
          </strong>
          <p>
            {experiment.criteria.length > 0
              ? `Based on your rubric: A scores ${scoreA.toFixed(1)} and B scores ${scoreB.toFixed(1)} out of 5.`
              : 'Your weighted scores will update as you evaluate.'}
          </p>
        </div>
      </div>
      <div className="winner-override">
        <div>
          <h3 className="title-3">Final verdict</h3>
          <p>Follow the rubric or make the final call yourself.</p>
        </div>
        <select
          aria-label="Winner override"
          value={experiment.winner ?? 'auto'}
          onChange={(e) =>
            onUpdate({
              winner: e.target.value === 'auto' ? null : (e.target.value as Experiment['winner']),
            })
          }
        >
          <option value="auto">Automatic recommendation</option>
          <option value="A">Variant A wins</option>
          <option value="B">Variant B wins</option>
          <option value="tie">Tie</option>
        </select>
      </div>
      <div className="notes-grid">
        {(['A', 'B'] as const).map((side) => {
          const key = side === 'A' ? 'variantA' : 'variantB';
          return (
            <label key={side}>
              <span className="title-4">Variant {side} notes</span>
              <textarea
                maxLength={MAX_TEXT_LENGTH}
                value={experiment[key].notes ?? ''}
                onChange={(e) => onUpdate({ [key]: { ...experiment[key], notes: e.target.value } })}
                placeholder="What did you notice? Capture context for your verdict."
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}
