import { Component, ErrorInfo, ReactNode } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";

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
    return { hasError: true, message: error.message || "Unexpected UI error" };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UI ErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#faf9f7] p-6 text-[#1f1d1b] dark:bg-[#121110] dark:text-[#f5f2ee]">
          <div className="max-w-md rounded-xl border border-[#e7e2dc] bg-white p-6 dark:border-[#2b2825] dark:bg-[#1a1917]">
            <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
              <AlertCircle className="h-5 w-5" strokeWidth={1.75} />
              <h1 className="text-base font-semibold">Đã xảy ra lỗi hiển thị</h1>
            </div>
            <p className="mt-2 text-sm text-[#5e5750] dark:text-[#a8a097]">
              Dữ liệu SQLite của bạn vẫn an toàn. Hãy tải lại giao diện để tiếp tục.
            </p>
            <p className="mt-2 rounded bg-[#f5f2ee] px-2.5 py-1.5 font-mono text-xs text-[#6f6861] dark:bg-[#22201d] dark:text-[#9c948b]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#9f3b49] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#87303d]"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
