import { useEffect } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Info,
  Loader2,
  Lock,
  X,
} from "lucide-react";

export const ISSUE_REASONS = [
  { value: "customer_sale", label: "Customer sale" },
  { value: "prescription_dispensing", label: "Prescription dispensing" },
  { value: "internal_use", label: "Internal pharmacy use" },
  { value: "other", label: "Other" },
];

export const ADJUSTMENT_REASONS = [
  { value: "damaged", label: "Damaged stock" },
  { value: "expired", label: "Expired stock" },
  { value: "missing", label: "Missing stock" },
  { value: "discrepancy", label: "Stock discrepancy" },
  { value: "data_correction", label: "Data correction" },
  { value: "other", label: "Other" },
];

export const RETURN_CONDITIONS = [
  { value: "good", label: "Good condition" },
  { value: "damaged", label: "Damaged" },
  { value: "opened", label: "Opened packaging" },
  { value: "inspection", label: "Requires inspection" },
];

export const REASON_LABELS = {
  ...Object.fromEntries(ISSUE_REASONS.map((item) => [item.value, item.label])),
  ...Object.fromEntries(ADJUSTMENT_REASONS.map((item) => [item.value, item.label])),
  stocktake: "Stocktake approval",
  customer_return: "Customer return",
  customer_return_release: "Customer return release",
  supplier_return: "Supplier return",
  initial_stock: "Initial stock",
};

export const CONDITION_LABELS = Object.fromEntries(
  RETURN_CONDITIONS.map((item) => [item.value, item.label])
);

export const MOVEMENT_TYPE_META = {
  received: {
    label: "Stock received",
    sign: 1,
    badge: "bg-green-50 text-green-700 border-green-200",
  },
  dispensed: {
    label: "Stock issued",
    sign: -1,
    badge: "bg-blue-50 text-blue-700 border-blue-200",
  },
  adjustment_in: {
    label: "Stock adjustment",
    sign: 1,
    badge: "bg-amber-50 text-amber-700 border-amber-200",
  },
  adjustment_out: {
    label: "Stock adjustment",
    sign: -1,
    badge: "bg-amber-50 text-amber-700 border-amber-200",
  },
  customer_return: {
    label: "Customer return",
    sign: 0,
    badge: "bg-purple-50 text-purple-700 border-purple-200",
  },
  customer_return_release: {
    label: "Customer return released",
    sign: 1,
    badge: "bg-purple-50 text-purple-700 border-purple-200",
  },
  supplier_return: {
    label: "Supplier return",
    sign: -1,
    badge: "bg-orange-50 text-orange-700 border-orange-200",
  },
  expired: {
    label: "Expired stock removal",
    sign: -1,
    badge: "bg-red-50 text-red-700 border-red-200",
  },
  disposed: {
    label: "Expired stock removal",
    sign: -1,
    badge: "bg-red-50 text-red-700 border-red-200",
  },
  damaged: {
    label: "Damaged stock removal",
    sign: -1,
    badge: "bg-rose-50 text-rose-700 border-rose-200",
  },
  quarantined: {
    label: "Quarantine",
    sign: 0,
    badge: "bg-purple-50 text-purple-700 border-purple-200",
  },
  transfer: {
    label: "Stock transfer",
    sign: 0,
    badge: "bg-gray-100 text-gray-700 border-gray-200",
  },
  return: {
    label: "Customer return",
    sign: 0,
    badge: "bg-purple-50 text-purple-700 border-purple-200",
  },
};

export const MOVEMENT_FILTERS = [
  { value: "all", label: "All movement types", types: null },
  {
    value: "received",
    label: "Stock received",
    types: ["received"],
  },
  {
    value: "issued",
    label: "Stock issued",
    types: ["dispensed"],
  },
  {
    value: "adjustment",
    label: "Stock adjustment",
    types: ["adjustment_in", "adjustment_out"],
  },
  {
    value: "customer_return",
    label: "Customer return",
    types: ["customer_return", "customer_return_release", "return"],
  },
  {
    value: "supplier_return",
    label: "Supplier return",
    types: ["supplier_return"],
  },
  {
    value: "expired",
    label: "Expired stock removal",
    types: ["expired", "disposed"],
  },
  {
    value: "damaged",
    label: "Damaged stock removal",
    types: ["damaged"],
  },
];

export const STOCKTAKE_STATUS_META = {
  in_progress: {
    label: "In progress",
    badge: "bg-blue-50 text-blue-700 border-blue-200",
  },
  pending_review: {
    label: "Pending review",
    badge: "bg-amber-50 text-amber-700 border-amber-200",
  },
  completed: {
    label: "Completed",
    badge: "bg-green-50 text-green-700 border-green-200",
  },
  cancelled: {
    label: "Cancelled",
    badge: "bg-gray-100 text-gray-600 border-gray-200",
  },
};

export const RETURN_STATUS_META = {
  pending_inspection: {
    label: "Pending inspection",
    badge: "bg-amber-50 text-amber-700 border-amber-200",
  },
  approved: {
    label: "Released",
    badge: "bg-green-50 text-green-700 border-green-200",
  },
  rejected: {
    label: "Rejected",
    badge: "bg-red-50 text-red-700 border-red-200",
  },
  confirmed: {
    label: "Confirmed",
    badge: "bg-green-50 text-green-700 border-green-200",
  },
};

export const PO_STATUS_META = {
  draft: { label: "Draft", badge: "bg-gray-100 text-gray-700 border-gray-200" },
  pending: { label: "Pending", badge: "bg-blue-50 text-blue-700 border-blue-200" },
  sent: { label: "Sent", badge: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  partially_received: {
    label: "Partially received",
    badge: "bg-amber-50 text-amber-700 border-amber-200",
  },
  fully_received: {
    label: "Fully received",
    badge: "bg-green-50 text-green-700 border-green-200",
  },
  cancelled: {
    label: "Cancelled",
    badge: "bg-red-50 text-red-700 border-red-200",
  },
};

export function formatDateTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(value) {
  if (!value) return "-";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function toLocalDateInput(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function localDateKey(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return toLocalDateInput(date);
}

export function formatMoney(value) {
  const number = Number(value || 0);
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(number) ? number : 0);
}

export function Shortfall({ children }) {
  return <p className="text-xs text-red-600 font-medium">{children}</p>;
}

export function Spinner({ size = 16, className = "" }) {
  return <Loader2 size={size} className={`animate-spin ${className}`} />;
}

export function Alert({ type = "error", children, onClose }) {
  const styles = {
    error: "bg-red-50 border-red-200 text-red-700",
    success: "bg-green-50 border-green-200 text-green-700",
    info: "bg-blue-50 border-blue-200 text-blue-700",
    warning: "bg-amber-50 border-amber-200 text-amber-800",
  };
  const Icon = type === "success" ? CheckCircle2 : type === "info" ? Info : AlertTriangle;

  return (
    <div
      role={type === "error" ? "alert" : "status"}
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${styles[type] || styles.info}`}
    >
      <Icon size={17} className="mt-0.5 flex-shrink-0" />
      <div className="flex-1 min-w-0 break-words">{children}</div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss message"
          className="p-0.5 rounded-md hover:bg-black/5 flex-shrink-0"
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

export function StockPageHeader({ icon: Icon, title, description, onBack, actions, showBack = true }) {
  return (
    <div className="space-y-4">
      {showBack && (
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <button
            type="button"
            onClick={onBack}
            className="font-semibold text-[#0d7c78] hover:underline"
          >
            Stock Management
          </button>
          <span aria-hidden="true">/</span>
          <span className="text-gray-600" aria-current="page">{title}</span>
        </nav>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0e2a47] to-[#0d7c78] text-white flex items-center justify-center shadow-md flex-shrink-0">
            {Icon && <Icon size={21} />}
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">{title}</h1>
            {description && <p className="text-sm text-gray-500 mt-0.5">{description}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showBack && (
            <button type="button" onClick={onBack} className="btn-secondary text-sm">
              <ArrowLeft size={16} className="mr-2" />
              Back
            </button>
          )}
          {actions}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      {Icon && (
        <div className="w-14 h-14 rounded-2xl bg-[#e7f6f5] text-[#0d7c78] flex items-center justify-center mb-4">
          <Icon size={26} />
        </div>
      )}
      <h3 className="text-base font-bold text-gray-900">{title}</h3>
      {description && <p className="text-sm text-gray-500 max-w-md mt-1">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadingBlock({ label = "Loading..." }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-gray-500">
      <Spinner size={24} className="text-[#0d7c78]" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function AccessDenied({ title = "Manager access required", message, onBack }) {
  return (
    <div className="card text-center py-12">
      <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
        <Lock size={26} />
      </div>
      <h2 className="text-lg font-bold text-gray-900">{title}</h2>
      <p className="text-sm text-gray-500 mt-2 max-w-md mx-auto">
        {message || "Your account does not have permission to use this function. Ask a manager if you need access."}
      </p>
      {onBack && (
        <button type="button" className="btn-secondary mt-6" onClick={onBack}>
          <ArrowLeft size={16} className="mr-2" />
          Back to Stock Management
        </button>
      )}
    </div>
  );
}

const MODAL_WIDTHS = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
};

export function Modal({ title, subtitle, onClose, children, footer, size = "md" }) {
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape") onClose?.();
    }
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`relative bg-white rounded-2xl shadow-2xl w-full ${MODAL_WIDTHS[size] || MODAL_WIDTHS.md} border border-[#e2e8f0] max-h-[92vh] flex flex-col overflow-hidden animate-fade-in`}
      >
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[#e2e8f0] flex-shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-gray-900">{title}</h3>
            {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 rounded-xl text-gray-500 hover:bg-gray-100 hover:text-gray-800 flex-shrink-0"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-5 sm:p-6 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-[#e2e8f0] bg-[#f8fafc] flex-shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  busy = false,
  onConfirm,
  onClose,
}) {
  return (
    <Modal
      title={title}
      onClose={busy ? () => {} : onClose}
      size="sm"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={tone === "danger" ? "btn-danger" : "btn-primary"}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy && <Spinner size={15} className="mr-2" />}
            {busy ? "Working..." : confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-sm text-gray-600 space-y-2">{children}</div>
    </Modal>
  );
}

export function Badge({ children, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}
