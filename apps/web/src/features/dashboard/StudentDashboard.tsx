// StudentDashboard — Eduhive-inspired Bento Analytics Dashboard backed by real StudyStats
import React, { useMemo, useState } from "react";
import { EmptyState, formatDateTime, formatNumber } from "../../components/dashboard";
import type { ContinueItem, RecentSession, StudyStats } from "../../types";
import "./student-dashboard.css";

const MODE_LABELS: Record<string, string> = {
  flashcards: "Thẻ ghi nhớ",
  learn: "Học",
  test: "Kiểm tra",
  match: "Ghép thẻ",
};

const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function initialsOf(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "HQ";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** 28-dot activity matrix built directly from real StudyStats.series */
function ActivityDotMatrix({ series }: { series: StudyStats["series"] }) {
  const cells = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of series) map.set(p.date, (p.cards || 0) + (p.sessions || 0) * 3);

    const out: Array<{ key: string; level: number; label: string }> = [];
    const today = new Date();
    for (let i = 27; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const score = map.get(iso) ?? 0;
      const level = score <= 0 ? 0 : score < 8 ? 1 : score < 20 ? 2 : 3;
      out.push({ key: iso, level, label: `${iso}: ${score > 0 ? "Đã học" : "Chưa học"}` });
    }
    return out;
  }, [series]);

  return (
    <div className="sd-dot-matrix" aria-label="Biểu đồ chấm hoạt động 28 ngày gần nhất">
      {cells.map((c) => (
        <span
          key={c.key}
          title={c.label}
          className={`sd-dot-cell${c.level > 0 ? ` sd-dot-cell--l${c.level}` : ""}`}
        />
      ))}
    </div>
  );
}

/** Striped pill bar chart matching Eduhive's "Study Statistics" card */
function StripedStudyChart({
  series,
  mode,
}: {
  series: StudyStats["series"];
  mode: "weekday" | "recent";
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const bars = useMemo(() => {
    if (mode === "weekday") {
      const buckets = WEEKDAYS.map((label) => ({ label, cards: 0, sessions: 0 }));
      for (const p of series) {
        const dt = new Date(`${p.date}T00:00:00`);
        const day = Number.isNaN(dt.getTime()) ? 0 : dt.getDay();
        buckets[day].cards += p.cards;
        buckets[day].sessions += p.sessions;
      }
      return buckets;
    }
    const tail = series.slice(-7);
    if (tail.length === 0) {
      return WEEKDAYS.map((label) => ({ label, cards: 0, sessions: 0 }));
    }
    return tail.map((p) => {
      const parts = p.date.split("-");
      const label = parts.length === 3 ? `${parts[2]}/${parts[1]}` : p.date;
      return { label, cards: p.cards, sessions: p.sessions };
    });
  }, [series, mode]);

  const maxCards = Math.max(4, ...bars.map((b) => b.cards));
  const peakIdx = bars.reduce((best, b, i) => (b.cards > bars[best].cards ? i : best), 0);
  const activeBar = hoveredIdx !== null ? bars[hoveredIdx] : bars[peakIdx];

  const chartH = 180;
  const topPad = 24;
  const barAreaH = chartH - topPad - 28;
  const colW = 68;
  const svgW = bars.length * colW + 36;

  return (
    <div className="sd-bar-stage">
      {activeBar && activeBar.cards > 0 && (
        <div className="sd-bar-tooltip" aria-live="polite">
          <strong>{activeBar.label}</strong>
          <span>Thẻ đã học: {formatNumber(activeBar.cards)}</span>
          <span>Phiên học: {formatNumber(activeBar.sessions)}</span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${svgW} ${chartH}`}
        width="100%"
        height="196"
        role="img"
        aria-label="Biểu đồ cột thống kê số thẻ học theo ngày"
      >
        <defs>
          <pattern id="sd-stripe-coral" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
            <rect width="6" height="6" fill="#fff3ef" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#e06b47" strokeWidth="3" />
          </pattern>
          <pattern id="sd-stripe-amber" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
            <rect width="6" height="6" fill="#fffbeb" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#e9b949" strokeWidth="3" />
          </pattern>
        </defs>

        {/* Horizontal dashed grid lines + Y labels */}
        {[0, 0.33, 0.66, 1].map((ratio, idx) => {
          const y = topPad + barAreaH * (1 - ratio);
          const val = Math.round(maxCards * ratio);
          return (
            <g key={idx}>
              <line x1="30" x2={svgW - 8} y1={y} y2={y} stroke="var(--border)" strokeDasharray="3 4" />
              <text x="24" y={y + 4} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">
                {val}
              </text>
            </g>
          );
        })}

        {bars.map((b, i) => {
          const cx = 36 + i * colW + colW / 2;
          const bw = 24;
          const bx = cx - bw / 2;
          const pct = b.cards > 0 ? Math.max(0.12, b.cards / maxCards) : 0;
          const bh = Math.round(barAreaH * pct);
          const by = topPad + (barAreaH - bh);
          const isPeak = i === peakIdx && b.cards > 0;
          const isCoral = isPeak || i % 3 === 1;

          return (
            <g
              key={`${b.label}-${i}`}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Soft background goal pill track */}
              <rect
                x={bx}
                y={topPad}
                width={bw}
                height={barAreaH}
                rx={12}
                fill="var(--muted)"
                opacity="0.65"
              />
              {/* Striped active fill bar */}
              {bh > 0 && (
                <rect
                  x={bx}
                  y={by}
                  width={bw}
                  height={bh}
                  rx={12}
                  fill={isCoral ? "url(#sd-stripe-coral)" : "url(#sd-stripe-amber)"}
                  stroke={isCoral ? "#e06b47" : "#e9b949"}
                  strokeOpacity={hoveredIdx === i ? 0.9 : 0.35}
                  strokeWidth={1.2}
                />
              )}
              {/* Peak highlight dot like Eduhive Wed peak */}
              {isPeak && (
                <circle cx={cx} cy={Math.max(12, by - 7)} r="5" fill="#e06b47" stroke="#ffffff" strokeWidth="2" />
              )}
              {/* X-axis label */}
              <text
                x={cx}
                y={chartH - 6}
                textAnchor="middle"
                fontSize="11"
                fontWeight={hoveredIdx === i || isPeak ? "700" : "600"}
                fill={hoveredIdx === i || isPeak ? "var(--foreground)" : "var(--muted-foreground)"}
              >
                {b.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="sd-chart-legend">
        <span className="sd-legend-item">
          <span className="sd-legend-dot" style={{ background: "#e06b47" }} />
          Cao điểm
        </span>
        <span className="sd-legend-item">
          <span className="sd-legend-dot" style={{ background: "#e9b949" }} />
          Thẻ đã học
        </span>
        <span className="sd-legend-item">
          <span className="sd-legend-dot" style={{ background: "var(--muted)" }} />
          Mục tiêu
        </span>
      </div>
    </div>
  );
}

/** Concentric 3-ring radial tracker matching Eduhive's "Learn tracking" */
function ConcentricTrackRings({
  periodPct,
  weekPct,
  todayPct,
  days,
}: {
  periodPct: number;
  weekPct: number;
  todayPct: number;
  days: number;
}) {
  const rings = [
    { r: 58, pct: periodPct, color: "#e06b47" },
    { r: 44, pct: weekPct, color: "#f2b84b" },
    { r: 30, pct: todayPct, color: "#e84c7c" },
  ];
  const remaining = Math.max(0, 100 - periodPct);

  return (
    <div className="sd-rings-stage">
      <svg width="154" height="154" viewBox="0 0 154 154" role="img" aria-label={`Theo dõi mục tiêu ${periodPct}%`}>
        {rings.map((ring, idx) => {
          const c = 2 * Math.PI * ring.r;
          const dash = Math.max(c * 0.08, (c * Math.max(0, Math.min(100, ring.pct))) / 100);
          return (
            <g key={idx} transform="rotate(-90 77 77)">
              <circle cx="77" cy="77" r={ring.r} fill="none" stroke="var(--muted)" strokeWidth="8.5" />
              <circle
                cx="77"
                cy="77"
                r={ring.r}
                fill="none"
                stroke={ring.color}
                strokeWidth="8.5"
                strokeLinecap="round"
                strokeDasharray={`${dash} ${c}`}
              />
            </g>
          );
        })}
      </svg>

      <div className="sd-rings-float-badge">
        <strong>{remaining === 0 ? "100%" : `${remaining}%`}</strong>
        <span>{remaining === 0 ? "Đạt mục tiêu" : "Còn lại"}</span>
      </div>

      <div className="sd-rings-legend" style={{ width: "100%" }}>
        <span className="sd-legend-item">
          <span className="sd-legend-dot" style={{ background: "#e06b47" }} />
          {days} ngày
        </span>
        <span className="sd-legend-item">
          <span className="sd-legend-dot" style={{ background: "#f2b84b" }} />
          Tuần
        </span>
        <span className="sd-legend-item">
          <span className="sd-legend-dot" style={{ background: "#e84c7c" }} />
          Hôm nay
        </span>
      </div>
    </div>
  );
}

/** Segmented Semi-Circular Arc Gauge matching Eduhive's "Learning Progress · 74%" */
function SegmentedArcGauge({ pct }: { pct: number }) {
  const segments = 15;
  const filled = Math.round((clampPct(pct) / 100) * segments);
  const cx = 105;
  const cy = 102;
  const innerR = 62;
  const outerR = 86;

  return (
    <div className="sd-gauge-svg-wrap" aria-label={`Độ chính xác ${pct}%`}>
      <svg viewBox="0 0 210 118" width="210" height="118">
        {Array.from({ length: segments }, (_, i) => {
          const angleDeg = 180 - (i / (segments - 1)) * 180;
          const rad = (angleDeg * Math.PI) / 180;
          const x1 = cx + innerR * Math.cos(rad);
          const y1 = cy - innerR * Math.sin(rad);
          const x2 = cx + outerR * Math.cos(rad);
          const y2 = cy - outerR * Math.sin(rad);
          const isLit = i < filled;
          const color = !isLit ? "var(--muted)" : i < 5 ? "#f59e0b" : i < 10 ? "#f2b84b" : "#fde08d";
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={color}
              strokeWidth="10"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="sd-gauge-value">{clampPct(pct)}%</div>
    </div>
  );
}

export function StudentDashboard({
  stats,
  days,
  loading,
  error,
  onOpenSet,
  onNavigate,
  onRetry,
}: {
  stats?: StudyStats;
  days: number;
  loading: boolean;
  error?: string;
  onOpenSet: (id: number) => void;
  onNavigate: (view: string) => void;
  onRetry: () => void;
}) {
  const [chartMode, setChartMode] = useState<"weekday" | "recent">("weekday");
  const [listTab, setListTab] = useState<"continue" | "recent">("continue");

  if (error) {
    return (
      <div className="message message--error" role="alert">
        {error}{" "}
        <button type="button" className="ghost-button" onClick={onRetry}>
          Thử lại
        </button>
      </div>
    );
  }

  const series = stats?.series ?? [];
  const continueList: ContinueItem[] = stats?.continueLearning ?? [];
  const recentList: RecentSession[] = stats?.recentSessions ?? [];
  const featured = continueList[0];

  const streakDays = stats?.streakDays ?? 0;
  const accuracyPct = stats?.accuracyPct ?? 0;
  const cardsInRange = stats?.cardsInRange ?? 0;
  const correctInRange = stats?.correctInRange ?? 0;
  const sessionsInRange = stats?.sessionsInRange ?? 0;
  const dueCards = stats?.dueCards ?? 0;

  // Derive real period/week/today goal ratios
  const periodTarget = Math.max(10, days * 2);
  const periodPct = clampPct((cardsInRange / periodTarget) * 100);
  const last7Cards = series.slice(-7).reduce((s, p) => s + p.cards, 0);
  const weekPct = clampPct((last7Cards / 35) * 100);
  const todayPct = stats?.studiedToday ? 100 : 12;

  const featuredPct = featured
    ? clampPct(Math.min(100, featured.sessions * 15 + (featured.bestScore > 0 ? 20 : 0)))
    : 0;

  return (
    <div className="sd-bento">
      {/* ── CARD 1: Featured Continue Learning (top-left) ── */}
      <section className="sd-card sd-bento-continue" aria-label="Học phần đang học dở">
        {loading ? (
          <div className="space-y-3" aria-busy="true">
            <div className="sd-skel h-6 w-3/4" />
            <div className="sd-skel h-4 w-full" />
            <div className="sd-skel h-10 w-full rounded-full" />
          </div>
        ) : featured ? (
          <>
            <div>
              <h2 className="sd-featured-title">{featured.title || `Học phần #${featured.studySetId}`}</h2>
              <div className="sd-featured-meta">
                <span className="sd-meta-chip">
                  <span className="sd-meta-dot sd-meta-dot--coral" />
                  {featured.sessions} phiên
                </span>
                <span className="sd-meta-chip">
                  <span className="sd-meta-dot sd-meta-dot--amber" />
                  Điểm cao nhất: {featured.bestScore}
                </span>
                <span className="sd-meta-chip">
                  <span className="sd-meta-dot sd-meta-dot--blue" />
                  {MODE_LABELS[featured.lastMode] ?? featured.lastMode}
                </span>
              </div>
            </div>

            <div>
              <div className="sd-progress-row">
                <span>Tiến độ học phần</span>
                <strong>{featuredPct}%</strong>
              </div>
              <div className="sd-slim-track">
                <div className="sd-slim-fill" style={{ width: `${featuredPct}%` }} />
              </div>
            </div>

            <button
              type="button"
              className="sd-continue-pill-btn"
              onClick={() => onOpenSet(featured.studySetId)}
            >
              <span>Tiếp tục học</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="6 4 20 12 6 20 6 4" />
              </svg>
            </button>
          </>
        ) : (
          <>
            <div>
              <h2 className="sd-featured-title">Chưa có học phần đang học</h2>
              <p className="sd-gauge-sub" style={{ marginTop: 6 }}>
                Mở thư viện để bắt đầu phiên Flashcard hoặc luyện đề đầu tiên của bạn.
              </p>
            </div>
            <button type="button" className="sd-continue-pill-btn" onClick={() => onNavigate("dashboard")}>
              <span>Mở thư viện</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="6 4 20 12 6 20 6 4" />
              </svg>
            </button>
          </>
        )}
      </section>

      {/* ── CARD 2: Progress 3-Row Summary (like Eduhive "Progress") ── */}
      <section className="sd-card sd-bento-progress" aria-label="Tổng quan tiến độ">
        <div className="sd-card-head">
          <h2 className="sd-card-title">Tiến độ</h2>
          <span className="sd-pill-badge">{days} ngày</span>
        </div>

        {loading ? (
          <div className="space-y-3" aria-busy="true">
            <div className="sd-skel h-9 w-full" />
            <div className="sd-skel h-9 w-full" />
            <div className="sd-skel h-9 w-full" />
          </div>
        ) : (
          <div className="sd-metric-stack">
            <div className="sd-metric-item">
              <span className="sd-metric-ico sd-metric-ico--rose" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <rect x="5" y="4" width="14" height="16" rx="2" /><path d="M9 9h6M9 13h4" />
                </svg>
              </span>
              <div className="sd-metric-copy">
                <strong>{formatNumber(cardsInRange)} thẻ</strong>
                <span>Đã học trong kỳ</span>
              </div>
            </div>

            <div className="sd-metric-item">
              <span className="sd-metric-ico sd-metric-ico--amber" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </span>
              <div className="sd-metric-copy">
                <strong>{formatNumber(sessionsInRange)} phiên</strong>
                <span>Phiên học hoàn thành</span>
              </div>
            </div>

            <div className="sd-metric-item">
              <span className="sd-metric-ico sd-metric-ico--coral" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
                </svg>
              </span>
              <div className="sd-metric-copy">
                <strong>{formatNumber(dueCards)} thẻ</strong>
                <span>Cần ôn lại ngay</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ── CARD 3: Your Activity Streak + 28-Dot Matrix ── */}
      <section className="sd-card sd-bento-activity" aria-label="Chuỗi ngày học">
        <div>
          <div className="sd-card-head" style={{ marginBottom: 6 }}>
            <h2 className="sd-card-title">Chuỗi học</h2>
          </div>
          {loading ? (
            <div className="sd-skel h-9 w-24" />
          ) : (
            <>
              <div className="sd-streak-big">
                <strong>{streakDays} ngày</strong>
              </div>
              <p className="sd-streak-hint">
                {stats?.studiedToday ? "Hôm nay đã học 🎉" : "Hôm nay chưa học"}
              </p>
            </>
          )}
        </div>
        <ActivityDotMatrix series={series} />
      </section>

      {/* ── CARD 4: Right Tall Motivational CTA Card (spans 2 rows) ── */}
      <section className="sd-card sd-bento-hero" aria-label="Động lực học tập">
        <div>
          <h2 className="sd-hero-heading">Học thêm điều mới mỗi ngày</h2>
          <p className="sd-hero-desc">
            {dueCards > 0
              ? `Bạn đang có ${formatNumber(dueCards)} thẻ cần củng cố. Chỉ 5 phút ôn tập mỗi ngày giúp ghi nhớ bền vững.`
              : "Duy trì nhịp học đều đặn cùng Flashcard, Quiz thông minh và luyện đọc hằng ngày."}
          </p>
          <button
            type="button"
            className="sd-hero-dark-btn"
            onClick={() => onNavigate(dueCards > 0 ? "review" : "dashboard")}
          >
            <span>{dueCards > 0 ? "Ôn tập thông minh" : "Khám phá thư viện"}</span>
            <span aria-hidden="true">+</span>
          </button>
        </div>

        {/* Clean warm editorial study illustration (SVG, crisp at any DPI) */}
        <div className="sd-hero-art" aria-hidden="true">
          <svg viewBox="0 0 220 156" width="210" height="148">
            <circle cx="118" cy="96" r="56" fill="#ffebe4" />
            <circle cx="62" cy="48" r="14" fill="#fef3c7" />
            <circle cx="182" cy="44" r="10" fill="#e9eeff" />
            {/* Stacked flashcards */}
            <rect x="46" y="72" width="96" height="62" rx="14" fill="#ffffff" stroke="#dfe5f1" strokeWidth="2" transform="rotate(-7 94 103)" />
            <rect x="70" y="58" width="104" height="68" rx="15" fill="#ffffff" stroke="#3654de" strokeWidth="2" transform="rotate(5 122 92)" />
            <rect x="86" y="74" width="44" height="8" rx="4" fill="#e86948" transform="rotate(5 122 92)" />
            <rect x="86" y="90" width="70" height="7" rx="3.5" fill="#dfe5f1" transform="rotate(5 122 92)" />
            <rect x="86" y="103" width="52" height="7" rx="3.5" fill="#e9eeff" transform="rotate(5 122 92)" />
            {/* Floating trophy / check orb */}
            <circle cx="166" cy="54" r="20" fill="#e86948" />
            <path d="M158 54l5 5 11-11" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {/* Sparkle star */}
            <path d="M44 126l3-8 3 8 8 3-8 3-3 8-3-8-8-3z" fill="#f2b84b" />
          </svg>
        </div>
      </section>

      {/* ── CARD 5: Study Statistics Striped Bar Chart ── */}
      <section className="sd-card sd-bento-chart" aria-label="Thống kê học tập">
        <div className="sd-card-head">
          <h2 className="sd-card-title">Thống kê học tập</h2>
          <div className="sd-chart-toggle" role="group" aria-label="Chế độ xem biểu đồ">
            <button
              type="button"
              className={chartMode === "weekday" ? "is-active" : ""}
              onClick={() => setChartMode("weekday")}
            >
              Theo thứ
            </button>
            <button
              type="button"
              className={chartMode === "recent" ? "is-active" : ""}
              onClick={() => setChartMode("recent")}
            >
              7 ngày gần
            </button>
          </div>
        </div>
        <StripedStudyChart series={series} mode={chartMode} />
      </section>

      {/* ── CARD 6: Learn Tracking Concentric Rings ── */}
      <section className="sd-card sd-bento-rings" aria-label="Theo dõi mục tiêu học tập">
        <div className="sd-card-head" style={{ marginBottom: 4 }}>
          <h2 className="sd-card-title">Theo dõi mục tiêu</h2>
          <span className="sd-pill-badge">{periodPct}%</span>
        </div>
        <ConcentricTrackRings
          periodPct={periodPct}
          weekPct={weekPct}
          todayPct={todayPct}
          days={days}
        />
      </section>

      {/* ── CARD 7: Bottom-Left Learning Progress Semi-Circle Gauge ── */}
      <section className="sd-card sd-bento-gauge" aria-label="Độ chính xác">
        <div className="sd-gauge-copy">
          <h2 className="sd-card-title">Độ chính xác</h2>
          <span className="sd-delta-pill">
            ▲ {formatNumber(correctInRange)} / {formatNumber(cardsInRange)} thẻ đúng
          </span>
          <p className="sd-gauge-sub">
            Tỷ lệ trả lời đúng tổng hợp từ tất cả phiên học trong {days} ngày qua.
          </p>
        </div>
        <SegmentedArcGauge pct={accuracyPct} />
      </section>

      {/* ── CARD 8: Bottom-Right Active Sets & Recent Results List ── */}
      <section className="sd-card sd-bento-list" aria-label="Học phần đang học và kết quả gần đây">
        <div className="sd-card-head">
          <div className="sd-list-tabs" role="tablist" aria-label="Danh sách hoạt động">
            <button
              type="button"
              role="tab"
              aria-selected={listTab === "continue"}
              className={`sd-list-tab${listTab === "continue" ? " is-active" : ""}`}
              onClick={() => setListTab("continue")}
            >
              Tiếp tục học ({continueList.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={listTab === "recent"}
              className={`sd-list-tab${listTab === "recent" ? " is-active" : ""}`}
              onClick={() => setListTab("recent")}
            >
              Kết quả gần đây ({recentList.length})
            </button>
          </div>
          <button
            type="button"
            className="sd-pill-badge"
            style={{ cursor: "pointer" }}
            onClick={() => onNavigate(listTab === "continue" ? "dashboard" : "quiz-sessions")}
          >
            Xem tất cả
          </button>
        </div>

        {loading ? (
          <div className="space-y-2" aria-busy="true">
            <div className="sd-skel h-12 w-full" />
            <div className="sd-skel h-12 w-full" />
            <div className="sd-skel h-12 w-full" />
          </div>
        ) : listTab === "continue" ? (
          continueList.length === 0 ? (
            <EmptyState
              title="Chưa có học phần nào đang học"
              description="Mở thư viện và bắt đầu phiên học đầu tiên."
              action={{ label: "Mở thư viện", onClick: () => onNavigate("dashboard") }}
            />
          ) : (
            <div className="sd-rows">
              {continueList.slice(0, 5).map((row, i) => (
                <div key={row.studySetId} className="sd-row-item">
                  <span className={`sd-row-avatar sd-row-avatar--${i % 4}`} aria-hidden="true">
                    {initialsOf(row.title || `#${row.studySetId}`)}
                  </span>
                  <div className="sd-row-main">
                    <button
                      type="button"
                      className="sd-row-name"
                      onClick={() => onOpenSet(row.studySetId)}
                    >
                      {row.title || `Học phần #${row.studySetId}`}
                    </button>
                    <span className="sd-row-sub">
                      {MODE_LABELS[row.lastMode] ?? row.lastMode} · {row.sessions} phiên · {formatDateTime(row.lastPlayedAt)}
                    </span>
                  </div>
                  <span className="sd-row-score">Điểm: {row.bestScore}</span>
                  <button
                    type="button"
                    className="sd-row-btn"
                    onClick={() => onOpenSet(row.studySetId)}
                  >
                    Tiếp tục
                  </button>
                </div>
              ))}
            </div>
          )
        ) : recentList.length === 0 ? (
          <EmptyState title="Chưa có kết quả nào" description="Hoàn thành một phiên để xem kết quả tại đây." />
        ) : (
          <div className="sd-rows">
            {recentList.slice(0, 5).map((row, i) => {
              const isGood = row.total > 0 && row.score / row.total >= 0.8;
              return (
                <div key={`${row.studySetId}-${row.createdAt}`} className="sd-row-item">
                  <span className={`sd-row-avatar sd-row-avatar--${i % 4}`} aria-hidden="true">
                    {initialsOf(row.studySetTitle || `#${row.studySetId}`)}
                  </span>
                  <div className="sd-row-main">
                    <button
                      type="button"
                      className="sd-row-name"
                      onClick={() => onOpenSet(row.studySetId)}
                    >
                      {row.studySetTitle || `Học phần #${row.studySetId}`}
                    </button>
                    <span className="sd-row-sub">
                      {MODE_LABELS[row.mode] ?? row.mode} · {formatDateTime(row.createdAt)}
                    </span>
                  </div>
                  <span className={`sd-row-score${isGood ? " sd-row-score--good" : ""}`}>
                    {row.score}/{row.total}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
