import { PointerSensor, TouchSensor, useSensor, useSensors, type PointerSensorOptions } from '@dnd-kit/core'
import type { PointerEvent as ReactPointerEvent } from 'react'

/**
 * PointerSensor que ignora toque: no celular quem cuida do arraste é o TouchSensor
 * (com atraso), senão o PointerSensor dispara com 6px de movimento e "rouba" a
 * rolagem horizontal do Kanban. Mouse e caneta seguem idênticos ao de antes.
 */
class MousePenPointerSensor extends PointerSensor {
  static activators = [
    {
      eventName: 'onPointerDown' as const,
      handler: (event: ReactPointerEvent, options: PointerSensorOptions) =>
        event.nativeEvent.pointerType !== 'touch' &&
        PointerSensor.activators[0].handler(event, options),
    },
  ]
}

/**
 * Sensores dos quadros Kanban (Funil, Prospecção, Quadro):
 * - mouse/caneta: arrasta depois de 6px (comportamento do desktop inalterado);
 * - toque: segurar 200ms (tolerância 8px) — deslizar direto continua rolando a tela.
 * Os cards arrastáveis usam `touch-manipulation` (não `touch-none`) pra que o
 * deslizar no card ainda role a coluna/quadro antes do arraste começar.
 */
export function useKanbanSensors() {
  return useSensors(
    useSensor(MousePenPointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )
}
