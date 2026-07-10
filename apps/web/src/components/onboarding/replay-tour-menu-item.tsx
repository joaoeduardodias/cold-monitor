'use client'

import type { Role } from '@cold-monitor/auth'
import { LifeBuoy } from 'lucide-react'

import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useOnboardingStore } from '@/stores/onboarding-store'

import { buildTourSteps } from './tour-steps'

type ReplayTourMenuItemProps = {
  role: Role
  hasInstruments: boolean
}

export function ReplayTourMenuItem({
  role,
  hasInstruments,
}: ReplayTourMenuItemProps) {
  return (
    <DropdownMenuItem
      className="cursor-pointer"
      onSelect={() => {
        const variant = hasInstruments ? 'full' : 'setup'
        const steps = buildTourSteps({ variant, role })
        useOnboardingStore
          .getState()
          .start({ variant, stepIds: steps.map((step) => step.id) })
      }}
    >
      <LifeBuoy className="mr-2 size-4" />
      <span>Rever tour guiado</span>
    </DropdownMenuItem>
  )
}
