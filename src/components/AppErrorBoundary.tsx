import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Top-level React error boundary so unexpected render exceptions never trap
 * the user on an unrecoverable blank white screen.
 */
export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error || 'Unexpected UI error'),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[AppErrorBoundary] Recovered UI crash:', error, info?.componentStack);
  }

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#f5f5f7] dark:bg-[#1c1c1e] text-[#1d1d1f] dark:text-[#f5f5f7]">
        <div className="max-w-md w-full rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#2c2c2e] p-6 shadow-xl text-center space-y-4">
          <h2 className="text-lg font-bold">Something went wrong</h2>
          <p className="text-xs text-[#6e6e73] dark:text-[#aeaeb2] leading-relaxed">
            Shreenath Auto hit an unexpected display error. Your saved records and local backups are safe.
          </p>
          {this.state.errorMessage && (
            <p className="text-[11px] font-mono bg-black/5 dark:bg-white/5 rounded-lg p-2.5 text-[#8e8e93] break-words">
              {this.state.errorMessage}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="px-5 py-2 rounded-full text-xs font-semibold text-white bg-[#007aff] hover:bg-[#0071e3] transition-colors"
          >
            Reload App
          </button>
        </div>
      </div>
    );
  }
}

export default AppErrorBoundary;
