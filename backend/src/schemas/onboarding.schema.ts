import { z } from 'zod'

export const ONBOARDING_STAGES = ['CADASTRO', 'CONTRATO', 'BRIEFING_CONFIG', 'CONFIGURACAO', 'CONFIG_CONCLUIDA', 'ENTREGA', 'ATIVO'] as const
export type OnboardingStage = (typeof ONBOARDING_STAGES)[number]

export const stageChangeSchema = z.object({ stage: z.enum(ONBOARDING_STAGES) })

export const scheduleDeliverySchema = z.object({
  scheduledDeliveryAt: z.coerce.date(),
  deliveryMeetLink: z.string().trim().url('Link inválido').max(500).nullish().transform((v) => v || null),
})
