import { useCallback, useRef } from "react";
import type { MouseEvent as ReactMouseEvent, TouchEvent as ReactTouchEvent } from "react";

interface UseLongPressOptions {
  delay?: number;
  moveThreshold?: number;
  onLongPress: () => void;
}

/**
 * Reliable mobile touch long-press + desktop right-click handler.
 * Cancels automatically when the user scrolls/swipes and suppresses the
 * trailing synthetic click after a long-press fires.
 */
export function useLongPress({
  delay = 460,
  moveThreshold = 10,
  onLongPress,
}: UseLongPressOptions) {
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const firedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const onTouchStart = useCallback(
    (e: ReactTouchEvent) => {
      if (e.touches.length !== 1) return;
      firedRef.current = false;
      const touch = e.touches[0];
      startRef.current = { x: touch.clientX, y: touch.clientY };
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        firedRef.current = true;
        try {
          if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
            navigator.vibrate(18);
          }
        } catch {
          // ignore vibration errors
        }
        onLongPress();
      }, delay);
    },
    [clearTimer, delay, onLongPress]
  );

  const onTouchMove = useCallback(
    (e: ReactTouchEvent) => {
      if (!startRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = Math.abs(touch.clientX - startRef.current.x);
      const dy = Math.abs(touch.clientY - startRef.current.y);
      if (dx > moveThreshold || dy > moveThreshold) {
        clearTimer();
      }
    },
    [clearTimer, moveThreshold]
  );

  const onTouchEnd = useCallback(() => {
    clearTimer();
    startRef.current = null;
  }, [clearTimer]);

  const onContextMenu = useCallback(
    (e: ReactMouseEvent) => {
      e.preventDefault();
      clearTimer();
      firedRef.current = false;
      onLongPress();
    },
    [clearTimer, onLongPress]
  );

  const consumeLongPressClick = useCallback(() => {
    if (firedRef.current) {
      firedRef.current = false;
      return true;
    }
    return false;
  }, []);

  return {
    handlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel: onTouchEnd,
      onContextMenu,
    },
    consumeLongPressClick,
  };
}
