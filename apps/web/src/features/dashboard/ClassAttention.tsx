import React from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { SectionCard, EmptyState } from "../../components/dashboard";
import { useAuth } from "../auth/AuthContext";
import { classApi, classDashboardApi, walletApi } from "../../lib/api";
import { apiFetch } from "../../lib/api/client";

export function ClassAttention({
  teacher,
  onOpenClass,
  onOpenSet,
}: {
  teacher: boolean;
  onOpenClass: (id: number) => void;
  onOpenSet: (id: number) => void;
}) {
  const { token } = useAuth();
  const classes = useQuery({
    queryKey: ["dashboard-classes"],
    queryFn: () => classApi.list(token),
    enabled: !!token,
  });
  const rows = (classes.data ?? []).filter(
    (c) => !teacher || c.myRole === "owner" || c.myRole === "teacher",
  );
  const dashboards = useQueries({
    queries: rows.map((c) => ({
      queryKey: ["class-dashboard", c.id],
      queryFn: () => classDashboardApi.get(token, c.id),
      enabled: !!token,
      staleTime: 30_000,
    })),
  });
  const wallet = useQuery({
    queryKey: ["dashboard-wallet"],
    queryFn: () => walletApi.getBalance(token),
    enabled: !!token && !teacher,
  });
  const purchases = useQuery({
    queryKey: ["dashboard-purchases"],
    queryFn: () => apiFetch<{ items: Array<{ studySetId: number }> }>("/v1/entitlements", token),
    enabled: !!token && !teacher,
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard
        title={teacher ? "Hoạt động lớp & học sinh cần chú ý" : "Lớp của tôi & bài được giao"}
        description={teacher ? "Theo dõi mức độ hoạt động trong 7 ngày qua" : "Bài tập sắp đến hạn từ các lớp bạn tham gia"}
        className="rounded-[22px] p-5"
      >
        {classes.isError ? (
          <p className="text-sm text-[var(--rose)]" role="alert">
            Không tải được lớp{" "}
            <button type="button" className="ghost-button ml-2" onClick={() => void classes.refetch()}>
              Thử lại
            </button>
          </p>
        ) : classes.isLoading ? (
          <p className="text-sm text-[var(--muted-foreground)]">Đang tải lớp…</p>
        ) : !rows.length ? (
          <EmptyState title="Chưa có lớp nào" description="Tham gia lớp học bằng mã mời để nhận bài tập và tài liệu." />
        ) : (
          <ul className="space-y-3 list-none p-0 m-0">
            {rows.map((c, i) => {
              const q = dashboards[i];
              const data = q.data;
              const inactive = (data?.students ?? []).filter(
                (s) => !s.lastActivityAt || Date.now() - new Date(s.lastActivityAt).getTime() >= 7 * 86400000,
              );
              const assignments = (data?.assignedSets ?? []).filter(
                (s) => s.completionPct < 100 && (!s.dueAt || new Date(s.dueAt).getTime() >= Date.now()),
              );
              return (
                <li key={c.id} className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3.5">
                  <button
                    type="button"
                    className="text-left font-bold text-[var(--foreground)] hover:text-[var(--primary)]"
                    onClick={() => onOpenClass(c.id)}
                  >
                    {c.name}
                  </button>
                  {q.isError ? (
                    <p className="mt-1 text-xs text-[var(--rose)]" role="alert">
                      Không tải được tiến độ{" "}
                      <button type="button" className="underline" onClick={() => void q.refetch()}>
                        Thử lại
                      </button>
                    </p>
                  ) : q.isLoading ? (
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">Đang tải tiến độ…</p>
                  ) : teacher ? (
                    <>
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        {data?.activeMembers7d ?? 0} hoạt động trong 7 ngày · {inactive.length} học sinh chưa học trong 7 ngày
                      </p>
                      {(inactive.length > 0 || assignments.length > 0) && (
                        <ul className="mt-2 space-y-1 text-xs text-[var(--muted-foreground)]">
                          {inactive.slice(0, 6).map((s) => (
                            <li key={s.userId}>• {s.name || `Học sinh #${s.userId}`}</li>
                          ))}
                          {assignments
                            .filter((s) => s.dueAt && new Date(s.dueAt).getTime() - Date.now() < 3 * 86400000 && s.learners === 0)
                            .map((s) => (
                              <li key={s.studySetId}>
                                • Sắp hết hạn, chưa có lượt học: {s.title || `Học phần #${s.studySetId}`}
                              </li>
                            ))}
                        </ul>
                      )}
                    </>
                  ) : assignments.length === 0 ? (
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">Không có bài tập chưa hoàn thành.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5 list-none p-0">
                      {assignments.map((s) => (
                        <li key={s.studySetId} className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            className="font-semibold text-[var(--primary)] hover:underline text-left"
                            onClick={() => onOpenSet(s.studySetId)}
                          >
                            {s.title || `Học phần #${s.studySetId}`}
                          </button>
                          {s.dueAt && (
                            <span className="text-[var(--muted-foreground)]">
                              Hạn {new Date(s.dueAt).toLocaleDateString("vi-VN")}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {!teacher && (
        <SectionCard
          title="Ví & học phần đã mua"
          description="Số dư khả dụng và các bộ học liệu bạn đã mở khóa"
          className="rounded-[22px] p-5"
        >
          {wallet.isError ? (
            <p className="text-sm text-[var(--rose)]" role="alert">
              Không tải được ví{" "}
              <button type="button" className="ghost-button ml-2" onClick={() => void wallet.refetch()}>
                Thử lại
              </button>
            </p>
          ) : (
            <div className="mb-4 rounded-2xl bg-[#1f3863] p-4 text-white">
              <p className="text-xs font-semibold text-[#d5e4ff] m-0">Số dư khả dụng</p>
              <strong className="mt-1 block text-2xl font-extrabold tabular-nums">
                {wallet.isLoading ? "Đang tải…" : `${(wallet.data?.balance ?? 0).toLocaleString("vi-VN")} ₫`}
              </strong>
            </div>
          )}

          {purchases.isError ? (
            <p className="text-xs text-[var(--rose)]" role="alert">Không tải được học phần đã mua</p>
          ) : (purchases.data?.items?.length ?? 0) === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] m-0">Chưa có học phần trả phí nào được mở khóa.</p>
          ) : (
            <ul className="space-y-2 list-none p-0 m-0">
              {purchases.data?.items.map((s) => (
                <li key={s.studySetId}>
                  <button
                    type="button"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                    onClick={() => onOpenSet(s.studySetId)}
                  >
                    Học phần #{s.studySetId} →
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}
    </div>
  );
}
