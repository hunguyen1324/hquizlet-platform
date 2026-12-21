import { apiFetch } from "./client";

interface Mistake {
  studySetId: number;
  wrongCount: number;
  totalAttempts: number;
  wrongRatePct: number;
}

export interface HardQuestion extends Mistake {
  studySetTitle: string;
  questionKey: string;
  questionText: string;
  linkedVocabTerms: string[];
}

export interface HardCard extends Mistake {
  flashcardId: number;
  term: string;
  definition: string;
}

export interface Mistakes {
  hardQuestions: HardQuestion[];
  hardCards: HardCard[];
}

interface ReviewSelection {
  title: string;
  mode: "flashcard" | "quiz";
  flashcardIds: number[];
  quizQuestionKeys: string[];
}

export const classInsightsApi = {
  mistakes: (token: string, classId: number) =>
    apiFetch<Mistakes>(`/v1/classes/${classId}/insights/mistakes`, token),
  create: (token: string, classId: number, selection: ReviewSelection) =>
    apiFetch<{ studySetId: number; title: string; itemCount: number }>(
      `/v1/classes/${classId}/insights/review-set`, token,
      { method: "POST", body: JSON.stringify(selection) },
    ),
};
