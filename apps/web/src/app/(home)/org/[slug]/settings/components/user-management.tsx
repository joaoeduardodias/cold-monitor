'use client'

import type { Role } from '@cold-monitor/auth'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Clock,
  Edit,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react'
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useMemo,
  useState,
} from 'react'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useControlledForm } from '@/hooks/use-controlled-form'
import { createInvite } from '@/http/invites/create-invite'
import { getInvites } from '@/http/invites/get-invites'
import { revokeInvite } from '@/http/invites/revoke-invite'
import { getMembers } from '@/http/members/get-members'
import { removeMember } from '@/http/members/remove-member'
import { toggleStatusMember } from '@/http/members/toggle-status-member'
import { updateMember } from '@/http/members/update-member'
import {
  inviteSchema,
  memberSchema,
  parseRecipients,
  userSchema,
} from '@/lib/settings-schemas'

type Member = {
  id: string
  userId: string
  role: Role
  name: string | null
  isActive: boolean
  email: string
  avatarUrl: string | null
}

type User = {
  id: string
  name: string
  email: string
  role: Role
  isActive: boolean
  createdAt: string
  // The owner and the signed-in user cannot be managed from this list.
  isProtected: boolean
}

type UserManagementProps = {
  organizationSlug?: string
  ownerUserId?: string
  currentUserId?: string
}

type Invite = {
  id: string
  email: string
  role: Role
  status: 'pending'
  sentAt: string
  expiresAt: string
  sentBy: string
  message?: string
}

const roleLabels: Record<string, string> = {
  admin: 'Administrador',
  operator: 'Operador',
  viewer: 'Visualizador',
  editor: 'Editor',
}

const roleColors: Record<string, string> = {
  admin: 'bg-red-50 text-red-700 border-red-200',
  operator: 'bg-blue-50 text-blue-700 border-blue-200',
  viewer: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  editor: 'bg-purple-50 text-purple-700 border-purple-200',
}

export function UserManagement({
  organizationSlug,
  ownerUserId,
  currentUserId,
}: UserManagementProps) {
  const queryClient = useQueryClient()
  const [deletingMemberId, setDeletingMemberId] = useState<string | null>(null)
  const [togglingMemberId, setTogglingMemberId] = useState<string | null>(null)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [editingMember, setEditingMember] = useState<User | null>(null)
  const [editRole, setEditRole] = useState<Role>('VIEWER')
  const {
    data: membersData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['members', organizationSlug],
    queryFn: async () => {
      if (!organizationSlug) return []
      const { members } = await getMembers(organizationSlug)
      return members
    },
    enabled: Boolean(organizationSlug),
    staleTime: 30_000,
    gcTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  })

  const users = useMemo<User[]>(
    () =>
      (membersData || []).map((member: Member) => ({
        id: member.id,
        name: member.name ?? 'Sem nome',
        email: member.email,
        role: member.role,
        isActive: member.isActive,
        createdAt: '—',
        isProtected:
          member.userId === ownerUserId || member.userId === currentUserId,
      })),
    [membersData, ownerUserId, currentUserId],
  )

  const [newUser, setNewUser] = useState<{
    name: string
    email: string
    role: 'admin' | 'operator' | 'viewer' | 'editor'
  }>({
    name: '',
    email: '',
    role: 'viewer',
  })

  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [searchUser, setSearchUser] = useState('')
  const [searchInvite, setSearchInvite] = useState('')
  const [isInviteOpen, setIsInviteOpen] = useState(false)

  const [inviteForm, setInviteForm] = useState({
    emails: '',
    role: 'viewer' as 'admin' | 'operator' | 'viewer' | 'editor',
    message: '',
  })

  const handleAddUser = useControlledForm(
    userSchema,
    newUser,
  )(() => {
    toast.info('A criação de usuários reais ainda não está habilitada.')
    setNewUser({ name: '', email: '', role: 'viewer' })
    setIsDialogOpen(false)
  })

  const { mutateAsync: removeMemberMutation } = useMutation({
    mutationFn: async (memberId: string) => {
      if (!organizationSlug) {
        throw new Error('Slug da organização não informado')
      }
      await removeMember({ org: organizationSlug, memberId })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['members', organizationSlug],
      })
      toast.success('Usuário removido!')
    },
    onError: () => {
      toast.error('Não foi possível remover o usuário.')
    },
  })

  const deleteUser = async (id: string) => {
    try {
      setDeletingMemberId(id)
      await removeMemberMutation(id)
    } finally {
      setDeletingMemberId(null)
    }
  }

  const { mutateAsync: updateMemberMutation, isPending: isUpdatingMember } =
    useMutation({
      mutationFn: async ({
        memberId,
        role,
      }: {
        memberId: string
        role: Role
      }) => {
        if (!organizationSlug) {
          throw new Error('Slug da organização não informado')
        }
        await updateMember({ org: organizationSlug, memberId, role })
      },
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: ['members', organizationSlug],
        })
        toast.success('Membro atualizado!')
      },
      onError: () => {
        toast.error('Não foi possível atualizar o membro.')
      },
    })

  const { mutateAsync: toggleMemberStatusMutation } = useMutation({
    mutationFn: async ({
      memberId,
      status,
    }: {
      memberId: string
      status: 'active' | 'inactive'
    }) => {
      if (!organizationSlug) {
        throw new Error('Slug da organização não informado')
      }
      await toggleStatusMember({ org: organizationSlug, memberId, status })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['members', organizationSlug],
      })
      toast.success('Status do usuário alterado!')
    },
    onError: () => {
      toast.error('Não foi possível alterar o status do usuário.')
    },
  })

  const toggleUserStatus = async (
    id: string,
    status: 'active' | 'inactive',
  ) => {
    try {
      setTogglingMemberId(id)
      await toggleMemberStatusMutation({ memberId: id, status })
    } finally {
      setTogglingMemberId(null)
    }
  }

  const openEditMember = (user: User) => {
    setEditingMember(user)
    setEditRole(user.role)
    setIsEditOpen(true)
  }

  const handleUpdateMember = useControlledForm(memberSchema, {
    role: editRole,
  })(async ({ role }) => {
    if (!editingMember) return
    await updateMemberMutation({ memberId: editingMember.id, role })
    setIsEditOpen(false)
  })

  const getRoleBadge = (role: Role) => {
    switch (role) {
      case 'ADMIN':
        return (
          <Badge className="bg-red-500 hover:bg-red-500">Administrador</Badge>
        )
      case 'OPERATOR':
        return <Badge className="bg-blue-500 hover:bg-blue-500">Operador</Badge>
      case 'VIEWER':
        return (
          <Badge className="bg-gray-500 hover:bg-gray-500">Visualizador</Badge>
        )
      case 'EDITOR':
        return (
          <Badge className="bg-purple-500 hover:bg-purple-500">Editor</Badge>
        )
      default:
        return <Badge>Desconhecido</Badge>
    }
  }

  const getStatusBadge = (isActive: boolean) => {
    return isActive ? (
      <Badge className="bg-green-500 hover:bg-green-500">Ativo</Badge>
    ) : (
      <Badge className="bg-gray-500 hover:bg-gray-500">Inativo</Badge>
    )
  }

  const {
    data: invitesData,
    isLoading: isInvitesLoading,
    error: invitesError,
  } = useQuery({
    queryKey: ['invites', organizationSlug],
    queryFn: async () => {
      if (!organizationSlug) return []
      const { invites } = await getInvites(organizationSlug)
      return invites
    },
    enabled: Boolean(organizationSlug),
    staleTime: 30_000,
    gcTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  })

  const roleToApi = (role: 'admin' | 'operator' | 'viewer' | 'editor') =>
    role.toUpperCase() as Role
  const roleToLabelKey = (role: Role) =>
    role.toLowerCase() as keyof typeof roleLabels

  const filteredUsers = users.filter(
    (u) =>
      u.name.toLowerCase().includes(searchUser.toLowerCase()) ||
      u.email.toLowerCase().includes(searchUser.toLowerCase()),
  )

  const invites = useMemo<Invite[]>(() => {
    if (!invitesData) return []
    return invitesData.map((invite) => {
      const createdAt = new Date(invite.createdAt)
      const expiresAt = new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000)
      return {
        id: invite.id,
        email: invite.email,
        role: invite.role,
        status: 'pending',
        sentAt: createdAt.toLocaleString('pt-BR'),
        expiresAt: expiresAt.toLocaleString('pt-BR'),
        sentBy: invite.author?.name ?? 'Sistema',
      }
    })
  }, [invitesData])

  const filteredInvites = invites.filter((i) =>
    i.email.toLowerCase().includes(searchInvite.toLowerCase()),
  )
  const pendingInvites = filteredInvites.filter((i) => i.status === 'pending')

  const handleSendInvites = useControlledForm(
    inviteSchema,
    inviteForm,
  )(async (values) => {
    const emails = parseRecipients(values.emails)

    if (!organizationSlug) {
      toast.error('Slug da organização não informado')
      return
    }

    const results = await Promise.allSettled(
      emails.map((email) =>
        createInvite({
          org: organizationSlug,
          email,
          role: roleToApi(values.role),
        }),
      ),
    )

    const successCount = results.filter(
      (result) => result.status === 'fulfilled',
    ).length
    const errorCount = results.length - successCount

    setInviteForm({ emails: '', role: 'viewer', message: '' })
    setIsInviteOpen(false)

    if (successCount > 0) {
      await queryClient.invalidateQueries({
        queryKey: ['invites', organizationSlug],
      })
      toast.success(`${successCount} convite(s) enviado(s)`)
    }
    if (errorCount > 0) {
      toast.error(`${errorCount} convite(s) não puderam ser enviados`)
    }
  })

  const resendInvite = async (invite: Invite) => {
    if (!organizationSlug) {
      toast.error('Slug da organização não informado')
      return
    }

    try {
      await revokeInvite({ org: organizationSlug, inviteId: invite.id })
      await createInvite({
        org: organizationSlug,
        email: invite.email,
        role: invite.role,
      })
      await queryClient.invalidateQueries({
        queryKey: ['invites', organizationSlug],
      })
      toast.success('Convite reenviado')
    } catch {
      toast.error('Não foi possível reenviar o convite')
    }
  }

  const revokeInviteAction = async (inviteId: string) => {
    if (!organizationSlug) {
      toast.error('Slug da organização não informado')
      return
    }
    try {
      await revokeInvite({ org: organizationSlug, inviteId })
      await queryClient.invalidateQueries({
        queryKey: ['invites', organizationSlug],
      })
      toast.success('Convite revogado')
    } catch {
      toast.error('Não foi possível revogar o convite')
    }
  }

  const getTimeRemaining = (expiresAt: string) => {
    const now = new Date()
    const parts = expiresAt.split(/[/,\s:]+/)
    const expiry = new Date(
      Number.parseInt(parts[2]),
      Number.parseInt(parts[1]) - 1,
      Number.parseInt(parts[0]),
      Number.parseInt(parts[3] || '0'),
      Number.parseInt(parts[4] || '0'),
    )
    const diff = expiry.getTime() - now.getTime()
    if (diff <= 0) return null
    const days = Math.floor(diff / (1000 * 60 * 60 * 24))
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    if (days > 0) return `${days}d ${hours}h`
    return `${hours}h`
  }

  const hasData = users.length > 0
  const canFetch = Boolean(organizationSlug)
  const hasError = Boolean(error)

  return (
    <TooltipProvider>
      <div className="space-y-6">
        <Tabs defaultValue="users" className="space-y-4">
          <div className="flex items-center justify-between">
            <TabsList>
              <TabsTrigger value="users" className="gap-2">
                Usuários
                <Badge
                  variant="secondary"
                  className="ml-1 h-5 px-1.5 text-[10px]"
                >
                  {filteredUsers.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="invites" className="gap-2">
                <Mail className="h-4 w-4" />
                Convites
                {pendingInvites.length > 0 && (
                  <Badge className="ml-1 h-5 bg-amber-500 px-1.5 text-[10px] text-white hover:bg-amber-500">
                    {pendingInvites.length}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>
          </div>

          <UsersTab
            searchUser={searchUser}
            setSearchUser={setSearchUser}
            isDialogOpen={isDialogOpen}
            setIsDialogOpen={setIsDialogOpen}
            newUser={newUser}
            setNewUser={setNewUser}
            handleAddUser={handleAddUser}
            canFetch={canFetch}
            isLoading={isLoading}
            hasData={hasData}
            hasError={hasError}
            filteredUsers={filteredUsers}
            deletingMemberId={deletingMemberId}
            togglingMemberId={togglingMemberId}
            onToggleStatus={toggleUserStatus}
            onDelete={deleteUser}
            onEdit={openEditMember}
            getRoleBadge={getRoleBadge}
            getStatusBadge={getStatusBadge}
          />

          <InvitesTab
            searchInvite={searchInvite}
            setSearchInvite={setSearchInvite}
            isInviteOpen={isInviteOpen}
            setIsInviteOpen={setIsInviteOpen}
            inviteForm={inviteForm}
            setInviteForm={setInviteForm}
            handleSendInvites={handleSendInvites}
            isInvitesLoading={isInvitesLoading}
            invitesError={Boolean(invitesError)}
            pendingInvites={pendingInvites}
            roleToLabelKey={roleToLabelKey}
            roleLabels={roleLabels}
            roleColors={roleColors}
            getTimeRemaining={getTimeRemaining}
            resendInvite={resendInvite}
            revokeInviteAction={revokeInviteAction}
          />
        </Tabs>

        <EditMemberDialog
          open={isEditOpen}
          onOpenChange={setIsEditOpen}
          member={editingMember}
          role={editRole}
          onRoleChange={setEditRole}
          onSave={handleUpdateMember}
          isSaving={isUpdatingMember}
        />
      </div>
    </TooltipProvider>
  )
}

type NewUserForm = {
  name: string
  email: string
  role: 'admin' | 'operator' | 'viewer' | 'editor'
}

type InviteForm = {
  emails: string
  role: 'admin' | 'operator' | 'viewer' | 'editor'
  message: string
}

type UsersTabProps = {
  searchUser: string
  setSearchUser: Dispatch<SetStateAction<string>>
  isDialogOpen: boolean
  setIsDialogOpen: Dispatch<SetStateAction<boolean>>
  newUser: NewUserForm
  setNewUser: Dispatch<SetStateAction<NewUserForm>>
  handleAddUser: () => void
  canFetch: boolean
  isLoading: boolean
  hasData: boolean
  hasError: boolean
  filteredUsers: User[]
  deletingMemberId: string | null
  togglingMemberId: string | null
  onToggleStatus: (id: string, status: 'active' | 'inactive') => void
  onDelete: (id: string) => void
  onEdit: (user: User) => void
  getRoleBadge: (role: Role) => ReactNode
  getStatusBadge: (isActive: boolean) => ReactNode
}

function UsersTab({
  searchUser,
  setSearchUser,
  isDialogOpen,
  setIsDialogOpen,
  newUser,
  setNewUser,
  handleAddUser,
  canFetch,
  isLoading,
  hasData,
  hasError,
  filteredUsers,
  deletingMemberId,
  togglingMemberId,
  onToggleStatus,
  onDelete,
  onEdit,
  getRoleBadge,
  getStatusBadge,
}: UsersTabProps) {
  return (
    <TabsContent value="users" className="mt-0 space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="relative max-w-sm flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
          <Input
            placeholder="Buscar usuário..."
            value={searchUser}
            onChange={(e) => setSearchUser(e.target.value)}
            className="h-9 pl-9"
          />
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="mr-2 h-4 w-4" />
              Adicionar
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Adicionar Novo Usuário</DialogTitle>
              <DialogDescription>
                Preencha as informações do novo usuário
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="user-name">Nome Completo</Label>
                <Input
                  id="user-name"
                  value={newUser.name}
                  onChange={(e) =>
                    setNewUser({ ...newUser, name: e.target.value })
                  }
                  placeholder="Digite o nome completo"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="user-email">Email</Label>
                <Input
                  id="user-email"
                  type="email"
                  value={newUser.email}
                  onChange={(e) =>
                    setNewUser({ ...newUser, email: e.target.value })
                  }
                  placeholder="Digite o email"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="user-role">Função</Label>
                <Select
                  value={newUser.role}
                  onValueChange={(
                    value: 'viewer' | 'operator' | 'admin' | 'editor',
                  ) => setNewUser({ ...newUser, role: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="viewer">Visualizador</SelectItem>
                    <SelectItem value="editor">Editor</SelectItem>
                    <SelectItem value="operator">Operador</SelectItem>
                    <SelectItem value="admin">Administrador</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <Button
                  variant="outline"
                  onClick={() => setIsDialogOpen(false)}
                >
                  Cancelar
                </Button>
                <Button onClick={handleAddUser}>Adicionar Usuário</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Função</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {canFetch && isLoading && !hasData && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground text-center text-sm"
                >
                  Carregando usuários...
                </TableCell>
              </TableRow>
            )}
            {canFetch && hasError && !hasData && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground text-center text-sm"
                >
                  Não foi possível carregar os usuários.
                </TableCell>
              </TableRow>
            )}
            {canFetch && !isLoading && !hasData && !hasError && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground text-center text-sm"
                >
                  Nenhum usuário encontrado.
                </TableCell>
              </TableRow>
            )}
            {filteredUsers.map((user) => {
              const nextStatus = user.isActive ? 'inactive' : 'active'
              const isToggling = togglingMemberId === user.id
              return (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">{user.name}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>{getRoleBadge(user.role)}</TableCell>
                  <TableCell>{getStatusBadge(user.isActive)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isToggling || user.isProtected}
                                aria-label={`${user.isActive ? 'Inativar' : 'Ativar'} ${user.name}`}
                              >
                                {user.isActive ? (
                                  <UserX className="size-4" />
                                ) : (
                                  <UserCheck className="size-4" />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              {user.isActive
                                ? 'Inativar usuário'
                                : 'Ativar usuário'}
                            </TooltipContent>
                          </Tooltip>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              {user.isActive
                                ? 'Inativar usuário'
                                : 'Ativar usuário'}
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              Tem certeza que deseja{' '}
                              {user.isActive ? 'inativar' : 'ativar'} este
                              usuário?
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() =>
                                onToggleStatus(user.id, nextStatus)
                              }
                            >
                              Confirmar
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>

                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={user.isProtected}
                            aria-label={`Editar ${user.name}`}
                            onClick={() => onEdit(user)}
                          >
                            <Edit className="size-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Editar membro</TooltipContent>
                      </Tooltip>

                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={
                                  deletingMemberId === user.id ||
                                  user.isProtected
                                }
                                aria-label={`Remover ${user.name}`}
                                className="text-red-600 hover:text-red-700"
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Remover usuário</TooltipContent>
                          </Tooltip>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remover usuário</AlertDialogTitle>
                            <AlertDialogDescription>
                              Tem certeza que deseja remover este usuário da
                              organização?
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => onDelete(user.id)}
                            >
                              Remover
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <div className="rounded-lg bg-blue-50 p-4">
        <div className="flex items-start gap-3">
          <Shield className="mt-0.5 size-5 text-blue-600" />
          <div>
            <h4 className="font-medium text-blue-900">Níveis de Permissão</h4>
            <div className="mt-2 space-y-1 text-sm text-blue-800">
              <p>
                <strong>Administrador:</strong> Acesso completo ao sistema,
                incluindo configurações
              </p>
              <p>
                <strong>Operador:</strong> Acessa somente o tempo real e os
                controles operacionais do instrumento
              </p>
              <p>
                <strong>Visualizador:</strong> Visualiza instrumentos e
                histórico, sem editar ou gerar dados
              </p>
              <p>
                <strong>Editor:</strong> Visualiza instrumentos e histórico,
                além de editar e gerar dados históricos
              </p>
            </div>
          </div>
        </div>
      </div>
    </TabsContent>
  )
}

type InvitesTabProps = {
  searchInvite: string
  setSearchInvite: Dispatch<SetStateAction<string>>
  isInviteOpen: boolean
  setIsInviteOpen: Dispatch<SetStateAction<boolean>>
  inviteForm: InviteForm
  setInviteForm: Dispatch<SetStateAction<InviteForm>>
  handleSendInvites: () => void
  isInvitesLoading: boolean
  invitesError: boolean
  pendingInvites: Invite[]
  roleToLabelKey: (role: Role) => keyof typeof roleLabels
  roleLabels: Record<string, string>
  roleColors: Record<string, string>
  getTimeRemaining: (expiresAt: string) => string | null
  resendInvite: (invite: Invite) => void
  revokeInviteAction: (inviteId: string) => void
}

function InvitesTab({
  searchInvite,
  setSearchInvite,
  isInviteOpen,
  setIsInviteOpen,
  inviteForm,
  setInviteForm,
  handleSendInvites,
  isInvitesLoading,
  invitesError,
  pendingInvites,
  roleToLabelKey,
  roleLabels,
  roleColors,
  getTimeRemaining,
  resendInvite,
  revokeInviteAction,
}: InvitesTabProps) {
  return (
    <TabsContent value="invites" className="mt-0 space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="relative max-w-sm flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
          <Input
            placeholder="Buscar por email..."
            value={searchInvite}
            onChange={(e) => setSearchInvite(e.target.value)}
            className="h-9 pl-9"
          />
        </div>
        <div className="flex gap-2">
          <Dialog open={isInviteOpen} onOpenChange={setIsInviteOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <UserPlus className="mr-2 h-4 w-4" />
                Convidar
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Convidar Membros</DialogTitle>
                <DialogDescription>
                  Envie convites por email para novos membros da organização
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 pt-2">
                <div className="space-y-2">
                  <Label>Emails</Label>
                  <Textarea
                    value={inviteForm.emails}
                    onChange={(e) =>
                      setInviteForm({ ...inviteForm, emails: e.target.value })
                    }
                    placeholder={
                      'email1@exemplo.com\nemail2@exemplo.com\nemail3@exemplo.com'
                    }
                    rows={4}
                    className="resize-none font-mono text-sm"
                  />
                  <p className="text-muted-foreground text-xs">
                    Separe múltiplos emails por linha, vírgula ou ponto e
                    vírgula
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Função</Label>
                  <Select
                    value={inviteForm.role}
                    onValueChange={(v: InviteForm['role']) =>
                      setInviteForm({ ...inviteForm, role: v })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="viewer">Visualizador</SelectItem>
                      <SelectItem value="editor">Editor</SelectItem>
                      <SelectItem value="operator">Operador</SelectItem>
                      <SelectItem value="admin">Administrador</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>
                    Mensagem{' '}
                    <span className="text-muted-foreground font-normal">
                      (opcional)
                    </span>
                  </Label>
                  <Textarea
                    value={inviteForm.message}
                    onChange={(e) =>
                      setInviteForm({ ...inviteForm, message: e.target.value })
                    }
                    placeholder="Escreva uma mensagem personalizada para o convite..."
                    rows={3}
                    className="resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setIsInviteOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button onClick={handleSendInvites}>
                    <Send className="mr-2 h-4 w-4" />
                    Enviar Convites
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {isInvitesLoading && pendingInvites.length === 0 && (
        <div className="text-muted-foreground flex items-center justify-center py-10 text-sm">
          Carregando convites...
        </div>
      )}

      {invitesError && pendingInvites.length === 0 && (
        <div className="text-muted-foreground flex items-center justify-center py-10 text-sm">
          Não foi possível carregar os convites.
        </div>
      )}

      {pendingInvites.length > 0 && (
        <div className="space-y-2">
          <p className="text-muted-foreground text-sm font-medium">
            Pendentes ({pendingInvites.length})
          </p>
          <div className="divide-y rounded-lg border">
            {pendingInvites.map((invite) => {
              const remaining = getTimeRemaining(invite.expiresAt)
              const roleKey = roleToLabelKey(invite.role)
              return (
                <div
                  key={invite.id}
                  className="group flex items-center justify-between gap-4 p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-50">
                      <Mail className="h-4 w-4 text-amber-600" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {invite.email}
                      </p>
                      <div className="text-muted-foreground flex items-center gap-2 text-xs">
                        <span>Enviado por {invite.sentBy}</span>
                        <span>/</span>
                        <span>{invite.sentAt}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="outline" className={roleColors[roleKey]}>
                      {roleLabels[roleKey]}
                    </Badge>
                    {remaining && (
                      <div className="text-muted-foreground flex items-center gap-1 text-xs">
                        <Clock className="h-3 w-3" />
                        <span>{remaining}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => resendInvite(invite)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-red-600 hover:text-red-700"
                        onClick={() => revokeInviteAction(invite.id)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {pendingInvites.length === 0 && !isInvitesLoading && !invitesError && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="bg-muted mb-3 flex h-12 w-12 items-center justify-center rounded-full">
            <Mail className="text-muted-foreground h-5 w-5" />
          </div>
          <p className="text-sm font-medium">Nenhum convite encontrado</p>
          <p className="text-muted-foreground mt-1 text-xs">
            Envie convites para adicionar novos membros
          </p>
        </div>
      )}
    </TabsContent>
  )
}

type EditMemberDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: User | null
  role: Role
  onRoleChange: (role: Role) => void
  onSave: () => void
  isSaving: boolean
}

function EditMemberDialog({
  open,
  onOpenChange,
  member,
  role,
  onRoleChange,
  onSave,
  isSaving,
}: EditMemberDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar membro</DialogTitle>
          <DialogDescription>
            Atualize a função do membro na organização.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-sm font-medium">{member?.name ?? 'Sem nome'}</p>
            <p className="text-muted-foreground text-xs">
              {member?.email ?? '—'}
            </p>
          </div>
          <div className="space-y-2">
            <Label>Função</Label>
            <Select
              value={role}
              onValueChange={(value) => onRoleChange(value as Role)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="VIEWER">Visualizador</SelectItem>
                <SelectItem value="OPERATOR">Operador</SelectItem>
                <SelectItem value="ADMIN">Administrador</SelectItem>
                <SelectItem value="EDITOR">Editor</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button onClick={onSave} disabled={!member || isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
