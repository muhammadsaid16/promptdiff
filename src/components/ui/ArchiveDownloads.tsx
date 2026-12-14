'use client';
import { useState } from 'react';
import { Check, Download, X } from 'lucide-react';
import { downloadFile } from '@/lib/browser';
import { Button } from './Button';
import { Dialog } from './Dialog';
export function ArchiveDownloads({ parts, onClose }: { parts: string[]; onClose: () => void }) {
  const [requested, setRequested] = useState<number[]>([]);
  return (
    <Dialog label="Download every backup part" onClose={onClose}>
      <div className="modal-heading">
        <h2 className="heading-6">Download every backup part</h2>
        <Button variant="ghost" aria-label="Close backup downloads" onClick={onClose}>
          <X size={18} />
        </Button>
      </div>
      <p className="muted body-6">
        Your archive was split into {parts.length} files so each can be restored safely. Download
        and keep every part. Import them individually when restoring.
      </p>
      <div className="backup-parts">
        {parts.map((part, i) => (
          <Button
            key={i}
            onClick={() => {
              downloadFile(
                part,
                `promptdiff-archive-part-${i + 1}-of-${parts.length}.json`,
                'application/json',
              );
              setRequested((previous) => [...new Set([...previous, i])]);
            }}
          >
            {requested.includes(i) ? <Check size={15} /> : <Download size={15} />}Part {i + 1} of{' '}
            {parts.length}
            {requested.includes(i) ? ' · download requested' : ''}
          </Button>
        ))}
      </div>
    </Dialog>
  );
}
