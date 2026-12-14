'use client';
import { Braces, Code2, FileText, ListFilter, X, Plus } from 'lucide-react';
import { templates, type TemplateId } from '@/lib/templates';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
const icons = { review: Code2, prd: FileText, json: Braces, summary: ListFilter };
export function TemplateModal({
  onSelect,
  onClose,
}: {
  onSelect: (id: TemplateId) => void;
  onClose: () => void;
}) {
  return (
    <Dialog label="Experiment templates" className="template-modal" onClose={onClose}>
      <div className="modal-heading">
        <div>
          <span className="eyebrow">A starting point</span>
          <h2 className="heading-5">Experiment templates</h2>
        </div>
        <Button variant="ghost" aria-label="Close templates" onClick={onClose}>
          <X size={18} />
        </Button>
      </div>
      <p className="muted body-6">A good comparison starts with a clear question.</p>
      <div className="template-list">
        {templates.map((t) => {
          const Icon = icons[t.id as keyof typeof icons];
          return (
            <button key={t.id} className="template-option" onClick={() => onSelect(t.id)}>
              <Icon size={22} />
              <span>
                <strong>{t.title}</strong>
                <span>{t.description}</span>
              </span>
              <Plus size={16} />
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}
