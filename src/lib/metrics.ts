export interface TextMetrics {
  characters: number;
  words: number;
  lines: number;
  tokens: number;
}
export interface MetricDelta {
  absolute: number;
  percent: number | null;
}

export function getMetrics(text: string): TextMetrics {
  return {
    characters: text.length,
    words: text.match(/\S+/gu)?.length ?? 0,
    lines: text.length ? text.split(/\r\n|\r|\n/u).length : 0,
    tokens: Math.ceil(text.length / 4),
  };
}

export function getDelta(a: number, b: number): MetricDelta {
  return { absolute: b - a, percent: a === 0 ? (b === 0 ? 0 : null) : ((b - a) / a) * 100 };
}

export function formatDelta(a: number, b: number): string {
  const { absolute, percent } = getDelta(a, b);
  const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('en-US')}`;
  return `${signed(absolute)} (${percent === null ? 'new' : `${signed(Number(percent.toFixed(1)))}%`})`;
}
