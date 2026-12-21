import { apiFetch } from "./client"
import { gatewayUrl } from "./gateway"

export type Grade = {
 status: "submitted"|"late"|"graded"|"returned"|"missing"
 score: number|null
}
export type Submission = Grade & {
 userId:number
 studentName:string
 answerText:string
 feedback:string
 submittedAt:string|null
 maxScore:number
 files:{id:number;name:string;sizeBytes:number}[]
}
export type Gradebook = {
 assignments:{id:number;title:string;maxScore:number;dueAt:string|null}[]
 rows:{userId:number;name:string;avgPct:number|null;submittedCount:number;grades:Record<number,Grade>}[]
}

export function getGradebook(token:string,id:number){
 return apiFetch<Gradebook>(`/v1/classes/${id}/gradebook`,token)
}

export function saveBlob(blob:Blob,name:string){
 const link=document.createElement("a")
 link.href=URL.createObjectURL(blob)
 link.download=name
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

export function submissionApi(token:string,classId:number,assignmentId:number){
 const base=`/v1/classes/${classId}/assignments/${assignmentId}`
 return {
 mine:()=>apiFetch<Submission|null>(base+"/submission/me",token),
 list:()=>apiFetch<Submission[]>(base+"/submissions",token),
 submit:(body:FormData)=>apiFetch<Submission>(base+"/submission/me",token,{method:"PUT",body}),
 grade:(id:number,score:number,feedback:string,status:"graded"|"returned")=>
 apiFetch<void>(base+"/submissions/"+id+"/grade",token,{method:"PUT",body:JSON.stringify({score,feedback,status})}),
 async download(file:Submission["files"][number]){
 const response=await fetch(gatewayUrl+base+"/submission-files/"+file.id,{headers:{Authorization:"Bearer "+token}})
 if(!response.ok)throw new Error("Không tải được tệp")
 saveBlob(await response.blob(),file.name)
 }
 }
}

export function gradeLabel(grade:Grade|undefined,max:number){
 if(!grade)return "Chưa nộp"
 const labels={missing:"Chưa nộp",submitted:"Đã nộp",late:"Nộp muộn",graded:"Đã chấm",returned:"Đã trả bài"}
 return labels[grade.status]+(grade.score==null?"":`: ${grade.score}/${max}`)
}
