import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  FileCheck2,
  Flame,
  HelpCircle,
  Layers,
  ListChecks,
  Network,
  Search,
  X
} from 'lucide-react';

const activities = {
  REVIEW_PREREQUISITE: 'Ôn kiến thức nền',
  DECAY_REFRESH: 'Ôn để khỏi quên',
  PRACTICE_APPLICATION: 'Luyện tập vận dụng',
  LEARN_NEW_CONCEPT: 'Học khái niệm mới',
  TEACH_BACK: 'Giải thích lại (Feynman)'
};
const actionLabel = (action) => activities[action?.action_type] || 'Bài học gợi ý';
const percent = (value) => new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 0 }).format(value || 0);

function tiltLessonArtwork(event) {
  if (event.pointerType !== 'mouse') return;
  const card = event.currentTarget;
  const { left, top, width, height } = card.getBoundingClientRect();
  const x = (event.clientX - left) / width - 0.5;
  const y = (event.clientY - top) / height - 0.5;

  card.style.setProperty('--art-tilt-x', `${-y * 12}deg`);
  card.style.setProperty('--art-tilt-y', `${x * 16}deg`);
}

function resetLessonArtwork(event) {
  event.currentTarget.style.removeProperty('--art-tilt-x');
  event.currentTarget.style.removeProperty('--art-tilt-y');
}

function ReasonDialog({ action, close, start }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const m = action.metrics_breakdown || {};
  const metrics = [
    ['Mức nắm vững hiện tại', m.effective_mastery == null ? null : percent(m.effective_mastery)],
    ['Khái niệm phụ thuộc phía sau', m.blocked_dependents],
    ['Lỗi sai gần đây', m.recent_mistakes],
    ['Độ bền ghi nhớ', m.retention_rate == null ? null : percent(m.retention_rate)],
    ['Điểm ưu tiên hệ thống', action.priority_score?.toFixed(2)]
  ];
  return (
    <dialog
      ref={ref}
      className="plan-dialog"
      aria-labelledby="plan-reason-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <button className="shell-icon dialog-close" aria-label="Đóng" onClick={close}><X size={18} /></button>
        <p className="workspace-kicker">Căn cứ đề xuất bài học</p>
        <h2 id="plan-reason-title">{action.concept?.name}</h2>
        <p>{action.reason}</p>
        <dl>
          {metrics.filter(([, v]) => v != null).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <button className="plan-primary" onClick={start}>Bắt đầu học ngay <ArrowRight size={16} /></button>
      </section>
    </dialog>
  );
}

export default function AutopilotDashboard({
  recommendations = [],
  stats = {},
  selectedCourse,
  concepts = [],
  learnerStates = [],
  streakDays = 0,
  currentUser,
  onActionStart,
  onOpenConcept,
  onOpenPassport,
  onNavigateToTab
}) {
  const [detail, setDetail] = useState(null);
  const [topicFilter, setTopicFilter] = useState('ALL');
  const [topicQuery, setTopicQuery] = useState('');

  const [first, ...next] = recommendations;
  const firstName = currentUser?.full_name?.trim().split(/\s+/).at(-1) || 'bạn';
  const masteryPct = Math.round((stats.avgMastery || 0) * 100);

  const stateMap = useMemo(() => {
    const map = {};
    learnerStates.forEach((s) => {
      map[s.concept_id] = s;
    });
    return map;
  }, [learnerStates]);

  const syllabusItems = useMemo(() => {
    const q = topicQuery.trim().toLowerCase();
    return concepts
      .map((c, idx) => {
        const st = stateMap[c.id];
        const eff = st?.effective_mastery ?? 0;
        const decay = Boolean(st?.decay_risk_flag);
        let status = 'UNLEARNED';
        let statusLabel = 'Chưa học';
        if (decay) {
          status = 'DECAY';
          statusLabel = 'Cần ôn lại';
        } else if (eff >= 0.7) {
          status = 'MASTERED';
          statusLabel = 'Đã vững';
        } else if (eff > 0.2) {
          status = 'LEARNING';
          statusLabel = 'Đang học';
        }
        return {
          ...c,
          order: idx + 1,
          effectiveMastery: eff,
          masteryPercent: Math.round(eff * 100),
          status,
          statusLabel,
          decay
        };
      })
      .filter((item) => {
        if (topicFilter === 'NEED_REVIEW' && !item.decay && item.status !== 'UNLEARNED' && item.effectiveMastery >= 0.7) return false;
        if (topicFilter === 'DECAY' && !item.decay) return false;
        if (topicFilter === 'LEARNING' && item.status !== 'LEARNING') return false;
        if (topicFilter === 'MASTERED' && item.status !== 'MASTERED') return false;
        if (topicFilter === 'UNLEARNED' && item.status !== 'UNLEARNED') return false;
        if (q && !`${item.name} ${item.description || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [concepts, stateMap, topicFilter, topicQuery]);

  const counts = useMemo(() => {
    let mastered = 0;
    let decay = 0;
    let unlearned = 0;
    concepts.forEach((c) => {
      const st = stateMap[c.id];
      const eff = st?.effective_mastery ?? 0;
      if (st?.decay_risk_flag) decay += 1;
      else if (eff >= 0.7) mastered += 1;
      else if (eff <= 0.2) unlearned += 1;
    });
    return { all: concepts.length, mastered, decay, unlearned };
  }, [concepts, stateMap]);

  const jumpToConcept = (conceptId, tab) => {
    if (onOpenConcept) {
      onOpenConcept(conceptId, tab);
    } else if (onNavigateToTab) {
      onNavigateToTab(tab);
    }
  };

  return (
    <div className="study-home">
      {/* 1. Compact Header + Overall Progress Strip */}
      <header className="home-header">
        <div className="home-greeting">
          <div className="home-kicker">
            <CalendarDays size={13} />
            <span>{new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span>
            {selectedCourse?.code && <span className="course-code-chip font-mono">{selectedCourse.code}</span>}
          </div>
          <h1>Chào {firstName}, hôm nay học gì?</h1>
          <p className="home-sub">{selectedCourse?.title || 'Chọn môn học ở thanh trên để bắt đầu.'}</p>
        </div>

        <div className="home-header-actions">
          <button type="button" className="quiet-action" onClick={onOpenPassport}>
            <FileCheck2 size={16} />
            <span>Hồ sơ năng lực</span>
          </button>
        </div>
      </header>

      <section className="next-action-card" aria-labelledby="next-lesson-title"
        onPointerMove={tiltLessonArtwork} onPointerLeave={resetLessonArtwork}>
        <div className="next-card-content">
          <div className="next-card-top">
            <div className="next-badges">
              <span className="priority-badge">GỢI Ý TIẾP THEO</span>
              <span className="activity-pill">
                <Compass size={14} />
                <span>{first ? actionLabel(first) : 'Sẵn sàng học tập'}</span>
              </span>
            </div>
            {first && (
              <span className="duration-pill font-mono">
                <Clock size={13} />
                <span>~{first.estimated_minutes} phút</span>
              </span>
            )}
          </div>

          {first ? (
            <>
              <h2 id="next-lesson-title" className="next-title">{first.concept?.name}</h2>
              {first.reason && <p className="next-reason">{first.reason}</p>}
              <div className="next-actions-row">
                <button type="button" className="btn btn-primary" onClick={() => onActionStart(first)}>
                  <span>Vào học ngay</span>
                  <ArrowRight size={16} />
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => jumpToConcept(first.concept_id || first.concept?.id, 'tutor')}>
                  <BookOpen size={14} />
                  <span>Đọc bài giảng</span>
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => jumpToConcept(first.concept_id || first.concept?.id, 'flashcards')}>
                  <Layers size={14} />
                  <span>Ôn thẻ nhớ</span>
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setDetail(first)}>
                  <HelpCircle size={14} />
                  <span>Vì sao chọn mục này?</span>
                </button>
              </div>
            </>
          ) : (
            <div className="next-empty-row">
              <div>
                <h2 id="next-lesson-title" className="next-title">
                  {stats.totalConcepts ? 'Bạn đã hoàn tất các mục ưu tiên hôm nay' : 'Khóa học đang chờ tài liệu giáo trình'}
                </h2>
                <p className="next-reason">Bạn có thể chọn bất kỳ chủ đề nào trong danh sách bên dưới để tự ôn tập hoặc thi thử.</p>
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => onNavigateToTab('exam')}>
                <ClipboardCheck size={16} />
                <span>Thử làm đề kiểm tra</span>
              </button>
            </div>
          )}
        </div>
        <div className="next-card-landscape" aria-hidden="true">
          <div className="lesson-photo-stack">
            <div className="lesson-photo-frame" />
          </div>
        </div>
      </section>

      {/* Pragmatic 4-metric KPI strip */}
      <section className="home-kpi-strip" aria-label="Tóm tắt tiến độ học tập">
        <div className="kpi-pill-card kpi-progress">
          <div className="kpi-top-row">
            <span className="kpi-title">Tiến độ môn học</span>
            <strong className="kpi-value font-mono">{masteryPct}%</strong>
          </div>
          <div className="kpi-bar-track">
            <div className="kpi-bar-fill" style={{ width: `${Math.min(100, masteryPct)}%` }} />
          </div>
          <small className="kpi-foot">{stats.masteredCount || 0}/{stats.totalConcepts || 0} khái niệm đạt chuẩn</small>
        </div>

        <div className="kpi-pill-card">
          <span className="kpi-title">Cần ôn để khỏi quên</span>
          <strong className={`kpi-value font-mono ${(stats.decayCount || 0) > 0 ? 'text-decay' : ''}`}>
            {stats.decayCount || 0} <small>mục</small>
          </strong>
          <small className="kpi-foot">{(stats.decayCount || 0) > 0 ? 'Nên lướt lại thẻ ghi nhớ' : 'Đang ghi nhớ ổn định'}</small>
        </div>

        <div className="kpi-pill-card">
          <span className="kpi-title">Kiến thức nền cần củng cố</span>
          <strong className={`kpi-value font-mono ${(stats.gapCount || 0) > 0 ? 'text-gap' : ''}`}>
            {stats.gapCount || 0} <small>liên kết</small>
          </strong>
          
        </div>

        <div className="kpi-pill-card">
          <span className="kpi-title">Chuỗi học tập</span>
          <strong className="kpi-value font-mono text-accent" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Flame size={18} />
            <span>{streakDays} ngày</span>
          </strong>
          
        </div>
      </section>

      {/* 2. Main 2-Column Practical Workspace */}
      <div className="home-workspace-grid">
        {/* LEFT COLUMN: Next Action + Full Course Syllabus Table */}
        <div className="home-main-col">
          {/* Practical Course Syllabus Explorer */}
          <section className="syllabus-panel" aria-labelledby="syllabus-heading">
            <div className="syllabus-head">
              <div>
                <h2 id="syllabus-heading">Nội dung môn học ({concepts.length} chủ đề)</h2>
              </div>
              <div className="syllabus-search">
                <Search size={14} />
                <input
                  type="text"
                  value={topicQuery}
                  onChange={(e) => setTopicQuery(e.target.value)}
                  placeholder="Lọc chủ đề..."
                  aria-label="Lọc nhanh chủ đề"
                />
              </div>
            </div>

            <div className="syllabus-filter-tabs">
              {[
                ['ALL', `Tất cả (${counts.all})`],
                ['DECAY', `Cần ôn (${counts.decay})`],
                ['UNLEARNED', `Chưa học (${counts.unlearned})`],
                ['MASTERED', `Đã vững (${counts.mastered})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={topicFilter === id}
                  className={`syllabus-tab ${topicFilter === id ? 'active' : ''}`}
                  onClick={() => setTopicFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {syllabusItems.length === 0 ? (
              <div className="syllabus-empty">
                Không có chủ đề nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="syllabus-list">
                {syllabusItems.map((item) => (
                  <div key={item.id} className="syllabus-row">
                    <div className="syllabus-row-info">
                      <div className="syllabus-row-top">
                        <span className="syllabus-idx font-mono">{String(item.order).padStart(2, '0')}</span>
                        <strong className="syllabus-name">{item.name}</strong>
                        <span className={`syllabus-status st-${item.status.toLowerCase()}`}>{item.statusLabel}</span>
                      </div>
                      {item.description && <p className="syllabus-desc">{item.description}</p>}
                    </div>

                    <div className="syllabus-row-right">
                      <div className="syllabus-mastery-box" title={`Mức nắm vững: ${item.masteryPercent}%`}>
                        <span className="font-mono">{item.masteryPercent}%</span>
                        <div className="mini-bar"><i style={{ width: `${item.masteryPercent}%` }} className={`st-${item.status.toLowerCase()}`} /></div>
                      </div>

                      <div className="syllabus-actions">
                        <button type="button" className="row-tool-btn" onClick={() => jumpToConcept(item.id, 'tutor')} title="Xem tóm tắt bài giảng và hỏi AI">
                          <BookOpen size={13} />
                          <span>Bài giảng</span>
                        </button>
                        <button type="button" className="row-tool-btn" onClick={() => jumpToConcept(item.id, 'flashcards')} title="Ôn thẻ ghi nhớ">
                          <Layers size={13} />
                          <span>Thẻ nhớ</span>
                        </button>
                        <button type="button" className="row-tool-btn" onClick={() => jumpToConcept(item.id, 'quiz')} title="Làm trắc nghiệm">
                          <ListChecks size={13} />
                          <span>Quiz</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Recommended Queue & Quick Study Tools */}
        <aside className="home-side-col">
          <section className="side-card">
            <div className="side-card-head">
              <h3>Lộ trình gợi ý tiếp theo</h3>
              {next.length > 0 && (
                <span className="font-mono">{next.reduce((sum, a) => sum + a.estimated_minutes, 0)} phút</span>
              )}
            </div>

            {next.length > 0 ? (
              <div className="compact-queue">
                {next.map((a) => (
                  <div key={a.id} className="compact-queue-row">
                    <div className="cq-icon">
                      {a.is_completed ? <Check size={15} /> : <BookOpen size={15} />}
                    </div>
                    <div className="cq-body">
                      <small>{actionLabel(a)} · {a.estimated_minutes} phút</small>
                      <strong>{a.concept?.name}</strong>
                    </div>
                    <div className="cq-actions">
                      <button type="button" className="cq-why" onClick={() => setDetail(a)} title="Xem lý do gợi ý">?</button>
                      <button type="button" className="cq-go" onClick={() => onActionStart(a)} aria-label={`Học ${a.concept?.name}`}>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="side-empty-note">Chưa có bài gợi ý tiếp theo.</p>
            )}
          </section>

          <section className="side-card">
            <div className="side-card-head">
              <h3>Công cụ học nhanh</h3>
            </div>
            <div className="quick-tools-stack">
              <button type="button" className="quick-tool-tile" onClick={() => onNavigateToTab('graph')}>
                <span className="qt-icon"><Network size={16} /></span>
                <div className="qt-text">
                  <strong>Bản đồ tri thức môn học</strong>
                  <small>Xem thứ tự kiến thức tiên quyết và dự báo quên</small>
                </div>
                <ArrowRight size={14} />
              </button>

              <button type="button" className="quick-tool-tile" onClick={() => onNavigateToTab('exam')}>
                <span className="qt-icon"><ClipboardCheck size={16} /></span>
                <div className="qt-text">
                  <strong>Thi thử tổng hợp</strong>
                  <small>Kiểm tra bấm giờ và xem biểu đồ năng lực theo chủ đề</small>
                </div>
                <ArrowRight size={14} />
              </button>

              <button type="button" className="quick-tool-tile" onClick={() => onNavigateToTab('timeline')}>
                <span className="qt-icon"><CheckCircle2 size={16} /></span>
                <div className="qt-text">
                  <strong>Lịch sử và Tiến độ</strong>
                  <small>Theo dõi từng lần làm bài và điểm cải thiện</small>
                </div>
                <ArrowRight size={14} />
              </button>
            </div>
          </section>
        </aside>
      </div>

      {detail && (
        <ReasonDialog
          action={detail}
          close={() => setDetail(null)}
          start={() => {
            setDetail(null);
            onActionStart(detail);
          }}
        />
      )}
    </div>
  );
}
