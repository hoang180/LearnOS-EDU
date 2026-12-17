import React, { useState, useEffect, useRef } from 'react';
import { 
  Clock, 
  Award, 
  CheckCircle2, 
  ArrowRight, 
  ArrowLeft, 
  Flag, 
  RotateCcw, 
  ShieldCheck, 
  BarChart3
} from 'lucide-react';
import { apiClient } from '../../api/client';

export default function ExamSimulatorView({
  courseTitle = 'Khóa học',
  courseId,
  onStateUpdated,
  onBackToDashboard,
  onRemediateConcept
}) {
  // Modes: 'setup', 'exam', 'result'
  const [examMode, setExamMode] = useState('setup');
  const [selectedDuration, setSelectedDuration] = useState(30); // in minutes
  const [questionCount, setQuestionCount] = useState(20);
  
  // Exam session state
  const [questions, setQuestions] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [userAnswers, setUserAnswers] = useState({}); // { qIndex: selectedOptionIndex }
  const [flaggedQuestions, setFlaggedQuestions] = useState({}); // { qIndex: boolean }
  const [timeLeft, setTimeLeft] = useState(30 * 60);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  
  // Result state
  const [examResult, setExamResult] = useState(null);

  // Timer interval ref
  const deadline = useRef(0);
  const submitting = useRef(false);
  const [attemptId, setAttemptId] = useState('');
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false);

  // Start Exam Session
  const handleStartExam = async () => {
    setIsLoadingQuestions(true);
    try {
      setError('');
      const exam = await apiClient.startExam(courseId, questionCount);
      setQuestions(exam.questions);
      setAttemptId(exam.attempt_id);
      setLocked(false);
      deadline.current = Date.now() + selectedDuration * 60000;
      setCurrentIdx(0);
      setUserAnswers({});
      setFlaggedQuestions({});
      setTimeLeft(selectedDuration * 60);
      setExamMode('exam');
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoadingQuestions(false);
    }
  };

  useEffect(() => {
    if (examMode !== 'exam' || locked) return;
    const timer = setInterval(() => setTimeLeft(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))), 250);
    return () => clearInterval(timer);
  }, [examMode, locked]);

  const handleFinishExam = async (timedOut = false) => {
    if (submitting.current) return;
    if (!timedOut && !locked && !window.confirm('Nộp bài thi thử này?')) return;
    submitting.current = true;
    setLocked(true);
    setError('');
    try {
      const result = await apiClient.submitExamSession({
        attempt_id: attemptId, course_id: courseId,
        time_spent_seconds: selectedDuration * 60 - timeLeft,
        submissions: questions.map((q, i) => ({question_id: q.id, selected_index: userAnswers[i] ?? null}))
      });
      setExamResult({
        correctCount: result.correct_count, totalCount: result.total_questions, score10: result.score_10,
        gradeLabel: result.grade_label, letterGrade: result.letter_grade,
        percentage: result.percentage, timeSpentSeconds: result.time_spent_seconds, conceptBreakdown: result.breakdown
      });
      setExamMode('result');
      onStateUpdated?.();
    } catch {
      setError('Chưa nhận được kết quả. Bấm nộp lại để lấy điểm cho cùng lượt thi.');
    } finally {
      submitting.current = false;
    }
  };

  useEffect(() => {
    if (examMode === 'exam' && timeLeft === 0 && !locked) handleFinishExam(true);
  }, [timeLeft, examMode, locked]);

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const currentQ = questions[currentIdx];
  const answeredCount = Object.keys(userAnswers).length;
  const gradeTone = { A: 'mastered', B: 'learning', C: 'decay', D: 'decay', F: 'gap' }[examResult?.letterGrade] || 'unlearned';
  const gradeColor = `var(--${gradeTone})`;

  return (
    <div className="exam-simulator-container">
      {error && <p role="alert">{error}</p>}
      {/* ======================================================== */}
      {/* 1. SETUP SCREEN                                          */}
      {/* ======================================================== */}
      {examMode === 'setup' && (
        <div className="exam-setup-card glass-panel">
          <h2 className="setup-title">Thi thử tổng hợp · {courseTitle}</h2>
          <p className="setup-desc">Làm bài có bấm giờ và xem kết quả theo từng chủ đề sau khi nộp.</p>

          <div className="setup-configs-grid">
            <div className="config-box">
              <span className="config-label">Thời lượng &amp; cấu trúc đề:</span>
              <div className="config-options-group" style={{ flexWrap: 'wrap' }}>
                {[
                  [15, 10],
                  [30, 20],
                  [45, 30],
                  [60, 40]
                ].map(([mins, count]) => (
                  <button
                    key={mins}
                    className={`cfg-btn ${selectedDuration === mins ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedDuration(mins);
                      setQuestionCount(count);
                    }}
                  >
                    <Clock size={14} />
                    <span>{mins} phút ({count} câu)</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="config-box">
              <span className="config-label">Số lượng câu hỏi trắc nghiệm:</span>
              <div className="config-val-pill font-mono">
                {questionCount} câu tổng hợp toàn môn
              </div>
            </div>
          </div>

          <div className="setup-rules-box">
            <div className="rule-item">
              <CheckCircle2 size={15} className="text-mastered" />
              <span>Mỗi lượt thi lấy ngẫu nhiên câu hỏi từ ngân hàng của môn.</span>
            </div>
            <div className="rule-item">
              <CheckCircle2 size={15} className="text-mastered" />
              <span>Có lưới điều hướng câu hỏi và cờ đánh dấu (Flag) để xem lại trước khi nộp.</span>
            </div>
            <div className="rule-item">
              <CheckCircle2 size={15} className="text-mastered" />
              <span>Hệ thống tự động chấm điểm và nộp bài khi đồng hồ đếm ngược về 00:00.</span>
            </div>
          </div>

          <div className="setup-footer-action">
            <button
              className="btn btn-primary btn-lg"
              onClick={handleStartExam}
              disabled={isLoadingQuestions}
            >
              {isLoadingQuestions ? (
                <span>Đang tạo đề thi từ Knowledge Graph...</span>
              ) : (
                <>
                  <Award size={18} />
                  <span>Bắt đầu làm bài thi thử ngay</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. EXAM ACTIVE SCREEN                                    */}
      {/* ======================================================== */}
      {examMode === 'exam' && currentQ && (
        <div className="exam-active-layout">
          {/* Top telemetry bar */}
          <div className="exam-topbar glass-panel">
            <div className="exam-meta-left">
              <span className="exam-course-tag font-mono">{courseTitle}</span>
              <span className="exam-sep">•</span>
              <span className="exam-progress-text">
                Đã trả lời: <strong>{answeredCount}</strong> / {questions.length} câu
              </span>
            </div>

            <div className={`exam-timer-box font-mono ${timeLeft < 300 ? 'timer-urgent' : ''}`}>
              <Clock size={16} />
              <span>{formatTime(timeLeft)}</span>
            </div>

            <button className="btn btn-danger btn-sm" onClick={() => handleFinishExam(false)}>
              <Award size={14} />
              <span>Nộp bài thi</span>
            </button>
          </div>

          <div className="exam-main-grid">
            {/* Left: Question Card */}
            <div className="exam-question-pane glass-panel">
              <div className="q-header-row">
                <span className="q-index-badge font-mono">
                  Câu hỏi {currentIdx + 1} / {questions.length}
                </span>

                <div className="q-header-right">
                  <span className="q-concept-tag">{currentQ.conceptName}</span>
                  <button
                    className={`flag-btn ${flaggedQuestions[currentIdx] ? 'flagged' : ''}`}
                    onClick={() => {
                      setFlaggedQuestions(prev => ({
                        ...prev,
                        [currentIdx]: !prev[currentIdx]
                      }));
                    }}
                    title="Đánh dấu để xem lại câu này"
                  >
                    <Flag size={14} />
                    <span>{flaggedQuestions[currentIdx] ? 'Đã ghim cờ' : 'Ghim cờ xem lại'}</span>
                  </button>
                </div>
              </div>

              <h3 className="exam-question-text">{currentQ.question_text}</h3>

              <div className="exam-options-stack">
                {(currentQ.options || []).map((opt, oIdx) => {
                  const isSelected = userAnswers[currentIdx] === oIdx;

                  return (
                    <button
                      disabled={locked}
                      key={oIdx}
                      className={`exam-option-item ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        setUserAnswers(prev => ({
                          ...prev,
                          [currentIdx]: oIdx
                        }));
                      }}
                    >
                      <span className="opt-letter font-mono">
                        {String.fromCharCode(65 + oIdx)}
                      </span>
                      <span className="opt-label">{opt}</span>
                    </button>
                  );
                })}
              </div>

              <div className="q-nav-actions">
                <button
                  className="btn btn-secondary"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx(currentIdx - 1)}
                >
                  <ArrowLeft size={15} />
                  <span>Câu trước</span>
                </button>

                <button
                  className="btn btn-primary"
                  disabled={currentIdx === questions.length - 1}
                  onClick={() => setCurrentIdx(currentIdx + 1)}
                >
                  <span>Câu tiếp theo</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>

            {/* Right: Question Grid Navigator */}
            <div className="exam-nav-grid-pane glass-panel">
              <h4 className="grid-nav-title">Lưới câu hỏi ({questions.length})</h4>
              <div className="grid-badges-list">
                {questions.map((q, qIdx) => {
                  const isAnswered = userAnswers[qIdx] !== undefined;
                  const isFlagged = flaggedQuestions[qIdx];
                  const isCurrent = currentIdx === qIdx;

                  let badgeState = '';
                  if (isCurrent) badgeState = 'badge-current';
                  else if (isFlagged) badgeState = 'badge-flagged';
                  else if (isAnswered) badgeState = 'badge-answered';

                  return (
                    <button
                      key={qIdx}
                      className={`grid-badge-btn ${badgeState}`}
                      onClick={() => setCurrentIdx(qIdx)}
                    >
                      <span>{qIdx + 1}</span>
                      {isFlagged && <span className="flag-dot" />}
                    </button>
                  );
                })}
              </div>

              <div className="grid-legend">
                <div className="legend-item"><span className="legend-box lb-current" /> Đang xem</div>
                <div className="legend-item"><span className="legend-box lb-answered" /> Đã chọn</div>
                <div className="legend-item"><span className="legend-box lb-flagged" /> Ghim cờ</div>
                <div className="legend-item"><span className="legend-box lb-unanswered" /> Chưa làm</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 3. EXAM RESULT & RADAR CHART SCREEN                      */}
      {/* ======================================================== */}
      {examMode === 'result' && examResult && (
        <div className="exam-result-layout">
          <div className="result-hero-card glass-panel">
            <div className="result-score-circle" style={{ borderColor: gradeColor }}>
              <span className="score-val font-mono">{examResult.score10.toFixed(1)}</span>
              <span className="score-scale">/ 10.0</span>
            </div>

            <div className="result-hero-info">
              <div className="grade-badge-wrap">
                <span className="letter-grade font-mono" style={{ color: gradeColor }}>
                  Điểm {examResult.letterGrade}
                </span>
                <span className="grade-label-pill" style={{ background: `var(--${gradeTone}-bg)`, color: gradeColor }}>
                  {examResult.gradeLabel}
                </span>
              </div>
              <h2 className="result-title gradient-text">Báo Cáo Năng Lực Bài Thi Thử</h2>
              <p className="result-subtitle">
                Bạn đã trả lời đúng <strong>{examResult.correctCount} / {examResult.totalCount} câu</strong> ({examResult.percentage}%) trong thời gian {Math.floor(examResult.timeSpentSeconds / 60)} phút {examResult.timeSpentSeconds % 60} giây.
              </p>
            </div>
          </div>

          {/* SVG Radar Spider Chart */}
          <div className="radar-chart-section glass-panel">
            <div className="radar-head">
              <BarChart3 size={18} className="text-learning" />
              <h4>Biểu Đồ Năng Lực Kiến Thức Đa Chiều (Spider Radar Analysis)</h4>
            </div>

            <div className="radar-svg-container">
              <svg viewBox="0 0 400 360" className="radar-svg">
                {/* Background Concentric Webs */}
                {[0.25, 0.5, 0.75, 1.0].map((level, lIdx) => {
                  const points = Object.keys(examResult.conceptBreakdown).map((_, i, arr) => {
                    const angle = (Math.PI * 2 / Math.max(3, arr.length)) * i - Math.PI / 2;
                    const r = 120 * level;
                    const x = 200 + r * Math.cos(angle);
                    const y = 170 + r * Math.sin(angle);
                    return `${x},${y}`;
                  }).join(' ');

                  return (
                    <polygon
                      key={lIdx}
                      points={points}
                      fill="none"
                      stroke="var(--line-light)"
                      strokeWidth="1"
                      strokeDasharray={lIdx === 3 ? "none" : "3,3"}
                    />
                  );
                })}

                {/* Data Polygon */}
                {(() => {
                  const keys = Object.keys(examResult.conceptBreakdown);
                  if (keys.length === 0) return null;

                  const dataPoints = keys.map((key, i, arr) => {
                    const angle = (Math.PI * 2 / Math.max(3, arr.length)) * i - Math.PI / 2;
                    const item = examResult.conceptBreakdown[key];
                    const ratio = item.total > 0 ? (item.correct / item.total) : 0.2;
                    const r = 120 * Math.max(0.2, ratio);
                    const x = 200 + r * Math.cos(angle);
                    const y = 170 + r * Math.sin(angle);
                    return `${x},${y}`;
                  }).join(' ');

                  return (
                    <>
                      <polygon
                        points={dataPoints}
                        fill="var(--tint)"
                        stroke="var(--accent)"
                        strokeWidth="2.5"
                      />
                      {keys.map((key, i, arr) => {
                        const angle = (Math.PI * 2 / Math.max(3, arr.length)) * i - Math.PI / 2;
                        const item = examResult.conceptBreakdown[key];
                        const ratio = item.total > 0 ? (item.correct / item.total) : 0.2;
                        const r = 120 * Math.max(0.2, ratio);
                        const x = 200 + r * Math.cos(angle);
                        const y = 170 + r * Math.sin(angle);

                        // Label pos
                        const labelR = 145;
                        const lx = 200 + labelR * Math.cos(angle);
                        const ly = 170 + labelR * Math.sin(angle);

                        return (
                          <g key={i}>
                            <circle cx={x} cy={y} r="4" fill="var(--accent-light)" />
                            <text
                              x={lx}
                              y={ly}
                              textAnchor={Math.cos(angle) > 0.3 ? "start" : (Math.cos(angle) < -0.3 ? "end" : "middle")}
                              fill="var(--ink)"
                              fontSize="10"
                              fontWeight="600"
                            >
                              {key.length > 18 ? key.slice(0, 16) + '..' : key} ({Math.round((item.correct / Math.max(1, item.total)) * 100)}%)
                            </text>
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            </div>
          </div>

          {/* Detailed Per-Concept Breakdown */}
          {examResult.conceptBreakdown && Object.keys(examResult.conceptBreakdown).length > 0 && (
            <div className="radar-chart-section glass-panel" style={{ gap: '14px' }}>
              <div className="radar-head">
                <ShieldCheck size={18} className="text-learning" />
                <h4>Chi tiết kết quả theo từng chủ đề</h4>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {Object.entries(examResult.conceptBreakdown).map(([conceptName, stat]) => {
                  const pct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
                  const isWeak = pct < 70;
                  return (
                    <div
                      key={conceptName}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '10px',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        background: 'var(--navy)',
                        border: `1px solid ${isWeak ? 'rgba(245, 158, 11, 0.35)' : 'var(--line)'}`
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <strong style={{ fontSize: '0.9rem', color: 'var(--ink)' }}>{conceptName}</strong>
                        <span className={`font-mono ${isWeak ? 'text-decay' : 'text-mastered'}`} style={{ fontSize: '0.78rem' }}>
                          Đúng {stat.correct}/{stat.total} câu ({pct}%) {isWeak ? '· Cần củng cố' : '· Đạt chuẩn'}
                        </span>
                      </div>
                      {isWeak && onRemediateConcept && (
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onRemediateConcept(conceptName, 'tutor')}
                          >
                            <span>Hỏi Gia sư</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => onRemediateConcept(conceptName, 'quiz')}
                          >
                            <span>Luyện lại</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action Bar */}
          <div className="result-action-bar">
            <button className="btn btn-secondary" onClick={() => setExamMode('setup')}>
              <RotateCcw size={15} />
              <span>Thi lại đề mới</span>
            </button>
            <button className="btn btn-primary" onClick={onBackToDashboard}>
              <CheckCircle2 size={15} />
              <span>Quay về Tổng quan khóa học</span>
            </button>
          </div>
        </div>
      )}

      <style>{`
        .exam-simulator-container {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        /* Setup Screen */
        .exam-setup-card {
          padding: 38px;
          border-radius: var(--radius-xl);
          display: flex;
          flex-direction: column;
          gap: 22px;
          max-width: 860px;
          margin: 0 auto;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .setup-title {
          font-size: 1.85rem;
          font-weight: 800;
          color: var(--ink);
          margin: 0;
        }
        .setup-desc {
          font-size: 0.95rem;
          color: var(--muted);
          line-height: 1.6;
          margin: 0;
        }

        .setup-configs-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 20px;
          margin-top: 6px;
        }
        @media (max-width: 768px) {
          .setup-configs-grid {
            grid-template-columns: 1fr;
          }
        }
        .config-box {
          background: var(--navy);
          padding: 18px;
          border-radius: var(--radius-lg);
          border: 1px solid var(--line);
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .config-label {
          font-size: 0.82rem;
          color: var(--muted);
          font-weight: 650;
        }
        .config-options-group {
          display: flex;
          gap: 8px;
        }
        .cfg-btn {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 10px;
          border-radius: var(--radius-sm);
          background: var(--paper);
          border: 1px solid var(--line);
          color: var(--muted);
          font-size: 0.85rem;
          font-weight: 650;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .cfg-btn:hover {
          color: var(--ink);
          border-color: var(--line-focus);
        }
        .cfg-btn.active {
          background: rgba(31, 179, 150, 0.15);
          border-color: var(--accent);
          color: var(--accent-light);
          font-weight: 750;
        }
        .config-val-pill {
          font-size: 0.95rem;
          color: var(--accent-light);
          font-weight: 750;
          padding: 6px 0;
        }

        .setup-rules-box {
          display: flex;
          flex-direction: column;
          gap: 12px;
          background: var(--navy);
          padding: 18px 22px;
          border-radius: var(--radius-lg);
          border: 1px solid var(--line);
        }
        .rule-item {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 0.85rem;
          color: var(--muted);
        }

        .setup-footer-action {
          display: flex;
          justify-content: center;
          margin-top: 12px;
        }

        /* Active Exam */
        .exam-active-layout {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .exam-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 14px 22px;
          border-radius: var(--radius-lg);
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
          flex-wrap: wrap;
          gap: 12px;
        }
        .exam-meta-left {
          display: flex;
          align-items: center;
          gap: 12px;
          font-size: 0.88rem;
          color: var(--muted);
        }
        .exam-course-tag {
          color: var(--accent-light);
          font-weight: 750;
        }
        .exam-timer-box {
          display: flex;
          align-items: center;
          gap: 8px;
          background: var(--navy);
          border: 1px solid var(--line-focus);
          padding: 7px 18px;
          border-radius: var(--radius-full);
          font-size: 1.15rem;
          font-weight: 800;
          color: var(--accent-light);
          font-family: var(--font-mono);
          box-shadow: var(--shadow-sm);
        }
        .exam-timer-box.timer-urgent {
          border-color: var(--gap);
          color: var(--gap);
          background: var(--gap-bg);
          animation: pulse 1s infinite;
        }

        .exam-main-grid {
          display: grid;
          grid-template-columns: 1fr 310px;
          gap: 20px;
        }
        @media (max-width: 900px) {
          .exam-main-grid {
            grid-template-columns: 1fr;
          }
        }

        .exam-question-pane {
          padding: 30px;
          border-radius: var(--radius-xl);
          display: flex;
          flex-direction: column;
          gap: 20px;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .q-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
        }
        .q-index-badge {
          font-size: 0.82rem;
          color: var(--accent-light);
          background: var(--accent-soft);
          border: 1px solid rgba(121, 225, 215, 0.28);
          padding: 4px 12px;
          border-radius: var(--radius-full);
          font-weight: 750;
        }
        .q-header-right {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .q-concept-tag {
          font-size: 0.76rem;
          color: var(--muted);
          background: var(--navy);
          border: 1px solid var(--line);
          padding: 4px 10px;
          border-radius: var(--radius-sm);
        }
        .flag-btn {
          display: flex;
          align-items: center;
          gap: 6px;
          background: transparent;
          border: 1px solid var(--line);
          color: var(--muted);
          padding: 5px 12px;
          border-radius: var(--radius-sm);
          font-size: 0.76rem;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .flag-btn:hover {
          color: var(--ink);
          border-color: var(--line-focus);
        }
        .flag-btn.flagged {
          background: rgba(245, 158, 11, 0.15);
          border-color: var(--decay);
          color: var(--decay);
        }

        .exam-question-text {
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--ink);
          line-height: 1.5;
          margin: 0;
        }

        .exam-options-stack {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .exam-option-item {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 14px 18px;
          border-radius: var(--radius-lg);
          background: var(--navy);
          border: 1.5px solid var(--line);
          color: var(--ink);
          font-size: 0.92rem;
          text-align: left;
          cursor: pointer;
          transition: all 0.18s ease;
        }
        .exam-option-item:hover {
          background: var(--paper-hover);
          border-color: var(--line-focus);
          transform: translateX(2px);
        }
        .exam-option-item.selected {
          background: var(--accent-soft);
          border-color: var(--accent);
        }
        .opt-letter {
          width: 28px;
          height: 28px;
          border-radius: var(--radius-sm);
          background: var(--navy-surface);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.82rem;
          font-weight: 750;
          color: var(--muted);
          flex-shrink: 0;
          border: 1px solid var(--line);
        }
        .exam-option-item.selected .opt-letter {
          background: var(--accent);
          color: var(--on-accent);
          border-color: var(--accent);
        }

        .q-nav-actions {
          display: flex;
          justify-content: space-between;
          margin-top: 10px;
        }

        /* Navigator Grid */
        .exam-nav-grid-pane {
          padding: 24px;
          border-radius: var(--radius-xl);
          display: flex;
          flex-direction: column;
          gap: 16px;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
          height: fit-content;
        }
        .grid-nav-title {
          font-size: 0.98rem;
          font-weight: 750;
          color: var(--ink);
          margin: 0;
        }
        .grid-badges-list {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 8px;
        }
        .grid-badge-btn {
          height: 42px;
          border-radius: var(--radius-sm);
          background: var(--navy);
          border: 1px solid var(--line);
          color: var(--muted);
          font-weight: 750;
          font-family: var(--font-mono);
          cursor: pointer;
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.15s ease;
        }
        .grid-badge-btn:hover {
          color: var(--ink);
          border-color: var(--line-focus);
        }
        .grid-badge-btn.badge-current {
          border-color: var(--accent);
          background: var(--tint);
          color: var(--accent-light);
        }
        .grid-badge-btn.badge-answered {
          background: var(--mastered-bg);
          border-color: var(--mastered-border);
          color: var(--accent-light);
        }
        .grid-badge-btn.badge-flagged {
          background: rgba(245, 158, 11, 0.2);
          border-color: var(--decay);
          color: var(--decay);
        }
        .flag-dot {
          position: absolute;
          top: 3px;
          right: 3px;
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: var(--decay);
        }

        .grid-legend {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;
          font-size: 0.74rem;
          color: var(--muted);
          border-top: 1px solid var(--line);
          padding-top: 14px;
        }
        .legend-item {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .legend-box {
          width: 10px;
          height: 10px;
          border-radius: 2px;
        }
        .lb-current { background: var(--accent); }
        .lb-answered { background: var(--mastered); }
        .lb-flagged { background: var(--decay); }
        .lb-unanswered { background: var(--line); }

        /* Results Screen */
        .exam-result-layout {
          display: flex;
          flex-direction: column;
          gap: 22px;
          max-width: 900px;
          margin: 0 auto;
        }
        .result-hero-card {
          padding: 34px;
          border-radius: var(--radius-xl);
          display: flex;
          align-items: center;
          gap: 30px;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
          flex-wrap: wrap;
        }
        .result-score-circle {
          width: 124px;
          height: 124px;
          border-radius: 50%;
          border: 3px solid var(--accent);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: inset 0 0 0 6px rgba(121, 225, 215, 0.08);
          background: var(--navy);
        }
        .score-val {
          font-size: 2.3rem;
          font-weight: 800;
          color: var(--ink);
          line-height: 1;
        }
        .score-scale {
          font-size: 0.75rem;
          color: var(--muted);
          margin-top: 2px;
        }

        .result-hero-info {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .grade-badge-wrap {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .letter-grade {
          font-size: 1.5rem;
          font-weight: 800;
        }
        .grade-label-pill {
          padding: 3px 12px;
          border-radius: var(--radius-full);
          font-size: 0.78rem;
          font-weight: 750;
        }
        .result-title {
          font-size: 1.55rem;
          font-weight: 800;
          color: var(--ink);
          margin: 0;
        }
        .result-subtitle {
          font-size: 0.9rem;
          color: var(--muted);
          line-height: 1.55;
          margin: 0;
        }

        /* Radar Chart Section */
        .radar-chart-section {
          padding: 30px;
          border-radius: var(--radius-xl);
          display: flex;
          flex-direction: column;
          gap: 18px;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .radar-head {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .radar-head h4 {
          font-size: 1.1rem;
          font-weight: 750;
          color: var(--ink);
          margin: 0;
        }
        .radar-svg-container {
          display: flex;
          justify-content: center;
          width: 100%;
        }
        .radar-svg {
          width: 100%;
          max-width: 480px;
          height: auto;
        }

        .result-action-bar {
          display: flex;
          justify-content: space-between;
          padding: 0 4px;
        }
      `}</style>
    </div>
  );
}
