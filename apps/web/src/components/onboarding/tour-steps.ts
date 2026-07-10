import type { Role } from '@cold-monitor/auth'

export type TourVariant = 'setup' | 'full'

export type TourStep = {
  id: string
  /** pathname (sem query) que o passo espera — usado para casar com usePathname */
  path: (slug: string) => string
  /** destino de navegação (com query, se diferente do path) */
  href?: (slug: string) => string
  target: string
  title: string
  body: string
  /** se ausente, o passo vale para todos os papéis */
  roles?: Role[]
  variants: TourVariant[]
}

const orgPath = (slug: string) => `/org/${slug}`
const settingsPath = (slug: string) => `/org/${slug}/settings`

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'brand',
    path: orgPath,
    target: '[data-tour="brand"]',
    title: 'Bem-vindo ao ColdMonitor',
    body: 'Este é o painel de monitoramento das suas câmaras frias. Vamos dar uma volta rápida.',
    variants: ['setup', 'full'],
  },
  {
    id: 'org-switcher',
    path: orgPath,
    target: '[data-tour="org-switcher"]',
    title: 'Suas organizações',
    body: 'Troque entre organizações por aqui. Cada uma tem seus próprios instrumentos e alertas.',
    variants: ['setup', 'full'],
  },
  {
    id: 'gauges',
    path: orgPath,
    target: '[data-tour="gauges"]',
    title: 'Leituras em tempo real',
    body: 'Cada medidor mostra a leitura atual do instrumento. A cor indica se está normal, em alerta ou crítico.',
    variants: ['full'],
  },
  {
    id: 'setup-download',
    path: orgPath,
    target: '[data-tour="setup-download"]',
    title: 'Instale o coletor',
    body: 'Você ainda não tem instrumentos. Baixe o app coletor para começar a receber leituras.',
    variants: ['setup'],
  },
  {
    id: 'collector-video',
    path: settingsPath,
    href: (slug) => `/org/${slug}/settings?tab=collector`,
    target: '[data-tour="collector-video"]',
    title: 'Como configurar o coletor',
    body: 'Assista ao passo a passo para instalar e ativar o coletor no computador da unidade.',
    variants: ['setup'],
  },
  {
    id: 'settings-nav',
    path: orgPath,
    target: '[data-tour="settings-nav"]',
    title: 'Configurações',
    body: 'Gerencie organização, usuários, coletor e notificações nas configurações.',
    roles: ['ADMIN'],
    variants: ['full'],
  },
  {
    id: 'notifications',
    path: settingsPath,
    href: (slug) => `/org/${slug}/settings?tab=notifications`,
    target: '[data-tour="notifications"]',
    title: 'Alertas por e-mail',
    body: 'Defina quem recebe alertas e com qual frequência quando um limite é ultrapassado.',
    roles: ['ADMIN'],
    variants: ['full'],
  },
  {
    id: 'profile',
    path: orgPath,
    target: '[data-tour="profile"]',
    title: 'Seu perfil',
    body: 'Aqui você acessa seu perfil, configurações e pode rever este tour quando quiser.',
    variants: ['setup', 'full'],
  },
]

export function buildTourSteps(params: {
  variant: TourVariant
  role: Role
}): TourStep[] {
  const { variant, role } = params

  return TOUR_STEPS.filter((step) => {
    if (!step.variants.includes(variant)) return false
    if (step.roles && !step.roles.includes(role)) return false
    return true
  })
}
