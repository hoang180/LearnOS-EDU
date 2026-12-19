import React, { useState, useEffect } from 'react';
import { 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  BrainCircuit, 
  ArrowRight, 
  RotateCcw, 
  HelpCircle, 
  Clock, 
  Sparkles,
  BookOpen,
  Zap,
  TrendingUp,
  Target,
  ShieldAlert
} from 'lucide-react';
import LectureStudio from '../Tutor/LectureStudio';
import confetti from 'canvas-confetti';
import { apiClient } from '../../api/client';

export default function QuizView({ 
  concepts = [], 
  selectedConceptId, 
  onSelectConcept, 
  onStateUpdated,
  onNavigateToTutor,
  currentUser,
  courseId
}) {
  // Validate if current concept actually belongs to this course's concepts
  const getValidInitialConcept = () => {
    if (selectedConceptId && concepts.some(c => c.id === selectedConceptId)) {
      return selectedConceptId;
    }
    return concepts[0]?.id || '';
  };

  const [currentConceptId, setCurrentConceptId] = useState(getValidInitialConcept);
  const [quizList, setQuizList] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [startTime, setStartTime] = useState(Date.now());

  // Computerized Adaptive Testing (CAT) State
  const [error, setError] = useState('');
  const [showReview, setShowReview] = useState(false);
  const [adaptiveBanner, setAdaptiveBanner] = useState(null);
  const [answeredQuestions, setAnsweredQuestions] = useState([]);
  const [loadingNextCat, setLoadingNextCat] = useState(false);

  // Reset and synchronize when course or concepts list changes
  useEffect(() => {
    if (!concepts || concepts.length === 0) {
      setCurrentConceptId('');
      setQuizList([]);
      setResult(null);
      setSelectedOption(null);
      return;
    }

    const isCurrentValid = concepts.some(c => c.id === currentConceptId);
    if (selectedConceptId && concepts.some(c => c.id === selectedConceptId)) {
      if (currentConceptId !== selectedConceptId) {
        setCurrentConceptId(selectedConceptId);
        setResult(null);
        setSelectedOption(null);
      }
    } else if (!isCurrentValid) {
      // Switched to a new course where currentConceptId does not exist!
      const newValidId = concepts[0].id;
      setCurrentConceptId(newValidId);
      setQuizList([]);
      setResult(null);
      setSelectedOption(null);
      setCurrentIndex(0);
      if (onSelectConcept) onSelectConcept(newValidId);
    }
  }, [selectedConceptId, concepts, courseId]);

  useEffect(() => {
    setAnsweredQuestions([]);
    setAdaptiveBanner(null);
    setShowReview(false);
    let cancelled = false;
    setQuizList([]);
    setError('');
    async function loadQuiz() {
      if (!currentConceptId) return;
      setLoading(true);
      setResult(null);
      setSelectedOption(null);
      setCurrentIndex(0);
      try {
        const data = await apiClient.getConceptQuiz(currentConceptId);
        if (cancelled) return;
        setQuizList(data || []);
        setStartTime(Date.now());
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadQuiz();
    return () => { cancelled = true; };
  }, [currentConceptId]);

  const currentQuestion = quizList[currentIndex];
  const isProbe = Boolean(currentQuestion?.concept_id && currentQuestion.concept_id !== currentConceptId);

  const handleSubmitAnswer = async () => {
    if (selectedOption === null || !currentQuestion || isSubmitting) return;

    setError('');
    setIsSubmitting(true);
    const elapsedSeconds = Math.max(1, Math.round((Date.now() - startTime) / 1000));

    try {
      const response = await apiClient.submitQuiz({
        user_id: currentUser?.id,
        concept_id: currentQuestion.concept_id || currentConceptId,
        question_id: currentQuestion.id,
        selected_option: selectedOption,
        response_time_seconds: elapsedSeconds
      });

      setResult(response);

      // Record to answeredQuestions for CAT
      const historyItem = {
        question_id: currentQuestion.id,
        concept_id: currentQuestion.concept_id || currentConceptId,
        is_correct: response.is_correct,
        suspected_prerequisite: response.suspected_prerequisite,
        error_type: response.misconception_analysis?.category || null
      };
      setAnsweredQuestions(prev => [...prev, historyItem]);

      if (response.is_correct) {
        // Trigger celebratory confetti
        try {
          confetti({
            particleCount: 50,
            spread: 60,
            origin: { y: 0.7 }
          });
        } catch (e) {
          // ignore if canvas not supported
        }
      }

      // Notify parent to refresh learner states
      if (onStateUpdated) onStateUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNextQuestion = async () => {
    setError('');
    setLoadingNextCat(true);
    try {
      const history = [...answeredQuestions];
      const catData = await apiClient.getAdaptiveNextQuestion({
        user_id: currentUser?.id,
        concept_id: currentConceptId,
        last_question_id: history.at(-1)?.question_id,
        suspected_prerequisite: history.at(-1)?.suspected_prerequisite,
        was_correct: history.at(-1)?.is_correct,
        error_type: isProbe ? null : history.at(-1)?.error_type,
        answered_question_ids: history.map(item => item.question_id)
      });

      if (catData && catData.question) {
        setAdaptiveBanner({
          strategy: catData.adaptive_strategy,
          reason: catData.adaptive_reason,
          theta: catData.theta_mastery,
          isRemedial: catData.is_prerequisite_remediation,
          conceptName: catData.remediation_concept_name || catData.question.concept_name
        });

        setShowReview(false);
        setQuizList([catData.question]);
        setCurrentIndex(0);
        setSelectedOption(null);
        setResult(null);
        setStartTime(Date.now());
        return;
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingNextCat(false);
    }
  };

  const getMisconceptionBadge = (category) => {
    switch (category) {
      case 'PREREQUISITE_GAP':
        return { label: 'Hổng kiến thức Tiên quyết', color: 'var(--gap)', bg: 'var(--gap-bg)' };
      case 'MISCONCEPTION':
        return { label: 'Hiểu sai bản chất (Misconception)', color: 'var(--decay)', bg: 'var(--decay-bg)' };
      case 'CARELESS':
        return { label: 'Nhầm lẫn sơ suất (Careless)', color: 'var(--learning)', bg: 'var(--learning-bg)' };
      default:
        return { label: category, color: 'var(--muted)', bg: 'var(--navy)' };
    }
  };

  return (
    <div className="quiz-container">
      {error && <p role="alert">{error}</p>}
      {/* Concept Selector Header */}
      <div className="quiz-header glass-panel">
        <div className="header-left">
          <BookOpen className="header-icon" size={18} />
          <span className="header-label">Chủ đề</span>
          <select 
            className="concept-select" aria-label="Chọn chủ đề luyện tập"
            disabled={isSubmitting || loadingNextCat}
            value={currentConceptId}
            onChange={(e) => {
              const val = e.target.value;
              setCurrentConceptId(val);
              if (onSelectConcept) onSelectConcept(val);
            }}
          >
            {concepts.map(c => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
        </div>

        <div className="header-right">
          <div className="cat-mode-pill" title="Mô hình Khảo thí thích ứng tự động phân nhánh câu hỏi theo điểm năng lực và lỗ hổng kiến thức">
            <Zap size={14} className="text-accent" />
            <span>Luyện tập thích ứng</span>
          </div>
          <span className="question-count-pill font-mono">
            {quizList.length > 0 ? `Câu ${currentIndex + 1} / ${quizList.length}` : '0 câu hỏi'}
          </span>
        </div>
      </div>

      {/* Adaptive CAT Recommendation Banner */}
      {adaptiveBanner && (
        <div className={`adaptive-cat-banner glass-panel animate-fade-in ${adaptiveBanner.isRemedial ? 'banner-remedial' : 'banner-challenge'}`}>
          <div className="banner-left">
            <div className="banner-icon-box">
              {adaptiveBanner.isRemedial ? <ShieldAlert size={20} className="text-warning" /> : <TrendingUp size={20} className="text-mastered" />}
            </div>
            <div className="banner-content">
              <div className="banner-title-row">
                <span className="banner-title">
                  {adaptiveBanner.isRemedial ? 'Kiểm tra kiến thức tiên quyết' : 'Câu hỏi tiếp theo'}
                </span>
                {adaptiveBanner.conceptName && (
                  <span className="concept-remedial-badge">
                    Khái niệm: {adaptiveBanner.conceptName}
                  </span>
                )}
                {adaptiveBanner.theta !== undefined && (
                  <span className="theta-badge font-mono">
                    θ ước lượng: {(adaptiveBanner.theta * 100).toFixed(0)}%
                  </span>
                )}
              </div>
              <p className="banner-explanation">{adaptiveBanner.reason}</p>
            </div>
          </div>
          <button 
            className="banner-dismiss-btn" 
            onClick={() => setAdaptiveBanner(null)}
            title="Đóng thông báo"
          >
            ✕
          </button>
        </div>
      )}

      {loading ? (
        <div className="quiz-loading glass-panel">
          <BrainCircuit className="spin-icon" size={32} />
          <p>Đang tải câu hỏi trắc nghiệm thích ứng...</p>
        </div>
      ) : currentQuestion ? (
        <div className="question-main-box">
          {/* Question Card */}
          <div className="question-card glass-panel">
            {quizList.length > 0 && (
              <div className="quiz-progress-track" aria-hidden="true">
                <div
                  className="quiz-progress-fill"
                  style={{ width: `${Math.round(((currentIndex + 1) / quizList.length) * 100)}%` }}
                />
              </div>
            )}
            <div className="question-meta-bar">
              <span className="difficulty-badge">Độ khó: {currentQuestion.difficulty || 0.5}</span>
              <span className="type-badge">Trắc nghiệm 1 đáp án</span>
              {currentQuestion.concept_name && currentQuestion.concept_id !== currentConceptId && (
                <span className="remedial-indicator-badge">
                  <Target size={12} />
                  <span>Kiến thức nền: <strong>{currentQuestion.concept_name}</strong></span>
                </span>
              )}
            </div>

            <h3 className="question-text">{currentQuestion.content}</h3>

            {/* Options List */}
            <div className="options-grid">
              {(currentQuestion.options || []).map((opt, idx) => {
                const isSelected = selectedOption === idx;
                const isCorrectOpt = result && (
                  result.correct_option_index !== undefined && result.correct_option_index !== null
                    ? idx === result.correct_option_index
                    : (result.is_correct ? isSelected : false)
                );
                const isWrongSelection = result && !result.is_correct && isSelected;

                let optClass = 'option-btn';
                if (isSelected) optClass += ' selected';
                if (result) {
                  if (isCorrectOpt) optClass += ' correct';
                  if (isWrongSelection) optClass += ' wrong';
                }

                return (
                  <button 
                    key={idx}
                    className={optClass}
                    onClick={() => !result && setSelectedOption(idx)}
                    disabled={Boolean(result)}
                  >
                    <span className="opt-letter font-mono">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span className="opt-text">{opt}</span>
                    {result && isCorrectOpt && <CheckCircle2 size={18} className="text-mastered ml-auto" />}
                    {result && isWrongSelection && <XCircle size={18} className="text-gap ml-auto" />}
                  </button>
                );
              })}
            </div>

            {/* Actions: Submit / Next */}
            <div className="question-actions-bar">
              {!result ? (
                <button 
                  className="btn btn-primary"
                  disabled={selectedOption === null || isSubmitting}
                  onClick={handleSubmitAnswer}
                >
                  {isSubmitting ? 'Đang chấm điểm BKT...' : 'Nộp bài và Kiểm tra'}
                </button>
              ) : (
                <button 
                  className="btn btn-primary"
                  onClick={handleNextQuestion}
                  disabled={loadingNextCat}
                >
                  {loadingNextCat ? (
                    <>
                      <BrainCircuit size={16} className="spin-icon" />
                      <span>CAT đang phân tích và chọn câu hỏi thích hợp...</span>
                    </>
                  ) : (
                    <>
                      <span>Câu thích ứng tiếp theo</span>
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {result && isProbe && (
            <section className="result-feedback-card glass-panel" aria-live="polite">
              <h4>{result.is_correct ? 'Bạn đã trả lời đúng câu kiểm tra kiến thức nền.' : 'Câu kiểm tra cho thấy phần kiến thức nền cần ôn lại.'}</h4>
              <p>{result.is_correct ? 'Tiếp tục để thử một câu ở chủ đề ban đầu.' : `Ôn ${currentQuestion.concept_name}, làm checkpoint rồi quay lại câu thích ứng tiếp theo.`}</p>
              {!result.is_correct && <button className="btn btn-secondary" onClick={() => setShowReview(!showReview)}>{showReview ? 'Thu gọn bài ôn' : 'Mở bài ôn và đoạn giáo trình'}</button>}
              {showReview && <LectureStudio key={currentQuestion.id} conceptId={currentQuestion.concept_id} conceptName={currentQuestion.concept_name} currentUser={currentUser} onStateUpdated={onStateUpdated} />}
            </section>
          )}
          {/* Result & Mistake Intelligence Box */}
          {result && (
            <div className={`result-feedback-card glass-panel animate-fade-in ${result.is_correct ? 'success-card' : 'error-card'}`}>
              <div className="result-header">
                {result.is_correct ? (
                  <div className="result-status-group">
                    <CheckCircle2 size={24} className="text-mastered" />
                    <div>
                      <h4 className="result-heading text-mastered">Chính xác tuyệt vời!</h4>
                      <p className="result-sub">Điểm năng lực BKT của bạn được cập nhật tăng lên.</p>
                    </div>
                  </div>
                ) : (
                  <div className="result-status-group">
                    <AlertTriangle size={24} className="text-gap" />
                    <div>
                      <h4 className="result-heading text-gap">Chưa chính xác</h4>
                      <p className="result-sub">Hệ thống kích hoạt Mistake Intelligence phân tích nguyên nhân lỗi tư duy.</p>
                    </div>
                  </div>
                )}

                {/* Mastery Change Telemetry */}
                <div className="mastery-delta-pill font-mono">
                  <span>M: {(result.new_mastery * 100).toFixed(1)}%</span>
                  <span className={result.mastery_change >= 0 ? 'text-mastered' : 'text-gap'}>
                    ({result.mastery_change >= 0 ? `+${(result.mastery_change * 100).toFixed(1)}%` : `${(result.mastery_change * 100).toFixed(1)}%`})
                  </span>
                </div>
              </div>

              {/* Mistake Intelligence Feedback Details */}
              {result.misconception_analysis && (
                <div className="misconception-details-box">
                  <div className="misconception-type-row">
                    <span className="mistake-label">Phân loại lỗi sai:</span>
                    {(() => {
                      const badge = getMisconceptionBadge(result.misconception_analysis.category);
                      return (
                        <span 
                          className="mistake-category-badge"
                          style={{ color: badge.color, backgroundColor: badge.bg, borderColor: badge.color }}
                        >
                          {badge.label}
                        </span>
                      );
                    })()}
                  </div>

                  <div className="pedagogical-advice">
                    <span className="advice-title">
                      <Sparkles size={14} />
                      Hướng dẫn tư duy sư phạm:
                    </span>
                    <p className="advice-content">
                      {result.misconception_analysis.pedagogical_feedback}
                    </p>
                  </div>

                  {result.misconception_analysis.category === 'PREREQUISITE_GAP' && (
                    <div className="tutor-cta-row">
                      <button 
                        className="btn btn-secondary btn-sm"
                        onClick={() => onNavigateToTutor && onNavigateToTutor(currentQuestion.concept_id || currentConceptId)}
                      >
                        <BrainCircuit size={14} />
                        <span>Hỏi AI Tutor làm rõ khái niệm nền tảng này</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {result.explanation && (
                <div className="pedagogical-explanation-box">
                  <span className="advice-title">
                    <Sparkles size={14} />
                    Giải thích sư phạm:
                  </span>
                  <p className="advice-content">
                    {result.explanation}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="empty-quiz glass-panel">
          <BookOpen size={32} className="text-secondary" />
          <h4>Chưa có câu hỏi cho khái niệm này</h4>
          <p>Hãy chọn khái niệm khác trong danh sách phía trên.</p>
        </div>
      )}

      <style>{`
        .quiz-container {
          max-width: 940px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .quiz-header {
          padding: 16px 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-radius: var(--radius-lg);
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .header-left {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .header-icon {
          color: var(--accent);
        }
        .header-label {
          font-size: 0.82rem;
          font-weight: 600;
          color: var(--muted);
        }
        .concept-select {
          background: var(--navy);
          border: 1px solid var(--line);
          color: var(--ink);
          padding: 7px 14px;
          border-radius: var(--radius-sm);
          font-size: 0.85rem;
          font-weight: 650;
          outline: none;
          cursor: pointer;
          transition: border-color 0.15s ease;
        }
        .concept-select:focus {
          border-color: var(--accent);
        }
        .concept-select option {
          background: var(--navy);
          color: var(--ink);
        }
        .header-right {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .cat-mode-pill {
          display: flex;
          align-items: center;
          gap: 6px;
          background: var(--tint);
          border: 1px solid rgba(121, 225, 215, 0.25);
          padding: 4px 10px;
          border-radius: var(--radius-full);
          font-size: 0.74rem;
          font-weight: 650;
          color: var(--accent-light);
        }
        .adaptive-cat-banner {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
          padding: 15px 18px;
          border-radius: var(--radius-lg);
          background: var(--paper);
          transition: all 0.2s ease;
        }
        .banner-remedial {
          border: 1px solid rgba(251, 191, 36, 0.35);
          border-left: 3px solid var(--decay);
        }
        .banner-challenge {
          border: 1px solid rgba(121, 225, 215, 0.3);
          border-left: 3px solid var(--accent);
        }
        .banner-left {
          display: flex;
          align-items: flex-start;
          gap: 14px;
          flex: 1;
        }
        .banner-icon-box {
          margin-top: 2px;
        }
        .banner-content {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1;
        }
        .banner-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .banner-title {
          font-size: 0.86rem;
          font-weight: 700;
          color: var(--ink);
        }
        .concept-remedial-badge {
          font-size: 0.72rem;
          padding: 2px 8px;
          border-radius: var(--radius-full);
          background: var(--decay-bg);
          color: var(--decay);
          border: 1px solid var(--decay-border);
          font-weight: 600;
        }
        .theta-badge {
          font-size: 0.72rem;
          padding: 2px 8px;
          border-radius: var(--radius-full);
          background: var(--tint);
          color: var(--accent-light);
          border: 1px solid rgba(121, 225, 215, 0.3);
          font-weight: 600;
        }
        .banner-explanation {
          font-size: 0.85rem;
          color: var(--muted);
          line-height: 1.5;
          margin: 0;
        }
        .banner-dismiss-btn {
          background: transparent;
          border: none;
          color: var(--quiet);
          cursor: pointer;
          font-size: 0.85rem;
          padding: 4px;
          line-height: 1;
          transition: color 0.15s ease;
        }
        .banner-dismiss-btn:hover {
          color: var(--ink);
        }
        .remedial-indicator-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 0.72rem;
          padding: 3px 9px;
          border-radius: var(--radius-full);
          background: var(--decay-bg);
          color: var(--decay);
          border: 1px solid var(--decay-border);
        }
        .question-count-pill {
          font-size: 0.78rem;
          background: var(--navy);
          padding: 5px 12px;
          border-radius: var(--radius-full);
          color: var(--muted);
          border: 1px solid var(--line);
        }
        .quiz-loading, .empty-quiz {
          padding: 56px 24px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 14px;
          border-radius: var(--radius-xl);
          background: var(--paper);
          border: 1px dashed var(--line);
        }
        .quiz-loading p, .empty-quiz p {
          margin: 0;
          font-size: 0.88rem;
          color: var(--muted);
        }
        .spin-icon {
          animation: spin 1.2s linear infinite;
          color: var(--accent);
        }
        .question-main-box {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .question-card {
          position: relative;
          overflow: hidden;
          padding: 28px;
          border-radius: var(--radius-xl);
          display: flex;
          flex-direction: column;
          gap: 20px;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .quiz-progress-track {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
          background: var(--navy-surface);
        }
        .quiz-progress-fill {
          height: 100%;
          background: var(--accent);
          transition: width 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .question-meta-bar {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .difficulty-badge {
          font-size: 0.71rem;
          padding: 3px 9px;
          border-radius: 6px;
          background: var(--tint);
          color: var(--accent-light);
          border: 1px solid rgba(121, 225, 215, 0.25);
          font-weight: 600;
          font-family: var(--font-mono);
        }
        .type-badge {
          font-size: 0.72rem;
          color: var(--quiet);
          font-weight: 550;
        }
        .question-text {
          font-size: 1.22rem;
          font-weight: 680;
          color: var(--ink);
          line-height: 1.5;
          margin: 0;
          letter-spacing: -0.02em;
        }
        .options-grid {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .option-btn {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 13px 16px;
          border-radius: var(--radius);
          background: var(--navy);
          border: 1px solid var(--line);
          color: var(--ink);
          font-family: var(--font-sans);
          font-size: 0.91rem;
          text-align: left;
          cursor: pointer;
          transition: background-color 0.16s ease, border-color 0.16s ease;
        }
        .option-btn:hover:not(:disabled) {
          background: var(--paper-elevated);
          border-color: var(--line-light);
        }
        .option-btn.selected {
          border-color: var(--accent);
          background: var(--tint);
        }
        .option-btn.correct {
          border-color: var(--mastered);
          background: var(--mastered-bg);
        }
        .option-btn.wrong {
          border-color: var(--gap);
          background: var(--gap-bg);
        }
        .opt-letter {
          width: 28px;
          height: 28px;
          border-radius: 7px;
          background: var(--navy);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          font-size: 0.8rem;
          color: var(--muted);
          flex-shrink: 0;
          border: 1px solid var(--line);
        }
        .option-btn.selected .opt-letter {
          background: var(--accent);
          color: var(--on-accent);
          border-color: var(--accent);
        }
        .opt-text {
          flex: 1;
          line-height: 1.48;
        }
        .ml-auto {
          margin-left: auto;
        }
        .question-actions-bar {
          display: flex;
          justify-content: flex-end;
          margin-top: 6px;
        }

        .result-feedback-card {
          padding: 22px 24px;
          border-radius: var(--radius-xl);
          display: flex;
          flex-direction: column;
          gap: 14px;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .success-card {
          border-color: var(--mastered-border);
          border-left: 3px solid var(--mastered);
        }
        .error-card {
          border-color: var(--gap-border);
          border-left: 3px solid var(--gap);
        }
        .result-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
        }
        .result-status-group {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .result-heading {
          font-size: 1.02rem;
          font-weight: 700;
          margin: 0;
        }
        .result-sub {
          font-size: 0.8rem;
          color: var(--muted);
          margin: 2px 0 0 0;
        }
        .mastery-delta-pill {
          display: flex;
          gap: 8px;
          font-size: 0.82rem;
          background: var(--navy);
          padding: 6px 13px;
          border-radius: var(--radius-full);
          border: 1px solid var(--line);
        }

        .misconception-details-box {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 15px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .misconception-type-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .mistake-label {
          font-size: 0.78rem;
          color: var(--muted);
          font-weight: 600;
        }
        .mistake-category-badge {
          font-size: 0.71rem;
          font-weight: 650;
          padding: 3px 10px;
          border-radius: var(--radius-full);
          border: 1px solid;
        }
        .pedagogical-explanation-box {
          margin-top: 6px;
          padding: 14px 16px;
          background: var(--navy);
          border-radius: var(--radius);
          border: 1px solid var(--line);
          border-left: 3px solid var(--accent);
        }
        .pedagogical-advice {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .advice-title {
          font-size: 0.78rem;
          font-weight: 650;
          color: var(--accent-light);
          display: flex;
          align-items: center;
          gap: 6px;
          margin: 0;
        }
        .advice-content {
          font-size: 0.86rem;
          color: var(--ink);
          line-height: 1.55;
          margin: 0;
        }
        .tutor-cta-row {
          margin-top: 6px;
          display: flex;
        }
      `}</style>
    </div>
  );
}
