import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

const ToastContext = createContext(null);

const TOAST_STYLES = {
  success: {
    icon: CheckCircle2,
    title: "Success",
    box: "bg-green-50 text-green-600",
    bar: "bg-green-500",
  },
  error: {
    icon: AlertCircle,
    title: "Something went wrong",
    box: "bg-red-50 text-red-600",
    bar: "bg-red-500",
  },
  info: {
    icon: Info,
    title: "Notice",
    box: "bg-[#e7f6f5] text-[#0d7c78]",
    bar: "bg-[#0ea5a0]",
  },
};

const TOAST_DURATION = 4500;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(0);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.filter(item => item.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback((type, message, title) => {
    if (!message) return;
    const id = ++nextId.current;
    setToasts(prev => [...prev.slice(-3), { id, type, message, title }]);
    const timer = setTimeout(() => dismiss(id), TOAST_DURATION);
    timers.current.set(id, timer);
  }, [dismiss]);

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      activeTimers.forEach(clearTimeout);
      activeTimers.clear();
    };
  }, []);

  const toast = useMemo(() => ({
    success: (message, title) => push("success", message, title),
    error: (message, title) => push("error", message, title),
    info: (message, title) => push("info", message, title),
  }), [push]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-4 z-[120] flex flex-col items-center gap-3 px-4 sm:inset-x-auto sm:right-6 sm:top-6 sm:items-end sm:px-0"
      >
        {toasts.map(item => {
          const style = TOAST_STYLES[item.type] || TOAST_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={item.id}
              role={item.type === "error" ? "alert" : "status"}
              className="pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white px-4 py-3.5 pr-10 shadow-xl animate-slide-up sm:w-96"
            >
              <span className={`absolute inset-y-0 left-0 w-1 ${style.bar}`} aria-hidden="true" />
              <span className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${style.box}`}>
                <Icon size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-900">{item.title || style.title}</p>
                <p className="mt-0.5 break-words text-sm text-gray-600">{item.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="absolute right-2.5 top-2.5 rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used inside ToastProvider");
  }
  return context;
}
