import type { ReactNode } from 'react'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-linear-to-br from-blue-50 to-indigo-100 p-4">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(37_99_235/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(37_99_235/0.04)_1px,transparent_1px)] bg-[size:32px_32px]"
      />
      <div className="relative z-10 flex w-full justify-center">{children}</div>
    </div>
  )
}
