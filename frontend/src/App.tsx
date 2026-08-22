import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Layout, Menu, Select, Space, Spin, Tag, Typography, Button, message } from 'antd'
import {
  AppstoreOutlined,
  AuditOutlined,
  CloudServerOutlined,
  CodeOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  KeyOutlined,
  LogoutOutlined,
  SafetyOutlined,
  ScheduleOutlined,
  SettingOutlined,
  ToolOutlined,
} from '@ant-design/icons'
import { api } from './api/client'
import { ProfileContext } from './profile'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import ConfigPage from './pages/ConfigPage'
import SecretsPage from './pages/SecretsPage'
import McpPage from './pages/McpPage'
import SkillsPage from './pages/SkillsPage'
import CronPage from './pages/CronPage'
import SystemPage from './pages/SystemPage'
import LogsPage from './pages/LogsPage'
import AuditPage from './pages/AuditPage'
import BackupsPage from './pages/BackupsPage'

const { Header, Sider, Content } = Layout

const menu = [
  { key: '/', icon: <AppstoreOutlined />, label: 'Dashboard' },
  { key: '/config', icon: <SettingOutlined />, label: '全部配置' },
  { key: '/secrets', icon: <KeyOutlined />, label: 'API Keys / Secrets' },
  { key: '/mcp', icon: <CloudServerOutlined />, label: 'MCP' },
  { key: '/skills', icon: <ToolOutlined />, label: 'Skills / Toolsets' },
  { key: '/cron', icon: <ScheduleOutlined />, label: 'Cron' },
  { key: '/system', icon: <SafetyOutlined />, label: 'System / Gateway' },
  { key: '/logs', icon: <FileTextOutlined />, label: 'Logs' },
  { key: '/backups', icon: <DatabaseOutlined />, label: '配置快照 / 回滚' },
  { key: '/audit', icon: <AuditOutlined />, label: 'Audit Log' },
]

function ProtectedShell() {
  const nav = useNavigate()
  const loc = useLocation()
  const [ready, setReady] = useState(false)
  const [profiles, setProfiles] = useState<string[]>([])
  const [profile, setProfileState] = useState(localStorage.getItem('hermes_admin_profile') || '')

  const setProfile = useCallback((value: string) => {
    setProfileState(value)
    localStorage.setItem('hermes_admin_profile', value)
  }, [])

  const refreshProfiles = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/profiles')
      const items = Array.isArray(data?.profiles) ? data.profiles : []
      const names = items.map((x: any) => typeof x === 'string' ? x : x?.name).filter(Boolean)
      setProfiles(names)
    } catch {
      setProfiles([])
    }
  }, [])

  useEffect(() => {
    api.get('/auth/me').then(() => Promise.all([refreshProfiles()])).then(() => setReady(true)).catch(() => setReady(true))
  }, [refreshProfiles])

  const contextValue = useMemo(() => ({ profile, setProfile, profiles, refreshProfiles }), [profile, setProfile, profiles, refreshProfiles])

  if (!ready) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Spin size="large" /></div>

  return (
    <ProfileContext.Provider value={contextValue}>
      <Layout className="app-shell">
        <Sider width={240} breakpoint="lg" collapsedWidth="0" style={{ background: '#111827' }}>
          <div className="logo"><CodeOutlined /> Hermes Admin</div>
          <Menu theme="dark" mode="inline" selectedKeys={[loc.pathname]} items={menu} onClick={({ key }) => nav(key)} style={{ background: '#111827' }} />
        </Sider>
        <Layout>
          <Header className="header-bar">
            <Space wrap>
              <Typography.Text strong>管理 Profile</Typography.Text>
              <Select
                style={{ minWidth: 180 }}
                value={profile}
                onChange={setProfile}
                options={[{ value: '', label: 'default / 当前' }, ...profiles.map((p) => ({ value: p === 'default' ? '' : p, label: p }))]}
              />
              <Tag color={profile ? 'blue' : 'default'}>{profile || 'default'}</Tag>
            </Space>
            <Button icon={<LogoutOutlined />} onClick={() => {
              localStorage.removeItem('hermes_admin_token')
              message.success('已退出')
              nav('/login')
            }}>退出</Button>
          </Header>
          <Content>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/config" element={<ConfigPage />} />
              <Route path="/secrets" element={<SecretsPage />} />
              <Route path="/mcp" element={<McpPage />} />
              <Route path="/skills" element={<SkillsPage />} />
              <Route path="/cron" element={<CronPage />} />
              <Route path="/system" element={<SystemPage />} />
              <Route path="/logs" element={<LogsPage />} />
              <Route path="/backups" element={<BackupsPage />} />
              <Route path="/audit" element={<AuditPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Content>
        </Layout>
      </Layout>
    </ProfileContext.Provider>
  )
}

export default function App() {
  const hasToken = Boolean(localStorage.getItem('hermes_admin_token'))
  return (
    <Routes>
      <Route path="/login" element={hasToken ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/*" element={hasToken ? <ProtectedShell /> : <Navigate to="/login" replace />} />
    </Routes>
  )
}
