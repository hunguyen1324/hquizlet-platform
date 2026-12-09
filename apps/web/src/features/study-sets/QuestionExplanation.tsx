import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { apiFetch, flashcardApi, folderApi, studySetApi } from "../../lib/api";
import type { Flashcard } from "../../types";
import "./QuestionExplanation.css";

type RelatedTab = "vocabulary" | "grammar";

const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();

async function getFolderSets(token: string, studySetId: number) {
  const first = await folderApi.listFolders(token, { per_page: 100 });
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) =>
    folderApi.listFolders(token, { per_page: 100, page: i + 2 })));
  const folders = await Promise.all([first, ...rest].flatMap(page => page.items)
    .map(folder => folderApi.getFolder(token, folder.id)));
  const sets = folders.filter(folder => folder.studySets.some(set => set.id === studySetId))
    .flatMap(folder => folder.studySets)
    .filter(set => set.contentType === "flashcard" || set.contentType === "grammar");
  return [...new Map(sets.map(set => [set.id, set])).values()];
}

async function getCards(token: string, setId: number) {
  const first = await flashcardApi.listPaged(token, setId, 1, 100);
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) =>
    flashcardApi.listPaged(token, setId, i + 2, 100)));
  return [first, ...rest].flatMap(page => page.items);
}

function VocabularyCard({ card, linked, disabled, onToggle }: { card: Flashcard; linked: boolean; disabled: boolean; onToggle: () => void }) {
  return <article className="question-reference-card">
    <strong>{card.term}</strong>
    <p>{card.definition}</p>
    {card.exampleSentence && <p>{card.exampleSentence}</p>}
    {card.hintExplanation && <p>{card.hintExplanation}</p>}
    {card.synonyms && <p>{card.synonyms}</p>}
    <button type="button" disabled={disabled} onClick={onToggle}>{linked ? "Hủy liên kết" : "+ Liên kết"}</button>
  </article>;
}

function RelatedContent({ studySetId, questionKey, tab, questionText, correctAnswer }: {
  studySetId: number;
  questionKey: string;
  tab: RelatedTab;
  questionText: string;
  correctAnswer?: string | null;
}) {
  const { token, user } = useAuth();
  const scope = user?.id;
  const path = `/v1/study-sets/${studySetId}/question-vocabulary`;
  const [activeSet, setActiveSet] = useState<number>();
  const [search, setSearch] = useState("");
  const links = useQuery({
    queryKey: ["question-reference-links", scope, studySetId, questionKey],
    queryFn: () => apiFetch<number[]>(path, token, {}, { question: questionKey }),
    enabled: !!token && tab === "vocabulary",
  });
  const linked = links.data ?? [];
  const updateLinks = useMutation({
    mutationFn: async ({ cardIds, remove }: { cardIds: number[]; remove: boolean }) => {
      for (let offset = 0; offset < cardIds.length; offset += 1000) {
        await apiFetch<void>(path, token, {
          method: "POST",
          body: JSON.stringify({ cardIds: cardIds.slice(offset, offset + 1000), remove }),
        }, { question: questionKey });
      }
    },
    onSettled: () => links.refetch(),
    onError: () => setNotice("Không thể cập nhật liên kết từ vựng."),
  });
  const [notice, setNotice] = useState("");
  const setsQuery = useQuery({
    queryKey: ["question-reference-sets", scope, studySetId],
    queryFn: () => getFolderSets(token, studySetId),
    staleTime: 60_000,
    enabled: !!token,
  });
  const sets = (setsQuery.data ?? []).filter(set => set.contentType === (tab === "grammar" ? "grammar" : "flashcard"));
  const vocabulary = useQuery({
    queryKey: ["question-reference-cards", scope, studySetId, sets.map(set => set.id)],
    queryFn: async () => (await Promise.all(sets.map(set => getCards(token, set.id)))).flat(),
    enabled: !!token && tab === "vocabulary" && sets.length > 0,
    staleTime: 60_000,
  });
  const grammar = useQuery({
    queryKey: ["question-reference-grammar", scope, activeSet],
    queryFn: () => studySetApi.get(token, activeSet!),
    enabled: !!token && tab === "grammar" && activeSet != null,
    staleTime: 60_000,
  });
  const cards = vocabulary.data ?? [];
  const query = normalize(search);
  const linkedCards = cards.filter(card => linked.includes(card.id));
  const matchingCards = cards.filter(card => card.studySetId === activeSet && !linked.includes(card.id) &&
    [card.term, card.definition, card.exampleSentence, card.hintExplanation, card.synonyms]
      .some(field => normalize(field ?? "").includes(query)));
  const points = (grammar.data?.grammarPoints ?? []).filter(point =>
    [point.title, point.meaning, point.usage].some(field => normalize(field ?? "").includes(query)));

  function analyzeVocabulary() {
    setNotice("");
    const sources = [questionText, correctAnswer ?? ""].map(value => normalize(value.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ")));
    const matches = cards.filter(card => {
      const term = normalize(card.term);
      if (!term || linked.includes(card.id)) return false;
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(term)) {
        return sources.some(source => source.includes(term));
      }
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const phrase = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
      return sources.some(source => phrase.test(source));
    });
    if (!matches.length) {
      setNotice("Không tìm thấy thẻ phù hợp để liên kết thêm.");
      return;
    }
    updateLinks.mutate({ cardIds: matches.map(card => card.id), remove: false });
  }

  if (!token) return <p>Đăng nhập để xem các bộ học liên quan.</p>;
  if (setsQuery.isPending) return <p role="status">Đang tải các bộ học…</p>;
  if (setsQuery.isError) return <p role="alert">Không thể tải các bộ học cùng thư mục.</p>;
  if (!sets.length) return <p>Chưa có bộ {tab === "grammar" ? "ngữ pháp" : "từ vựng"} trong cùng thư mục. <Link to="/folders">Quản lý thư mục</Link></p>;

  return <>
    {tab === "vocabulary" && <>
      <button type="button" onClick={analyzeVocabulary} disabled={!vocabulary.isSuccess || !links.isSuccess || updateLinks.isPending}>Tự động liên kết từ vựng</button>
      {links.isError && <p role="alert">Không thể tải các thẻ đã liên kết.</p>}
      {notice && <p role="status">{notice}</p>}
      {vocabulary.isPending && <p role="status">Đang tải từ vựng…</p>}
      {vocabulary.isError && <p role="alert">Không thể tải từ vựng.</p>}
      {linkedCards.length > 0 && <details open>
        <summary>Đã liên kết ({linkedCards.length})</summary>
        {linkedCards.map(card => <VocabularyCard key={card.id} card={card} linked disabled={updateLinks.isPending} onToggle={() => {
          setNotice("");
          updateLinks.mutate({ cardIds: [card.id], remove: true });
        }} />)}
      </details>}
    </>}
    <div className="question-reference-sets">
      {sets.map(set => <button key={set.id} type="button" aria-pressed={activeSet === set.id} onClick={() => {
        setActiveSet(activeSet === set.id ? undefined : set.id);
        setSearch("");
      }}>{set.title}</button>)}
    </div>
    {activeSet != null && <>
      <input type="search" aria-label={tab === "grammar" ? "Tìm ngữ pháp" : "Tìm từ vựng"}
        placeholder={tab === "grammar" ? "Tìm ngữ pháp…" : "Tìm từ vựng…"} value={search} onChange={event => setSearch(event.target.value)} />
      {tab === "vocabulary" && vocabulary.isSuccess && (matchingCards.length
        ? matchingCards.map(card => <VocabularyCard key={card.id} card={card} linked={false} disabled={!links.isSuccess || updateLinks.isPending} onToggle={() => {
          setNotice("");
          updateLinks.mutate({ cardIds: [card.id], remove: false });
        }} />)
        : <p>Không tìm thấy thẻ để liên kết.</p>)}
      {tab === "grammar" && <>
        {grammar.isPending && <p role="status">Đang tải ngữ pháp…</p>}
        {grammar.isError && <p role="alert">Không thể tải bộ ngữ pháp.</p>}
        {grammar.isSuccess && !points.length && <p>Không tìm thấy điểm ngữ pháp nào.</p>}
        {points.map((point, index) => <article className="question-reference-card" key={index}>
          <strong>{point.title}</strong>
          <p>{point.meaning}</p>
          {point.usage && <p>{point.usage}</p>}
          {point.examples?.slice(0, 2).map((example, i) => <div key={i}>
            <em>{example.sentence}</em>
            {example.reading && <p>{example.reading}</p>}
            {example.translation && <p>{example.translation}</p>}
          </div>)}
        </article>)}
      </>}
    </>}
  </>;
}

export function QuestionExplanation({ studySetId, questionKey, questionText, correctAnswer, children }: {
  studySetId?: number;
  questionKey: string;
  questionText: string;
  correctAnswer?: string | null;
  children: ReactNode;
}) {
  const [tab, setTab] = useState<"explanation" | RelatedTab>("explanation");
  if (studySetId == null) return <>{children}</>;
  return <div className="question-reference">
    <div className="question-reference-tabs" role="group" aria-label="Chi tiết câu hỏi">
      <button type="button" aria-pressed={tab === "explanation"} onClick={() => setTab("explanation")}>Giải thích</button>
      <button type="button" aria-pressed={tab === "vocabulary"} onClick={() => setTab("vocabulary")}>Từ vựng</button>
      <button type="button" aria-pressed={tab === "grammar"} onClick={() => setTab("grammar")}>Ngữ pháp</button>
    </div>
    {tab === "explanation" ? children : <div className="question-reference-body">
      <RelatedContent key={`${questionKey}:${tab}`} studySetId={studySetId} questionKey={questionKey} tab={tab}
        questionText={questionText} correctAnswer={correctAnswer} />
    </div>}
  </div>;
}
