import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error) {
    console.error('Velvet Journal UI error:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="auth-screen">
        <div className="auth-card" style={{ textAlign: 'center', maxWidth: 420 }}>
          <div style={{ fontSize: 40 }}>⚠️</div>
          <h1 style={{ margin: '0 0 6px', fontSize: 22 }}>Something went wrong</h1>
          <p className="settings-desc">
            Velvet Journal hit an unexpected display error. Your saved entries are safe — try reloading.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload Journal
            </button>
            <a className="btn" href="/support.html">
              Troubleshooting
            </a>
          </div>
        </div>
      </div>
    );
  }
}
