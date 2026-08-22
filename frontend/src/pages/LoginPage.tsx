import { useState } from 'react'
import { Alert, Button, Card, Form, Input, Typography } from 'antd'
import { LockOutlined, UserOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../api/client'

export default function LoginPage() {
  const nav = useNavigate()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(values: { username: string; password: string }) {
    setLoading(true); setError('')
    try {
      const { data } = await api.post('/auth/login', values)
      localStorage.setItem('hermes_admin_token', data.access_token)
      nav('/')
      window.location.reload()
    } catch (e) {
      setError(errorMessage(e))
    } finally { setLoading(false) }
  }

  return <div className="login-wrap">
    <Card className="login-card" bordered={false}>
      <Typography.Title level={2} style={{ marginTop: 0 }}>Hermes Admin Console</Typography.Title>
      <Typography.Paragraph type="secondary">统一管理 Hermes 配置、密钥、MCP、Skills、Gateway、日志和回滚。</Typography.Paragraph>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      <Form layout="vertical" onFinish={submit} initialValues={{ username: 'admin' }}>
        <Form.Item label="用户名" name="username" rules={[{ required: true }]}><Input size="large" prefix={<UserOutlined />} /></Form.Item>
        <Form.Item label="密码" name="password" rules={[{ required: true }]}><Input.Password size="large" prefix={<LockOutlined />} /></Form.Item>
        <Button type="primary" htmlType="submit" size="large" block loading={loading}>登录</Button>
      </Form>
    </Card>
  </div>
}
