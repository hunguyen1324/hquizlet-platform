import { useSyncExternalStore } from "react";
import { classVideoApi, type ClassVideo, type ClassVideoInput } from "../../lib/api";

export type VideoUploadJobStatus = "uploading" | "completing" | "done" | "error";

export interface VideoUploadJob {
  id: string;
  classId: number;
  title: string;
  fileName: string;
  progress: number;
  status: VideoUploadJobStatus;
  error?: string;
  video?: ClassVideo;
}

interface UploadStoreSnapshot {
  jobs: VideoUploadJob[];
  versions: Record<number, number>;
}

let snapshot: UploadStoreSnapshot = { jobs: [], versions: {} };
const listeners = new Set<() => void>();
let seq = 0;

function emit() {
  for (const listener of listeners) {
    listener();
  }
  syncBeforeUnload();
}

function setJobs(updater: (jobs: VideoUploadJob[]) => VideoUploadJob[], bumpClassId?: number) {
  const nextJobs = updater(snapshot.jobs);
  const nextVersions =
    bumpClassId !== undefined
      ? { ...snapshot.versions, [bumpClassId]: (snapshot.versions[bumpClassId] ?? 0) + 1 }
      : snapshot.versions;
  snapshot = { jobs: nextJobs, versions: nextVersions };
  emit();
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  const active = snapshot.jobs.some((j) => j.status === "uploading" || j.status === "completing");
  if (!active) return;
  event.preventDefault();
  event.returnValue = "";
}

let beforeUnloadAttached = false;
function syncBeforeUnload() {
  if (typeof window === "undefined") return;
  const active = snapshot.jobs.some((j) => j.status === "uploading" || j.status === "completing");
  if (active && !beforeUnloadAttached) {
    window.addEventListener("beforeunload", handleBeforeUnload);
    beforeUnloadAttached = true;
  } else if (!active && beforeUnloadAttached) {
    window.removeEventListener("beforeunload", handleBeforeUnload);
    beforeUnloadAttached = false;
  }
}

export function startClassVideoUpload(params: {
  token: string;
  classId: number;
  input: ClassVideoInput;
  category: string;
  canSetCategory: boolean;
  file: File;
}): string {
  const { token, classId, input, category, canSetCategory, file } = params;
  const id = `vid-up-${++seq}-${Date.now()}`;
  const job: VideoUploadJob = {
    id,
    classId,
    title: input.title.trim() || file.name,
    fileName: file.name,
    progress: 0,
    status: "uploading",
  };
  setJobs((prev) => [job, ...prev]);

  void (async () => {
    try {
      const saved = await classVideoApi.upload(token, classId, input, file, (percent) => {
        setJobs((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  progress: percent,
                  status: percent >= 100 ? "completing" : "uploading",
                }
              : item
          )
        );
      });
      if (canSetCategory && category.trim()) {
        try {
          await classVideoApi.setCategory(token, classId, saved.id, category);
        } catch {
          // Video is already uploaded & created; category can be edited later.
        }
      }
      setJobs(
        (prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, progress: 100, status: "done", video: saved }
              : item
          ),
        classId
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Không tải được video lên";
      setJobs((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, status: "error", error: message } : item
        )
      );
    }
  })();

  return id;
}

export function dismissVideoUploadJob(id: string) {
  setJobs((prev) => prev.filter((item) => item.id !== id));
}

export function resetVideoUploadStoreForTests() {
  snapshot = { jobs: [], versions: {} };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): UploadStoreSnapshot {
  return snapshot;
}

export function useVideoUploadJobs(): VideoUploadJob[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot).jobs;
}

export function useClassVideoUploadVersion(classId: number): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot).versions[classId] ?? 0;
}
