import { Component, ErrorInfo, ReactNode } from "react"

interface Props { children: ReactNode }
interface State { hasError: boolean }

/** Catches render errors so a bug shows a calm message instead of a blank screen. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Render error:", error, info.componentStack)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6 text-center">
        <div className="max-w-sm space-y-3">
          <h1 className="font-display text-lg font-bold">Something went wrong</h1>
          <p className="text-sm text-muted-foreground">Reloading the page usually fixes it. If it keeps happening, let your administrator know.</p>
          <button className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    )
  }
}
