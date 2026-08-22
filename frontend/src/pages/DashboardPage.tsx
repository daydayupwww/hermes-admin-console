import { useEffect, useState } from 'react'
import { Alert, Button, Card, Col, Row, Space, Spin, Statistic, Tag, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../api/client'
import { useProfile } from '../profile'

export default function DashboardPage() {
  const { profile } = useProfile()
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const load = async () => {
    setLoading(true); setError('')
    try { setData((await api.get('/admin/overview', { params: { profile } })).data) }
    catch (e) { setError(errorMessage(e)) }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [profile])

  const status = data?.status || {}
  const system = data?.system || {}
  const gatewayState = status?.gateway?.state || status?.gateway_status || status?.overall || 'unknown'
  const memory = status?.memory || {}
  const disk = status?.disk || {}

  return <div className="page">
    <Space style={{ width: '100%', justifyContent: 'space-between' }} align="center">
      <Typography.Title className="page-title" level={2}>Dashboard</Typography.Title>
      <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
    </Space>
    {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
    {loading && !data ? <Spin /> : <>
      <Row gutter={[16,16]}>
        <Col xs={24} sm={12} lg={6}><Card><div className="metric-label">Hermes Version</div><div className="metric-value">{status.version || status.agent_version || '-'}</div></Card></Col>
        <Col xs={24} sm={12} lg={6}><Card><div className="metric-label">Gateway</div><div className="metric-value"><Tag color={String(gatewayState).includes('run') || String(gatewayState).includes('ok') ? 'green' : 'orange'}>{String(gatewayState)}</Tag></div></Card></Col>
        <Col xs={24} sm={12} lg={6}><Card><Statistic title="Active Sessions" value={status.active_sessions ?? status.session_count ?? 0} /></Card></Col>
        <Col xs={24} sm={12} lg={6}><Card><Statistic title="Disk Used" suffix="%" value={disk.used_percent ?? system?.disk?.used_percent ?? 0} /></Card></Col>
      </Row>
      <Row gutter={[16,16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={12}><Card title="内存状态"><pre className="mono" style={{ whiteSpace:'pre-wrap' }}>{JSON.stringify(memory, null, 2)}</pre></Card></Col>
        <Col xs={24} lg={12}><Card title="系统资源"><pre className="mono" style={{ whiteSpace:'pre-wrap' }}>{JSON.stringify(system, null, 2)}</pre></Card></Col>
      </Row>
    </>}
  </div>
}
