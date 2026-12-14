'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, HardDrive, ShieldCheck, X } from 'lucide-react';
import { Button } from './Button';
const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
export function StoragePanel({ onClose, onExport }: { onClose: () => void; onExport: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [estimate, setEstimate] = useState<StorageEstimate | null>(null);
  const [supported, setSupported] = useState(false),
    [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState('');
  const inspect = useCallback(async () => {
    setSupported(typeof navigator.storage?.persist === 'function');
    try {
      if (navigator.storage?.persisted) setPersistent(await navigator.storage.persisted());
      if (navigator.storage?.estimate) setEstimate(await navigator.storage.estimate());
    } catch {
      setMessage('Storage details could not be read. You can still export a backup.');
    }
  }, []);
  useEffect(() => {
    ref.current?.showModal();
    void inspect();
  }, [inspect]);
  async function requestPersistence() {
    setRequesting(true);
    try {
      const granted = await navigator.storage.persist();
      setPersistent(granted);
      setMessage(
        granted
          ? 'Persistent storage is enabled. Keep backups too: clearing site data still removes experiments.'
          : 'Your browser did not grant persistent storage. You can keep using the app; export backups regularly.',
      );
    } catch {
      setMessage(
        'Persistent storage could not be requested. Use HTTPS or localhost and keep an external backup.',
      );
    } finally {
      setRequesting(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="modal storage-panel"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-heading">
        <h2 className="heading-6">Storage & backups</h2>
        <Button variant="ghost" aria-label="Close storage settings" onClick={onClose}>
          <X size={18} />
        </Button>
      </div>
      <div className="storage-summary">
        <HardDrive size={24} />
        <div>
          <strong>Saved on this browser and address</strong>
          <p>
            There is no cloud backup or device sync. Clearing browser data removes your experiments.
            A different domain or port has a separate workspace.
          </p>
        </div>
      </div>
      <dl className="storage-details">
        <div>
          <dt>Protection from automatic eviction</dt>
          <dd>
            {persistent === true
              ? 'Persistent storage enabled'
              : persistent === false
                ? 'Standard browser storage'
                : 'Not reported by this browser'}
          </dd>
        </div>
        {estimate?.usage !== undefined && (
          <div>
            <dt>Estimated space used</dt>
            <dd>
              {megabytes(estimate.usage)}
              {estimate.quota ? ` of ${megabytes(estimate.quota)}` : ''}
            </dd>
          </div>
        )}
      </dl>
      <p className="muted body-6">
        Export JSON regularly, especially before clearing browser data or moving to a new device.
        Markdown reports are for reading; JSON backups restore the full workspace.
      </p>
      {message && (
        <p className="storage-feedback" role="status">
          {message}
        </p>
      )}
      {!supported && (
        <p className="storage-feedback">
          This browser does not offer persistent storage controls. Keep an external JSON backup.
        </p>
      )}
      <div className="modal-actions">
        {supported && !persistent && (
          <Button
            onClick={() => {
              void requestPersistence();
            }}
            disabled={requesting}
          >
            <ShieldCheck size={15} />
            {requesting ? 'Requesting protection…' : 'Protect local storage'}
          </Button>
        )}
        <Button
          variant="primary"
          onClick={() => {
            onClose();
            onExport();
          }}
        >
          <Download size={15} />
          Export JSON backup
        </Button>
      </div>
    </dialog>
  );
}
