import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, HelpCircle, Loader2, Trash2 } from "lucide-react";
import "./ConfirmModal.css";

const TYPE_META = {
  danger: {
    icon: Trash2,
    iconClass: "pt-confirm-icon--danger",
    buttonClass: "pt-confirm-btn--danger",
    warningClass: "pt-confirm-warning--danger",
    defaultConfirm: "Delete",
    warningIcon: AlertTriangle,
  },
  warning: {
    icon: AlertTriangle,
    iconClass: "pt-confirm-icon--warning",
    buttonClass: "pt-confirm-btn--warning",
    warningClass: "pt-confirm-warning--warning",
    defaultConfirm: "Continue",
    warningIcon: AlertTriangle,
  },
  general: {
    icon: HelpCircle,
    iconClass: "pt-confirm-icon--general",
    buttonClass: "pt-confirm-btn--general",
    warningClass: "pt-confirm-warning--general",
    defaultConfirm: "Confirm",
    warningIcon: HelpCircle,
  },
};

/**
 * Reusable PharmaTrack confirmation modal.
 *
 * Props:
 * - title: modal heading
 * - description: short explanation
 * - itemName: name of the drug, file, account or record affected
 * - confirmLabel, cancelLabel: button text
 * - type: "danger" | "warning" | "general"
 * - warning: optional note shown in a warning strip
 * - loading: external loading flag (e.g. from a parent request)
 * - onConfirm: confirm handler; may return a promise
 * - onCancel / onClose: cancel handler
 * - children: optional custom content
 */
export function ConfirmModal({
  title,
  description,
  itemName,
  confirmLabel,
  cancelLabel = "Cancel",
  type = "general",
  warning,
  loading = false,
  onConfirm,
  onCancel,
  onClose,
  children,
}) {
  const meta = TYPE_META[type] || TYPE_META.general;
  const Icon = meta.icon;
  const titleId = useId();
  const descriptionId = useId();
  const cardRef = useRef(null);
  const busyRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const busy = loading || submitting;
  const handleCancel = useCallback(() => {
    if (onCancel) onCancel();
    else if (onClose) onClose();
  }, [onCancel, onClose]);
  const WarningIcon = meta.warningIcon;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousActive = document.activeElement;
    document.body.style.overflow = "hidden";
    cardRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousActive && typeof previousActive.focus === "function") {
        previousActive.focus();
      }
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        handleCancel();
      }
      if (event.key === "Tab" && cardRef.current) {
        const focusable = cardRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, handleCancel]);

  const handleConfirm = useCallback(async () => {
    if (busyRef.current || loading) return;
    busyRef.current = true;
    setSubmitting(true);
    try {
      await onConfirm?.();
    } catch (err) {
      console.error("Confirmation action error:", err);
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }, [loading, onConfirm]);

  const handleOverlayClick = (event) => {
    if (event.target === event.currentTarget && !busy) {
      handleCancel();
    }
  };

  return (
    <div
      className="pt-confirm-overlay"
      onMouseDown={handleOverlayClick}
      role="presentation"
    >
      <div
        ref={cardRef}
        className="pt-confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description || itemName || warning ? descriptionId : undefined}
        tabIndex={-1}
      >
        <div className="pt-confirm-body">
          <div className="pt-confirm-head">
            <span className={`pt-confirm-icon ${meta.iconClass}`} aria-hidden="true">
              <Icon size={21} />
            </span>
            <div className="pt-confirm-text">
              <h2 id={titleId} className="pt-confirm-title">
                {title}
              </h2>
              {(description || itemName || warning) && (
                <div id={descriptionId}>
                  {description && <p className="pt-confirm-description">{description}</p>}
                  {itemName && <p className="pt-confirm-item">{itemName}</p>}
                </div>
              )}
            </div>
          </div>

          {children && <div className="pt-confirm-content">{children}</div>}

          {warning && (
            <p className={`pt-confirm-warning ${meta.warningClass}`}>
              <WarningIcon size={14} aria-hidden="true" />
              <span>{warning}</span>
            </p>
          )}
        </div>

        <div className="pt-confirm-footer">
          <button
            type="button"
            className="pt-confirm-btn pt-confirm-btn--cancel"
            onClick={handleCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`pt-confirm-btn ${meta.buttonClass}`}
            onClick={handleConfirm}
            disabled={busy}
            aria-busy={busy}
          >
            {busy && <Loader2 size={16} className="pt-confirm-spinner" aria-hidden="true" />}
            {busy ? "Working..." : confirmLabel || meta.defaultConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmModal;
