import React, { lazy, Suspense, useState, useEffect, useRef } from 'react';
import {
  BookOpen,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  FileText,
  Award,
  Layers,
  ChevronRight,
  Clock,
  BrainCircuit,
  ListChecks,
  ExternalLink
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { apiClient } from '../../api/client';

const TutorAnswer = lazy(() => import('./TutorAnswer'));

function LectureMarkdown({ children, className }) {
  return (
    <div className={className}>
      <Suspense fallback={<span>{children}</span>}>
        <TutorAnswer content={children || ''} />
      </Suspense>
    </div>
  );
}

export default function LectureStudio({
  conceptId,
  conceptName,
  onStateUpdated,
  currentUser,
  onNavigateToTab,
  onOpenChat
}) {
  const [lecture, setLecture] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pdfUrl, setPdfUrl] = useState('');
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [actionError, setActionError] = useState('');
  const requestId = useRef(0);

  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);

  const openSource = async () => {
    if (!lecture?.source?.document_id) return;
    const current = requestId.current;
    setLoadingPdf(true);
    setActionError('');
    try {
      const blob = await apiClient.documentPdf(lecture.course_id, lecture.source.document_id);
      if (requestId.current === current) setPdfUrl(URL.createObjectURL(blob));
    } catch (err) {
      if (requestId.current === current) setActionError(err.message);
    } finally {
      if (requestId.current === current) setLoadingPdf(false);
    }
  };

  // Checkpoint Quiz state
  const [selectedOption, setSelectedOption] = useState(null);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [checkpointResult, setCheckpointResult] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchLecture = async () => {
    if (!conceptId) return;
    setLoading(true);
    setError(null);
    setSelectedOption(null);
    setIsSubmitted(false);
    setIsSubmitting(false);
    setCheckpointResult(null);

    const current = ++requestId.current;
    setLecture(null);
    setPdfUrl('');
    setActionError('');

    try {
      const data = await apiClient.getConceptLecture(conceptId);
      if (current === requestId.current) setLecture(data);
    } catch (err) {
      console.error('Lỗi tải bài giảng:', err);
      if (current === requestId.current) setError('Chưa thể tải bài giảng cho khái niệm này. Vui lòng thử lại.');
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchLecture();
    return () => { requestId.current++; };
  }, [conceptId]);

  const handleCheckpointSubmit = async () => {
    if (selectedOption === null || isSubmitting || !lecture?.quick_checkpoint) return;
    setIsSubmitting(true);
    const current = requestId.current;

    try {
      const res = await apiClient.submitLectureCheckpoint({
        user_id: currentUser?.id,
        concept_id: conceptId,
        selected_option_index: selectedOption,
        attempt_id: lecture.quick_checkpoint.attempt_id
      });

      if (current !== requestId.current) return;
      setCheckpointResult(res);
      setIsSubmitted(true);

      if (res.is_correct) {
        try {
          confetti({ particleCount: 70, spread: 60, origin: { y: 0.7 } });
        } catch (e) {}
      }

      if (onStateUpdated) onStateUpdated();
    } catch (err) {
      if (current === requestId.current) setActionError(err.message);
    } finally {
      if (current === requestId.current) setIsSubmitting(false);
    }
  };

  const getVisualBadge = (type) => {
    switch (type) {
      case 'analogy':
        return { label: 'Bản chất và Trực giác', class: 'badge-analogy', icon: Sparkles };
      case 'formula':
        return { label: 'Cơ chế và Nguyên lý', class: 'badge-formula', icon: Layers };
      case 'example':
        return { label: 'Ví dụ và Quy trình', class: 'badge-example', icon: ArrowRight };
      case 'misconception':
        return { label: 'Lưu ý tránh nhầm', class: 'badge-misconception', icon: AlertTriangle };
      default:
        return { label: 'Trọng tâm', class: 'badge-default', icon: BookOpen };
    }
  };

  if (loading) {
    return (
      <div className="lecture-loading-box glass-panel">
        <div className="loading-spinner" />
        <h4>Đang tổng hợp bài giảng từ giáo trình môn học...</h4>
        <p>Đọc các trang tài liệu liên quan cho “{conceptName}”</p>
      </div>
    );
  }

  if (error || !lecture) {
    return (
      <div className="lecture-error-box glass-panel">
        <AlertTriangle size={32} className="text-decay" />
        <p>{error || 'Không tìm thấy bài giảng cho khái niệm này.'}</p>
        <button className="btn btn-secondary btn-sm" onClick={fetchLecture}>
          <RefreshCw size={14} />
          <span>Thử lại</span>
        </button>
      </div>
    );
  }

  return (
    <div className="lecture-studio-container">
      {actionError && <p className="lecture-alert" role="alert">{actionError}</p>}

      {/* Lecture Header + Cross-tool Shortcuts */}
      <div className="lecture-overview-card">
        <div className="lecture-title-row">
          <div>
            <span className="lecture-kicker">Tài liệu ôn tập tổng hợp</span>
            <h3 className="lecture-main-title">{lecture.title || `Tổng quan: ${conceptName}`}</h3>
          </div>
          <span className="read-time-pill font-mono">
            <Clock size={13} />
            <span>~{lecture.estimated_read_minutes || 3} phút đọc</span>
          </span>
        </div>

        <div className="lecture-quick-actions">
          {onOpenChat && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenChat}>
              <BrainCircuit size={14} />
              <span>Hỏi thêm Gia sư</span>
            </button>
          )}
          {onNavigateToTab && (
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigateToTab('flashcards')}>
                <Layers size={14} />
                <span>Ôn Flashcards</span>
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigateToTab('quiz')}>
                <ListChecks size={14} />
                <span>Làm Quiz luyện tập</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Source Grounding & Verbatim Excerpt Card */}
      {(lecture.citation || lecture.source) && (
        <div className="lecture-source-card">
          <div className="source-card-head">
            <div className="source-head-meta">
              <FileText size={16} className="citation-icon" />
              <div>
                <strong>Nguồn trích từ giáo trình</strong>
                <span>{lecture.citation || `${lecture.source?.filename}${lecture.source?.page ? ` · Trang ${lecture.source.page}` : ''}`}</span>
              </div>
            </div>
            {lecture.source?.document_id && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={pdfUrl ? () => setPdfUrl('') : openSource}
                disabled={loadingPdf}
              >
                <ExternalLink size={13} />
                <span>{pdfUrl ? 'Thu gọn PDF' : loadingPdf ? 'Đang mở...' : 'Xem trang PDF gốc'}</span>
              </button>
            )}
          </div>

          {lecture.source?.excerpt && (
            <blockquote className="source-excerpt-quote">
              “{lecture.source.excerpt}”
            </blockquote>
          )}

          {pdfUrl && lecture.source && (
            <div className="source-pdf-frame">
              <iframe
                title={lecture.citation || 'Giáo trình gốc'}
                src={`${pdfUrl}${lecture.source.page ? `#page=${lecture.source.page}` : ''}`}
                width="100%"
                height="460"
              />
            </div>
          )}
        </div>
      )}

      {/* Structured Lecture Cards Grid */}
      <div className="lecture-slides-grid">
        {(lecture.slides || []).map((slide, idx) => {
          const badge = getVisualBadge(slide.visual_type);
          const BadgeIcon = badge.icon;

          return (
            <article key={idx} className="lecture-slide-card">
              <div className="slide-card-header">
                <span className={`slide-badge ${badge.class}`}>
                  <BadgeIcon size={12} />
                  <span>{badge.label}</span>
                </span>
                <span className="slide-number font-mono">0{idx + 1}</span>
              </div>

              <h4 className="slide-title">{slide.title}</h4>
              <LectureMarkdown className="slide-main-content">{slide.content}</LectureMarkdown>

              {slide.bullet_points && slide.bullet_points.length > 0 && (
                <ul className="slide-bullets-list">
                  {slide.bullet_points.map((pt, pIdx) => (
                    <li key={pIdx}>
                      <ChevronRight size={13} className="bullet-chevron" />
                      <LectureMarkdown className="bullet-md">{pt}</LectureMarkdown>
                    </li>
                  ))}
                </ul>
              )}

              {slide.highlight && (
                <div className="slide-highlight-box">
                  <Sparkles size={14} className="highlight-star" />
                  <LectureMarkdown className="highlight-md">{slide.highlight}</LectureMarkdown>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Interactive Checkpoint Section */}
      {lecture.quick_checkpoint && (
        <div className="checkpoint-card">
          <div className="checkpoint-header">
            <div className="cp-badge-group">
              <span className="badge badge-learning">
                <Award size={13} />
                <span>Kiểm tra nhanh ngay sau bài giảng</span>
              </span>
              <span className="cp-bonus-pill font-mono">Cập nhật mức nắm vững</span>
            </div>
            <p className="cp-question">{lecture.quick_checkpoint.question}</p>
          </div>

          <div className="checkpoint-options-list">
            {lecture.quick_checkpoint.options.map((opt, oIdx) => {
              const isSelected = selectedOption === oIdx;
              const isCorrectOpt = oIdx === checkpointResult?.correct_index;
              let optClass = '';

              if (isSubmitted) {
                if (isCorrectOpt) optClass = 'opt-correct';
                else if (isSelected) optClass = 'opt-wrong';
              } else if (isSelected) {
                optClass = 'opt-selected';
              }

              return (
                <button
                  key={oIdx}
                  type="button"
                  disabled={isSubmitted}
                  onClick={() => setSelectedOption(oIdx)}
                  className={`checkpoint-opt-btn ${optClass}`}
                >
                  <span className="opt-marker font-mono">{String.fromCharCode(65 + oIdx)}</span>
                  <span className="opt-text">{opt}</span>
                  {isSubmitted && isCorrectOpt && (
                    <CheckCircle2 size={16} className="text-mastered ml-auto" />
                  )}
                </button>
              );
            })}
          </div>

          {!isSubmitted ? (
            <div className="checkpoint-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={selectedOption === null || isSubmitting}
                onClick={handleCheckpointSubmit}
              >
                {isSubmitting ? (
                  <span>Đang ghi nhận...</span>
                ) : (
                  <>
                    <span>Kiểm tra đáp án</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className={`checkpoint-feedback-box ${checkpointResult?.is_correct ? 'fb-correct' : 'fb-wrong'}`}>
              <div className="fb-head">
                {checkpointResult?.is_correct ? (
                  <>
                    <CheckCircle2 size={18} className="text-mastered" />
                    <strong>Chính xác! Đã cộng thêm +{Math.round((checkpointResult.delta_boost ?? 0) * 100)}% mức nắm vững.</strong>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={18} className="text-decay" />
                    <strong>Chưa chính xác. Xem giải thích chi tiết bên dưới để nhớ kỹ hơn:</strong>
                  </>
                )}
              </div>
              <p className="fb-explanation">{checkpointResult?.explanation}</p>
            </div>
          )}
        </div>
      )}

      <style>{`
        .lecture-studio-container {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .lecture-alert {
          padding: 10px 14px;
          border-radius: 10px;
          background: var(--gap-bg);
          border: 1px solid var(--gap-border);
          color: var(--gap);
          font-size: 0.84rem;
        }

        .lecture-overview-card {
          background: var(--paper);
          border: 1px solid var(--line);
          border-radius: var(--radius-lg);
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .lecture-title-row {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        .lecture-kicker {
          display: block;
          font-size: 0.7rem;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: var(--accent);
          margin-bottom: 4px;
        }
        .lecture-main-title {
          font-size: 1.22rem;
          font-weight: 750;
          color: var(--ink);
          margin: 0;
        }
        .read-time-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 0.74rem;
          color: var(--muted);
          background: var(--navy);
          border: 1px solid var(--line);
          padding: 4px 11px;
          border-radius: var(--radius-full);
          font-weight: 600;
          white-space: nowrap;
        }
        .lecture-quick-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          padding-top: 4px;
        }

        /* Source Excerpt Card */
        .lecture-source-card {
          background: var(--navy);
          border: 1px solid var(--line);
          border-left: 3px solid var(--accent);
          border-radius: var(--radius-lg);
          padding: 14px 18px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .source-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        .source-head-meta {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .source-head-meta > div {
          display: flex;
          flex-direction: column;
          gap: 1px;
        }
        .source-head-meta strong {
          font-size: 0.76rem;
          color: var(--accent-light);
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .source-head-meta span {
          font-size: 0.84rem;
          color: var(--ink);
          font-weight: 600;
        }
        .citation-icon {
          color: var(--accent);
          flex-shrink: 0;
        }
        .source-excerpt-quote {
          margin: 0;
          padding: 10px 14px;
          border-radius: 8px;
          background: var(--navy);
          border: 1px solid var(--line);
          color: var(--muted);
          font-size: 0.85rem;
          line-height: 1.6;
        }
        .source-pdf-frame {
          border-radius: 10px;
          overflow: hidden;
          border: 1px solid var(--line-light);
          background: var(--navy);
        }
        .source-pdf-frame iframe {
          display: block;
          border: 0;
        }

        /* Slides Grid */
        .lecture-slides-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 14px;
        }
        @media (max-width: 900px) {
          .lecture-slides-grid {
            grid-template-columns: 1fr;
          }
        }

        .lecture-slide-card {
          padding: 20px;
          border-radius: var(--radius-lg);
          display: flex;
          flex-direction: column;
          gap: 11px;
          background: var(--paper);
          border: 1px solid var(--line);
          transition: border-color 0.16s ease;
        }
        .lecture-slide-card:hover {
          border-color: var(--line-focus);
        }
        .slide-card-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .slide-number {
          font-size: 0.78rem;
          color: var(--quiet);
          font-weight: 700;
        }

        .slide-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 9px;
          border-radius: var(--radius-full);
          font-size: 0.72rem;
          font-weight: 650;
        }
        .badge-analogy { background: var(--accent-soft); color: var(--accent-light); border: 1px solid rgba(121, 225, 215, 0.28); }
        .badge-formula { background: var(--learning-bg); color: var(--learning); border: 1px solid var(--learning-border); }
        .badge-example { background: var(--mastered-bg); color: var(--mastered); border: 1px solid var(--mastered-border); }
        .badge-misconception { background: var(--decay-bg); color: var(--decay); border: 1px solid var(--decay-border); }
        .badge-default { background: var(--navy); color: var(--muted); border: 1px solid var(--line); }

        .slide-title {
          font-size: 1.04rem;
          font-weight: 750;
          color: var(--ink);
          margin: 0;
        }
        .slide-main-content p,
        .bullet-md p,
        .highlight-md p {
          margin: 0;
          color: inherit;
        }
        .slide-main-content {
          font-size: 0.87rem;
          color: var(--ink);
          line-height: 1.6;
        }
        .slide-bullets-list {
          list-style: none;
          padding: 0;
          margin: 0;
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .slide-bullets-list li {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          font-size: 0.84rem;
          color: var(--muted);
          line-height: 1.5;
        }
        .bullet-md strong, .slide-main-content strong { color: var(--ink); font-weight: 650; }
        .bullet-chevron {
          color: var(--accent);
          flex-shrink: 0;
          margin-top: 4px;
        }

        .slide-highlight-box {
          margin-top: auto;
          background: var(--navy);
          border-left: 3px solid var(--accent);
          padding: 9px 12px;
          border-radius: 0 8px 8px 0;
          font-size: 0.8rem;
          color: var(--ink);
          display: flex;
          align-items: flex-start;
          gap: 9px;
          line-height: 1.45;
        }
        .highlight-star {
          color: var(--decay);
          flex-shrink: 0;
          margin-top: 2px;
        }

        /* Checkpoint Section */
        .checkpoint-card {
          padding: 22px;
          border-radius: var(--radius-lg);
          border: 1px solid var(--line);
          border-left: 3px solid var(--accent);
          background: var(--paper);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .cp-badge-group {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          margin-bottom: 6px;
        }
        .cp-bonus-pill {
          font-size: 0.72rem;
          color: var(--accent-light);
          background: var(--accent-soft);
          border: 1px solid rgba(121, 225, 215, 0.25);
          padding: 3px 10px;
          border-radius: var(--radius-full);
          font-weight: 600;
        }
        .cp-question {
          font-size: 0.96rem;
          color: var(--ink);
          margin: 4px 0 0;
          font-weight: 650;
          line-height: 1.5;
        }
        .checkpoint-options-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .checkpoint-opt-btn {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px 15px;
          border-radius: 10px;
          background: var(--navy);
          border: 1px solid var(--line);
          color: var(--ink);
          font-size: 0.88rem;
          text-align: left;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .checkpoint-opt-btn:hover:not(:disabled) {
          background: var(--paper-hover);
          border-color: var(--line-focus);
        }
        .opt-marker {
          width: 26px;
          height: 26px;
          border-radius: 6px;
          background: var(--navy-surface);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.78rem;
          font-weight: 700;
          flex-shrink: 0;
          border: 1px solid var(--line);
          color: var(--muted);
        }
        .checkpoint-opt-btn.opt-selected {
          border-color: var(--accent);
          background: var(--accent-soft);
        }
        .checkpoint-opt-btn.opt-selected .opt-marker {
          background: var(--accent);
          color: var(--on-accent);
          border-color: var(--accent);
        }
        .checkpoint-opt-btn.opt-correct {
          border-color: var(--mastered);
          background: var(--mastered-bg);
          color: var(--accent-light);
        }
        .checkpoint-opt-btn.opt-wrong {
          border-color: var(--gap);
          background: var(--gap-bg);
          color: var(--gap);
        }
        .checkpoint-actions {
          display: flex;
          justify-content: flex-end;
        }
        .checkpoint-feedback-box {
          padding: 14px 16px;
          border-radius: 10px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .checkpoint-feedback-box.fb-correct {
          background: var(--mastered-bg);
          border: 1px solid var(--mastered-border);
        }
        .checkpoint-feedback-box.fb-wrong {
          background: var(--gap-bg);
          border: 1px solid var(--gap-border);
        }
        .fb-head {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.9rem;
          color: var(--ink);
        }
        .fb-explanation {
          font-size: 0.85rem;
          color: var(--muted);
          line-height: 1.55;
          margin: 0;
        }
        .lecture-loading-box, .lecture-error-box {
          padding: 44px 24px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          border-radius: var(--radius-lg);
          background: var(--paper);
          border: 1px dashed var(--line);
        }
        .lecture-loading-box p, .lecture-error-box p {
          margin: 0;
          font-size: 0.86rem;
          color: var(--muted);
        }
      `}</style>
    </div>
  );
}
