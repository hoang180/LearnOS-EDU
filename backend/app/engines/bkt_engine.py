from dataclasses import dataclass
from typing import Tuple


@dataclass
class BKTParameters:
    """
    Tham số chuẩn của mô hình Bayesian Knowledge Tracing (Corbett & Anderson):
    - p_init: Xác suất nắm vững kiến thức ban đầu P(L_0)
    - p_transit: Xác suất học được kiến thức sau một cơ hội luyện tập P(T)
    - p_guess: Xác suất đoán mò đúng P(G) (mặc định 0.25 cho trắc nghiệm 4 lựa chọn)
    - p_slip: Xác suất bất cẩn làm sai dù đã nắm vững P(S) (thường dao động 0.05 - 0.15)
    """
    p_init: float = 0.10
    p_transit: float = 0.15
    p_guess: float = 0.25
    p_slip: float = 0.10


class BKTEngine:
    """
    Engine tính toán và cập nhật xác suất làm chủ khái niệm (Mastery) theo mô hình BKT.
    """

    @classmethod
    def get_adaptive_parameters(cls, difficulty: float = 0.5) -> BKTParameters:
        """
        Tính toán tham số BKT thích ứng động theo độ khó của câu hỏi (Adaptive Item Response BKT):
        - Câu càng khó (difficulty cao): P(Guess) giảm, P(Slip) tăng, P(Transit) tăng khi giải thành công.
        - Câu cơ bản (difficulty thấp): P(Guess) tiệm cận 0.25, P(Slip) thấp.
        """
        d = max(0.1, min(0.9, difficulty))
        p_guess = round(max(0.08, 0.25 * (1.2 - 0.6 * d)), 3)
        p_slip = round(min(0.18, max(0.05, 0.05 + 0.12 * d)), 3)
        p_transit = round(min(0.22, max(0.08, 0.10 + 0.10 * d)), 3)
        return BKTParameters(
            p_init=0.10,
            p_transit=p_transit,
            p_guess=p_guess,
            p_slip=p_slip
        )

    @classmethod
    def update_mastery(
        cls,
        prior_mastery: float,
        is_correct: bool,
        params: BKTParameters = BKTParameters(),
        difficulty: float = None
    ) -> Tuple[float, float]:
        """
        Thực hiện cập nhật xác suất Bayes khi có một quan sát (Evidence) Đúng hoặc Sai:
        
        Bước 1: Tính xác suất hậu nghiệm P(L_t | Obs)
        - Nếu Đúng (Y = 1):
            P(L_t | Y=1) = [L_{t-1} * (1 - S)] / [L_{t-1} * (1 - S) + (1 - L_{t-1}) * G]
        - Nếu Sai (Y = 0):
            P(L_t | Y=0) = [L_{t-1} * S] / [L_{t-1} * S + (1 - L_{t-1}) * (1 - G)]

        Bước 2: Kết hợp với xác suất tiến bộ kiến thức P(T)
            L_t = P(L_t | Obs) + (1 - P(L_t | Obs)) * P(T)

        Trả về: (new_mastery, delta_change)
        """
        if difficulty is not None and params == BKTParameters():
            params = cls.get_adaptive_parameters(difficulty)

        # Giới hạn prior để tránh chia cho 0
        l_prev = max(0.001, min(0.999, prior_mastery if prior_mastery > 0 else params.p_init))
        s = params.p_slip
        g = params.p_guess
        t = params.p_transit

        if is_correct:
            # Người học làm đúng
            numerator = l_prev * (1.0 - s)
            denominator = numerator + (1.0 - l_prev) * g
        else:
            # Người học làm sai
            numerator = l_prev * s
            denominator = numerator + (1.0 - l_prev) * (1.0 - g)

        p_learned_given_obs = numerator / max(1e-9, denominator)

        # Tính toán xác suất chuyển trạng thái (Learning transition)
        new_mastery = p_learned_given_obs + (1.0 - p_learned_given_obs) * t

        # Kẹp giá trị trong khoảng an toàn [0.01, 0.99]
        new_mastery = round(max(0.01, min(0.99, new_mastery)), 4)
        delta_change = round(new_mastery - prior_mastery, 4)

        return new_mastery, delta_change
