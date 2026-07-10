'use client'

import 'driver.js/dist/driver.css'

import { type Driver, driver, type PopoverDOM } from 'driver.js'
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
  // Garante que a conclusão (finish + persistência) dispara no máximo uma vez
  // por dispensa. Teardown programático (destroy → g(false)) nunca reentra aqui.
  const dismissedRef = useRef(false)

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
      if (dismissedRef.current) return
      dismissedRef.current = true
      finish()
      completeOnboardingAction()
    }

    // Botões próprios: assumimos controle total do rodapé para não depender da
    // lógica de habilitar/desabilitar do driver.js (que desativa "anterior" no
    // primeiro passo de cada instância).
    const renderButtons = (popover: PopoverDOM) => {
      const { footerButtons } = popover
      footerButtons.replaceChildren()

      // Sem as classes driver-popover-*-btn, o handler delegado do driver.js
      // não intercepta o clique (não chama stopImmediatePropagation), então os
      // nossos listeners disparam normalmente.
      if (index > 0) {
        const prevButton = document.createElement('button')
        prevButton.type = 'button'
        prevButton.className = 'driver-popover-footer-btn'
        prevButton.textContent = 'Anterior'
        prevButton.addEventListener('click', goPrev)
        footerButtons.appendChild(prevButton)
      }

      const skipButton = document.createElement('button')
      skipButton.type = 'button'
      skipButton.className = 'driver-popover-footer-btn'
      skipButton.textContent = 'Pular'
      skipButton.addEventListener('click', skip)
      footerButtons.appendChild(skipButton)

      const nextButton = document.createElement('button')
      nextButton.type = 'button'
      nextButton.className = 'driver-popover-footer-btn'
      nextButton.textContent = index === total - 1 ? 'Concluir' : 'Próximo'
      nextButton.addEventListener('click', goNext)
      footerButtons.appendChild(nextButton)
    }

    waitForElement(step.target, 4000).then((el) => {
      if (cancelled) return
      if (!el) {
        // Alvo não apareceu: pula o passo para o tour nunca travar.
        goNext()
        return
      }

      dismissedRef.current = false

      const instance = driver({
        allowClose: true,
        overlayClickBehavior: 'close',
        overlayColor: 'rgba(15, 23, 42, 0.55)',
        // Esc / clique no overlay / botão "×" chegam aqui via g(true); precisamos
        // destruir manualmente (o driver.js retorna cedo quando o hook existe) e
        // então persistir. destroy() usa g(false), que jamais reentra neste hook.
        onDestroyStarted: () => {
          driverRef.current?.destroy()
          skip()
        },
        steps: [
          {
            element: step.target,
            popover: {
              title: step.title,
              description: step.body,
              showButtons: ['close'],
              showProgress: true,
              progressText: `Passo ${index + 1} de ${total}`,
              onPopoverRender: renderButtons,
            },
          },
        ],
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
