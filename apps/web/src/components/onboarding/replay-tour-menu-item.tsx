'use client'

import type { Role } from '@cold-monitor/auth'
import { LifeBuoy } from 'lucide-react'

import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useOnboardingStore } from '@/stores/onboarding-store'

import { buildTourSteps } from './tour-steps'

export function ReplayTourMenuItem({ role }: { role: Role }) {
  return (
    <DropdownMenuItem
      className="cursor-pointer"
      onSelect={() => {
        const steps = buildTourSteps({ variant: 'full', role })
        useOnboardingStore
          .getState()
          .start({ variant: 'full', stepIds: steps.map((step) => step.id) })
      }}
    >
      <LifeBuoy className="mr-2 size-4" />
      <span>Rever tour guiado</span>
    </DropdownMenuItem>
  )
}
