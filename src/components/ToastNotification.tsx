import { CheckCircle2, X } from 'lucide-react';

export interface ToastData {
  id: number;
  title: string;
  description?: string;
}

interface ToastNotificationProps {
  toast: ToastData | null;
  onDismiss: () => void;
}

export function ToastNotification({ toast, onDismiss }: ToastNotificationProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-20 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-md z-50 bg-white border-2 border-[#009F9B] rounded-xl shadow-lg p-4 flex items-start gap-3"
    >
      <div className="w-8 h-8 rounded-lg bg-[#009F9B]/10 flex items-center justify-center text-[#009F9B] shrink-0">
        <CheckCircle2 className="w-5 h-5" />
      </div>
      <div className="flex-1 space-y-1">
        <p className="text-sm font-bold text-[#454545]">{toast.title}</p>
        {toast.description && (
          <p className="text-xs text-[#454545]/80 leading-relaxed">{toast.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="بستن اعلان"
        className="w-7 h-7 rounded-lg text-[#454545]/60 hover:bg-[#F5F6F6] flex items-center justify-center shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
