import { useDemoStore } from "@/store/demo-store"
import { IS_LIVE } from "@/lib/mode"
import { PhoneCall, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"

export function DemoBanner() {
  const { simulateCall, resetDemoData, liveCall } = useDemoStore()
  if (IS_LIVE) return null

  return (
    <div className="sticky top-[64px] z-30 border-b border-warning/30 bg-warning/5 backdrop-blur-sm lg:top-0">
      <div className="mx-auto flex max-w-7xl flex-col items-stretch justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center sm:py-2">
        <p className="text-xs font-medium leading-relaxed text-warning">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-warning animate-pulse" />
          Demo Mode: All calls, messages, appointments, and metrics are simulated.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-10 flex-1 gap-1.5 border-primary/30 text-xs text-primary hover:bg-primary/10 sm:h-8 sm:flex-none"
            onClick={simulateCall}
            disabled={!!liveCall}
          >
            <PhoneCall className="h-3 w-3" />
            {liveCall ? "Call in progress…" : "Simulate Missed Call"}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="sm" variant="ghost" className="h-10 gap-1.5 text-xs text-muted-foreground hover:text-foreground sm:h-8">
                <RotateCcw className="h-3 w-3" />
                Reset Demo Data
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Reset demo data?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will restore all calls, leads, conversations, and appointments to the original demo dataset. Any changes you've made will be lost.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={resetDemoData}>Reset Data</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </div>
  )
}