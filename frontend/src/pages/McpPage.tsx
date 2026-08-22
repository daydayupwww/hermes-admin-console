import { useEffect, useState } from 'react'
import { Alert, Button, Card, Form, Input, Modal, Popconfirm, Space, Switch, Table, Tag, Typography, message } from 'antd'
import { ApiOutlined, DeleteOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../api/client'
import { useProfile } from '../profile'

export default function McpPage(){
  const {profile}=useProfile(); const [data,setData]=useState<any[]>([]); const [loading,setLoading]=useState(false); const [open,setOpen]=useState(false); const [error,setError]=useState(''); const [form]=Form.useForm()
  async function load(){setLoading(true);setError('');try{const r=(await api.get('/admin/mcp',{params:{profile}})).data; setData(Array.isArray(r)?r:(r.servers||[]))}catch(e){setError(errorMessage(e))}finally{setLoading(false)}}
  useEffect(()=>{void load()},[profile])
  async function create(values:any){try{const args=String(values.args||'').split('\n').map((x:string)=>x.trim()).filter(Boolean); await api.post('/admin/mcp',{...values,args,profile}); message.success('MCP 已添加');setOpen(false);form.resetFields();await load()}catch(e){message.error(errorMessage(e))}}
  async function toggle(name:string,enabled:boolean){try{await api.put(`/admin/mcp/${encodeURIComponent(name)}/enabled`,{enabled,profile});await load()}catch(e){message.error(errorMessage(e))}}
  async function test(name:string){try{const {data}=await api.post(`/admin/mcp/${encodeURIComponent(name)}/test`,null,{params:{profile}}); Modal.info({title:`${name} 测试结果`,width:720,content:<pre className="mono" style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(data,null,2)}</pre>})}catch(e){message.error(errorMessage(e))}}
  async function remove(name:string){try{await api.delete(`/admin/mcp/${encodeURIComponent(name)}`,{params:{profile}});message.success('已删除');await load()}catch(e){message.error(errorMessage(e))}}
  return <div className="page"><Space style={{width:'100%',justifyContent:'space-between'}} wrap><div><Typography.Title level={2} className="page-title">MCP Servers</Typography.Title><Typography.Text type="secondary">添加、启停、连接测试和删除 Hermes MCP Server。</Typography.Text></div><Space><Button icon={<ReloadOutlined/>} onClick={load}>刷新</Button><Button type="primary" icon={<PlusOutlined/>} onClick={()=>setOpen(true)}>添加 MCP</Button></Space></Space>
  {error&&<Alert type="error" showIcon message={error} style={{margin:'16px 0'}}/>}<Card style={{marginTop:18}}><Table loading={loading} rowKey={(r:any)=>r.name} dataSource={data} columns={[
    {title:'名称',dataIndex:'name',render:(x)=><strong>{x}</strong>},{title:'类型',render:(_:any,r:any)=><Tag>{r.url?'HTTP':'Command'}</Tag>},{title:'Endpoint / Command',render:(_:any,r:any)=><span className="mono">{r.url||[r.command,...(r.args||[])].join(' ')}</span>},{title:'启用',dataIndex:'enabled',render:(x,r:any)=><Switch checked={x!==false} onChange={v=>toggle(r.name,v)}/>},{title:'操作',render:(_:any,r:any)=><Space><Button icon={<ApiOutlined/>} onClick={()=>test(r.name)}>测试</Button><Popconfirm title="确定删除？" onConfirm={()=>remove(r.name)}><Button danger icon={<DeleteOutlined/>}>删除</Button></Popconfirm></Space>}
  ]}/></Card>
  <Modal title="添加 MCP Server" open={open} footer={null} onCancel={()=>setOpen(false)}><Form form={form} layout="vertical" onFinish={create}><Form.Item label="名称" name="name" rules={[{required:true}]}><Input/></Form.Item><Form.Item label="URL（HTTP MCP 时填写）" name="url"><Input placeholder="https://..."/></Form.Item><Form.Item label="Command（stdio MCP 时填写）" name="command"><Input placeholder="npx / python / uvx ..."/></Form.Item><Form.Item label="Args（每行一个）" name="args"><Input.TextArea rows={4}/></Form.Item><Alert type="info" message="需要 Secret 的 MCP 建议先在 API Keys / Secrets 页面写入环境变量，再在 Hermes 配置中引用。" style={{marginBottom:16}}/><Button type="primary" htmlType="submit" block>保存</Button></Form></Modal></div>
}
