import { apiFetch } from "./client";

export type DeliveryMode = "practice" | "exam" | "live";
export type DeliveryConfig = {
  deliveryMode: DeliveryMode;
  timeLimitMinutes?: number | null;
  maxAttempts?: number | null;
  shuffleQuestions?: boolean;
  showExplanation?: "instant" | "after_submit" | "never";
  dueAt?: string | null;
};

const modePath = (classId: number, studySetId: number) =>
  `/v1/classes/${classId}/study-sets/${studySetId}/mode`;

export const classStudySetModes = {
  list: (token: string, classId: number) =>
    apiFetch<Record<string, DeliveryConfig>>(`/v1/classes/${classId}/study-set-modes`, token),
  get: (token: string, classId: number, studySetId: number) =>
    apiFetch<DeliveryConfig>(modePath(classId, studySetId), token),
  update: (token: string, classId: number, studySetId: number, config: DeliveryConfig) =>
    apiFetch<DeliveryConfig>(modePath(classId, studySetId), token, {
      method: "PUT", body: JSON.stringify(config),
    }),
};
