import { ability, getCurrentMembership } from '@/auth/auth'
import { Header } from '@/components/header'
import { OnboardingLauncher } from '@/components/onboarding/onboarding-launcher'
import { OrganizationMonitoring } from '@/components/organization-monitoring'
import { getInstrumentsByOrganization } from '@/http/instruments/get-instruments-by-organization'
import { getOrganization } from '@/http/organizations/get-organization'
import { getProfile } from '@/http/users/get-profile'

export default async function HomeOrg({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const { organization } = await getOrganization(slug)
  const { instruments } = await getInstrumentsByOrganization(slug)
  const permissions = await ability(slug)
  const hasInstruments = instruments.length > 0
  const canManageOrganization = Boolean(permissions?.can('manage', 'all'))

  const { user } = await getProfile()
  const membership = await getCurrentMembership(slug)
  const role = membership?.role ?? 'VIEWER'
  const onboardingPending = user.onboardingCompletedAt === null

  return (
    <>
      <Header />
      <OnboardingLauncher
        pending={onboardingPending}
        role={role}
        hasInstruments={hasInstruments}
        slug={slug}
      />
      <main className="container mx-auto mb-8 pt-4 min-[1200px]:px-4">
        {hasInstruments && (
          <div className="mb-6">
            <h1 className="text-3xl font-bold tracking-tight">
              Monitoramento de Câmaras Frias
            </h1>
            <p className="text-muted-foreground">
              Acompanhe as leituras em tempo real da organização{' '}
              {organization.name}.
            </p>
          </div>
        )}

        <OrganizationMonitoring
          organizationId={organization.id}
          organizationSlug={slug}
          canManageOrganization={canManageOrganization}
          instrumentCount={instruments.length}
        />
      </main>
    </>
  )
}
