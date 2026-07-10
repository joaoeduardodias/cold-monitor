import { PlayCircle } from 'lucide-react'

export function CollectorSetupVideo() {
  const videoUrl = process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL

  return (
    <section
      data-tour="collector-video"
      className="border-border bg-card rounded-xl border p-6"
    >
      <h2 className="text-xl font-semibold">Como configurar o coletor</h2>
      <p className="text-muted-foreground mt-2 text-sm">
        Passo a passo em vídeo para instalar e ativar o coletor no computador da
        unidade.
      </p>

      <div className="mt-4">
        {videoUrl ? (
          <video
            controls
            className="aspect-video w-full rounded-lg border"
            poster="/videos/collector-setup-poster.jpg"
          >
            <source src={videoUrl} type="video/mp4" />
            Seu navegador não suporta a reprodução de vídeo.
          </video>
        ) : (
          <div className="bg-muted/40 flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
            <PlayCircle className="text-muted-foreground size-10" />
            <p className="text-sm font-medium">Vídeo tutorial em breve</p>
            <p className="text-muted-foreground max-w-md text-xs">
              Enquanto o vídeo não chega: baixe o coletor, gere o token de
              ativação na aba do coletor, instale no Windows da unidade e cole o
              token na primeira execução.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
