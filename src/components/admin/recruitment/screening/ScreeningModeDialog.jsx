// Full-screen "screening mode": the screener's profile, queue and review board
// on their own, without the admin sidebar. Opened from the CV screening tab;
// Esc or the close button returns to it.
import { useEffect, useRef } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import ScreenerView from "./ScreenerView";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ScreeningModeDialog({ onClose }) {
  const dialogRef = useRef(null);
  const scrollRef = useRef(null);
  const closeRef = useRef(null);

  // Lock the page behind, focus the dialog, give focus back when closing.
  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    // Keep Tab inside the dialog.
    const items = [...(dialogRef.current?.querySelectorAll(FOCUSABLE) ?? [])];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="screening-mode-title"
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-50 flex flex-col bg-canvas/95 backdrop-blur-xl"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-elevated-1/80 px-4 py-3 sm:px-6">
        <div>
          <h2 id="screening-mode-title" className="text-base font-semibold text-white">
            CV screening
          </h2>
          <p className="text-xs text-white/50">Your assigned CVs · Esc to leave</p>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Leave screening mode"
          className="rounded-lg border border-white/10 p-2 text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <XMarkIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
          <ScreenerView onScrollTop={() => scrollRef.current?.scrollTo({ top: 0 })} />
        </div>
      </div>
    </div>
  );
}
