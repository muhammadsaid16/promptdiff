'use client';
import { useEffect, useRef } from 'react';
import { Braces, Code2, FileText, ListFilter, X, Plus } from 'lucide-react';
import { templates, type TemplateId } from '@/lib/templates';
import { Button } from '@/components/ui/Button';
const icons = { review: Code2, prd: FileText, json: Braces, summary: ListFilter };
export function TemplateModal({
  onSelect,
  onClose,
}: {
  onSelect: (id: TemplateId) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="modal template-modal"
      ref={ref}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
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
    </dialog>
  );
}
