import { zodResolver } from '@hookform/resolvers/zod'
import {
  Loader2,
  Minus,
  PlayCircle,
  Snowflake,
  Square,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm, type UseFormRegisterReturn } from 'react-hook-form'
import * as z from 'zod'

import { stopAuthSchema } from './stop-auth'

const configSchema = z.object({
  sitradUrl: z.string().url('URL inválida'),
  username: z.string().min(1, 'Usuário obrigatório'),
  password: z.string().optional(),
  setupToken: z.string().optional(),
})

type ConfigData = z.infer<typeof configSchema>
type Status = 'running' | 'stopped' | 'testing' | 'idle' | 'error'
type SavedConfig = Partial<{
  sitradUrl: string
  username: string
  organizationId: string
  hasSavedPassword: boolean
  hasSavedSetupToken: boolean
  hasSavedStopPassword: boolean
  hasSavedDeviceToken: boolean
}>

function getStatusLabel(status: Status) {
  if (status === 'running') return 'Ativo'
  if (status === 'testing') return 'Testando'
  if (status === 'error') return 'Erro'
  if (status === 'stopped') return 'Parado'
  return 'Pronto'
}

function getStatusHint(status: Status) {
  if (status === 'running') return 'Enviando leituras para a plataforma.'
  if (status === 'testing') return 'Validando a conexão com o Sitrad...'
  if (status === 'error') return 'Falha na comunicação. Revise a conexão.'
  if (status === 'stopped') return 'Envio parado. Inicie para retomar as leituras.'
  return 'Conexão validada. Pronto para iniciar o envio.'
}

export default function App() {
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    formState: { errors },
  } = useForm<ConfigData>({
    resolver: zodResolver(configSchema),
    defaultValues: {
      sitradUrl: '',
      username: '',
      password: '',
      setupToken: '',
    },
  })

  const [savedConfig, setSavedConfig] = useState<SavedConfig>()
  const [status, setStatus] = useState<Status>('stopped')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [showStopAuthModal, setShowStopAuthModal] = useState(false)
  const stopForm = useForm({
    resolver: zodResolver(stopAuthSchema),
    defaultValues: { password: '' },
  })
  const { isSubmitting: stopping, errors: stopErrors } = stopForm.formState
  const [startBlocked, setStartBlocked] = useState(false)
  const [startBlockedReason, setStartBlockedReason] = useState('')

  async function loadInitialState() {
    const config = await window.electronAPI.getConfig()
    const running = await window.electronAPI.getState()

    if (config) {
      setSavedConfig(config)
      setValue('sitradUrl', config.sitradUrl ?? '')
      setValue('username', config.username ?? '')
      setValue('password', '')
      setValue('setupToken', '')
    }

    setStatus(running ? 'running' : 'stopped')
  }

  function ensureRequiredSecrets(data: ConfigData) {
    let hasError = false

    clearErrors(['password', 'setupToken'])

    if (!data.password?.trim() && !savedConfig?.hasSavedPassword) {
      setError('password', {
        type: 'manual',
        message: 'Senha obrigatória para o primeiro acesso.',
      })
      hasError = true
    }

    return !hasError
  }

  function buildConfigPayload(data: ConfigData) {
    return {
      sitradUrl: data.sitradUrl.trim(),
      username: data.username.trim(),
      password: data.password?.trim() || undefined,
      setupToken: data.setupToken?.trim() || undefined,
    }
  }

  const testAPI = handleSubmit(async (data) => {
    if (!ensureRequiredSecrets(data)) return

    setLoading(true)
    setStatus('testing')
    setMessage('Testando conexão com o Sitrad...')
    setStartBlocked(false)
    setStartBlockedReason('')

    try {
      const payload = buildConfigPayload(data)
      await window.electronAPI.saveConfig(payload)
      const result = await window.electronAPI.testSitrad(payload)
      if (result.success) {
        setMessage('Conexão OK!')
        setStatus('idle')
        await loadInitialState()
      } else {
        setMessage(`Erro: ${result.error}`)
        setStatus('error')
      }
    } finally {
      setLoading(false)
    }
  })

  const start = handleSubmit(async (data) => {
    if (!ensureRequiredSecrets(data)) return

    if (startBlocked) {
      const warning = startBlockedReason || 'Já existe um agente ativo para esta organização.'
      setStatus('error')
      setMessage(warning)
      window.alert(warning)
      return
    }

    const payload = buildConfigPayload(data)
    await window.electronAPI.saveConfig(payload)
    const result = await window.electronAPI.start()
    if (!result.success) {
      setStatus('error')
      setMessage(result.error ?? 'Falha ao iniciar o envio. Revise as configurações.')
      return
    }
    const running = await window.electronAPI.getState()
    setStatus(running ? 'running' : 'error')
    setMessage(running ? 'Enviando dados...' : 'Conectando ao servidor do coletor...')
    await loadInitialState()
  })

  const openStopAuthModal = () => {
    stopForm.reset()
    setShowStopAuthModal(true)
  }

  const stop = stopForm.handleSubmit(async ({ password }) => {
    const result = await window.electronAPI.stopWithAuth(password)
    if (!result.success) {
      setStatus('error')
      setMessage(result.error ?? 'Senha inválida.')
      return
    }

    setShowStopAuthModal(false)
    setStatus('stopped')
    setMessage('Envio interrompido.')
    stopForm.reset()
  })

  // biome-ignore lint/correctness/useExhaustiveDependencies: efeito de montagem única — assina os canais IPC uma vez; re-assinar a cada render duplicaria listeners
  useEffect(() => {
    void loadInitialState()
    const unsubscribeStopAuth = window.electronAPI.onStopAuthRequested(() => {
      openStopAuthModal()
    })
    const unsubscribeCollectorEvent = window.electronAPI.onCollectorRuntimeEvent((event) => {
      if (event.code === 'AGENT_ALREADY_RUNNING') {
        setStartBlocked(true)
        setStartBlockedReason(event.message)
        window.alert(event.message)
      } else if (event.status === 'running') {
        setStartBlocked(false)
        setStartBlockedReason('')
      }
      setStatus(event.status)
      setMessage(event.message)
    })
    return () => {
      unsubscribeStopAuth()
      unsubscribeCollectorEvent()
    }
  }, [])

  const minimizeWindow = async () => {
    await window.electronAPI.minimizeWindow()
  }

  const toggleMaximizeWindow = async () => {
    await window.electronAPI.toggleMaximizeWindow()
  }

  const closeWindow = async () => {
    await window.electronAPI.closeWindow()
  }

  return (
    <div className="app-backdrop">
      <div className="window-shell">
        <div className="fascia">
          <div className="window-drag-bar">
            <span className="window-drag-title">
              <Snowflake size={13} />
              Cold Monitor · Coletor
            </span>
            <div className="window-controls">
              <button type="button" className="window-control-btn" onClick={minimizeWindow} aria-label="Minimizar janela">
                <Minus size={16} />
              </button>
              <button type="button" className="window-control-btn" onClick={toggleMaximizeWindow} aria-label="Maximizar ou restaurar janela">
                <Square size={14} />
              </button>
              <button type="button" className="window-control-btn window-control-close" onClick={closeWindow} aria-label="Fechar janela">
                <X size={16} />
              </button>
            </div>
          </div>

          <div className={`display display-${status}`}>
            <div className="display-main">
              <span className="display-led" aria-hidden="true" />
              <span className="display-state">{getStatusLabel(status)}</span>
            </div>
            <p className="display-message" aria-live="polite">
              {message || getStatusHint(status)}
            </p>
            <div className="display-annunciators">
              <span
                className={`annunciator ${savedConfig?.hasSavedPassword ? 'is-on' : ''}`}
                title={savedConfig?.hasSavedPassword ? 'Senha do Sitrad salva neste dispositivo' : 'Senha do Sitrad ainda não informada'}
              >
                Senha Sitrad
              </span>
              <span
                className={`annunciator ${savedConfig?.hasSavedDeviceToken ? 'is-on' : ''}`}
                title={savedConfig?.hasSavedDeviceToken ? 'Dispositivo ativado na plataforma' : 'Dispositivo ainda não ativado — informe o token de ativação'}
              >
                Dispositivo
              </span>
              <span
                className={`annunciator ${savedConfig?.hasSavedStopPassword ? 'is-on' : ''}`}
                title={savedConfig?.hasSavedStopPassword ? 'Senha de parada definida' : 'Senha de parada ainda não definida'}
              >
                Parada
              </span>
            </div>
          </div>
        </div>

        <div className="app-content">
          <section>
            <h2 className="section-label">Conexão Sitrad</h2>
            <div className="panel">
              <div className="field-grid">
                <Input
                  label="URL da API"
                  mono
                  reg={register('sitradUrl')}
                  error={errors.sitradUrl?.message}
                  placeholder="https://192.168.0.100:8080/api/v1"
                />
                <div className="field-row">
                  <Input label="Usuário" reg={register('username')} error={errors.username?.message} />
                  <Input
                    type="password"
                    label="Senha"
                    reg={register('password')}
                    error={errors.password?.message}
                    placeholder={savedConfig?.hasSavedPassword ? 'Somente para substituir' : 'Senha do Sitrad'}
                    hint={savedConfig?.hasSavedPassword ? 'Já salva com segurança neste dispositivo.' : undefined}
                  />
                </div>
              </div>
            </div>
          </section>

          <section>
            <h2 className="section-label">Ativação na plataforma</h2>
            <div className="panel">
              <Input
                type="password"
                label="Token de ativação"
                reg={register('setupToken')}
                error={errors.setupToken?.message}
                placeholder="Use apenas no primeiro acesso ou para reativar"
                hint={
                  savedConfig?.hasSavedDeviceToken
                    ? 'O dispositivo já está ativado. Informe um novo token apenas para trocar a vinculação.'
                    : 'Gere o token na página de download da sua organização.'
                }
              />
            </div>
          </section>

          <section className="actions">
            <button type="button" onClick={testAPI} disabled={loading} className="btn btn-secondary">
              {loading && <Loader2 className="animate-spin" size={18} />}
              Testar conexão
            </button>

            {status !== 'running' ? (
              <button type="button" onClick={start} className="btn btn-success" disabled={startBlocked}>
                <PlayCircle size={18} /> Iniciar envio
              </button>
            ) : (
              <button type="button" onClick={openStopAuthModal} className="btn btn-danger">
                <Square size={18} /> Parar envio
              </button>
            )}
          </section>

          {showStopAuthModal && (
            <div className="modal-overlay">
              <form method="post" onSubmit={stop} className="modal-panel">
                <h2>Autenticar parada</h2>
                <p>Digite a senha para interromper o envio.</p>
                <input
                  type="password"
                  {...stopForm.register('password')}
                  aria-label="Senha de parada"
                  aria-invalid={!!stopErrors.password}
                  aria-describedby="stop-password-error"
                  placeholder="Senha de parada"
                  // biome-ignore lint/a11y/noAutofocus: modal aberto por ação do usuário — o foco imediato no campo de senha é o comportamento esperado
                  autoFocus
                />
                <p id="stop-password-error" role="alert">{stopErrors.password?.message}</p>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowStopAuthModal(false)} disabled={stopping}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-danger" disabled={stopping}>
                    {stopping && <Loader2 className="animate-spin" size={18} />}
                    Confirmar parada
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Input({
  label,
  error,
  type = 'text',
  reg,
  placeholder,
  hint,
  mono = false,
}: {
  label: string
  error?: string
  type?: string
  reg: UseFormRegisterReturn
  placeholder?: string
  hint?: string
  mono?: boolean
}) {
  const inputId = `field-${reg.name}`

  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        {...reg}
        type={type}
        placeholder={placeholder}
        className={mono ? 'input-mono' : undefined}
      />
      {hint && <p className="field-hint">{hint}</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  )
}
