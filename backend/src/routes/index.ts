import { FastifyInstance } from 'fastify'
import { authRoutes } from './auth.routes'
import { userRoutes } from './users.routes'
import { stageRoutes } from './stages.routes'
import { leadRoutes } from './leads.routes'
import { taskRoutes } from './tasks.routes'
import { taskListRoutes } from './task-lists.routes'
import { customerRoutes } from './customers.routes'
import { dashboardRoutes } from './dashboard.routes'
import { leadRoutes as prospectRoutes, nichoRoutes } from './lead.routes'
import { campaignRoutes } from './campaign.routes'
import { goalRoutes } from './goals.routes'
import { supportRoutes } from './support.routes'
import { supportInboundRoutes } from './support-inbound.routes'
import { onboardingRoutes } from './onboarding.routes'
import { briefingPublicRoutes } from './briefing-public.routes'
import { financialAdminRoutes, financialRoutes } from './financial.routes'
import { zapsignWebhookRoutes } from './zapsign-webhook.routes'
import { reportRoutes } from './reports.routes'
import { documentRoutes } from './documents.routes'
import { calendarRoutes, googleCalendarCallbackRoutes } from './calendar.routes'
import { proposalRoutes } from './proposals.routes'
import { arenahubRoutes } from './arenahub.routes'
import { siteLeadRoutes } from './site-leads.routes'
import { whatsappWebhookRoutes } from './whatsapp-webhook.routes'

// Cada módulo de segmento futuro entra aqui com o seu próprio prefixo
// (ex.: /api/financeiro, /api/suporte), mantendo auth/usuários compartilhados.
export async function registerRoutes(app: FastifyInstance) {
  app.register(authRoutes, { prefix: '/api/auth' })
  app.register(userRoutes, { prefix: '/api/users' })

  // ── Módulo Comercial ──
  app.register(stageRoutes, { prefix: '/api/commercial/stages' })
  app.register(leadRoutes, { prefix: '/api/commercial/leads' })
  app.register(taskRoutes, { prefix: '/api/commercial/tasks' })
  app.register(taskListRoutes, { prefix: '/api/commercial/task-lists' })
  app.register(customerRoutes, { prefix: '/api/commercial/customers' })
  app.register(dashboardRoutes, { prefix: '/api/commercial/dashboard' })
  app.register(goalRoutes, { prefix: '/api/commercial/goals' })
  app.register(proposalRoutes, { prefix: '/api/commercial/proposals' }) // propostas comerciais em PDF (3/6/12 meses)
  // Prospecção e campanhas de WhatsApp (portado do Super Admin do ArenaHub)
  app.register(nichoRoutes, { prefix: '/api/commercial/nichos' })
  app.register(prospectRoutes, { prefix: '/api/commercial/prospects' })
  app.register(campaignRoutes, { prefix: '/api/commercial/campaigns' })

  // ── Calendário de reuniões (Google Calendar/Meet) ──
  app.register(calendarRoutes, { prefix: '/api/calendar' })
  app.register(googleCalendarCallbackRoutes, { prefix: '/api/public/google-calendar' }) // retorno do OAuth do Google

  // ── Módulo Relatórios (ADMIN/MANAGER) ──
  app.register(reportRoutes, { prefix: '/api/reports' })

  // ── Módulo Suporte ──
  app.register(supportRoutes, { prefix: '/api/support' })
  app.register(supportInboundRoutes, { prefix: '/api/public/support' }) // ArenaHub → CRM, por chave de API
  app.register(onboardingRoutes, { prefix: '/api/support' }) // Kanban de clientes + briefings
  app.register(briefingPublicRoutes, { prefix: '/api/public/briefing' }) // link público do briefing

  // ── Módulo Financeiro ──
  app.register(financialRoutes, { prefix: '/api/financial' }) // visão geral + contratos (ADMIN/MANAGER)
  app.register(financialAdminRoutes, { prefix: '/api/financial' }) // integrações + subcontas Asaas (ADMIN)
  app.register(documentRoutes, { prefix: '/api/documents' }) // contratos assinados e documentos do cliente (ADMIN/MANAGER)
  app.register(zapsignWebhookRoutes, { prefix: '/api/public/zapsign' }) // ZapSign → CRM, por segredo no path

  // ── Módulo ArenaHub (antigo Super Admin do ArenaHub) ──
  app.register(arenahubRoutes, { prefix: '/api/arenahub' }) // administração das arenas (ADMIN), via API do ArenaHub
  app.register(whatsappWebhookRoutes, { prefix: '/api/public/whatsapp' }) // Evolution API → CRM (respostas às campanhas), segredo no path
  app.register(siteLeadRoutes, { prefix: '/api/public/site-leads' }) // formulário do site, repassado pelo ArenaHub
}
