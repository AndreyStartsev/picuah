import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  variant?: 'center' | 'sheet';
  closeLabel: string;
  children: React.ReactNode;
}

/**
 * Native <dialog> wrapper following modern-web-guidance:
 * - Uses showModal() for top-layer focus containment & Esc dismissal (no redundant role/aria-modal)
 * - Uses closedby="any" + pointerdown/pointerup bounding-rect fallback for browsers lacking closedBy
 */
export const ModalDialog: React.FC<ModalDialogProps> = ({
  open,
  onClose,
  titleId,
  title,
  subtitle,
  headerActions,
  variant = 'center',
  closeLabel,
  children
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef<boolean>(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  // Fallback for browsers where HTMLDialogElement.prototype.closedBy is not yet available (e.g. Safari)
  const isOutside = (e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    if (dialogRef.current) {
      pressedOutsideRef.current = isOutside(e, dialogRef.current);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = dialogRef.current;
    if (dialog && pressedOutsideRef.current && isOutside(e, dialog)) {
      dialog.close();
    }
    pressedOutsideRef.current = false;
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className={`native-dialog ${variant === 'sheet' ? 'dialog-bottom-sheet' : 'dialog-centered'}`}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <div className="dialog-header">
        <div className="dialog-heading-block">
          <h1 id={titleId} className="dialog-title">
            {title}
          </h1>
          {subtitle && <div className="dialog-subtitle">{subtitle}</div>}
        </div>
        <div className="dialog-header-actions">
          {headerActions}
          <button
            type="button"
            className="icon-tool-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label={closeLabel}
          >
            <X size={18} />
          </button>
        </div>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
};
