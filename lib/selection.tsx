import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

interface SelectionApi {
  active: boolean;
  ids: string[];
  count: number;
  has: (id: string) => boolean;
  start: (id: string) => void;
  toggle: (id: string) => void;
  selectAll: (ids: string[]) => void;
  clear: () => void;
}

const Ctx = createContext<SelectionApi | null>(null);

export function SelectionProvider({ children }: { children: React.ReactNode }) {
  const [ids, setIds] = useState<string[]>([]);
  const start = useCallback((id: string) => {
    setIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);
  const toggle = useCallback((id: string) => {
    setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);
  const selectAll = useCallback((next: string[]) => setIds([...new Set(next)]), []);
  const clear = useCallback(() => setIds([]), []);
  const has = useCallback((id: string) => ids.includes(id), [ids]);
  const value = useMemo<SelectionApi>(
    () => ({ active: ids.length > 0, ids, count: ids.length, has, start, toggle, selectAll, clear }),
    [ids, has, start, toggle, selectAll, clear],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSelection() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSelection outside provider');
  return ctx;
}
