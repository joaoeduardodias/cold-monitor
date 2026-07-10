'use client'

import 'driver.js/dist/driver.css'

import { type Driver, driver } from 'driver.js'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { completeOnboardingAction } from '@/app/(home)/onboarding/actions'
import { useOnboardingStore } from '@/stores/onboarding-store'

import { TOUR_STEPS } from './tour-steps'
import { waitForElement } from './wait-for-element'

function slugFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/org\/([^/]+)/)
  return match?.[1] ?? null
}

export function OnboardingProvider() {
  const status = useOnboardingStore((s) => s.status)
  const stepIds = useOnboardingStore((s) => s.stepIds)
  const index = useOnboardingStore((s) => s.index)
  const next = useOnboardingStore((s) => s.next)
  const prev = useOnboardingStore((s) => s.prev)
  const finish = useOnboardingStore((s) => s.finish)

  const pathname = usePathname()
  const router = useRouter()
  const driverRef = useRef<Driver | null>(null)

  useEffect(() => {
    if (status !== 'running') {
      driverRef.current?.destroy()
      driverRef.current = null
      return
    }

    const slug = slugFromPath(pathname)
    const step = TOUR_STEPS.find((s) => s.id === stepIds[index])
    if (!slug || !step) return

    // Passo de outra rota: aguardando navegação — não faz nada aqui.
    if (step.path(slug) !== pathname) return

    const total = stepIds.length
    let cancelled = false

    const goNext = () => {
      const nextStep = TOUR_STEPS.find((s) => s.id === stepIds[index + 1])
      if (index >= total - 1 || !nextStep) {
        finish()
        completeOnboardingAction()
        return
      }
      next()
      if (nextStep.path(slug) !== pathname) {
        router.push(nextStep.href ? nextStep.href(slug) : nextStep.path(slug))
      }
    }

    const goPrev = () => {
      const prevStep = TOUR_STEPS.find((s) => s.id === stepIds[index - 1])
      if (index <= 0 || !prevStep) return
      prev()
      if (prevStep.path(slug) !== pathname) {
        router.push(prevStep.href ? prevStep.href(slug) : prevStep.path(slug))
      }
    }

    const skip = () => {
      finish()
      completeOnboardingAction()
    }

    waitForElement(step.target, 4000).then((el) => {
      if (cancelled) return
      if (!el) {
        // Alvo não apareceu: pula o passo para o tour nunca travar.
        goNext()
        return
      }

      const instance = driver({
        allowClose: true,
        overlayColor: 'rgba(15, 23, 42, 0.55)',
        steps: [
          {
            element: step.target,
            popover: {
              title: step.title,
              description: step.body,
              showButtons: ['next', 'previous', 'close'],
              nextBtnText: index === total - 1 ? 'Concluir' : 'Próximo',
              prevBtnText: 'Anterior',
              progressText: `Passo ${index + 1} de ${total}`,
            },
          },
        ],
        onNextClick: goNext,
        onPrevClick: goPrev,
        onCloseClick: skip,
      })

      driverRef.current = instance
      instance.drive()
    })

    return () => {
      cancelled = true
      driverRef.current?.destroy()
      driverRef.current = null
    }
  }, [status, stepIds, index, pathname, router, next, prev, finish])

  return null
}
