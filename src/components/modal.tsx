"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * Нативное модальное окно: монтируется только когда открыто,
 * поэтому Escape, фокус-ловушка и ::backdrop работают без ручного кода.
 */
export function Modal({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <article>
        <div className="row dialog-head">
          <h2>{title}</h2>
          <div className="grow" />
          <button
            type="button"
            className="icon"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        {children}
      </article>
    </dialog>
  );
}
