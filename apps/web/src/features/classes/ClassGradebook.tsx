import {useEffect,useState} from "react"
import {useAuth} from "../auth/AuthContext"
import {getGradebook,gradeLabel,saveBlob,type Gradebook} from "../../lib/api/classSubmissions"
import "./ClassSubmissions.css"

const pct=(value:number|null)=>value==null?"—":value+"%"

export function gradebookCSV({assignments,rows}:Gradebook){
 const quote=(value:string)=>{
 const safe=/^\s*[=+@-]/.test(value)?"'"+value:value
 return '"'+safe.replace(/"/g,'""')+'"'
 }
 return "\uFEFF"+[
 ["Mã học viên","Học viên","Đã nộp","Điểm TB",...assignments.map(a=>a.title+" (/"+a.maxScore+")")],
 ...rows.map(r=>[String(r.userId),r.name,String(r.submittedCount),pct(r.avgPct),...assignments.map(a=>{
 const g=r.grades[a.id]
 return g?.score==null?gradeLabel(g,a.maxScore):String(g.score)
 })])
 ].map(row=>row.map(quote).join(",")).join("\r\n")
}

export function ClassGradebook({classId}:{classId:number}){
 const {token}=useAuth()
 const [book,setBook]=useState<Gradebook>()
 const [error,setError]=useState("")
 useEffect(()=>{
 let active=true
 setBook(undefined)
 setError("")
 if(token)getGradebook(token,classId).then(data=>{if(active)setBook(data)}).catch(e=>{if(active)setError(e.message)})
 return ()=>{active=false}
 },[classId,token])
 if(error)return <p role="alert">{error}</p>
 if(!book)return <p>Đang tải bảng điểm…</p>
 return <section className="cs-panel">
 <header><h3>Bảng điểm lớp</h3>
 <button type="button" onClick={()=>saveBlob(new Blob([gradebookCSV(book)],{type:"text/csv;charset=utf-8"}),"bang-diem-"+classId+".csv")}>Xuất bảng điểm CSV</button></header>
 <div className="cs-scroll"><table>
 <thead><tr><th>Học viên</th><th>Đã nộp</th><th>Điểm TB</th>{book.assignments.map(a=><th key={a.id}>{a.title} (/{a.maxScore})</th>)}</tr></thead>
 <tbody>{book.rows.map(r=><tr key={r.userId}><th scope="row">{r.name}</th><td>{r.submittedCount}/{book.assignments.length}</td><td>{pct(r.avgPct)}</td>
 {book.assignments.map(a=><td key={a.id}><span data-grade={r.grades[a.id]?.status??"missing"}>{gradeLabel(r.grades[a.id],a.maxScore)}</span></td>)}</tr>)}</tbody>
 </table></div>
 {!book.rows.length&&<p>Chưa có học viên.</p>}
 <small>Điểm TB tính theo phần trăm của các bài đã có điểm.</small>
 </section>
}
