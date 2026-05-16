import { Card, CardContent, CardFooter, CardHeader } from './ui/card'
import { Skeleton } from './ui/skeleton'

export function InstrumentCardSkeleton() {
  return (
    <Card className="h-full w-full gap-2 border-0 py-3 shadow-md">
      <CardHeader className="px-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
      </CardHeader>

      <CardContent className="px-3 pb-1">
        <div className="flex justify-center">
          <Skeleton className="h-20 w-20 rounded-full" />
        </div>
      </CardContent>

      <CardFooter className="mt-auto grid w-full grid-cols-4 gap-1 border-t px-3 pt-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <Skeleton className="h-2.5 w-6" />
            <Skeleton className="h-3.5 w-10" />
          </div>
        ))}
      </CardFooter>
    </Card>
  )
}
