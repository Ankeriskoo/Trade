import { createContext, useContext, useState, useCallback, useMemo, useRef } from 'react';

const ToastContext = createContext(null);

let toastId = 0;

/**
 * Lightweight toast notification system.
 *
 *   const { toast } = useToast();
 *   toast('Trade added', 'success');
 *
 * Types: 'success' | 'error' | 'info'
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) { clearTimeout(timer); timers.current.delete(id); }
  }, []);

  const toast = useCallback((message, type = 'info', duration = 3500) => {
    const id = ++toastId;
    setToasts(prev => [...prev, { id, message, type }]);
    const timer = setTimeout(() => dismiss(id), duration);
    timers.current.set(id, timer);
  }, [dismiss]);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastContainer({ toasts, onDismiss }) {
  const typeStyles = {
    success: 'border-emerald-500/40 bg-emerald-950/95 text-emerald-300',
    error: 'border-red-500/40 bg-red-950/95 text-red-300',
    info: 'border-blue-500/40 bg-blue-950/95 text-blue-300',
  };
  const typeIcons = { success: '✅', error: '⚠️', info: 'ℹ️' };

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 items-end pointer-events-none">
      {toasts.map(t => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto flex items-start gap-2.5 max-w-xs w-full sm:w-80 rounded-xl border px-4 py-3 shadow-2xl animate-slide-up backdrop-blur-md ${typeStyles[t.type]}`}
        >
          <span className="text-sm leading-none mt-0.5">{typeIcons[t.type]}</span>
          <p className="text-xs font-medium leading-relaxed flex-1">{t.message}</p>
          <button
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss"
            className="text-xs opacity-60 hover:opacity-100 transition-opacity"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
