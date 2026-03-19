// src/App.jsx
import { useState, useEffect, useCallback } from "react";
import * as api from "./services/Api";

const T = {
  white:"#FFFFFF", gray50:"#F8F9FC", gray100:"#F1F3F8", gray200:"#E4E8F0",
  gray300:"#C8D0E0", gray400:"#9AA3B8", gray500:"#6B7694", gray700:"#3D4566", gray900:"#1A1F36",
  indigo:"#4F46E5", indigoL:"#EEF2FF", green:"#10B981", greenL:"#ECFDF5",
  red:"#EF4444", redL:"#FEF2F2", amber:"#F59E0B", amberL:"#FFFBEB", blue:"#3B82F6", blueL:"#EFF6FF",
  shadow:"0 1px 3px rgba(26,31,54,.08), 0 4px 16px rgba(26,31,54,.06)",
  shadowLg:"0 8px 40px rgba(26,31,54,.12)",
  radius:"14px", radiusSm:"10px", radiusXs:"7px",
};

// ── Padrões alinhados ao BigQuery ──────────────────────────────────
// id_country: código puro
const MARKETS = ["BR","US","DE"];

// id_market: padrão exato do BQ
const MARKET_OPTIONS = ["🇧🇷 - Brasil","🇺🇸 - Estados Unidos","🇩🇪 - Alemanha"];

// Mercado para fechamentos — mesmo padrão do BQ
const MERCADO_OPTIONS = ["🇧🇷 - Brasil","🇺🇸 - Estados Unidos","🇩🇪 - Alemanha"];

// Mapeamento código → meta para o dashboard
const MARKET_META = {
  BR:{ label:"Brasil",         flag:"🇧🇷", color:T.green, light:T.greenL },
  US:{ label:"Estados Unidos", flag:"🇺🇸", color:T.blue,  light:T.blueL  },
  DE:{ label:"Alemanha",       flag:"🇩🇪", color:T.amber, light:T.amberL },
};

// Nicho: texto livre — sem select
// Mecanismo: texto livre — sem select
// Função (role): texto livre → transformado em MAIÚSCULO pelo backend

const NAV = [
  { id:"dashboard",       label:"Dashboard",     icon:"▦", group:"main"  },
  { id:"offers",          label:"Ofertas",        icon:"◈", group:"dados" },
  { id:"ads",             label:"RedTrack",       icon:"◉", group:"dados" },
  { id:"levas",           label:"Levas",          icon:"◫", group:"dados" },
  { id:"team",            label:"Time",           icon:"◎", group:"dados" },
  { id:"fech_market",     label:"Fech. Mercado",  icon:"◐", group:"fech"  },
  { id:"fech_gestores",   label:"Gestores",       icon:"◑", group:"fech"  },
  { id:"fech_copy_vsl",   label:"Copy VSL",       icon:"◒", group:"fech"  },
  { id:"fech_editor_vsl", label:"Editor VSL",     icon:"◓", group:"fech"  },
  { id:"fech_copy_ads",   label:"Copy ADS",       icon:"◔", group:"fech"  },
  { id:"fech_editor_ads", label:"Editor ADS",     icon:"◕", group:"fech"  },
];
const GROUPS = { main:{label:null}, dados:{label:"Lançamentos"}, fech:{label:"Fechamentos"} };
const PAGE_TITLES = {
  dashboard:"Dashboard", offers:"Ofertas", ads:"RedTrack", levas:"Levas", team:"Time",
  fech_market:"Fechamento Mercado", fech_gestores:"Fechamento Gestores",
  fech_copy_vsl:"Copy VSL", fech_editor_vsl:"Editor VSL",
  fech_copy_ads:"Copy ADS", fech_editor_ads:"Editor ADS",
};
const PAGE_ICONS = {
  dashboard:"▦", offers:"◈", ads:"◉", levas:"◫", team:"◎",
  fech_market:"◐", fech_gestores:"◑", fech_copy_vsl:"◒",
  fech_editor_vsl:"◓", fech_copy_ads:"◔", fech_editor_ads:"◕",
};

function fmtBRL(v){ if(v==null||v==="") return "—"; return new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0}).format(Number(v)); }
function fmtNum(v,d=2){ return v==null?"—":Number(v).toFixed(d); }

function Spinner({size=18,color=T.indigo}){
  return(<svg width={size} height={size} viewBox="0 0 24 24" style={{animation:"spin .8s linear infinite",display:"block"}}><circle cx="12" cy="12" r="9" stroke={color} strokeWidth="2.5" fill="none" strokeDasharray="28" strokeDashoffset="8" strokeLinecap="round"/></svg>);
}

function Toast({msg,type,onClose}){
  if(!msg) return null;
  const s={success:{bg:T.green,icon:"✓"},error:{bg:T.red,icon:"✕"},info:{bg:T.indigo,icon:"i"}}[type]||{bg:T.indigo,icon:"i"};
  return(<div style={{position:"fixed",bottom:28,left:"50%",transform:"translateX(-50%)",background:s.bg,color:"#fff",padding:"12px 20px",borderRadius:12,zIndex:9999,fontWeight:600,fontSize:13,boxShadow:T.shadowLg,display:"flex",alignItems:"center",gap:10,minWidth:240,maxWidth:"90vw"}}><span style={{width:22,height:22,borderRadius:"50%",background:"rgba(255,255,255,.2)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800}}>{s.icon}</span><span style={{flex:1}}>{msg}</span><button onClick={onClose} style={{background:"none",border:"none",color:"rgba(255,255,255,.7)",cursor:"pointer",fontSize:18,lineHeight:1,padding:0}}>×</button></div>);
}

function Badge({children,color=T.indigo,light}){
  return <span style={{background:light||T.indigoL,color,fontSize:11,fontWeight:700,padding:"3px 9px",borderRadius:20,letterSpacing:.3,whiteSpace:"nowrap"}}>{children}</span>;
}

function KPICard({title,value,sub,icon,color,light,trend}){
  return(<div style={{background:T.white,borderRadius:T.radius,padding:"22px 20px",boxShadow:T.shadow,border:`1px solid ${T.gray100}`,position:"relative",overflow:"hidden"}}><div style={{position:"absolute",top:0,right:0,width:90,height:90,background:`radial-gradient(circle at top right,${light},transparent 70%)`,borderRadius:"0 14px 0 90px",pointerEvents:"none"}}/><div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:14}}><div style={{width:42,height:42,borderRadius:11,background:light,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20}}>{icon}</div>{trend!=null&&<div style={{fontSize:12,fontWeight:700,color:trend>=0?T.green:T.red,display:"flex",alignItems:"center",gap:3}}><span>{trend>=0?"▲":"▼"}</span>{Math.abs(trend).toFixed(1)}%</div>}</div><div style={{color:T.gray400,fontSize:11,fontWeight:700,textTransform:"uppercase",letterSpacing:.8,marginBottom:7}}>{title}</div><div style={{color:T.gray900,fontSize:26,fontWeight:800,letterSpacing:-1,lineHeight:1}}>{value}</div>{sub&&<div style={{color:T.gray400,fontSize:12,marginTop:7}}>{sub}</div>}</div>);
}

function MarketCard({id,vendas,lucro,roas,custo_ads}){
  const m=MARKET_META[id]||{label:id,flag:"🌍",color:T.indigo,light:T.indigoL};
  const pct=Math.min(100,(vendas/2200000)*100);
  return(<div style={{background:T.white,borderRadius:T.radius,padding:"20px",boxShadow:T.shadow,border:`1px solid ${T.gray100}`}}><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}><div style={{display:"flex",alignItems:"center",gap:10}}><span style={{fontSize:28}}>{m.flag}</span><div><div style={{color:T.gray900,fontWeight:700,fontSize:14}}>{m.label}</div><div style={{color:T.gray400,fontSize:11,marginTop:1}}>ROAS {fmtNum(roas)}x</div></div></div><Badge color={m.color} light={m.light}>{fmtBRL(vendas)}</Badge></div><div style={{height:6,borderRadius:99,background:T.gray100,marginBottom:14,overflow:"hidden"}}><div style={{height:"100%",width:`${pct}%`,background:`linear-gradient(90deg,${m.color},${m.color}88)`,borderRadius:99,transition:"width 1.2s ease"}}/></div><div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}><div style={{background:T.gray50,borderRadius:T.radiusXs,padding:"10px 12px"}}><div style={{color:T.gray400,fontSize:10,fontWeight:700,textTransform:"uppercase",letterSpacing:.6,marginBottom:3}}>Lucro</div><div style={{color:lucro>=0?T.green:T.red,fontWeight:700,fontSize:13}}>{fmtBRL(lucro)}</div></div><div style={{background:T.gray50,borderRadius:T.radiusXs,padding:"10px 12px"}}><div style={{color:T.gray400,fontSize:10,fontWeight:700,textTransform:"uppercase",letterSpacing:.6,marginBottom:3}}>Custo Ads</div><div style={{color:T.gray700,fontWeight:700,fontSize:13}}>{fmtBRL(custo_ads)}</div></div></div></div>);
}

function Field({label,value,onChange,type="text",options,required,placeholder,disabled,style}){
  const base={width:"100%",background:T.white,border:`1.5px solid ${T.gray200}`,borderRadius:T.radiusXs,color:T.gray900,padding:"10px 13px",fontSize:14,outline:"none",boxSizing:"border-box",fontFamily:"inherit",transition:"border-color .15s",...style};
  if(disabled){base.cursor="not-allowed";base.opacity="0.7";}
  return(<div style={{marginBottom:14}}><label style={{display:"block",color:T.gray500,fontSize:11,fontWeight:700,marginBottom:5,textTransform:"uppercase",letterSpacing:.6}}>{label}{required&&<span style={{color:T.red,marginLeft:3}}>*</span>}</label>{options?<select value={value} onChange={e=>onChange(e.target.value)} disabled={disabled} style={base}><option value="">Selecionar...</option>{options.map(o=><option key={o} value={o}>{o}</option>)}</select>:<input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder||""} disabled={disabled} style={base}/>}</div>);
}

function Section({title,children}){
  return(<div style={{marginBottom:24}}><div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}><div style={{width:3,height:16,background:T.indigo,borderRadius:99}}/><span style={{color:T.gray700,fontSize:12,fontWeight:700,textTransform:"uppercase",letterSpacing:.8}}>{title}</span></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:"0 16px"}}>{children}</div></div>);
}

function FormCard({title,icon,children}){
  return(<div style={{background:T.white,borderRadius:T.radius,boxShadow:T.shadow,border:`1px solid ${T.gray100}`,overflow:"hidden"}}><div style={{padding:"18px 22px",borderBottom:`1px solid ${T.gray100}`,display:"flex",alignItems:"center",gap:10}}><div style={{width:34,height:34,borderRadius:8,background:T.indigoL,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16}}>{icon}</div><span style={{color:T.gray900,fontWeight:700,fontSize:15}}>{title}</span></div><div style={{padding:"22px"}}>{children}</div></div>);
}

function SaveBtn({loading,onClick}){
  return(
    <button
      onClick={onClick}
      disabled={loading}
      style={{
        background:`linear-gradient(135deg,${T.indigo},#6366F1)`,
        color:"#fff",
        border:"none",
        borderRadius:T.radiusSm,
        padding:"12px 28px",
        fontWeight:700,
        fontSize:14,
        cursor:loading?"not-allowed":"pointer",
        opacity:loading?0.75:1,
        display:"flex",
        alignItems:"center",
        gap:8,
        boxShadow:`0 4px 14px ${T.indigo}44`,
        fontFamily:"inherit",
      }}
    >
      {loading ? <Spinner size={16} color="#fff"/> : "↑"} Salvar
    </button>
  );
}

function DataTable({columns,rows,loading,onEdit,onDelete}){
  if(loading) return <div style={{textAlign:"center",padding:"32px 0",display:"flex",flexDirection:"column",alignItems:"center",gap:10,color:T.gray400}}><Spinner size={24}/><span style={{fontSize:13}}>Carregando...</span></div>;
  if(!rows?.length) return <div style={{textAlign:"center",padding:"28px 0",color:T.gray400,fontSize:13}}>Nenhum registro encontrado.</div>;
  return(<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{columns.map(c=><th key={c} style={{color:T.gray500,padding:"10px 14px",textAlign:"left",fontWeight:700,fontSize:11,textTransform:"uppercase",letterSpacing:.6,borderBottom:`2px solid ${T.gray100}`,whiteSpace:"nowrap"}}>{c}</th>)}</tr></thead><tbody>{rows.map((row,i)=>(<tr key={i} style={{borderBottom:`1px solid ${T.gray100}`,background:i%2?T.gray50:T.white}}>{columns.map(c=><td key={c} style={{color:T.gray700,padding:"11px 14px",whiteSpace:"nowrap"}}>{String(row[c]??"—")}</td>)}<td style={{padding:"8px 14px",whiteSpace:"nowrap",width:"80px"}}><div style={{display:"flex",gap:4}}>{onEdit&&<button onClick={()=>onEdit(row)} style={{background:T.indigo,color:"#fff",border:"none",borderRadius:T.radiusXs,padding:"4px 8px",cursor:"pointer",fontSize:11,fontWeight:600,fontFamily:"inherit"}}>✏️</button>}{onDelete&&<button onClick={()=>onDelete(row)} style={{background:T.red,color:"#fff",border:"none",borderRadius:T.radiusXs,padding:"4px 8px",cursor:"pointer",fontSize:11,fontWeight:600,fontFamily:"inherit"}}>🗑️</button>}</div></td></tr>))}</tbody></table></div>);
}

function TableViewer({fetcher,columns,label,onEdit,onDelete}){
  const [rows,setRows]=useState([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(null);
  const [lastUpdate,setLastUpdate]=useState(null);
  const isBQ=label.includes("BigQuery");

  const load=useCallback(async()=>{
    setLoading(true);setError(null);
    try{
      const data=await fetcher();
      setRows(data);
      setLastUpdate(new Date());
    }catch(e){
      setError(e.message||"Erro ao carregar dados");
      setRows([]);
    }
    setLoading(false);
  },[fetcher]);

  useEffect(()=>{load();},[load]);

  return(
    <div style={{background:T.white,borderRadius:T.radius,boxShadow:T.shadow,border:`1px solid ${T.gray100}`,marginTop:20,overflow:"hidden"}}>
      <div style={{padding:"14px 20px",borderBottom:`1px solid ${T.gray100}`,display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <span style={{color:T.gray700,fontWeight:700,fontSize:13}}>Registros — <span style={{color:T.indigo}}>{label}</span></span>
          {isBQ&&!error&&(
            <span style={{background:T.blueL,color:T.blue,fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,letterSpacing:.3}}>
              ⏱ até 1–2 min após cadastro
            </span>
          )}
          {lastUpdate&&!error&&(
            <span style={{color:T.gray400,fontSize:11}}>
              · atualizado {lastUpdate.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}
            </span>
          )}
        </div>
        <button onClick={load} disabled={loading} style={{background:T.gray50,border:`1px solid ${T.gray200}`,color:T.gray500,borderRadius:T.radiusXs,padding:"5px 12px",cursor:loading?"not-allowed":"pointer",fontSize:12,fontWeight:600,fontFamily:"inherit",display:"flex",alignItems:"center",gap:6,opacity:loading?0.6:1}}>
          {loading?<Spinner size={12}/>:"↺"} Atualizar
        </button>
      </div>
      {error&&(
        <div style={{margin:"12px 16px",padding:"10px 14px",background:T.redL,border:`1px solid ${T.red}33`,borderRadius:T.radiusXs,display:"flex",alignItems:"flex-start",gap:10}}>
          <span style={{color:T.red,fontSize:16,lineHeight:1,flexShrink:0}}>⚠</span>
          <div style={{flex:1}}>
            <div style={{color:T.red,fontWeight:700,fontSize:12,marginBottom:3}}>Erro ao carregar dados</div>
            <div style={{color:T.red,fontSize:11,opacity:.8,wordBreak:"break-all"}}>{error}</div>
            <button onClick={load} style={{marginTop:8,background:"none",border:`1px solid ${T.red}55`,color:T.red,borderRadius:T.radiusXs,padding:"3px 10px",cursor:"pointer",fontSize:11,fontWeight:600,fontFamily:"inherit"}}>Tentar novamente</button>
          </div>
        </div>
      )}
      <DataTable columns={columns} rows={rows} loading={loading} onEdit={onEdit} onDelete={onDelete}/>
    </div>
  );
}

function EditModal({isOpen,onClose,item,fields,onSave,loading}){
  const [formData,setFormData]=useState(item||{});
  useEffect(()=>{ if(item) setFormData(item); },[item]);
  useEffect(()=>{
    if(formData.id_offer && formData.id_country){
      const up=(formData.id_offer||"").toUpperCase();
      if(up.startsWith("OF")&&/OF\d+/.test(up)){
        const nid=`PROJ_${up}_${formData.id_country}`;
        if(nid!==formData.id_proj) setFormData(p=>({...p,id_proj:nid}));
      }
    }
  },[formData.id_offer,formData.id_country]);
  if(!isOpen) return null;
  return(<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center"}}><div style={{background:T.white,borderRadius:T.radius,padding:"24px",maxWidth:500,width:"90vw",maxHeight:"80vh",overflowY:"auto",boxShadow:T.shadowLg}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}><h3 style={{color:T.gray900,fontWeight:700,fontSize:18,margin:0}}>Editar Registro</h3><button onClick={onClose} style={{background:"none",border:"none",fontSize:24,cursor:"pointer",color:T.gray400,padding:0}}>×</button></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:16}}>{fields.map(field=>(<Field key={field.name} label={field.label} value={formData[field.name]||""} onChange={v=>setFormData(p=>({...p,[field.name]:v}))} type={field.type||"text"} options={field.options} required={field.required} placeholder={field.placeholder} disabled={field.disabled}/>))}</div><div style={{display:"flex",gap:12,justifyContent:"flex-end",marginTop:20}}><button onClick={onClose} style={{background:T.gray50,border:`1px solid ${T.gray200}`,color:T.gray500,borderRadius:T.radiusSm,padding:"10px 20px",cursor:"pointer",fontSize:14,fontWeight:600,fontFamily:"inherit"}}>Cancelar</button><button onClick={()=>onSave(formData)} disabled={loading} style={{background:`linear-gradient(135deg,${T.indigo},#6366F1)`,color:"#fff",border:"none",borderRadius:T.radiusSm,padding:"10px 20px",cursor:loading?"not-allowed":"pointer",fontSize:14,fontWeight:600,fontFamily:"inherit",display:"flex",alignItems:"center",gap:8,boxShadow:`0 4px 14px ${T.indigo}44`}}>{loading?<Spinner size={16} color="#fff"/>:"💾"} Salvar</button></div></div></div>);
}

// ── FormOffer ──────────────────────────────────────────────────────
function FormOffer({onToast}){
  const [editingItem,setEditingItem]=useState(null);
  const [showEditModal,setShowEditModal]=useState(false);
  const [loading,setLoading]=useState(false);

  const offerFields = [
    {name:"id_proj",label:"ID Projeto",disabled:true,placeholder:"Gerado automaticamente..."},
    {name:"id_offer",label:"ID Offer",required:true,placeholder:"OF001"},
    {name:"id_country",label:"País",required:true,options:MARKETS},
  
    // 🔥 INPUT TEXT
    {name:"id_mecanismo",label:"Mecanismo",placeholder:"Ex: DSFNC, EMAG..."},
    {name:"id_nicho",label:"Nicho",placeholder:"Ex: EMAG, PROST..."},
  
    {name:"id_mercado",label:"Mercado",options:MARKET_OPTIONS},
    {name:"Copywriter",label:"Copywriter (id_copy_offer)",placeholder:"COP01"},
    {name:"Editor",label:"Editor (id_editor_offer)",placeholder:"EDT01"},
    {name:"Custo",label:"Custo (cost_rate)",placeholder:"0.25"},
    {name:"Validada",label:"Validada?",options:["Sim","Não"]},
  ];

  const init={id_proj:"",id_offer:"",id_country:"",id_mecanismo:"",id_nicho:"",id_mercado:"",Copywriter:"",Editor:"",Custo:""};
  const [f,setF]=useState(init);const[l,setL]=useState(false);const s=k=>v=>setF(p=>({...p,[k]:v}));

  useEffect(()=>{
    const up=(f.id_offer||"").toUpperCase();
    if(up.startsWith("OF")&&/OF\d+/.test(up)&&f.id_country){
      const nid=`PROJ_${up}_${f.id_country}`;
      if(nid!==f.id_proj) setF(p=>({...p,id_proj:nid}));
    }
  },[f.id_offer,f.id_country]);

  async function sub(){
    if(!f.id_offer||!f.id_country) return onToast("Preencha ID Offer e País","error");
    const up=f.id_offer.toUpperCase();
    if(!up.startsWith("OF")||!/OF\d+/.test(up)) return onToast("ID Offer deve ser OF seguido de números (ex: OF001)","error");
    setL(true);
    try{ await api.createOffer({...f,id_offer:up}); onToast("Oferta salva!","success"); setF(init); }
    catch(e){ onToast(e.message,"error"); }
    setL(false);
  }

  return(<div style={{display:"flex",flexDirection:"column",gap:20}}>
    <FormCard title="Nova Oferta" icon="🎯">
      <Section title="Identificação">
        <Field label="ID Projeto" value={f.id_proj} placeholder="Gerado automaticamente..." disabled style={{background:T.gray50}}/>
        <Field label="ID Offer" value={f.id_offer} onChange={s("id_offer")} required placeholder="OF001"/>
        <Field label="País" value={f.id_country} onChange={s("id_country")} options={MARKETS} required/>
        <Field label="Mecanismo" value={f.id_mecanismo} onChange={s("id_mecanismo")} placeholder="Ex: DSFNC, EMAG..."/>
        <Field label="Nicho" value={f.id_nicho} onChange={s("id_nicho")} placeholder="Ex: EMAG, DSFNC, PROST..."/>
        <Field label="Mercado" value={f.id_mercado} onChange={s("id_mercado")} options={MARKET_OPTIONS}/>
      </Section>
      <Section title="Equipe & Financeiro">
        <Field label="Copywriter" value={f.Copywriter} onChange={s("Copywriter")} placeholder="COP01"/>
        <Field label="Editor" value={f.Editor} onChange={s("Editor")} placeholder="EDT01"/>
        <Field label="Custo %" value={f.Custo} onChange={s("Custo")} placeholder="0.25"/>
      </Section>
      <SaveBtn loading={l} onClick={sub}/>
    </FormCard>
    <TableViewer fetcher={api.listOffers} columns={["id_proj","id_offer","id_country","id_market","id_nicho","id_mecanismo","id_copy_offer","id_editor_offer","cost_rate"]} label="megalife_db_offers (BigQuery)"
      onEdit={item=>{setEditingItem(item);setShowEditModal(true);}}
      onDelete={async item=>{ if(window.confirm("Excluir do Supabase? O BQ mantém o histórico.")){ try{ await api.deleteOffer(item.id_offer); onToast("Excluído do Supabase!","success"); window.location.reload(); }catch(e){ onToast(e.message,"error"); } } }}
    />
    <EditModal isOpen={showEditModal} onClose={()=>setShowEditModal(false)} item={editingItem} fields={offerFields} loading={loading}
      onSave={async d=>{ try{ await api.updateOffer(editingItem.id_offer,d); onToast("Atualizado!","success"); setShowEditModal(false); window.location.reload(); }catch(e){ onToast(e.message,"error"); } }}
    />
  </div>);
}

// ── ViewRedTrack — somente leitura do BigQuery ────────────────────
function ViewRedTrack(){
  const RT_COLUMNS = [
    "date","rt_campaign","rt_ad",
    "rt_idoffer","rt_idleva","rt_mecanismo",
    "cost","revenue","roas","profit",
    "rt_copywriter","rt_editor","rt_gestor",
    "rt_validado","validation_field",
  ];

  const [rows,setRows]=useState([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(null);
  const [lastUpdate,setLastUpdate]=useState(null);
  const [limit,setLimit]=useState(100);

  const load=useCallback(async()=>{
    setLoading(true);setError(null);
    try{
      const data=await api.listRedtrack(limit);
      setRows(data);
      setLastUpdate(new Date());
    }catch(e){
      setError(e.message||"Erro ao carregar dados");
      setRows([]);
    }
    setLoading(false);
  },[limit]);

  useEffect(()=>{load();},[load]);

  function fmt(v){
    if(v===null||v===undefined) return "—";
    if(typeof v==="boolean") return v?"✓":"✗";
    if(typeof v==="number") return Number(v).toLocaleString("pt-BR",{maximumFractionDigits:2});
    return String(v);
  }

  return(
    <div style={{display:"flex",flexDirection:"column",gap:16}}>
      <div style={{background:T.white,borderRadius:T.radius,boxShadow:T.shadow,border:`1px solid ${T.gray100}`,overflow:"hidden"}}>
        <div style={{padding:"14px 20px",borderBottom:`1px solid ${T.gray100}`,display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
          <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <span style={{color:T.gray700,fontWeight:700,fontSize:13}}>
              Registros — <span style={{color:T.indigo}}>megalife_redtrack (BigQuery)</span>
            </span>
            <span style={{background:T.blueL,color:T.blue,fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20}}>
              somente leitura
            </span>
            {lastUpdate&&!error&&(
              <span style={{color:T.gray400,fontSize:11}}>
                · atualizado {lastUpdate.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}
              </span>
            )}
          </div>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <select value={limit} onChange={e=>setLimit(Number(e.target.value))}
              style={{background:T.gray50,border:`1px solid ${T.gray200}`,color:T.gray700,borderRadius:T.radiusXs,padding:"5px 10px",fontSize:12,fontFamily:"inherit",cursor:"pointer"}}>
              <option value={50}>50 linhas</option>
              <option value={100}>100 linhas</option>
              <option value={250}>250 linhas</option>
              <option value={500}>500 linhas</option>
            </select>
            <button onClick={load} disabled={loading}
              style={{background:T.gray50,border:`1px solid ${T.gray200}`,color:T.gray500,borderRadius:T.radiusXs,padding:"5px 12px",cursor:loading?"not-allowed":"pointer",fontSize:12,fontWeight:600,fontFamily:"inherit",display:"flex",alignItems:"center",gap:6,opacity:loading?0.6:1}}>
              {loading?<Spinner size={12}/>:"↺"} Atualizar
            </button>
          </div>
        </div>

        {error&&(
          <div style={{margin:"12px 16px",padding:"10px 14px",background:T.redL,border:`1px solid ${T.red}33`,borderRadius:T.radiusXs,display:"flex",alignItems:"flex-start",gap:10}}>
            <span style={{color:T.red,fontSize:16,lineHeight:1,flexShrink:0}}>⚠</span>
            <div style={{flex:1}}>
              <div style={{color:T.red,fontWeight:700,fontSize:12,marginBottom:3}}>Erro ao carregar dados</div>
              <div style={{color:T.red,fontSize:11,opacity:.8,wordBreak:"break-all"}}>{error}</div>
              <button onClick={load} style={{marginTop:8,background:"none",border:`1px solid ${T.red}55`,color:T.red,borderRadius:T.radiusXs,padding:"3px 10px",cursor:"pointer",fontSize:11,fontWeight:600,fontFamily:"inherit"}}>Tentar novamente</button>
            </div>
          </div>
        )}

        {loading?(
          <div style={{textAlign:"center",padding:"32px 0",display:"flex",flexDirection:"column",alignItems:"center",gap:10,color:T.gray400}}>
            <Spinner size={24}/><span style={{fontSize:13}}>Carregando dados do BigQuery...</span>
          </div>
        ):!rows.length&&!error?(
          <div style={{textAlign:"center",padding:"28px 0",color:T.gray400,fontSize:13}}>Nenhum registro encontrado.</div>
        ):(
          <div style={{overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
              <thead>
                <tr>{RT_COLUMNS.map(c=>(
                  <th key={c} style={{color:T.gray500,padding:"9px 12px",textAlign:"left",fontWeight:700,fontSize:10,textTransform:"uppercase",letterSpacing:.5,borderBottom:`2px solid ${T.gray100}`,whiteSpace:"nowrap",background:T.gray50}}>
                    {c.replace("rt_","")}
                  </th>
                ))}</tr>
              </thead>
              <tbody>
                {rows.map((row,i)=>(
                  <tr key={i} style={{borderBottom:`1px solid ${T.gray100}`,background:i%2?T.gray50:T.white}}>
                    {RT_COLUMNS.map(c=>{
                      const v=row[c];
                      const isPos=["revenue","profit","roas"].includes(c)&&typeof v==="number";
                      const isNeg=["cost"].includes(c)&&typeof v==="number";
                      const isBool=typeof v==="boolean";
                      return(
                        <td key={c} style={{
                          padding:"9px 12px",whiteSpace:"nowrap",maxWidth:220,overflow:"hidden",textOverflow:"ellipsis",
                          color: isBool?(v?T.green:T.red): isPos?T.green: isNeg?T.amber: T.gray700,
                          fontWeight: isPos||isNeg?"600":"400",
                        }}
                          title={String(v??"")}>
                          {fmt(v)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ── FormLevas ──────────────────────────────────────────────────────
function FormLevas({onToast}){
  const [editingItem,setEditingItem]=useState(null);
  const [showEditModal,setShowEditModal]=useState(false);
  const [loading,setLoading]=useState(false);

  const levasFields=[
    {name:"ID_leva",     label:"ID Leva",     required:true, placeholder:"ADS_OF096_BR_DSFNC_META_NEW_L01"},
    {name:"Copywriter",  label:"Copywriter",  required:true, placeholder:"COP01"},
    {name:"Editor",      label:"Editor",      required:true, placeholder:"EDT01"},
  ];

  const init={ID_leva:"",Copywriter:"",Editor:""};
  const [f,setF]=useState(init);const[l,setL]=useState(false);const s=k=>v=>setF(p=>({...p,[k]:v}));

  async function sub(){
    if(!f.ID_leva||!f.Copywriter||!f.Editor) return onToast("Todos os campos são obrigatórios","error");
    setL(true);
    try{ await api.createLeva(f); onToast("Leva salva!","success"); setF(init); }
    catch(e){ onToast(e.message,"error"); }
    setL(false);
  }

  return(<div style={{display:"flex",flexDirection:"column",gap:20}}>
    <FormCard title="Nova Leva" icon="📦">
      <Section title="Identificação">
        <Field label="ID Leva" value={f.ID_leva} onChange={s("ID_leva")} required placeholder="ADS_OF096_BR_DSFNC_META_NEW_L01"/>
        <Field label="Copywriter" value={f.Copywriter} onChange={s("Copywriter")} required placeholder="COP01"/>
        <Field label="Editor" value={f.Editor} onChange={s("Editor")} required placeholder="EDT01"/>
      </Section>
      <SaveBtn loading={l} onClick={sub}/>
    </FormCard>
    <TableViewer fetcher={api.listLevas} columns={["id_leva","id_copywriter","id_editor"]} label="megalife_db_levas (BigQuery)"
      onEdit={item=>{setEditingItem({ID_leva:item.id_leva,Copywriter:item.id_copywriter,Editor:item.id_editor});setShowEditModal(true);}}
      onDelete={async item=>{ if(window.confirm("Excluir do Supabase? O BQ mantém o histórico.")){ try{ await api.deleteLeva(item.id_leva); onToast("Excluído do Supabase!","success"); window.location.reload(); }catch(e){ onToast(e.message,"error"); } } }}
    />
    <EditModal isOpen={showEditModal} onClose={()=>setShowEditModal(false)} item={editingItem} fields={levasFields} loading={loading}
      onSave={async d=>{ try{ await api.updateLeva(editingItem.ID_leva,d); onToast("Atualizado!","success"); setShowEditModal(false); window.location.reload(); }catch(e){ onToast(e.message,"error"); } }}
    />
  </div>);
}


// ── FormTeam ───────────────────────────────────────────────────────
function FormTeam({onToast}){
  const [editingItem,setEditingItem]=useState(null);
  const [showEditModal,setShowEditModal]=useState(false);
  const [loading,setLoading]=useState(false);

  const teamFields=[
    {name:"vv",label:"VV / id_team",placeholder:"COP01"},
    {name:"nome_colaborador",label:"Nome Completo",required:true,placeholder:"Nome Sobrenome"},
    // role: texto livre → backend transforma em MAIÚSCULO
    {name:"id_funcao",label:"Função (role)",placeholder:"Ex: COPYWRITER_ADS, GESTOR..."},
    {name:"Status",label:"Status",options:["Ativo","Inativo"]},
  ];

  const init={vv:"",nome_colaborador:"",id_funcao:"",Status:"Ativo"};
  const [f,setF]=useState(init);const[l,setL]=useState(false);const s=k=>v=>setF(p=>({...p,[k]:v}));
  async function sub(){ if(!f.nome_colaborador) return onToast("Nome obrigatório","error"); setL(true); try{ await api.createTeam(f); onToast("Colaborador salvo!","success"); setF(init); }catch(e){ onToast(e.message,"error"); } setL(false); }

  return(<div style={{display:"flex",flexDirection:"column",gap:20}}>
    <FormCard title="Novo Colaborador" icon="👤">
      <Section title="Dados">
        <Field label="VV (Código)" value={f.vv} onChange={s("vv")} placeholder="COP01"/>
        <Field label="Nome Completo" value={f.nome_colaborador} onChange={s("nome_colaborador")} required placeholder="Nome Sobrenome"/>
        <Field label="Função" value={f.id_funcao} onChange={s("id_funcao")} placeholder="Ex: COPYWRITER_ADS, GESTOR..."/>
        <Field label="Status" value={f.Status} onChange={s("Status")} options={["Ativo","Inativo"]}/>
      </Section>
      <SaveBtn loading={l} onClick={sub}/>
    </FormCard>
    <TableViewer fetcher={api.listTeam} columns={["id_team","full_name","role","is_active"]} label="megalife_db_team (BigQuery)"
      onEdit={item=>{setEditingItem({...item, vv:item.id_team, nome_colaborador:item.full_name, id_funcao:item.role, Status:item.is_active?"Ativo":"Inativo"});setShowEditModal(true);}}
      onDelete={async item=>{ if(window.confirm("Excluir do Supabase? O BQ mantém o histórico.")){ try{ await api.deleteTeam(item.id_team); onToast("Excluído do Supabase!","success"); window.location.reload(); }catch(e){ onToast(e.message,"error"); } } }}
    />
    <EditModal isOpen={showEditModal} onClose={()=>setShowEditModal(false)} item={editingItem} fields={teamFields} loading={loading}
      onSave={async d=>{ try{ await api.updateTeam(editingItem.id_team,d); onToast("Atualizado!","success"); setShowEditModal(false); window.location.reload(); }catch(e){ onToast(e.message,"error"); } }}
    />
  </div>);
}

// ── FormFechamento ─────────────────────────────────────────────────
function FormFechamento({onToast,tipo}){
  const lbs={fech_gestores:"Gestor",fech_copy_vsl:"Copywriter VSL",fech_editor_vsl:"Editor VSL",fech_copy_ads:"Copywriter ADS",fech_editor_ads:"Editor ADS"};
  const tts={fech_market:"Fechamento Mercado",fech_gestores:"Fechamento Gestores",fech_copy_vsl:"Copy VSL",fech_editor_vsl:"Editor VSL",fech_copy_ads:"Copy ADS",fech_editor_ads:"Editor ADS"};
  const ics={fech_market:"🌍",fech_gestores:"📋",fech_copy_vsl:"✍️",fech_editor_vsl:"🎬",fech_copy_ads:"📝",fech_editor_ads:"🖼️"};
  const init={Colaborador:"",Mercado:"",id_offer_mecanismo:"",Vendas:"",Custo_Ads:"",Outros_Custos:"",Custo_Total:"",Lucro:"",ROAS:"",Comissao:"",Periodo:""};
  const [f,setF]=useState(init);const[l,setL]=useState(false);const s=k=>v=>setF(p=>({...p,[k]:v}));
  const hc=["fech_editor_vsl","fech_editor_ads"].includes(tipo);
  async function sub(){ setL(true); try{ await api.createFechamento(tipo,f); onToast("Fechamento salvo!","success"); setF(init); }catch(e){ onToast(e.message,"error"); } setL(false); }

  return(<div style={{display:"flex",flexDirection:"column",gap:20}}>
    <FormCard title={tts[tipo]} icon={ics[tipo]}>
      {tipo!=="fech_market"&&<Section title="Colaborador"><Field label={lbs[tipo]||"Colaborador"} value={f.Colaborador} onChange={s("Colaborador")} placeholder="Nome"/></Section>}
      <Section title="Identificação">
        <Field label="Mercado" value={f.Mercado} onChange={s("Mercado")} options={MERCADO_OPTIONS}/>
        <Field label="ID Offer / Mecanismo" value={f.id_offer_mecanismo} onChange={s("id_offer_mecanismo")} placeholder="OF053_DE_DSFNC_..."/>
        <Field label="Período" value={f.Periodo} onChange={s("Periodo")} placeholder="2026-02"/>
      </Section>
      <Section title="Financeiro (R$)">
        <Field label="Vendas" value={f.Vendas} onChange={s("Vendas")} type="number" placeholder="0.00"/>
        <Field label="Custo Ads" value={f.Custo_Ads} onChange={s("Custo_Ads")} type="number" placeholder="0.00"/>
        <Field label="Outros Custos" value={f.Outros_Custos} onChange={s("Outros_Custos")} type="number" placeholder="0.00"/>
        <Field label="Custo Total" value={f.Custo_Total} onChange={s("Custo_Total")} type="number" placeholder="0.00"/>
        <Field label="Lucro" value={f.Lucro} onChange={s("Lucro")} type="number" placeholder="0.00"/>
        <Field label="ROAS" value={f.ROAS} onChange={s("ROAS")} type="number" placeholder="1.00"/>
        {hc&&<Field label="Comissão" value={f.Comissao} onChange={s("Comissao")} type="number" placeholder="0.00"/>}
      </Section>
      <SaveBtn loading={l} onClick={sub}/>
    </FormCard>
    <TableViewer fetcher={()=>api.listFechamento(tipo)} columns={["colaborador","mercado","id_offer_mecanismo","vendas","lucro","roas","periodo"].filter(c=>tipo==="fech_market"?c!=="colaborador":true)} label={`${tipo} (Supabase)`}/>
  </div>);
}

// ── Dashboard ──────────────────────────────────────────────────────
function Dashboard(){
  const [d,setD]=useState(null);const[loading,setLoading]=useState(true);
  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const res=await api.getDashboard();
      // backend já retorna Mercado como BR/US/DE
      const markets=(res.markets||[]).map(m=>({id:m.Mercado||m.mercado,vendas:Number(m.vendas)||0,lucro:Number(m.lucro)||0,roas:Number(m.roas)||0,custo_ads:Number(m.custo_ads)||0}));
      setD({...res.totals,markets});
    }catch{ setD(null); }
    setLoading(false);
  },[]);
  useEffect(()=>{load();},[load]);
  return(<div style={{display:"flex",flexDirection:"column",gap:24}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:12}}>
      <div><h2 style={{color:T.gray900,fontWeight:800,fontSize:22,margin:0}}>Visão Geral</h2><p style={{color:T.gray400,fontSize:13,margin:"4px 0 0"}}>Acumulado 2026 · Todos os mercados</p></div>
      <button onClick={load} style={{background:T.white,border:`1.5px solid ${T.gray200}`,color:T.gray500,borderRadius:T.radiusSm,padding:"9px 16px",cursor:"pointer",fontSize:13,fontWeight:600,display:"flex",alignItems:"center",gap:7,boxShadow:T.shadow,fontFamily:"inherit"}}>{loading?<Spinner size={14}/>:"↺"} Atualizar</button>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(210px,1fr))",gap:16}}>
      <KPICard title="Receita Total"  value={d?fmtBRL(d.total_vendas):"—"}       icon="💰" color={T.green}  light={T.greenL}  sub="Todos os mercados" trend={d?12.4:null}/>
      <KPICard title="Lucro Líquido"  value={d?fmtBRL(d.total_lucro):"—"}        icon="📈" color={T.indigo} light={T.indigoL} sub="Após custos"        trend={d?8.1:null}/>
      <KPICard title="Custo ADS"      value={d?fmtBRL(d.total_custo_ads):"—"}    icon="📣" color={T.amber}  light={T.amberL}  sub="Meta Ads total"     trend={d?-2.3:null}/>
      <KPICard title="ROAS Geral"     value={d?`${fmtNum(d.roas_geral,2)}x`:"—"} icon="🎯" color={T.blue}   light={T.blueL}   sub="Return on Ad Spend" trend={d?5.7:null}/>
    </div>
    <div>
      <h3 style={{color:T.gray500,fontSize:11,fontWeight:700,textTransform:"uppercase",letterSpacing:.8,margin:"0 0 14px"}}>Performance por Mercado</h3>
      {d&&d.markets?.length?(<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))",gap:16}}>{d.markets.map(m=><MarketCard key={m.id} {...m}/>)}</div>):(<div style={{background:T.white,borderRadius:T.radiusXs,padding:"14px 16px",color:T.gray400,fontSize:13,boxShadow:T.shadow,border:`1px dashed ${T.gray200}`}}>Nenhum dado encontrado.</div>)}
    </div>
    {d&&d.markets?.length>0&&(<div style={{background:T.white,borderRadius:T.radius,boxShadow:T.shadow,border:`1px solid ${T.gray100}`,overflow:"hidden"}}><div style={{padding:"16px 20px",borderBottom:`1px solid ${T.gray100}`}}><span style={{color:T.gray900,fontWeight:700,fontSize:14}}>Resumo Consolidado</span></div><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr style={{background:T.gray50}}>{["Mercado","Vendas","Custo Ads","Lucro","ROAS"].map(h=><th key={h} style={{color:T.gray500,padding:"10px 16px",textAlign:"left",fontWeight:700,fontSize:11,textTransform:"uppercase",letterSpacing:.6,borderBottom:`1px solid ${T.gray200}`}}>{h}</th>)}</tr></thead><tbody>{d.markets.map(m=>{const meta=MARKET_META[m.id]||{flag:"🌍",label:m.id};return(<tr key={m.id} style={{borderBottom:`1px solid ${T.gray100}`}}><td style={{padding:"12px 16px",fontWeight:700,color:T.gray900}}><span style={{marginRight:8}}>{meta.flag}</span>{meta.label}</td><td style={{padding:"12px 16px",color:T.gray700,fontWeight:600}}>{fmtBRL(m.vendas)}</td><td style={{padding:"12px 16px",color:T.amber,fontWeight:600}}>{fmtBRL(m.custo_ads)}</td><td style={{padding:"12px 16px",fontWeight:700,color:m.lucro>=0?T.green:T.red}}>{fmtBRL(m.lucro)}</td><td style={{padding:"12px 16px"}}><Badge color={m.roas>=1.5?T.green:m.roas>=1?T.amber:T.red} light={m.roas>=1.5?T.greenL:m.roas>=1?T.amberL:T.redL}>{fmtNum(m.roas,2)}x</Badge></td></tr>);})}</tbody></table></div></div>)}
  </div>);
}

// ── Sidebar ────────────────────────────────────────────────────────
function Sidebar({tab,setTab,bqStatus,collapsed,setCollapsed}){
  const W=collapsed?64:240;
  return(<aside style={{width:W,minWidth:W,maxWidth:W,height:"100vh",position:"sticky",top:0,background:T.white,borderRight:`1px solid ${T.gray100}`,display:"flex",flexDirection:"column",transition:"width .2s ease",overflow:"hidden",boxShadow:"2px 0 12px rgba(26,31,54,.04)",zIndex:50,flexShrink:0}}><div style={{padding:collapsed?"16px 0":"16px",borderBottom:`1px solid ${T.gray100}`,display:"flex",alignItems:"center",justifyContent:collapsed?"center":"space-between",minHeight:64,gap:10}}><div style={{width:32,height:32,borderRadius:9,background:`linear-gradient(135deg,${T.indigo},#818CF8)`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,color:"#fff",fontWeight:800,flexShrink:0}}>F</div>{!collapsed&&(<><div style={{flex:1,minWidth:0}}><div style={{color:T.gray900,fontWeight:800,fontSize:13,lineHeight:1}}>Fechamento</div><div style={{color:T.indigo,fontSize:10,fontWeight:600,marginTop:2}}>2026</div></div><button onClick={()=>setCollapsed(true)} style={{background:"none",border:"none",cursor:"pointer",color:T.gray300,fontSize:16,padding:4,borderRadius:6,flexShrink:0}}>←</button></>)}</div><nav style={{flex:1,overflowY:"auto",padding:"12px 8px"}}>{["main","dados","fech"].map(g=>(<div key={g}>{!collapsed&&GROUPS[g].label&&<div style={{color:T.gray300,fontSize:10,fontWeight:700,textTransform:"uppercase",letterSpacing:1,padding:"10px 10px 5px",marginTop:4}}>{GROUPS[g].label}</div>}{NAV.filter(n=>n.group===g).map(n=>{const active=tab===n.id;return(<button key={n.id} onClick={()=>setTab(n.id)} title={collapsed?n.label:undefined} style={{width:"100%",display:"flex",alignItems:"center",gap:collapsed?0:10,padding:collapsed?"10px 0":"9px 12px",justifyContent:collapsed?"center":"flex-start",background:active?T.indigoL:"none",border:"none",borderRadius:T.radiusXs,cursor:"pointer",marginBottom:2,color:active?T.indigo:T.gray500,fontWeight:active?700:500,fontSize:13,fontFamily:"inherit",transition:"background .15s,color .15s"}}><span style={{fontSize:14,minWidth:18,textAlign:"center"}}>{n.icon}</span>{!collapsed&&<span style={{whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",flex:1,textAlign:"left"}}>{n.label}</span>}{!collapsed&&active&&<span style={{width:6,height:6,borderRadius:"50%",background:T.indigo,flexShrink:0}}/>}</button>);})}</div>))}</nav><div style={{padding:"10px 8px",borderTop:`1px solid ${T.gray100}`}}>{!collapsed?(<div style={{background:T.gray50,borderRadius:T.radiusXs,padding:"9px 12px",display:"flex",alignItems:"center",gap:8}}><div style={{width:8,height:8,borderRadius:"50%",flexShrink:0,background:bqStatus==="ok"?T.green:bqStatus==="err"?T.red:T.amber,boxShadow:`0 0 0 3px ${bqStatus==="ok"?T.greenL:bqStatus==="err"?T.redL:T.amberL}`}}/><span style={{color:T.gray700,fontSize:12,fontWeight:600,flex:1}}>{bqStatus==="ok"?"BigQuery Online":bqStatus==="err"?"BigQuery Offline":"..."}</span><button onClick={()=>setCollapsed(true)} style={{background:"none",border:"none",cursor:"pointer",color:T.gray300,fontSize:13,padding:0}}>←</button></div>):(<button onClick={()=>setCollapsed(false)} title="Expandir" style={{width:"100%",background:"none",border:"none",cursor:"pointer",color:T.gray400,fontSize:16,padding:"8px 0",display:"flex",justifyContent:"center"}}>→</button>)}</div></aside>);
}

// ── App ────────────────────────────────────────────────────────────
export default function App(){
  const [tab,setTab]=useState("dashboard");
  const [toast,setToast]=useState({msg:"",type:"info"});
  const [bqStatus,setBqStatus]=useState("checking");
  const [collapsed,setCollapsed]=useState(false);
  const [mobileMenu,setMobileMenu]=useState(false);

  function onToast(msg,type="info"){setToast({msg,type});setTimeout(()=>setToast({msg:"",type:"info"}),4000);}
  useEffect(()=>{api.checkHealth().then(()=>setBqStatus("ok")).catch(()=>setBqStatus("err"));},[]);

  const content={
    dashboard:<Dashboard/>,
    offers:<FormOffer onToast={onToast}/>,
    ads:<ViewRedTrack/>,
    levas:<FormLevas onToast={onToast}/>,
    team:<FormTeam onToast={onToast}/>,
    fech_market:<FormFechamento onToast={onToast} tipo="fech_market"/>,
    fech_gestores:<FormFechamento onToast={onToast} tipo="fech_gestores"/>,
    fech_copy_vsl:<FormFechamento onToast={onToast} tipo="fech_copy_vsl"/>,
    fech_editor_vsl:<FormFechamento onToast={onToast} tipo="fech_editor_vsl"/>,
    fech_copy_ads:<FormFechamento onToast={onToast} tipo="fech_copy_ads"/>,
    fech_editor_ads:<FormFechamento onToast={onToast} tipo="fech_editor_ads"/>,
  };

  return(<div style={{display:"flex",minHeight:"100vh",background:"radial-gradient(circle at top left,#F9FAFF 0,#EEF1FF 40%,#E5E7F5 80%)",fontFamily:"'DM Sans','Inter',-apple-system,sans-serif"}}>
    <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');*{box-sizing:border-box;margin:0;padding:0;}body{background:#EEF1FF;}::-webkit-scrollbar{width:5px;height:5px;}::-webkit-scrollbar-track{background:${T.gray100};}::-webkit-scrollbar-thumb{background:${T.gray300};border-radius:99px;}input,select,textarea{font-family:inherit;}input:focus,select:focus,textarea:focus{border-color:${T.indigo}!important;box-shadow:0 0 0 3px ${T.indigo}15!important;outline:none;}@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}.sb-wrap{display:flex;}.mob-bar{display:none!important;}@media(max-width:768px){.sb-wrap{display:none!important;}.mob-bar{display:flex!important;}.pg-header{top:56px!important;}}`}</style>
    <div className="sb-wrap"><Sidebar tab={tab} setTab={setTab} bqStatus={bqStatus} collapsed={collapsed} setCollapsed={setCollapsed}/></div>
    <div className="mob-bar" style={{position:"fixed",top:0,left:0,right:0,height:56,background:T.white,borderBottom:`1px solid ${T.gray100}`,alignItems:"center",justifyContent:"space-between",padding:"0 16px",zIndex:100,boxShadow:T.shadow}}>
      <div style={{display:"flex",alignItems:"center",gap:10}}><div style={{width:30,height:30,borderRadius:8,background:`linear-gradient(135deg,${T.indigo},#818CF8)`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,color:"#fff",fontWeight:800}}>F</div><span style={{color:T.gray900,fontWeight:800,fontSize:14}}>Fechamento 2026</span></div>
      <button onClick={()=>setMobileMenu(true)} style={{background:T.gray50,border:`1px solid ${T.gray200}`,borderRadius:8,padding:"7px 10px",cursor:"pointer",fontSize:16,color:T.gray500}}>☰</button>
    </div>
    {mobileMenu&&(<div style={{position:"fixed",inset:0,zIndex:200}}><div onClick={()=>setMobileMenu(false)} style={{position:"absolute",inset:0,background:"rgba(26,31,54,.4)",backdropFilter:"blur(4px)"}}/><div style={{position:"absolute",left:0,top:0,bottom:0,width:260,background:T.white,boxShadow:T.shadowLg,overflowY:"auto",padding:"16px 8px"}}><div style={{padding:"0 10px 16px",marginBottom:8,borderBottom:`1px solid ${T.gray100}`}}><div style={{color:T.gray900,fontWeight:800,fontSize:15}}>Fechamento 2026</div></div>{NAV.map(n=>(<button key={n.id} onClick={()=>{setTab(n.id);setMobileMenu(false);}} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"11px 12px",background:tab===n.id?T.indigoL:"none",border:"none",borderRadius:T.radiusXs,cursor:"pointer",color:tab===n.id?T.indigo:T.gray500,fontWeight:tab===n.id?700:500,fontSize:14,fontFamily:"inherit",marginBottom:2}}><span>{n.icon}</span>{n.label}</button>))}</div></div>)}
    <main style={{flex:1,minWidth:0,display:"flex",flexDirection:"column"}}>
      <header className="pg-header" style={{background:T.white,borderBottom:`1px solid ${T.gray100}`,padding:"0 24px",height:64,display:"flex",alignItems:"center",justifyContent:"space-between",position:"sticky",top:0,zIndex:40,boxShadow:"0 1px 0 rgba(26,31,54,.05)"}}>
        <div style={{display:"flex",alignItems:"center",gap:12}}><div style={{width:36,height:36,borderRadius:9,background:T.indigoL,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16}}>{PAGE_ICONS[tab]}</div><div><h1 style={{color:T.gray900,fontWeight:800,fontSize:16,margin:0,letterSpacing:-.3}}>{PAGE_TITLES[tab]}</h1><div style={{color:T.gray400,fontSize:11,marginTop:1}}>{new Date().toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</div></div></div>
        <div style={{background:T.gray50,borderRadius:T.radiusSm,padding:"7px 14px",display:"flex",alignItems:"center",gap:8,border:`1px solid ${T.gray200}`}}><div style={{width:8,height:8,borderRadius:"50%",background:bqStatus==="ok"?T.green:bqStatus==="err"?T.red:T.amber,boxShadow:`0 0 0 3px ${bqStatus==="ok"?T.greenL:bqStatus==="err"?T.redL:T.amberL}`}}/><span style={{color:T.gray700,fontSize:12,fontWeight:600}}>{bqStatus==="ok"?"BigQuery Online":bqStatus==="err"?"BigQuery Offline":"Conectando..."}</span></div>
      </header>
      <div style={{flex:1,padding:"24px",overflowY:"auto",paddingBottom:40}}>{content[tab]}</div>
    </main>
    <Toast msg={toast.msg} type={toast.type} onClose={()=>setToast({msg:"",type:"info"})}/>
  </div>);
}