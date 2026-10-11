import { create } from 'zustand'

/** Visão geral do cliente: um modal só, montado no layout, que qualquer módulo abre pelo id do cliente. */
interface CustomerOverviewState {
  customerId: string | null
  /** Aumenta a cada alteração feita pela visão geral (ex.: briefing editado), para as telas abertas recarregarem. */
  version: number
  open: (customerId: string) => void
  close: () => void
  changed: () => void
}

export const useCustomerOverview = create<CustomerOverviewState>((set) => ({
  customerId: null,
  version: 0,
  open: (customerId) => set({ customerId }),
  close: () => set({ customerId: null }),
  changed: () => set((s) => ({ version: s.version + 1 })),
}))

/** Atalho para usar fora de componentes/hooks (ex.: dentro de callbacks de tabelas). */
export const openCustomerOverview = (customerId: string) => useCustomerOverview.getState().open(customerId)
