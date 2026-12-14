import { Fingerprint, Hash, LetterText, List, ScanText } from 'lucide-react';
import { getMetrics, formatDelta } from '@/lib/metrics';
import { similarity } from '@/lib/diff';
export function MetricsBar({
  a,
  b,
  ignoreWhitespace,
}: {
  a: string;
  b: string;
  ignoreWhitespace: boolean;
}) {
  const metricA = getMetrics(a),
    metricB = getMetrics(b),
    match = similarity(a, b, ignoreWhitespace);
  const metrics = [
    { key: 'characters', label: 'Characters', Icon: LetterText },
    { key: 'words', label: 'Words', Icon: ScanText },
    { key: 'lines', label: 'Lines', Icon: List },
    { key: 'tokens', label: 'Estimated tokens', Icon: Hash },
  ] as const;
  return (
    <section className="metrics-grid" aria-label="Live comparison metrics">
      {metrics.map(({ key, label, Icon }) => (
        <div className="metric" key={key}>
          <div className="metric-label">
            <Icon size={14} />
            {label}
          </div>
          <div className="metric-values">
            <span>
              <small className="variant-letter a">A</small>
              {metricA[key].toLocaleString('en-US')}
            </span>
            <span className="metric-divider">/</span>
            <span>
              <small className="variant-letter b">B</small>
              {metricB[key].toLocaleString('en-US')}
            </span>
          </div>
          <div className="metric-delta">
            {formatDelta(metricA[key], metricB[key])}
            <span> B − A</span>
          </div>
        </div>
      ))}
      <div
        className="metric similarity-metric"
        title="Character bigram Dice similarity. Ignores whitespace when the option is enabled."
      >
        <div className="metric-label">
          <Fingerprint size={14} />
          Text similarity
        </div>
        <div className="similarity-value">
          {match}
          <span>%</span>
        </div>
        <div className="similarity-track">
          <span style={{ width: `${match}%` }} />
        </div>
      </div>
    </section>
  );
}
