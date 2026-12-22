import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Alert } from './Alert.js';
import { Button } from './Button.js';

const NoticeContext = createContext<{
  notice: string | null;
  show: (text: string | null) => void;
} | null>(null);

/** Holds the last confirmed outcome above the page, so it outlives the button that caused it. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, show] = useState<string | null>(null);
  return <NoticeContext.Provider value={{ notice, show }}>{children}</NoticeContext.Provider>;
}

export function useNotice(): (text: string) => void {
  const context = useContext(NoticeContext);
  if (!context) throw new Error('useNotice cần NoticeProvider');
  return context.show;
}

/** Where the outcome appears; it takes focus because the dialog and its opener may both be gone. */
export function NoticeArea() {
  const context = useContext(NoticeContext);
  const box = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const notice = context?.notice ?? null;
  const show = context?.show;
  useEffect(() => {
    if (notice) box.current?.focus();
  }, [notice]);
  useEffect(() => {
    show?.(null);
  }, [pathname, show]);
  if (!notice) return null;
  return (
    <div ref={box} tabIndex={-1} className="mb-6 outline-none">
      <Alert tone="ok" title={notice}>
        <Button variant="secondary" onClick={() => show?.(null)}>
          Đã hiểu
        </Button>
      </Alert>
    </div>
  );
}
