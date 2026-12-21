import type { DeliveryConfig } from "../../lib/api/classStudySetModes";
import "./StudySetMode.css";

const labels = { practice: "Luyện tập", exam: "Thi thật", live: "Live Game" };

export function StudySetModeBadge({ config }: { config: DeliveryConfig }) {
  const { deliveryMode, timeLimitMinutes, maxAttempts } = config;
  return (
    <span className={`set-mode-badge set-mode-${deliveryMode}`}>
      {labels[deliveryMode]}
      {timeLimitMinutes && ` · ${timeLimitMinutes}p`}
      {maxAttempts && ` · ${maxAttempts} lượt`}
    </span>
  );
}
