import {describe,it,expect} from "vitest"
import {gradebookCSV} from "./ClassGradebook"
import {gradeLabel} from "../../lib/api/classSubmissions"

describe("Bảng điểm",()=>{
 it("giữ BOM, dấu nháy, điểm 0 và vô hiệu hóa công thức",()=>{
 const csv=gradebookCSV({
 assignments:[{id:1,title:'Bài "1", đọc',maxScore:20,dueAt:null}],
 rows:[{userId:2,name:"=SUM(1)",avgPct:0,submittedCount:1,grades:{1:{score:0,status:"graded"}}},
 {userId:3,name:"Đỗ An",avgPct:null,submittedCount:0,grades:{}}]
 })
 expect(csv.startsWith("\uFEFF")).toBe(true)
 expect(csv).toContain('"Bài ""1"", đọc (/20)"')
 expect(csv).toContain('"\'=SUM(1)","1","0%","0"')
 expect(csv).toContain('"Đỗ An","0","—","Chưa nộp"')
 })
 it("hiển thị điểm và trạng thái",()=>{
 expect(gradeLabel({score:0,status:"graded"},20)).toBe("Đã chấm: 0/20")
 expect(gradeLabel({score:null,status:"late"},20)).toBe("Nộp muộn")
 })
})
