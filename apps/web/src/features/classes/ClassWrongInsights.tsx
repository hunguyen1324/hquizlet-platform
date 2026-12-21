import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { classInsightsApi, type Mistakes } from "../../lib/api/classInsights";
import "./ClassWrongInsights.css";

interface Props {
  classId: number;
  canCreateReviewSet: boolean;
  onCreatedSet?: (studySetId: number) => void;
}

export function ClassWrongInsights(props: Props) {
  const { token } = useAuth();
  const query = useQuery({
    queryKey: ["class-insights", props.classId],
    queryFn: () => classInsightsApi.mistakes(token, props.classId),
    enabled: !!token && props.classId > 0,
  });
  if (query.isError) return <p role="alert">Không tải được thống kê. <button onClick={() => void query.refetch()}>Thử lại</button></p>;
  if (!query.data) return <p role="status">Đang tải thống kê lỗi sai…</p>;
  return <MistakeList key={props.classId} {...props} data={query.data} token={token} />;
}

const tabs = ["Câu hỏi Quiz hay sai", "Từ vựng hay nhầm"];

function MistakeList({ classId, canCreateReviewSet, onCreatedSet, data, token }: Props & { data: Mistakes; token: string }) {
  const [tab, setTab] = useState(0);
  const [linked, setLinked] = useState(false);
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const rows = (tab === 0 ? data.hardQuestions : data.hardCards).map((item, i) => {
    const key = "questionKey" in item ? item.questionKey : String(item.flashcardId);
    return { item, key, checked: changes[key] ?? i < 10 };
  });
  const selected = rows.filter(row => row.checked);
  const quiz = tab === 0 && !linked;
  const create = useMutation({
    mutationFn: () => classInsightsApi.create(token, classId, {
      title: quiz ? "Ôn tập câu hỏi hay sai" : "Ôn tập từ vựng hay nhầm",
      mode: quiz ? "quiz" : "flashcard",
      flashcardIds: tab === 1 ? selected.map(row => Number(row.key)) : [],
      quizQuestionKeys: tab === 0 ? selected.map(row => row.key) : [],
    }),
    onSuccess: result => onCreatedSet?.(result.studySetId),
  });
  const hasLinks = selected.some(({ item }) => "linkedVocabTerms" in item && item.linkedVocabTerms.length > 0);
  return (
    <section className="wrong-insights" aria-label="Phân tích lỗi sai">
      <div className="wi-actions">
        {tabs.map((title, i) => <button key={title} aria-pressed={tab === i}
          onClick={() => setTab(i)}>{title}</button>)}
      </div>
      {!rows.length && <p>Chưa ghi nhận lỗi sai ở mục này.</p>}
      <ol>
        {rows.map(({ item, key, checked }) => (
          <li key={key}>
            {canCreateReviewSet && <input type="checkbox" checked={checked}
              aria-label={`Chọn ${"questionText" in item ? item.questionText : item.term}`}
              onChange={() => setChanges(prev => ({ ...prev, [key]: !checked }))} />}
            <div className="wi-detail">
              {"questionText" in item ? <>
                <small>{item.studySetTitle}</small>
                <strong>{item.questionText}</strong>
                {item.linkedVocabTerms.map(term => <span className="wi-chip" key={term}>{term}</span>)}
              </> : <><strong>{item.term}</strong>{item.definition}</>}
              <div className="wi-rate">
                <progress value={item.wrongRatePct} max={100} aria-label="Tỷ lệ sai" />
                {item.wrongRatePct}% sai ({item.wrongCount}/{item.totalAttempts})
              </div>
            </div>
          </li>
        ))}
      </ol>
      {canCreateReviewSet && rows.length > 0 && <div className="wi-actions">
        {tab === 0 && <label><input type="checkbox" checked={linked}
          onChange={() => setLinked(!linked)} /> Chỉ ôn từ vựng liên kết</label>}
        <button className="wi-create" disabled={!selected.length || create.isPending || (tab === 0 && linked && !hasLinks)}
          onClick={() => create.mutate()}>
          {create.isPending ? "Đang giao…" : "Tạo & giao bộ ôn lỗi sai cho lớp"}
        </button>
        {tab === 0 && linked && !hasLinks && <small>Các câu đã chọn chưa có từ vựng liên kết.</small>}
      </div>}
      {create.isError && <p role="alert">{create.error.message || "Không thể giao bộ ôn."}</p>}
      {create.data && <div className="wi-toast" role="status">
        Đã giao bộ ôn gồm {create.data.itemCount} mục. <a href={`/study-sets/${create.data.studySetId}`}>Mở bộ học</a>
        <button aria-label="Đóng thông báo" onClick={() => create.reset()}>×</button>
      </div>}
    </section>
  );
}
