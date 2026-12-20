import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const CrmToastContext = createContext(null);

function useCrmToasts() {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const notify = useCallback((message, type = 'success') => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((current) => [...current.slice(-3), { id, message, type }]);
    const timer = window.setTimeout(() => dismiss(id), type === 'error' ? 6500 : 4200);
    timers.current.set(id, timer);
  }, [dismiss]);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
  }, []);

  return { toasts, notify, dismiss };
}

function ToastIcon({ type }) {
  if (type === 'error') return <AlertCircle size={18} />;
  if (type === 'info') return <Info size={18} />;
  return <CheckCircle2 size={18} />;
}

function CrmToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div className="crm-toast-stack" aria-live="polite" aria-label="CRM notifications">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`crm-toast crm-toast--${toast.type || 'success'}`}
          role={toast.type === 'error' ? 'alert' : 'status'}
        >
          <ToastIcon type={toast.type} />
          <span>{toast.message}</span>
          <button type="button" className="crm-toast__close" aria-label="Dismiss notification" onClick={() => onDismiss(toast.id)}>
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function CrmToastProvider({ children }) {
  const { toasts, notify, dismiss } = useCrmToasts();
  return (
    <CrmToastContext.Provider value={{ notify, dismiss }}>
      {children}
      <CrmToastStack toasts={toasts} onDismiss={dismiss} />
    </CrmToastContext.Provider>
  );
}

/** Returns a stable notifier; safe to call outside the provider (no-op). */
export function useCrmToast() {
  const context = useContext(CrmToastContext);
  return context?.notify || (() => {});
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Adds Escape-to-close, focus trapping and focus restoration to CRM dialogs.
 * The returned ref belongs on the element with role="dialog".
 */
export function useCrmDialog({ onClose, disabled = false } = {}) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const disabledRef = useRef(disabled);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => { disabledRef.current = disabled; }, [disabled]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusableItems = () => Array.from(dialogRef.current?.querySelectorAll(FOCUSABLE) || [])
      .filter((element) => element.getClientRects().length > 0);

    const focusFrame = window.requestAnimationFrame(() => {
      const preferred = dialogRef.current?.querySelector('[data-dialog-autofocus], [autofocus]');
      (preferred || focusableItems()[0])?.focus();
    });

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (disabledRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableItems();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!dialogRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, []);

  return dialogRef;
}

function SkeletonLine({ variant }) {
  if (variant === 'stat') {
    return (
      <div className="crm-skeleton crm-skeleton--stat">
        <span className="crm-skeleton__icon" />
        <span className="crm-skeleton__stack"><i /><i /></span>
      </div>
    );
  }
  if (variant === 'table') {
    return (
      <div className="crm-skeleton crm-skeleton--table">
        {[72, 108, 88, 130, 74, 62].map((width, index) => <i key={index} style={{ width: `${width}px` }} />)}
      </div>
    );
  }
  if (variant === 'card') {
    return (
      <div className="crm-skeleton crm-skeleton--card">
        <i style={{ width: '78%' }} /><i style={{ width: '55%' }} /><i style={{ width: '90%' }} /><i style={{ width: '64%' }} />
      </div>
    );
  }
  if (variant === 'followup' || variant === 'detail') {
    return (
      <div className="crm-skeleton crm-skeleton--followup">
        <i style={{ width: '62%' }} /><i style={{ width: '88%' }} /><i style={{ width: '46%' }} />
      </div>
    );
  }
  return <div className="crm-skeleton crm-skeleton--line"><i style={{ width: '82%' }} /></div>;
}

/** Lightweight loading placeholders that keep layout stable while data loads. */
export function CrmSkeleton({ variant = 'line', count = 1 }) {
  return (
    <div className={`crm-skeleton-group crm-skeleton-group--${variant}`} role="status" aria-label="Loading">
      <span className="crm-sr-only">Loading</span>
      {Array.from({ length: count }, (_, index) => <SkeletonLine key={index} variant={variant} />)}
    </div>
  );
}
