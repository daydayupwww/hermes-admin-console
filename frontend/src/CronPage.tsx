import { useEffect, useState } from 'react'

type LoadState = 'idle' | 'loading' | 'success' | 'error'

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export default function CronPage() {
  const [state, setState] = useState<LoadState>('idle')
  const [status, setStatus] = useState<number | null>(null)
  const [data, setData] = useState<unknown>(null)
  const [error, setError] = useState('')

  async function loadCron() {
    setState('loading')
    setStatus(null)
    setError('')

    const token = localStorage.getItem('hermes_admin_token') || ''
    const profile = localStorage.getItem('hermes_admin_profile') || 'all'

    try {
      const response = await fetch(`/api/admin/cron?profile=${encodeURIComponent(profile || 'all')}`, {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })

      setStatus(response.status)
      const text = await response.text()
      let parsed: unknown = text
      try {
        parsed = text ? JSON.parse(text) : null
      } catch {
        // Keep raw text if the response is not JSON.
      }

      setData(parsed)

      if (!response.ok) {
        setState('error')
        setError(`HTTP ${response.status} ${response.statusText}`)
        return
      }

      setState('success')
    } catch (e) {
      setState('error')
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  useEffect(() => {
    void loadCron()
  }, [])

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ marginTop: 0 }}>Cron 诊断页 V1.4</h1>

      <div
        style={{
          padding: 16,
          marginBottom: 16,
          border: '1px solid #d1d5db',
          borderRadius: 8,
          background: '#ffffff',
        }}
      >
        <div><strong>React 路由：</strong>正常</div>
        <div><strong>页面模块：</strong>正常加载</div>
        <div><strong>请求状态：</strong>{state}</div>
        <div><strong>HTTP Status：</strong>{status ?? '-'}</div>
        <div><strong>Profile：</strong>{localStorage.getItem('hermes_admin_profile') || 'all'}</div>
        <div><strong>Admin Token：</strong>{localStorage.getItem('hermes_admin_token') ? '存在' : '不存在'}</div>
      </div>

      <button
        type="button"
        onClick={() => void loadCron()}
        style={{
          padding: '10px 16px',
          border: '1px solid #9ca3af',
          borderRadius: 6,
          background: '#fff',
          cursor: 'pointer',
          marginBottom: 16,
        }}
      >
        重新读取 Cron
      </button>

      {error ? (
        <div style={{ padding: 16, marginBottom: 16, border: '1px solid #ef4444', borderRadius: 8, background: '#fef2f2' }}>
          <strong>请求失败：</strong> {error}
        </div>
      ) : null}

      <h2>原始 API Response</h2>
      <pre
        style={{
          minHeight: 120,
          padding: 16,
          overflow: 'auto',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          borderRadius: 8,
          background: '#111827',
          color: '#e5e7eb',
        }}
      >
        {data === null ? '尚未取得数据' : safeJson(data)}
      </pre>
    </div>
  )
}
