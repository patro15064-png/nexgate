import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  panelName: string;
  children: ReactNode;
  className?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Isolated panel Error Boundary (PRD Part 2 Section 6).
 * Prevents a single panel failure from taking down the schematic canvas or simulation clock.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected panel rendering error.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Intentionally caught per-panel without propagating across workbench panels.
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className={`flex flex-col items-center justify-center p-4 bg-surface-container border border-amber-500 text-center gap-2.5 ${
          this.props.className ?? 'flex-1 min-h-0'
        }`}
      >
        <div className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-amber-400 uppercase">
          <AlertTriangle className="w-4 h-4" />
          <span>{this.props.panelName} FAULT ISOLATED</span>
        </div>
        <p className="font-mono text-[11px] text-on-surface-variant max-w-sm break-words">
          {this.state.errorMessage}
        </p>
        <button
          type="button"
          onClick={this.handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-1 bg-surface border border-primary rounded-sm font-mono text-mono-sm text-accent hover:bg-surface-elevated transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>RESET PANEL</span>
        </button>
      </div>
    );
  }
}
