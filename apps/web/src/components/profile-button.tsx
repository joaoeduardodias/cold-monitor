import { ChevronDown, LogOut, Settings, User } from 'lucide-react'
import Link from 'next/link'

import { ability, auth, getCurrentMembership, getCurrentOrg } from '@/auth/auth'
import { getInstrumentsByOrganization } from '@/http/instruments/get-instruments-by-organization'
import { getInitials } from '@/utils/get-initials'

import { ReplayTourMenuItem } from './onboarding/replay-tour-menu-item'
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'

export async function ProfileButton() {
  const { user } = await auth()
  const currentOrg = await getCurrentOrg()
  const membership = currentOrg ? await getCurrentMembership(currentOrg) : null
  const role = membership?.role ?? 'VIEWER'
  const permissions = currentOrg ? await ability(currentOrg) : null
  const canAccessSettings = Boolean(
    currentOrg && permissions?.can('manage', 'all'),
  )
  const instruments = currentOrg
    ? (await getInstrumentsByOrganization(currentOrg)).instruments
    : []
  const hasInstruments = instruments.length > 0

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center space-x-2"
        data-tour="profile"
      >
        <div className="flex flex-col items-end">
          <span className="text-sm font-medium">{user.name}</span>
          <span className="text-muted-foreground text-xs text-ellipsis">
            {user.email}
          </span>
        </div>
        <Avatar className="size-10">
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} />}
          {user.name && (
            <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
          )}
        </Avatar>
        <ChevronDown className="text-muted-foreground size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end" forceMount>
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm leading-none font-medium">{user.name}</p>
            <p className="text-muted-foreground text-xs leading-none">
              {user.email}
            </p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        {canAccessSettings && (
          <DropdownMenuItem asChild>
            <Link
              href={`/org/${currentOrg}/settings`}
              className="cursor-pointer"
            >
              <Settings className="mr-2 size-4" />
              <span>Configurações</span>
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/auth/profile" className="cursor-pointer">
            <User className="mr-2 size-4" />
            <span>Perfil</span>
          </Link>
        </DropdownMenuItem>

        <ReplayTourMenuItem role={role} hasInstruments={hasInstruments} />

        <DropdownMenuSeparator />

        <DropdownMenuItem asChild>
          <a href="/api/auth/sign-out">
            <LogOut className="mr-2 size-4" />
            Sair
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
