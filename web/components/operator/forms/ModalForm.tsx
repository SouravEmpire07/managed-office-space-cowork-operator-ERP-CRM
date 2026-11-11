'use client';

import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';

/**
 * Modal form shell on a native <dialog>: it sits in the top layer (no clipping, no
 * portal needed, and it keeps the Workspace tokens because it stays inside the shell),
 * Escape closes it, and after every failed submit (`attempt` changes) focus moves to the
 * first field marked aria-invalid. Mount it only while it is open.
 */
type Props = {
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  busy: boolean;
  /** Bump after a failed submit so focus moves to the first error. */
  attempt: number;
  /** Form-level message (a problem that belongs to no single field, or an unexpected failure). */
  formError?: string | null;
  /** Shown at the left of the footer: the Delete button while editing. */
  danger?: ReactNode;
  children: ReactNode;
};

export default function ModalForm({ title, onClose, onSubmit, submitLabel, busy, attempt, formError, danger, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    // No close() in cleanup: it would fire the native close event during StrictMode's
    // mount/cleanup/mount and close the form. Unmounting removes the dialog from the top layer.
  }, []);

  useEffect(() => {
    if (attempt === 0) return;
    const d = ref.current;
    const first = d?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (first) first.focus();
    else d?.querySelector<HTMLElement>('[role="alert"]')?.focus();
  }, [attempt]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!busy) onSubmit();
  }

  return (
    <dialog ref={ref} className="op-modal" aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form onSubmit={submit} noValidate className="op-modal-form">
        <header className="op-modal-head">
          <h2 id={titleId} className="ca-h2">{title}</h2>
          <button type="button" className="ca-icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </header>
        <div className="op-modal-body">
          {children}
          {formError && <p role="alert" tabIndex={-1} className="op-form-error">{formError}</p>}
        </div>
        <footer className="op-modal-foot">
          {danger && <span className="mr-auto">{danger}</span>}
          <button type="button" className="ca-btn ca-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="ca-btn" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        </footer>
      </form>
    </dialog>
  );
}
