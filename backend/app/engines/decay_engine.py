import math
from datetime import datetime, timezone
from typing import Optional, Tuple


class KnowledgeDecayEngine:
    """
    Engine mô hình hóa sự suy giảm trí nhớ theo thời gian (Ebbinghaus Forgetting Curve):
    - Tính toán độ lưu giữ kiến thức R(Δt).
    - Tính toán điểm làm chủ hiệu dụng Effective Mastery M_hat(t).
    - Cảnh báo trạng thái nguy cơ quên (DECAY_RISK).
    """

    DEFAULT_STABILITY_DAYS: float = 2.0  # Độ bền trí nhớ cơ sở (ngày)
    REPETITION_FACTOR: float = 0.5       # Hệ số tăng độ bền sau mỗi lần ôn tập
    DECAY_RISK_THRESHOLD: float = 0.70   # Ngưỡng lưu giữ < 70% thì kích hoạt cảnh báo decay

    @classmethod
    def calculate_effective_mastery(
        cls,
        last_mastery: float,
        last_studied_at: Optional[datetime],
        repetition_count: int = 0,
        current_time: Optional[datetime] = None
    ) -> Tuple[float, float, bool]:
        """
        Tính toán độ lưu giữ và điểm Mastery hiệu dụng tại thời điểm hiện tại:

        R(Δt) = exp( - Δt / [S_c * (1 + alpha * repetition_count)] )
        Effective Mastery = last_mastery * R(Δt)

        Trả về: (effective_mastery, retention_rate, is_at_decay_risk)
        """
        if last_mastery <= 0:
            return 0.0, 1.0, False

        if not last_studied_at:
            return last_mastery, 1.0, False

        now = current_time or datetime.now(timezone.utc)
        
        # Đảm bảo timezone-aware comparison
        if last_studied_at.tzinfo is None:
            last_studied_at = last_studied_at.replace(tzinfo=timezone.utc)

        delta_seconds = max(0.0, (now - last_studied_at).total_seconds())
        delta_days = delta_seconds / 86400.0

        # Độ bền trí nhớ tăng dần theo số lần lặp lại
        effective_stability = cls.DEFAULT_STABILITY_DAYS * (1.0 + cls.REPETITION_FACTOR * max(0, repetition_count))

        # Tỷ lệ lưu giữ R(Δt)
        retention_rate = math.exp(-delta_days / max(0.1, effective_stability))
        retention_rate = round(max(0.0, min(1.0, retention_rate)), 4)

        # Điểm làm chủ hiệu dụng
        effective_mastery = round(last_mastery * retention_rate, 4)

        # Cảnh báo rủi ro quên nếu độ lưu giữ tụt dưới ngưỡng và kiến thức đã từng học
        is_at_decay_risk = (retention_rate < cls.DECAY_RISK_THRESHOLD) and (last_mastery >= 0.3)

        return effective_mastery, retention_rate, is_at_decay_risk

    @classmethod
    def days_until_decay_risk(cls, repetition_count: int = 0) -> float:
        """
        Tính số ngày tính từ lần học cuối cùng cho đến khi khái niệm bị rơi vào vùng nguy cơ quên (R < 0.70).
        """
        effective_stability = cls.DEFAULT_STABILITY_DAYS * (1.0 + cls.REPETITION_FACTOR * max(0, repetition_count))
        # R = exp(-t / S) => t = -S * ln(R)
        days = -effective_stability * math.log(cls.DECAY_RISK_THRESHOLD)
        return round(days, 1)
