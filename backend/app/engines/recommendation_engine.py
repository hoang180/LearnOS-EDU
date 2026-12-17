from datetime import datetime, timezone
from typing import List, Dict, Any, Tuple, Optional
import networkx as nx

from app.engines.decay_engine import KnowledgeDecayEngine
from app.schemas.recommendation import RecommendationActionItem, TodayAutopilotPlanResponse


class NextActionRecommendationEngine:
    """
    Engine tối ưu hóa gợi ý hành động học tập tiếp theo (Next Learning Action):
    - Đa mục tiêu: Cân bằng giữa củng cố tiên quyết, ôn tập ngắt quãng (Decay), luyện tập vận dụng và mở rộng bài mới.
    - Tối ưu hóa quỹ thời gian rảnh (Knapsack / Budget allocation).
    - Tính tường minh (Explainable AI): Sinh lý giải toán học và sư phạm chi tiết "Why this action?".
    """

    # Trọng số của hàm tính điểm ưu tiên đa mục tiêu
    W_MASTERY_DEFICIT: float = 0.35
    W_PREREQUISITE_BOTTLENECK: float = 0.30
    W_DECAY_RISK: float = 0.25
    W_IMPORTANCE: float = 0.10

    @classmethod
    def generate_autopilot_plan(
        cls,
        course_id: str,
        course_title: str,
        user_id: str,
        concepts: List[Any],
        prerequisites: List[Any],
        learner_states: Dict[str, Any],
        recent_evidences: Dict[str, List[Any]],
        time_available_minutes: int = 60,
        current_time: Optional[datetime] = None
    ) -> TodayAutopilotPlanResponse:
        """
        Sinh ra phiên học hôm nay (Today's Autopilot Plan) tối ưu cho học viên.
        """
        now = current_time or datetime.now(timezone.utc)

        # 1. Xây dựng đồ thị NetworkX DiGraph để phân tích quan hệ
        G = nx.DiGraph()
        concept_dict = {c.id: c for c in concepts}
        for c in concepts:
            G.add_node(c.id, name=c.name, slug=c.slug, importance=c.importance_weight)

        for p in prerequisites:
            if p.prerequisite_id in concept_dict and p.target_id in concept_dict:
                G.add_edge(p.prerequisite_id, p.target_id)

        # 2. Đánh giá trạng thái từng Concept
        concept_metrics: Dict[str, Dict[str, Any]] = {}
        decay_risk_count = 0
        bottleneck_count = 0
        total_effective_mastery = 0.0

        for c in concepts:
            state = learner_states.get(c.id)
            raw_m = state.mastery_score if state else 0.0
            last_studied = state.last_studied_at if state else None
            if last_studied and last_studied.tzinfo is None:
                last_studied = last_studied.replace(tzinfo=timezone.utc)
            reps = state.repetition_count if state else 0

            eff_m, ret_rate, is_decay = KnowledgeDecayEngine.calculate_effective_mastery(
                last_mastery=raw_m,
                last_studied_at=last_studied,
                repetition_count=reps,
                current_time=now
            )

            if is_decay:
                decay_risk_count += 1
            total_effective_mastery += eff_m

            # Số lượng concept phụ thuộc (out-degree)
            dependents = list(G.successors(c.id)) if c.id in G else []
            # Số lượng concept tiên quyết (in-degree)
            prereqs = list(G.predecessors(c.id)) if c.id in G else []

            # Kiểm tra xem các tiên quyết của concept này đã đủ vững chưa
            prereq_gaps = []
            for p_id in prereqs:
                p_state = learner_states.get(p_id)
                p_eff_m, _, _ = KnowledgeDecayEngine.calculate_effective_mastery(
                    last_mastery=p_state.mastery_score if p_state else 0.0,
                    last_studied_at=p_state.last_studied_at if p_state else None,
                    repetition_count=p_state.repetition_count if p_state else 0,
                    current_time=now
                )
                if p_eff_m < 0.50:
                    prereq_gaps.append(concept_dict[p_id].name)

            if len(dependents) > 0 and eff_m < 0.50:
                bottleneck_count += 1

            # Số lần làm sai gần đây
            ev_list = recent_evidences.get(c.id, [])
            recent_wrong_count = sum(1 for e in ev_list if not e.is_correct)

            concept_metrics[c.id] = {
                "raw_mastery": raw_m,
                "effective_mastery": eff_m,
                "retention_rate": ret_rate,
                "is_decay_risk": is_decay,
                "dependents": dependents,
                "prereqs": prereqs,
                "prereq_gaps": prereq_gaps,
                "recent_wrong_count": recent_wrong_count,
                "days_idle": round((now - last_studied).total_seconds() / 86400.0, 1) if last_studied else None
            }

        avg_mastery = round(total_effective_mastery / max(1, len(concepts)), 2)

        # 3. Sinh các hành động ứng viên (Candidate Actions Generation)
        candidates: List[RecommendationActionItem] = []

        for c in concepts:
            m = concept_metrics[c.id]
            raw_m = m["raw_mastery"]
            eff_m = m["effective_mastery"]
            dependents = m["dependents"]
            prereq_gaps = m["prereq_gaps"]
            is_decay = m["is_decay_risk"]
            wrong_cnt = m["recent_wrong_count"]

            # TRƯỜNG HỢP 1: Ôn lại tiên quyết do hổng kiến thức nền tảng (REVIEW_PREREQUISITE)
            # Học viên chưa từng làm chủ khái niệm này (raw_m < 0.50) VÀ có các khái niệm sau phụ thuộc
            if raw_m < 0.50 and len(dependents) > 0:
                dependent_names = [concept_dict[d_id].name for d_id in dependents[:2]]
                priority = cls._calculate_score(
                    mastery_deficit=1.0 - eff_m,
                    bottleneck_impact=min(1.0, len(dependents) / 3.0),
                    decay_risk_score=1.0 - m["retention_rate"],
                    importance=c.importance_weight,
                    bonus_boost=0.35 + (0.1 * min(3, wrong_cnt))
                )
                candidates.append(RecommendationActionItem(
                    concept_id=c.id,
                    concept_name=c.name,
                    concept_slug=c.slug,
                    action_type="REVIEW_PREREQUISITE",
                    priority_score=priority,
                    estimated_duration_minutes=15,
                    why_explanation=(
                        f"Hệ thống đề xuất ưu tiên ôn lại '{c.name}' vì: Điểm làm chủ hiện tại là {eff_m:.2f} (dưới chuẩn), "
                        f"đang trực tiếp chặn tiến độ học tập của các bài học tiếp theo ({', '.join(dependent_names)}) "
                        f"và bạn đã có {wrong_cnt} lỗi sai gần đây."
                    ),
                    metrics_breakdown={
                        "effective_mastery": eff_m,
                        "blocked_dependents": len(dependents),
                        "recent_mistakes": wrong_cnt,
                        "bottleneck_criticality": "HIGH"
                    }
                ))

            # TRƯỜNG HỢP 2: Ôn tập ngắt quãng khẩn cấp do quên (DECAY_REFRESH)
            # Học viên đã từng nắm vững (raw_m >= 0.50) nhưng để quá lâu dẫn đến suy giảm độ lưu giữ trí nhớ
            if is_decay and raw_m >= 0.50:
                priority = cls._calculate_score(
                    mastery_deficit=1.0 - eff_m,
                    bottleneck_impact=0.2,
                    decay_risk_score=1.0 - m["retention_rate"],
                    importance=c.importance_weight,
                    bonus_boost=0.40  # Ưu tiên cao cho spaced repetition
                )
                candidates.append(RecommendationActionItem(
                    concept_id=c.id,
                    concept_name=c.name,
                    concept_slug=c.slug,
                    action_type="DECAY_REFRESH",
                    priority_score=priority,
                    estimated_duration_minutes=10,
                    why_explanation=(
                        f"Hệ thống đề xuất ôn tập củng cố '{c.name}' vì: Đã {m['days_idle']} ngày chưa ôn lại, "
                        f"độ lưu giữ trí nhớ đã giảm xuống {m['retention_rate']*100:.0f}%, "
                        f"có nguy cơ quên lãng theo quy luật quên lãng Ebbinghaus."
                    ),
                    metrics_breakdown={
                        "effective_mastery": eff_m,
                        "retention_rate": m["retention_rate"],
                        "days_idle": m["days_idle"],
                        "decay_status": "URGENT_REFRESH"
                    }
                ))

            # TRƯỜNG HỢP 3: Luyện tập bài tập vận dụng (PRACTICE_APPLICATION)
            # Khái niệm đang học (0.30 <= eff_m < 0.80) VÀ các tiên quyết đã thông suốt (không bị nghẽn)
            if 0.30 <= eff_m < 0.80 and len(prereq_gaps) == 0:
                priority = cls._calculate_score(
                    mastery_deficit=1.0 - eff_m,
                    bottleneck_impact=0.3,
                    decay_risk_score=0.1,
                    importance=c.importance_weight,
                    bonus_boost=0.15
                )
                candidates.append(RecommendationActionItem(
                    concept_id=c.id,
                    concept_name=c.name,
                    concept_slug=c.slug,
                    action_type="PRACTICE_APPLICATION",
                    priority_score=priority,
                    estimated_duration_minutes=20,
                    why_explanation=(
                        f"Hệ thống đề xuất làm bài tập vận dụng cho '{c.name}' vì: Năng lực hiện tại đạt {eff_m:.2f} (đang tiến bộ). "
                        f"Các kiến thức tiên quyết đã vững vàng, cần làm thêm câu hỏi thực chiến để đạt mức Thành thạo (Mastered)."
                    ),
                    metrics_breakdown={
                        "effective_mastery": eff_m,
                        "prerequisites_ready": True,
                        "target_mastery": 0.85
                    }
                ))

            # TRƯỜNG HỢP 4: Học khái niệm mới (LEARN_NEW_CONCEPT)
            # Khái niệm chưa học (eff_m < 0.30)
            # 4A: Khái niệm nền tảng gốc rễ (không cần tiên quyết nào: len(prereqs) == 0)
            # 4B: Khái niệm có tiên quyết và toàn bộ tiên quyết đã vững (len(prereq_gaps) == 0)
            if eff_m < 0.30 and len(prereq_gaps) == 0:
                is_root = len(m["prereqs"]) == 0
                all_prereqs_strong = is_root or all(
                    concept_metrics[p_id]["effective_mastery"] >= 0.50
                    for p_id in m["prereqs"]
                )
                if all_prereqs_strong:
                    priority = cls._calculate_score(
                        mastery_deficit=1.0,
                        bottleneck_impact=0.5 if is_root else 0.4,
                        decay_risk_score=0.0,
                        importance=c.importance_weight,
                        bonus_boost=0.25 if is_root else 0.20
                    )
                    candidates.append(RecommendationActionItem(
                        concept_id=c.id,
                        concept_name=c.name,
                        concept_slug=c.slug,
                        action_type="LEARN_NEW_CONCEPT",
                        priority_score=priority,
                        estimated_duration_minutes=25,
                        why_explanation=(
                            f"Hệ thống đề xuất bắt đầu học bài học nền tảng '{c.name}'." if is_root else
                            f"Hệ thống đề xuất mở rộng sang bài học mới '{c.name}' vì: "
                            f"Bạn đã hoàn thành xuất sắc toàn bộ kiến thức tiên quyết chuẩn bị cho bài này."
                        ),
                        metrics_breakdown={
                            "effective_mastery": eff_m,
                            "prerequisite_readiness": "100%",
                            "curriculum_step": "START_FOUNDATION" if is_root else "ADVANCE"
                        }
                    ))

        # 4. Xếp hạng hành động theo Priority Score giảm dần
        candidates.sort(key=lambda x: x.priority_score, reverse=True)

        # 5. Phân bổ ngân sách thời gian rảnh (Greedy Knapsack)
        allocated_minutes = 0
        final_actions: List[RecommendationActionItem] = []

        for item in candidates:
            # Tránh trùng lặp concept trong cùng một phiên học nếu đã có hành động cho concept đó
            if any(a.concept_id == item.concept_id for a in final_actions):
                continue

            if allocated_minutes + item.estimated_duration_minutes <= time_available_minutes:
                final_actions.append(item)
                allocated_minutes += item.estimated_duration_minutes

            if allocated_minutes >= time_available_minutes - 5:
                break

        # Nếu còn dư thời gian hoặc danh sách trống, bổ sung hành động đầu tiên
        if not final_actions and candidates:
            final_actions.append(candidates[0])
            allocated_minutes = candidates[0].estimated_duration_minutes

        return TodayAutopilotPlanResponse(
            course_id=course_id,
            course_title=course_title,
            user_id=user_id,
            time_available_minutes=time_available_minutes,
            total_allocated_minutes=allocated_minutes,
            concepts_at_decay_risk=decay_risk_count,
            prerequisite_bottlenecks_count=bottleneck_count,
            average_effective_mastery=avg_mastery,
            recommended_actions=final_actions
        )

    @classmethod
    def _calculate_score(
        cls,
        mastery_deficit: float,
        bottleneck_impact: float,
        decay_risk_score: float,
        importance: float,
        bonus_boost: float = 0.0
    ) -> float:
        """
        Hàm tính điểm ưu tiên đa mục tiêu:
        Score = w1*(1-M) + w2*Bottleneck + w3*Decay + w4*Importance + Bonus
        """
        score = (
            cls.W_MASTERY_DEFICIT * max(0.0, min(1.0, mastery_deficit)) +
            cls.W_PREREQUISITE_BOTTLENECK * max(0.0, min(1.0, bottleneck_impact)) +
            cls.W_DECAY_RISK * max(0.0, min(1.0, decay_risk_score)) +
            cls.W_IMPORTANCE * (importance / 2.0) +
            bonus_boost
        )
        return round(score, 4)
