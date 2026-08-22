import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Collapse, Input, InputNumber, Modal, Select, Space, Spin, Switch, Tag, Typography, message } from 'antd'
import { ReloadOutlined, SaveOutlined, UndoOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../api/client'
import { useProfile } from '../profile'

type FieldSchema = { category?: string; description?: string; options?: any[]; searchable?: boolean; clearable?: boolean; type?: 'boolean'|'list'|'number'|'select'|'string'|'text' }
type Schema = { fields: Record<string, FieldSchema>; category_order?: string[] }

function getPath(obj: any, path: string) {
  return path.split('.').reduce((cur, part) => cur == null ? undefined : cur[part], obj)
}
function setPath(obj: any, path: string, value: any) {
  const copy = structuredClone(obj)
  const parts = path.split('.')
  let cur = copy
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]
    if (!cur[key] || typeof cur[key] !== 'object' || Array.isArray(cur[key])) cur[key] = {}
    cur = cur[key]
  }
  cur[parts[parts.length - 1]] = value
  return copy
}
function optionValue(opt: any) { return typeof opt === 'object' && opt !== null ? (opt.value ?? opt.name ?? opt.label) : opt }
function optionLabel(opt: any) { return typeof opt === 'object' && opt !== null ? (opt.label ?? opt.name ?? String(opt.value)) : String(opt) }

export default function ConfigPage() {
  const { profile } = useProfile()
  const [config, setConfig] = useState<Record<string, any>>({})
  const [defaults, setDefaults] = useState<Record<string, any>>({})
  const [schema, setSchema] = useState<Schema>({ fields: {} })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [preview, setPreview] = useState<any[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rawOpen, setRawOpen] = useState(false)
  const [rawText, setRawText] = useState('')

  async function load() {
    setLoading(true); setError('')
    try {
      const [c, s, d] = await Promise.all([
        api.get('/admin/config', { params: { profile } }),
        api.get('/admin/config/schema'),
        api.get('/admin/config/defaults'),
      ])
      setConfig(c.data || {})
      setSchema(s.data || { fields: {} })
      setDefaults(d.data || {})
    } catch (e) { setError(errorMessage(e)) }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [profile])

  const categories = useMemo(() => {
    const map = new Map<string, [string, FieldSchema][]>()
    Object.entries(schema.fields || {}).forEach(([key, meta]) => {
      const needle = `${key} ${meta.description || ''} ${meta.category || ''}`.toLowerCase()
      if (search && !needle.includes(search.toLowerCase())) return
      const category = meta.category || key.split('.')[0] || 'general'
      if (!map.has(category)) map.set(category, [])
      map.get(category)!.push([key, meta])
    })
    const order = schema.category_order || []
    return [...map.entries()].sort(([a], [b]) => {
      const ia = order.indexOf(a), ib = order.indexOf(b)
      if (ia === -1 && ib === -1) return a.localeCompare(b)
      if (ia === -1) return 1
      if (ib === -1) return -1
      return ia - ib
    })
  }, [schema, search])

  function renderControl(key: string, meta: FieldSchema) {
    const value = getPath(config, key)
    const onChange = (v: any) => setConfig((prev) => setPath(prev, key, v))
    if (meta.type === 'boolean') return <Switch checked={Boolean(value)} onChange={onChange} />
    if (meta.type === 'number') return <InputNumber style={{ width: '100%', maxWidth: 360 }} value={value} onChange={onChange} />
    if (meta.type === 'select') {
      return <Select showSearch={meta.searchable} allowClear={meta.clearable} style={{ width: '100%', maxWidth: 620 }} value={value ?? undefined} onChange={onChange}
        options={(meta.options || []).map((o) => ({ value: optionValue(o), label: optionLabel(o) }))} />
    }
    if (meta.type === 'list') {
      const list = Array.isArray(value) ? value : []
      return <Select mode="tags" style={{ width: '100%', maxWidth: 820 }} value={list} onChange={onChange} tokenSeparators={[',']} />
    }
    if (meta.type === 'text') return <Input.TextArea autoSize={{ minRows: 3, maxRows: 10 }} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
    return <Input value={value ?? ''} onChange={(e) => onChange(e.target.value)} style={{ maxWidth: 820 }} />
  }

  async function showPreview() {
    try {
      const { data } = await api.post('/admin/config/preview', { config, profile })
      setPreview(data.changes || [])
      setPreviewOpen(true)
    } catch (e) { message.error(errorMessage(e)) }
  }
  async function save() {
    setSaving(true)
    try {
      const { data } = await api.put('/admin/config', { config, profile })
      message.success(`保存成功，修改 ${data.changed ?? 0} 项。${data.snapshot_id ? `已生成快照 #${data.snapshot_id}` : ''}`)
      setPreviewOpen(false)
      await load()
    } catch (e) { message.error(errorMessage(e)) }
    finally { setSaving(false) }
  }

  return <div className="page">
    <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
      <div><Typography.Title level={2} className="page-title">全部 Hermes 配置</Typography.Title><Typography.Text type="secondary">基于 Hermes /api/config/schema 动态生成，升级后新增字段会自动出现。</Typography.Text></div>
      <Space wrap><Button icon={<ReloadOutlined />} onClick={load}>重新读取</Button><Button icon={<UndoOutlined />} onClick={() => setConfig(structuredClone(defaults))}>载入默认值</Button><Button onClick={() => { setRawText(JSON.stringify(config, null, 2)); setRawOpen(true) }}>高级 JSON</Button><Button type="primary" icon={<SaveOutlined />} onClick={showPreview}>预览并保存</Button></Space>
    </Space>
    <Input.Search placeholder="搜索配置项，例如 model / terminal / memory / approval" allowClear value={search} onChange={(e) => setSearch(e.target.value)} style={{ margin: '18px 0' }} />
    {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
    {loading ? <Spin /> : <Collapse defaultActiveKey={categories.slice(0, 2).map(([c]) => c)} items={categories.map(([category, fields]) => ({
      key: category,
      label: <Space><strong>{category}</strong><Tag>{fields.length}</Tag></Space>,
      children: <Card bordered={false} bodyStyle={{ padding: 0 }}>{fields.map(([key, meta]) => <div className="config-field" key={key}>
        <div className="config-label mono">{key}</div>
        {meta.description && <div className="config-description">{meta.description}</div>}
        {renderControl(key, meta)}
      </div>)}</Card>,
    }))} />}
    <Modal title="高级：编辑完整 Config JSON" open={rawOpen} onCancel={() => setRawOpen(false)} width={900}
      onOk={() => { try { const parsed = JSON.parse(rawText); if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('根节点必须是对象'); setConfig(parsed); setRawOpen(false); message.success('JSON 已载入到编辑器，尚未保存到 Hermes') } catch (e) { message.error(e instanceof Error ? e.message : String(e)) } }} okText="载入编辑器">
      <Alert type="warning" showIcon message="高级模式允许修改 schema 未覆盖的配置。载入后仍需点击“预览并保存”才会写入 Hermes。" style={{ marginBottom: 12 }} />
      <Input.TextArea className="mono" value={rawText} onChange={(e) => setRawText(e.target.value)} autoSize={{ minRows: 18, maxRows: 30 }} />
    </Modal>
    <Modal title="配置变更预览" open={previewOpen} onCancel={() => setPreviewOpen(false)} width={900}
      footer={[<Button key="cancel" onClick={() => setPreviewOpen(false)}>取消</Button>, <Button key="save" type="primary" loading={saving} onClick={save}>确认应用</Button>]}
    >
      {preview.length === 0 ? <Alert type="success" showIcon message="没有检测到变更" /> : <div style={{ maxHeight: 520, overflow: 'auto' }}>
        {preview.map((x, i) => <Card size="small" key={`${x.path}-${i}`} style={{ marginBottom: 8 }}>
          <Typography.Text strong className="mono">{x.path}</Typography.Text> <Tag>{x.kind}</Tag>
          <div className="mono" style={{ marginTop: 8, fontSize: 12 }}><div style={{ color: '#b42318' }}>- {JSON.stringify(x.old)}</div><div style={{ color: '#067647' }}>+ {JSON.stringify(x.new)}</div></div>
        </Card>)}
      </div>}
      {preview.length > 0 && <Alert style={{ marginTop: 12 }} type="info" showIcon message="应用前会自动保存当前 config 快照；配置通常在下一次 Agent Session 或 Gateway 重启后生效。" />}
    </Modal>
  </div>
}
