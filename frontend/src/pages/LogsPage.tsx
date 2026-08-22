import { useEffect, useState } from 'react'
import { Button, Card, Input, Select, Space, Typography, message } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../api/client'
import { useProfile } from '../profile'

export default function LogsPage(){
 const {profile}=useProfile();const [file,setFile]=useState('gateway');const [lines,setLines]=useState(300);const [search,setSearch]=useState('');const [text,setText]=useState('');const [loading,setLoading]=useState(false)
 async function load(){setLoading(true);try{const d=(await api.get('/admin/logs',{params:{file,lines,search:search||undefined,profile}})).data;const raw=d.lines??d.logs??d.text??d;setText(Array.isArray(raw)?raw.map((x:any)=>typeof x==='string'?x:JSON.stringify(x)).join('\n'):typeof raw==='string'?raw:JSON.stringify(raw,null,2))}catch(e){message.error(errorMessage(e))}finally{setLoading(false)}} useEffect(()=>{void load()},[file,profile])
 return <div className="page"><Space style={{width:'100%',justifyContent:'space-between'}} wrap><Typography.Title level={2} className="page-title">Logs</Typography.Title><Button icon={<ReloadOutlined/>} loading={loading} onClick={load}>刷新</Button></Space><Card><Space wrap style={{marginBottom:16}}><Select value={file} onChange={setFile} options={['gateway','agent','errors'].map(x=>({value:x,label:x}))}/><Select value={lines} onChange={setLines} options={[100,300,500,1000,3000].map(x=>({value:x,label:`${x} lines`}))}/><Input.Search placeholder="搜索日志" value={search} onChange={e=>setSearch(e.target.value)} onSearch={load} allowClear style={{width:320}}/></Space><div className="log-box">{text||'No log lines.'}</div></Card></div>
}
