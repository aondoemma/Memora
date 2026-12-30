import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || "An unexpected error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Uncaught application error:", error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendly = "Something went wrong while syncing or loading your library.";
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string };
      if (parsed?.error) friendly = parsed.error;
    } catch {
      if (this.state.message) friendly = this.state.message;
    }

    return (
      <div className="min-h-screen bg-[#F7F7F8] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-zinc-900">Unable to continue</h1>
          <p className="mt-2 text-sm text-zinc-600 break-words">{friendly}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 min-h-[44px] rounded-xl bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            Reload Memora
          </button>
        </div>
      </div>
    );
  }
}
