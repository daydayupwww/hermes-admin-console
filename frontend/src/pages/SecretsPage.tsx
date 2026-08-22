import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Input, Modal, Popconfirm, Space, Table, Tag, Typography, message } from 'antd'
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../api/client'
import { useProfile } from '../profile'

export default function SecretsPage() {
  const { profile } = useProfile()
  const [vars, setVars] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(false)
  const [editKey, setEditKey] = useState('')
  const [value, setValue] = useState('')
  const [newKey, setNewKey] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  async function load() { setLoading(true); setError(''); try { setVars((await api.get('/admin/env', { params: { profile } })).data || {}) } catch(e){ setError(errorMessage(e)) } finally{ setLoading(false) } }
  useEffect(() => { void load() }, [profile])
  const rows = useMemo(() => Object.entries(vars).map(([key, v]) => ({ key, ...v })).filter((r:any) => `${r.key} ${r.description||''} ${r.category||''}`.toLowerCase().includes(search.toLowerCase())), [vars, search])

  async function save() { const key = editKey === '__NEW__' ? newKey.trim() : editKey; if (!key) { message.error('请输入变量名'); return } try { await api.put('/admin/env', { key, value, profile }); message.success(`${key} 已保存`); setEditKey(''); setNewKey(''); setValue(''); await load() } catch(e){ message.error(errorMessage(e)) } }
  async function remove(key:string) { try { await api.delete('/admin/env', { data: { key, profile } }); message.success(`${key} 已删除`); await load() } catch(e){ message.error(errorMessage(e)) } }

  return <div className="page">
    <Space style={{ width:'100%', justifyContent:'space-between' }} wrap><div><Typography.Title level={2} className="page-title">API Keys / Secrets</Typography.Title><Typography.Text type="secondary">页面只显示 Hermes 返回的脱敏值；审计日志不会保存真实密钥。</Typography.Text></div><Space><Button icon={<PlusOutlined />} onClick={()=>{setEditKey('__NEW__');setValue('')}}>新增变量</Button><Button icon={<ReloadOutlined />} onClick={load}>刷新</Button></Space></Space>
    <Input.Search placeholder="搜索环境变量" value={search} onChange={e=>setSearch(e.target.value)} allowClear style={{ margin:'18px 0' }} />
    {error && <Alert type="error" showIcon message={error} style={{marginBottom:16}} />}
    <Card><Table loading={loading} rowKey="key" dataSource={rows} pagination={{pageSize:20}} columns={[
      { title:'Key', dataIndex:'key', render:(x)=><span className="mono">{x}</span> },
      { title:'分类', dataIndex:'category', render:(x)=><Tag>{x||'-'}</Tag> },
      { title:'说明', dataIndex:'description' },
      { title:'状态', dataIndex:'is_set', render:(x)=>x?<Tag color="green">已设置</Tag>:<Tag>未设置</Tag> },
      { title:'值', dataIndex:'redacted_value', render:(x)=><span className="mono">{x||'—'}</span> },
      { title:'操作', key:'op', render:(_:any,r:any)=><Space><Button size="small" icon={<EditOutlined/>} onClick={()=>{setEditKey(r.key);setValue('')}}>设置</Button>{r.is_set&&<Popconfirm title="确定删除此密钥？" onConfirm={()=>remove(r.key)}><Button size="small" danger icon={<DeleteOutlined/>}>删除</Button></Popconfirm>}</Space> }
    ]} /></Card>
    <Modal title={editKey==='__NEW__'?'新增环境变量':`设置 ${editKey}`} open={Boolean(editKey)} onCancel={()=>{setEditKey('');setNewKey('')}} onOk={save} okText="保存" destroyOnClose>
      <Alert type="warning" showIcon message="输入的新值将发送给 Hermes；管理后台不会把密钥写入审计日志。" style={{marginBottom:14}} />
      {editKey==='__NEW__' && <Input className="mono" placeholder="变量名，例如 MY_API_KEY" value={newKey} onChange={e=>setNewKey(e.target.value.toUpperCase())} style={{marginBottom:12}} />}
      <Input.Password autoFocus={editKey!=='__NEW__'} placeholder="输入新的 Secret" value={value} onChange={e=>setValue(e.target.value)} />
    </Modal>
  </div>
}
