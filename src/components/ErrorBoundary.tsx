import { Component, type ErrorInfo, type ReactNode } from 'react'
import { STORAGE_PREFIX } from '../lib/storage'
import { Button } from './ui'

interface Props {
  /** Module name shown in the message, and the localStorage namespace offered for reset (e.g. 'spc'). */
  module?: string
  children: ReactNode
}

interface State {
  error: Error | null
}

/** Keeps a crash in one module from blanking the whole app, and offers a way out of bad saved data. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Module crashed', error, info.componentStack)
  }

  resetModuleData = () => {
    const prefix = STORAGE_PREFIX + (this.props.module ? this.props.module + '.' : '')
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key)
    } catch {
      // Storage unavailable: nothing to clear.
    }
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="card stack" role="alert">
        <h1>Something went wrong</h1>
        <p className="muted" style={{ margin: 0 }}>
          This page hit an unexpected error{this.props.module ? ` in the ${this.props.module} module` : ''}. Your other modules are unaffected. If it keeps happening, the
          saved data for this page may be damaged.
        </p>
        <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }} className="muted">
          {this.state.error.message}
        </pre>
        <div className="row">
          <Button variant="primary" onClick={() => this.setState({ error: null })}>
            Try again
          </Button>
          <Button variant="danger" onClick={this.resetModuleData}>
            Reset this page's saved data
          </Button>
        </div>
      </div>
    )
  }
}
