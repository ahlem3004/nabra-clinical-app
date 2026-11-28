import { Component, type ErrorInfo, type PropsWithChildren } from 'react';

interface BoundaryState {
  error: Error | null;
}

/**
 * Top-level error boundary (blank-page recovery fix): a render exception used
 * to unmount the entire React tree with no message — the "blank page". Now
 * any uncaught render error shows an honest, minimal error screen with the
 * exception message and a reload action. No clinical data is shown or logged
 * to any external service.
 */
export class AppErrorBoundary extends Component<PropsWithChildren, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Console only (developer diagnostics) — never transmitted anywhere.
    console.error('NABRA render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          dir="rtl"
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            fontFamily: 'system-ui, sans-serif',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: 18, margin: 0 }}>حدث خطأ غير متوقع في الواجهة</h1>
          <p style={{ fontSize: 13, color: '#566276', margin: 0, maxWidth: 480 }}>
            تعذّر عرض الشاشة. أعد تحميل الصفحة؛ إذا تكرر الخطأ تحقق من الاتصال
            بالخادم أو أبلغ المسؤول. لا توجد بيانات مريض في هذه الرسالة.
          </p>
          <pre
            dir="ltr"
            style={{
              fontSize: 11,
              color: '#7A8799',
              whiteSpace: 'pre-wrap',
              maxWidth: 640,
            }}
          >
            {this.state.error.message}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '8px 18px',
              borderRadius: 10,
              border: '1px solid #C4C5D7',
              background: '#1D4ED8',
              color: 'white',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            إعادة تحميل الصفحة
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
