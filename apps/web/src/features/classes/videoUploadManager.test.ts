import { afterEach, describe, expect, it, vi } from "vitest";
import { classVideoApi } from "../../lib/api";
import {
  dismissVideoUploadJob,
  resetVideoUploadStoreForTests,
  startClassVideoUpload,
} from "./videoUploadManager";

afterEach(() => {
  vi.restoreAllMocks();
  resetVideoUploadStoreForTests();
});

describe("background videoUploadManager", () => {
  it("tracks upload progress outside component lifecycle and completes with category", async () => {
    const uploadSpy = vi.spyOn(classVideoApi, "upload").mockImplementation(async (_t, _cid, _in, _f, onProgress) => {
      onProgress?.(50);
      onProgress?.(100);
      return {
        id: 42,
        category: "",
        title: "Bai 1",
        youtubeId: "",
        audience: "all",
        viewerIds: [],
        source: "sftp",
        processingState: "processing",
      };
    });
    const catSpy = vi.spyOn(classVideoApi, "setCategory").mockResolvedValue(undefined);

    const jobId = startClassVideoUpload({
      token: "tok",
      classId: 7,
      input: { title: "Bai 1", url: "", audience: "all", viewerIds: [] },
      category: "Chuong 1",
      canSetCategory: true,
      file: new File(["1234"], "lec.mp4", { type: "video/mp4" }),
    });

    await vi.waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
      expect(catSpy).toHaveBeenCalledWith("tok", 7, 42, "Chuong 1");
    });

    dismissVideoUploadJob(jobId);
  });
});
