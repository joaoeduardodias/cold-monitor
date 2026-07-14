import { Gauge } from 'lucide-react'

import { CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

interface AuthCardHeaderProps {
  title: string
  description: string
}

export function AuthCardHeader({ title, description }: AuthCardHeaderProps) {
  return (
    <CardHeader className="space-y-1">
      <div className="mb-2 flex flex-col items-center gap-2">
        <div className="rounded-2xl bg-linear-to-br from-blue-600 to-blue-700 p-3 shadow-lg shadow-blue-600/20">
          <Gauge className="h-8 w-8 text-white" aria-hidden="true" />
        </div>
        <span className="text-foreground text-lg font-semibold tracking-tight">
          ColdMonitor
        </span>
      </div>

      <CardTitle className="text-center text-2xl">{title}</CardTitle>

      <CardDescription className="text-center">{description}</CardDescription>
    </CardHeader>
  )
}
