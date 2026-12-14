import Link from 'next/link';
import { GitCompareArrows } from 'lucide-react';
export default function NotFound() {
  return (
    <main id="main-content" className="not-found">
      <GitCompareArrows size={32} />
      <span className="eyebrow">PromptDiff Studio · 404</span>
      <h1 className="heading-4">No experiment here.</h1>
      <p>Return to your local workspace to keep comparing.</p>
      <Link href="/" className="button button-primary">
        Open workspace
      </Link>
    </main>
  );
}
