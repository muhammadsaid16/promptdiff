import type { Metadata } from 'next';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './globals.css';
export const metadata: Metadata = {
  title: 'PromptDiff Studio — Compare. Refine. Keep what works.',
  description:
    'Compare prompts and LLM outputs, evaluate with a weighted rubric, and export your findings. A private, local-first workspace. No account or backend.',
  robots: { index: false, follow: false },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">
          Skip to workspace
        </a>
        {children}
      </body>
    </html>
  );
}
