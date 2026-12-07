import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import LeadDrawer from "./LeadDrawer";

const Ctx = createContext<(id: number) => void>(() => undefined);

/** Any screen can open a lead with useOpenLead()(id). */
export function LeadDrawerProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<number | null>(null);
  const close = useCallback(() => setId(null), []);
  return (
    <Ctx.Provider value={setId}>
      {children}
      <LeadDrawer id={id} onClose={close} />
    </Ctx.Provider>
  );
}

export const useOpenLead = () => useContext(Ctx);
