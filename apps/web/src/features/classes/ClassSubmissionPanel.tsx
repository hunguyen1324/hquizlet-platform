import {useEffect,useMemo,useState} from "react"
import {useAuth} from "../auth/AuthContext"
import {gradeLabel,submissionApi,type Submission} from "../../lib/api/classSubmissions"
import "./ClassSubmissions.css"

type Props={classId:number;assignmentId:number;dueAt:string|null;canSubmit:boolean;canGrade:boolean}

export function ClassSubmissionPanel(props:Props){
 const {token}=useAuth()
 if(!token)return <></>
 return <Panel key={[props.classId,props.assignmentId,props.canGrade,token].join(":")} {...props} token={token}/>
}

function Panel({classId,assignmentId,dueAt,canSubmit,canGrade,token}:Props&{token:string}){
 const api=useMemo(()=>submissionApi(token,classId,assignmentId),[token,classId,assignmentId])
 const [items,setItems]=useState<Submission[]>()
 const [error,setError]=useState("")
 const [busy,setBusy]=useState(false)
 const [filter,setFilter]=useState("Tất cả")
 const [saved,setSaved]=useState("")
 useEffect(()=>{
 let active=true
 const request=canGrade?api.list():api.mine().then(s=>s?[s]:[])
 request.then(rows=>{if(active)setItems(rows)}).catch(e=>{if(active)setError(e.message)})
 return ()=>{active=false}
 },[api,canGrade])

 async function save(task:()=>Promise<void>){
 setBusy(true)
 setError("")
 setSaved("")
 try{await task();setSaved(canGrade?"Đã lưu kết quả":"Nộp bài thành công")}
 catch(e){setError(e instanceof Error?e.message:"Không thể lưu bài")}
 finally{setBusy(false)}
 }
 function files(s:Submission,editable=false){
 return s.files.map(file=><div key={file.id}>
 <button type="button" onClick={()=>api.download(file).catch(e=>setError(e.message))}>Tải {file.name}</button>
 {editable&&<label><input type="checkbox" name="remove" value={file.id}/> Xóa</label>}
 </div>)
 }
 const badge=(s?:Submission)=><span data-grade={s?.status??"missing"}>{gradeLabel(s,s?.maxScore??100)}</span>
 const mine=items?.[0]
 const visible=items?.filter(s=>filter==="Tất cả"||filter===(s.status==="missing"?"Chưa nộp":s.score==null?"Chờ chấm":"Đã chấm"))
 return <section className="cs-panel">
 {error&&<p role="alert">{error}</p>}
 {saved&&<p role="status">{saved}</p>}
 {!items?(!error&&"Đang tải bài nộp…"):canGrade?<>
 <header><h4>Bài nộp ({items.length})</h4><select aria-label="Lọc bài nộp" value={filter} onChange={e=>setFilter(e.target.value)}>
 {["Tất cả","Chờ chấm","Đã chấm","Chưa nộp"].map(label=><option key={label}>{label}</option>)}</select></header>
 {!visible?.length&&<p>Không có bài phù hợp.</p>}
 {visible?.map(s=>s.status==="missing"?<p key={s.userId}>{s.studentName} {badge(s)}</p>:<details key={s.userId}>
 <summary>{s.studentName} {badge(s)}</summary>
 {s.submittedAt&&<small>Nộp lúc {new Date(s.submittedAt).toLocaleString("vi-VN")}</small>}
 <p>{s.answerText}</p>{files(s)}
 <form onSubmit={e=>{
 e.preventDefault()
 const data=new FormData(e.currentTarget)
 const score=Number(data.get("score")),feedback=String(data.get("feedback"))
 const status=data.get("status")==="returned"?"returned":"graded"
 void save(async()=>{
 await api.grade(s.userId,score,feedback,status)
 setItems(items.map(item=>item===s?{...s,score,feedback,status}:item))
 })
 }}>
 <label>Điểm / {s.maxScore} <input name="score" type="number" required min={0} max={s.maxScore} step="0.01" defaultValue={s.score??""}/></label>
 <textarea name="feedback" aria-label="Nhận xét" placeholder="Nhận xét" defaultValue={s.feedback}/>
 <select name="status" aria-label="Trạng thái" defaultValue={s.status==="returned"?"returned":"graded"}><option value="graded">Đã chấm</option><option value="returned">Trả bài</option></select>
 <button disabled={busy}>Lưu kết quả</button>
 </form></details>)}
 </>:<>
 <header>{badge(mine)}{dueAt&&<small>Hạn nộp {new Date(dueAt).toLocaleString("vi-VN")}</small>}</header>
 {mine?.feedback&&<blockquote>Nhận xét của giáo viên<br/>{mine.feedback}</blockquote>}
 {canSubmit?<form key={mine?.submittedAt??"new"} onSubmit={e=>{
 e.preventDefault()
 const data=new FormData(e.currentTarget)
 data.set("deleteFileIds",JSON.stringify(data.getAll("remove").map(Number)))
 data.delete("remove")
 if(!(data.get("files[]") as File)?.name)data.delete("files[]")
 void save(async()=>setItems([await api.submit(data)]))
 }}>
 <textarea name="answerText" aria-label="Câu trả lời" placeholder="Nhập câu trả lời…" defaultValue={mine?.answerText}/>
 {mine&&files(mine,true)}
 <input type="file" multiple name="files[]" aria-label="Tệp bài nộp" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.gif"/>
 <small>PDF, Word hoặc ảnh · Tối đa 3 tệp, 10 MiB/tệp, tổng 20 MiB.</small>
 {mine?.score!=null&&<small>Nộp lại sẽ xóa điểm và nhận xét hiện tại.</small>}
 <button disabled={busy}>{mine?"Nộp lại":"Nộp bài"}</button>
 </form>:mine&&<><p>{mine.answerText}</p>{files(mine)}</>}
 </>}
 </section>
}
