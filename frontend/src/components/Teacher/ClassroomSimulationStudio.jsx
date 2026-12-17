import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  GitBranch,
  HelpCircle,
  Layers,
  MessageSquare,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users
} from 'lucide-react';
import { apiClient } from '../../api/client';
import PdfCitationModal from '../Common/PdfCitationModal';

export default function ClassroomSimulationStudio({
  courseId,
  courseTitle,
  graphData = { nodes: [], edges: [] }
}) {
  const concepts = graphData.nodes || [];
  const edges = graphData.edges || [];

  const [studioMode, setStudioMode] = useState('simulation'); // 'simulation' | 'feedback'
  const [selectedConceptId, setSelectedConceptId] = useState(concepts[0]?.id || '');
  const [pdfCitationTarget, setPdfCitationTarget] = useState(null);

  // Simulation state
  const [lessonDraft, setLessonDraft] = useState('');
  const [teachingGoal, setTeachingGoal] = useState('');
  const [isSimulating, setIsSimulating] = useState(false);
  const [simElapsedMs, setSimElapsedMs] = useState(0);
  const [simError, setSimError] = useState('');
  const [simResult, setSimResult] = useState(null);

  // 2-Agent Feedback state
  const [assignmentPrompt, setAssignmentPrompt] = useState('');
  const [studentSubmission, setStudentSubmission] = useState('');
  const [rubricFocus, setRubricFocus] = useState('');
  const [isGrading, setIsGrading] = useState(false);
  const [gradeElapsedMs, setGradeElapsedMs] = useState(0);
  const [gradeError, setGradeError] = useState('');
  const [feedbackResult, setFeedbackResult] = useState(null);

  useEffect(() => {
    if ((!selectedConceptId || !concepts.some((c) => c.id === selectedConceptId)) && concepts.length > 0) {
      setSelectedConceptId(concepts[0].id);
    }
  }, [concepts, selectedConceptId]);

  const currentConcept = useMemo(
    () => concepts.find((c) => c.id === selectedConceptId) || concepts[0] || null,
    [concepts, selectedConceptId]
  );

  const prerequisiteConcepts = useMemo(() => {
    if (!currentConcept) return [];
    const incomingIds = new Set(
      edges.filter((e) => e.target === currentConcept.id).map((e) => e.source)
    );
    return concepts.filter((c) => incomingIds.has(c.id));
  }, [concepts, edges, currentConcept]);

  // Seed sensible defaults when concept changes
  useEffect(() => {
    if (!currentConcept) return;
    setSimResult(null);
    setSimError('');
    setFeedbackResult(null);
    setGradeError('');

    setLessonDraft(
      `Trọng tâm bài giảng "${currentConcept.name}":\n` +
      `${currentConcept.description || `Khái niệm cốt lõi thuộc học phần ${courseTitle || ''}.`}`
    );
    setTeachingGoal(`Giúp sinh viên nắm bản chất của ${currentConcept.name} và vận dụng đúng điều kiện.`);
    setAssignmentPrompt(
      `Hãy giải thích bản chất cơ chế của "${currentConcept.name}", nêu một ví dụ thực tế và chỉ ra điều kiện áp dụng/giới hạn của khái niệm này.`
    );
    setStudentSubmission('');
  }, [currentConcept?.id, courseTitle]);

  useEffect(() => {
    if (!isSimulating) return undefined;
    const t0 = performance.now();
    setSimElapsedMs(0);
    const timer = setInterval(() => setSimElapsedMs(performance.now() - t0), 100);
    return () => clearInterval(timer);
  }, [isSimulating]);

  useEffect(() => {
    if (!isGrading) return undefined;
    const t0 = performance.now();
    setGradeElapsedMs(0);
    const timer = setInterval(() => setGradeElapsedMs(performance.now() - t0), 100);
    return () => clearInterval(timer);
  }, [isGrading]);

  const handlePrefillScaffoldedLesson = () => {
    if (!currentConcept) return;
    const prereqText = prerequisiteConcepts.length > 0
      ? `1. Ôn nhanh cầu nối tiên quyết: Nhắc lại vai trò của ${prerequisiteConcepts.map((p) => p.name).join(', ')} làm đầu vào trực tiếp cho ${currentConcept.name}.\n`
      : `1. Bối cảnh xuất phát: Xác định bài toán cốt lõi trong ${courseTitle || 'môn học'} mà ${currentConcept.name} giải quyết.\n`;

    setLessonDraft(
      prereqText +
      `2. Định nghĩa & Cơ chế chuẩn: ${currentConcept.description || currentConcept.name}.\n` +
      `3. Ví dụ minh họa từng bước: Giả sử một bài toán mẫu với tham số đầu vào cụ thể, theo dõi cách kết quả thay đổi ở bước 1 và bước 2.\n` +
      `4. Lưu ý điều kiện biên & tránh nhầm lẫn: Chỉ rõ khi nào giả thiết của ${currentConcept.name} bị vi phạm để sinh viên không áp dụng máy móc.`
    );
  };

  const handlePrefillSampleSubmission = (kind) => {
    if (!currentConcept) return;
    if (kind === 'shallow') {
      setStudentSubmission(
        `${currentConcept.name} là một khái niệm rất quan trọng trong môn học này, liên quan đến ${currentConcept.description?.split(' ').slice(0, 8).join(' ') || 'dữ liệu'}.`
      );
    } else {
      const prereqNote = prerequisiteConcepts[0]
        ? ` Dựa trên nền tảng ${prerequisiteConcepts[0].name}, cơ chế này biến đổi đầu vào theo từng bước rõ ràng.`
        : '';
      setStudentSubmission(
        `Bản chất của ${currentConcept.name} là: ${currentConcept.description || 'cơ chế xử lý trọng tâm của học phần'}.${prereqNote} ` +
        `Vì đầu ra phụ thuộc trực tiếp vào dữ kiện và tham số kiểm soát nên khi thay đổi điều kiện đầu vào sẽ dẫn đến sự dịch chuyển tương ứng của kết quả. ` +
        `Ví dụ trong bài toán thực tế của môn ${courseTitle || 'học phần'}, ta áp dụng quy trình này để tối ưu độ chính xác. ` +
        `Tuy nhiên cần lưu ý điều kiện biên và giới hạn giả thiết để tránh nhầm lẫn hoặc áp dụng sai ngữ cảnh.`
      );
    }
  };

  const handleRunSimulation = async (e) => {
    e.preventDefault();
    if (!courseId || !currentConcept || isSimulating) return;
    setIsSimulating(true);
    setSimError('');
    try {
      const res = await apiClient.runClassroomSimulation(courseId, {
        concept_id: currentConcept.id,
        lesson_draft: lessonDraft,
        teaching_goal: teachingGoal
      });
      setSimResult(res);
    } catch (err) {
      setSimError(err.message || 'Không thể thực thi mô phỏng lớp học.');
    } finally {
      setIsSimulating(false);
    }
  };

  const handleRunTwoAgentFeedback = async (e) => {
    e.preventDefault();
    if (!courseId || !currentConcept || !studentSubmission.trim() || isGrading) return;
    setIsGrading(true);
    setGradeError('');
    try {
      const res = await apiClient.generateTwoAgentFeedback(courseId, {
        concept_id: currentConcept.id,
        assignment_prompt: assignmentPrompt,
        student_submission: studentSubmission,
        rubric_focus: rubricFocus
      });
      setFeedbackResult(res);
    } catch (err) {
      setGradeError(err.message || 'Không thể chạy quy trình chấm 2 tác tử.');
    } finally {
      setIsGrading(false);
    }
  };

  if (concepts.length === 0) {
    return (
      <div className="empty-state-box glass-panel">
        <BrainCircuit size={38} className="empty-icon" />
        <p className="empty-title">Lớp học chưa có khái niệm trong Đồ thị Tri thức.</p>
        <p className="empty-subtitle">
          Hãy nạp giáo trình PDF và trích xuất Đồ thị Tri thức trước khi chạy Mô phỏng Lớp học hoặc Chấm bài 2 Tác tử.
        </p>
      </div>
    );
  }

  return (
    <div className="sim-studio-root">
      {/* Top Pedagogical Agent Switcher */}
      <div className="sim-topbar glass-panel">
        <div className="sim-topbar-info">
          <div className="sim-mode-pills" role="tablist" aria-label="Công cụ tác tử hỗ trợ giảng viên">
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === 'simulation'}
              className={`sim-pill-btn ${studioMode === 'simulation' ? 'active' : ''}`}
              onClick={() => setStudioMode('simulation')}
            >
              <Users size={15} />
              <span>Mô phỏng Lớp học Đa tác tử (§ 3.1.1)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === 'feedback'}
              className={`sim-pill-btn ${studioMode === 'feedback' ? 'active' : ''}`}
              onClick={() => setStudioMode('feedback')}
            >
              <ShieldCheck size={15} />
              <span>Chấm & Phản biện 2 Tác tử (§ 3.1.2)</span>
            </button>
          </div>
        </div>

        <div className="sim-concept-picker">
          <label htmlFor="sim-concept-select">Khái niệm mục tiêu:</label>
          <select
            id="sim-concept-select"
            value={selectedConceptId}
            onChange={(e) => setSelectedConceptId(e.target.value)}
            className="portal-select"
          >
            {concepts.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Prerequisite Context Strip */}
      <div className="sim-prereq-strip">
        <GitBranch size={14} className="text-accent" />
        <span>Tiên quyết trong Đồ thị DAG của <strong>{currentConcept?.name}</strong>:</span>
        {prerequisiteConcepts.length > 0 ? (
          <div className="sim-prereq-tags">
            {prerequisiteConcepts.map((p) => (
              <span key={p.id} className="sim-prereq-tag">{p.name}</span>
            ))}
          </div>
        ) : (
          <span className="text-muted">Khái niệm nền tảng gốc (không có tiên quyết bắt buộc phía trước)</span>
        )}
      </div>

      {/* =====================================================================
          MODE A: CLASSROOM SIMULATION (§ 3.1.1 CGMI / Classroom Simulacra)
          ===================================================================== */}
      {studioMode === 'simulation' && (
        <div className="sim-workspace-split">
          <form className="sim-config-card glass-panel" onSubmit={handleRunSimulation}>
            <div className="sim-card-head">
              <div>
                <h3>Kịch bản / Bản nháp Bài giảng thử nghiệm</h3>
                <p>
                  Hệ thống đóng vai 3 nhóm nhận thức học sinh (dựa trên DAG tiên quyết và số liệu lớp thực tế) cùng 1 Supervisor Agent để dự báo điểm nghẽn trước giờ lên lớp.
                </p>
              </div>
            </div>

            <div className="sim-template-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setLessonDraft(
                  `Trọng tâm bài giảng "${currentConcept?.name}":\n${currentConcept?.description || ''}`
                )}
              >
                <span>Bản nháp ngắn (chỉ định nghĩa)</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePrefillScaffoldedLesson}
              >
                <Sparkles size={13} />
                <span>Bản nháp có cầu nối tiên quyết, ví dụ & biên</span>
              </button>
            </div>

            <div className="sim-field">
              <label htmlFor="sim-lesson-draft">Nội dung bài giảng / lời giải thích hoặc hoạt động dự kiến:</label>
              <textarea
                id="sim-lesson-draft"
                rows={7}
                value={lessonDraft}
                onChange={(e) => setLessonDraft(e.target.value)}
                placeholder="Nhập đề cương giải thích, ví dụ minh họa hoặc câu hỏi giảng viên định triển khai trên lớp..."
              />
            </div>

            <div className="sim-field">
              <label htmlFor="sim-goal">Mục tiêu sư phạm của tiết dạy:</label>
              <input
                id="sim-goal"
                type="text"
                value={teachingGoal}
                onChange={(e) => setTeachingGoal(e.target.value)}
                placeholder="Ví dụ: Sinh viên phân biệt được điều kiện áp dụng và tự giải được bài tập cơ bản"
              />
            </div>

            {simError && <p className="sim-error-banner" role="alert">{simError}</p>}

            <button type="submit" className="btn btn-primary" disabled={isSimulating}>
              {isSimulating ? (
                <>
                  <RefreshCw size={15} className="spin-icon" />
                  <span>Đang mô phỏng 3 Persona & Supervisor… ({(simElapsedMs / 1000).toFixed(1)}s)</span>
                </>
              ) : (
                <>
                  <Play size={15} />
                  <span>Chạy Mô Phỏng Lớp Học</span>
                </>
              )}
            </button>
          </form>

          <div className="sim-results-col">
            {!simResult ? (
              <div className="sim-placeholder-card glass-panel">
                <Users size={34} className="text-accent" />
                <h4>Sẵn sàng mô phỏng phản ứng lớp học</h4>
                <p>
                  Bấm <strong>Chạy Mô Phỏng Lớp Học</strong> bên trái để kiểm tra xem nhóm học viên hổng tiên quyết, nhóm dễ ngộ nhận và nhóm khá giỏi sẽ phản ứng thế nào với bản nháp bài giảng của bạn.
                </p>
              </div>
            ) : (
              <div className="sim-output-stack animate-fade-in">
                {/* Supervisor Reflection Card */}
                <section className="supervisor-card glass-panel">
                  <div className="sup-header">
                    <div>
                      <span className="sup-kicker">SUPERVISOR REFLECTION AGENT · § 3.1.1</span>
                      <h4>Đánh giá Mức độ Sẵn sàng Giáo án</h4>
                    </div>
                    <div className="sup-score-pill font-mono">
                      <strong>{simResult.supervisor_reflection.readiness_score}</strong>
                      <span>/ 100</span>
                    </div>
                  </div>

                  {simResult.class_telemetry && (
                    <div className="sim-telemetry-row">
                      <span>Sĩ số lớp thực tế: <strong>{simResult.class_telemetry.total_students}</strong></span>
                      <span>Đã vững: <strong className="text-mastered">{simResult.class_telemetry.mastered_students}</strong></span>
                      <span>Nguy cơ quên: <strong className="text-decay">{simResult.class_telemetry.decay_risk_students}</strong></span>
                      <span>Hổng nền: <strong className="text-gap">{simResult.class_telemetry.gap_students}</strong></span>
                    </div>
                  )}

                  <p className="sup-assessment">{simResult.supervisor_reflection.pedagogical_assessment}</p>

                  <div className="sup-columns">
                    <div className="sup-callout warn-callout">
                      <strong>Điểm nghẽn dự báo trên lớp</strong>
                      <ul>
                        {simResult.supervisor_reflection.predicted_bottlenecks.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="sup-callout action-callout">
                      <strong>Đề xuất tinh chỉnh giáo án trước giờ dạy</strong>
                      <ul>
                        {simResult.supervisor_reflection.lesson_refinements.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="sup-entry-ticket">
                    <HelpCircle size={15} className="text-accent" />
                    <div>
                      <strong>Câu hỏi khảo sát nhanh đầu giờ (Entry Ticket):</strong>
                      <p>{simResult.supervisor_reflection.entry_diagnostic_question}</p>
                    </div>
                  </div>

                  {simResult.citations?.length > 0 && (
                    <div className="sim-citations-bar">
                      <span>Đối chiếu giáo trình:</span>
                      {simResult.citations.map((c) => (
                        <button
                          key={`${c.document_id}-${c.page}-${c.number}`}
                          type="button"
                          className="citation-chip-btn"
                          onClick={() => setPdfCitationTarget(c)}
                        >
                          <FileText size={12} />
                          <span>{c.filename}{c.page != null ? ` · trang ${c.page}` : ''}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* 3 Simulated Student Personas */}
                <div className="personas-grid">
                  {simResult.personas.map((p) => {
                    const riskTone = p.risk_level === 'HIGH' ? 'gap' : p.risk_level === 'MEDIUM' ? 'decay' : 'mastered';
                    const riskLabel = p.risk_level === 'HIGH' ? 'Rủi ro đứt mạch cao' : p.risk_level === 'MEDIUM' ? 'Cần ví dụ làm rõ' : 'Tiếp thu tốt';
                    return (
                      <article key={p.persona_id} className={`persona-card glass-panel tone-${riskTone}`}>
                        <div className="persona-top">
                          <div>
                            <h5>{p.persona_name}</h5>
                            <small>{p.cognitive_profile}</small>
                          </div>
                          <span className={`badge badge-${riskTone}`}>{riskLabel}</span>
                        </div>

                        <div className="persona-meter">
                          <div className="meter-label-row">
                            <span>Dự báo mức hiểu bài giảng</span>
                            <strong className="font-mono">{p.comprehension_percent}%</strong>
                          </div>
                          <div className="meter-track">
                            <div className={`meter-fill fill-${riskTone}`} style={{ width: `${p.comprehension_percent}%` }} />
                          </div>
                        </div>

                        <div className="persona-block">
                          <span className="p-label">Diễn biến tư duy khi nghe giảng:</span>
                          <p>“{p.internal_monologue}”</p>
                        </div>

                        <div className="persona-block question-block">
                          <span className="p-label"><MessageSquare size={12} /> Câu hỏi sinh viên sẽ đặt ra:</span>
                          <p>{p.student_question}</p>
                        </div>

                        <div className="persona-foot">
                          <strong>Nguyên nhân cốt lõi:</strong> {p.blocking_factor}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE B: TWO-AGENT FEEDBACK STUDIO (§ 3.1.2 Generator + Critic)
          ===================================================================== */}
      {studioMode === 'feedback' && (
        <div className="sim-workspace-split">
          <form className="sim-config-card glass-panel" onSubmit={handleRunTwoAgentFeedback}>
            <div className="sim-card-head">
              <div>
                <h3>Chấm Tự luận & Phản biện Nhận xét 2 Tác tử</h3>
                <p>
                  Tác tử 1 chấm theo Rubric 4 trụ cột; Tác tử 2 (Critic) đối chiếu tài liệu PDF gốc để cắt bỏ khen sáo rỗng (over-praise) và tạo câu hỏi gợi mở giúp học viên tự sửa bài.
                </p>
              </div>
            </div>

            <div className="sim-field">
              <label htmlFor="fb-prompt">Câu hỏi / Đề bài tự luận:</label>
              <textarea
                id="fb-prompt"
                rows={3}
                value={assignmentPrompt}
                onChange={(e) => setAssignmentPrompt(e.target.value)}
                required
              />
            </div>

            <div className="sim-template-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handlePrefillSampleSubmission('shallow')}
              >
                <span>Thử mẫu trả lời bề mặt (kiểm tra Critic cắt điểm ảo)</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handlePrefillSampleSubmission('deep')}
              >
                <span>Thử mẫu trả lời sâu (đủ cơ chế & điều kiện biên)</span>
              </button>
            </div>

            <div className="sim-field">
              <label htmlFor="fb-submission">Bài làm / Câu trả lời của học viên:</label>
              <textarea
                id="fb-submission"
                rows={6}
                value={studentSubmission}
                onChange={(e) => setStudentSubmission(e.target.value)}
                placeholder="Dán bài giải thích hoặc bài tự luận của học viên vào đây..."
                required
              />
            </div>

            <div className="sim-field">
              <label htmlFor="fb-rubric">Lưu ý tiêu chí chấm riêng của giảng viên (tuỳ chọn):</label>
              <input
                id="fb-rubric"
                type="text"
                value={rubricFocus}
                onChange={(e) => setRubricFocus(e.target.value)}
                placeholder="Ví dụ: Bắt buộc nêu rõ mối liên hệ với kiến thức tiên quyết..."
              />
            </div>

            {gradeError && <p className="sim-error-banner" role="alert">{gradeError}</p>}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isGrading || !studentSubmission.trim()}
            >
              {isGrading ? (
                <>
                  <RefreshCw size={15} className="spin-icon" />
                  <span>Agent 1 chấm & Agent 2 phản biện… ({(gradeElapsedMs / 1000).toFixed(1)}s)</span>
                </>
              ) : (
                <>
                  <FileCheck2 size={15} />
                  <span>Chạy Quy Trình Chấm 2 Tác Tử</span>
                </>
              )}
            </button>
          </form>

          <div className="sim-results-col">
            {!feedbackResult ? (
              <div className="sim-placeholder-card glass-panel">
                <ShieldCheck size={34} className="text-accent" />
                <h4>Kiểm định nhận xét bằng cơ chế Generator + Critic</h4>
                <p>
                  Nhập hoặc chọn một mẫu bài làm học viên bên trái để quan sát cách <strong>Agent 2 (Critic)</strong> rà soát chống khen quá đà và neo nhận xét vào trang giáo trình PDF gốc.
                </p>
              </div>
            ) : (
              <div className="sim-output-stack animate-fade-in">
                <section className="supervisor-card glass-panel">
                  <div className="sup-header">
                    <div>
                      <span className="sup-kicker">TWO-AGENT FORMATIVE FEEDBACK · § 3.1.2 & § 5.2</span>
                      <h4>{feedbackResult.recommended_grade_band}</h4>
                    </div>
                    <div className="sup-score-pill font-mono">
                      <strong>{feedbackResult.overall_score}</strong>
                      <span>/ 100</span>
                    </div>
                  </div>

                  {/* 4 Rubric Bars */}
                  <div className="fb-rubric-grid">
                    {[
                      ['Chính xác khái niệm', feedbackResult.rubric.conceptual_accuracy, 35],
                      ['Lập luận nhân quả', feedbackResult.rubric.causal_reasoning, 30],
                      ['Ví dụ & Vận dụng', feedbackResult.rubric.practical_application, 20],
                      ['Sáng rõ & Điều kiện biên', feedbackResult.rubric.clarity_and_boundaries, 15],
                    ].map(([label, val, max]) => (
                      <div key={label} className="fb-rubric-item">
                        <div className="meter-label-row">
                          <span>{label}</span>
                          <strong className="font-mono">{val} / {max}</strong>
                        </div>
                        <div className="meter-track">
                          <div className="meter-fill fill-mastered" style={{ width: `${Math.min(100, (val / max) * 100)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* 2-Agent Audit Trail */}
                  <div className="audit-trail-box">
                    <div className="audit-step">
                      <span className="audit-badge">AGENT 1 · GENERATOR</span>
                      <p>{feedbackResult.generator_initial_draft}</p>
                    </div>
                    <div className="audit-step critic-step">
                      <div className="audit-badge-row">
                        <span className="audit-badge critic">AGENT 2 · CRITIC & VERIFIER</span>
                        {feedbackResult.overpraise_corrected ? (
                          <span className="badge badge-decay">Đã hiệu chỉnh chống khen quá đà</span>
                        ) : (
                          <span className="badge badge-mastered">Đã kiểm chứng thang điểm nhất quán</span>
                        )}
                      </div>
                      <p>{feedbackResult.critic_audit_notes}</p>
                    </div>
                  </div>

                  {/* Final Refined Feedback */}
                  <div className="refined-feedback-panel">
                    <strong>Nhận xét định hình đã tinh chỉnh gửi học viên:</strong>
                    <p>{feedbackResult.refined_student_feedback}</p>
                  </div>

                  <div className="sup-columns">
                    <div className="sup-callout action-callout">
                      <strong>Điểm mạnh được xác thực</strong>
                      <ul>
                        {feedbackResult.strengths.map((s, idx) => <li key={idx}>{s}</li>)}
                      </ul>
                    </div>
                    <div className="sup-callout warn-callout">
                      <strong>Hướng hoàn thiện cụ thể</strong>
                      <ul>
                        {feedbackResult.actionable_improvements.map((s, idx) => <li key={idx}>{s}</li>)}
                      </ul>
                    </div>
                  </div>

                  <div className="sup-entry-ticket">
                    <ArrowRight size={15} className="text-accent" />
                    <div>
                      <strong>Câu hỏi gợi mở Socratic (giúp học viên tự sửa bài, chống ỷ lại AI):</strong>
                      <p>{feedbackResult.socratic_revision_question}</p>
                    </div>
                  </div>

                  {feedbackResult.citations?.length > 0 && (
                    <div className="sim-citations-bar">
                      <span>Căn cứ giáo trình PDF:</span>
                      {feedbackResult.citations.map((c) => (
                        <button
                          key={`${c.document_id}-${c.page}-${c.number}`}
                          type="button"
                          className="citation-chip-btn"
                          onClick={() => setPdfCitationTarget(c)}
                        >
                          <FileText size={12} />
                          <span>{c.filename}{c.page != null ? ` · trang ${c.page}` : ''}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      <PdfCitationModal
        citation={pdfCitationTarget}
        courseId={courseId}
        onClose={() => setPdfCitationTarget(null)}
      />

      <style>{`
        .sim-studio-root {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .sim-topbar {
          padding: 14px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          flex-wrap: wrap;
        }
        .sim-mode-pills {
          display: inline-flex;
          padding: 4px;
          gap: 4px;
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          flex-wrap: wrap;
        }
        .sim-pill-btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 7px 13px;
          border-radius: 7px;
          border: 1px solid transparent;
          background: transparent;
          color: var(--muted);
          font-size: 0.8rem;
          font-weight: 650;
        }
        .sim-pill-btn:hover { color: var(--ink); }
        .sim-pill-btn.active {
          background: var(--paper-elevated);
          color: var(--accent-light);
          border-color: var(--line-focus);
        }
        .sim-concept-picker {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .sim-concept-picker label {
          font-size: 0.78rem;
          color: var(--muted);
          font-weight: 600;
        }
        .sim-prereq-strip {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          padding: 10px 14px;
          border-radius: 10px;
          background: var(--navy);
          border: 1px solid var(--line);
          font-size: 0.8rem;
          color: var(--muted);
        }
        .sim-prereq-strip strong { color: var(--ink); }
        .sim-prereq-tags { display: flex; gap: 6px; flex-wrap: wrap; }
        .sim-prereq-tag {
          padding: 2px 9px;
          border-radius: 99px;
          font-size: 0.73rem;
          font-weight: 600;
          background: rgba(121, 225, 215, 0.12);
          border: 1px solid rgba(121, 225, 215, 0.28);
          color: var(--accent-light);
        }

        .sim-workspace-split {
          display: grid;
          grid-template-columns: minmax(320px, 0.92fr) minmax(0, 1.25fr);
          gap: 18px;
          align-items: start;
        }
        @media (max-width: 1080px) {
          .sim-workspace-split { grid-template-columns: 1fr; }
        }

        .sim-config-card {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .sim-card-head h3 {
          font-size: 1.02rem;
          font-weight: 700;
          color: var(--ink);
          margin-bottom: 4px;
        }
        .sim-card-head p {
          font-size: 0.8rem;
          color: var(--muted);
          line-height: 1.5;
        }
        .sim-template-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
        }
        .sim-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .sim-field label {
          font-size: 0.77rem;
          font-weight: 600;
          color: var(--muted);
        }
        .sim-field textarea {
          resize: vertical;
          line-height: 1.55;
        }
        .sim-error-banner {
          padding: 9px 12px;
          border-radius: 8px;
          background: var(--gap-bg);
          border: 1px solid var(--gap-border);
          color: var(--gap);
          font-size: 0.8rem;
        }

        .sim-placeholder-card {
          padding: 44px 28px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          border-style: dashed;
        }
        .sim-placeholder-card h4 { font-size: 1rem; color: var(--ink); }
        .sim-placeholder-card p { max-width: 480px; font-size: 0.84rem; }

        .sim-output-stack {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .supervisor-card {
          padding: 20px 22px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          border-left: 3px solid var(--accent);
        }
        .sup-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }
        .sup-kicker {
          font-size: 0.68rem;
          font-weight: 700;
          letter-spacing: 0.07em;
          color: var(--accent);
          display: block;
          margin-bottom: 3px;
        }
        .sup-header h4 { font-size: 1.08rem; color: var(--ink); }
        .sup-score-pill {
          padding: 6px 13px;
          border-radius: 10px;
          background: var(--navy);
          border: 1px solid var(--line-focus);
          display: flex;
          align-items: baseline;
          gap: 3px;
          flex-shrink: 0;
        }
        .sup-score-pill strong { font-size: 1.3rem; color: var(--accent-light); }
        .sup-score-pill span { font-size: 0.75rem; color: var(--muted); }

        .sim-telemetry-row {
          display: flex;
          flex-wrap: wrap;
          gap: 14px;
          padding: 8px 12px;
          border-radius: 8px;
          background: var(--navy);
          border: 1px solid var(--line);
          font-size: 0.77rem;
          color: var(--muted);
        }
        .sup-assessment {
          font-size: 0.86rem;
          color: var(--ink);
          line-height: 1.55;
        }
        .sup-columns {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }
        @media (max-width: 720px) {
          .sup-columns { grid-template-columns: 1fr; }
        }
        .sup-callout {
          padding: 12px 14px;
          border-radius: 10px;
          background: var(--navy);
          border: 1px solid var(--line);
          font-size: 0.8rem;
        }
        .sup-callout.warn-callout { border-left: 3px solid var(--decay); }
        .sup-callout.action-callout { border-left: 3px solid var(--mastered); }
        .sup-callout strong {
          display: block;
          color: var(--ink);
          font-size: 0.78rem;
          margin-bottom: 6px;
        }
        .sup-callout ul {
          padding-left: 16px;
          display: grid;
          gap: 5px;
          color: var(--muted);
          line-height: 1.45;
        }
        .sup-entry-ticket {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          padding: 11px 14px;
          border-radius: 10px;
          background: rgba(121, 225, 215, 0.07);
          border: 1px solid rgba(121, 225, 215, 0.22);
          font-size: 0.81rem;
        }
        .sup-entry-ticket strong { display: block; color: var(--accent-light); font-size: 0.76rem; margin-bottom: 2px; }
        .sup-entry-ticket p { color: var(--ink); margin: 0; line-height: 1.45; }

        .sim-citations-bar {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          padding-top: 8px;
          border-top: 1px solid var(--line);
          font-size: 0.75rem;
          color: var(--muted);
        }
        .citation-chip-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 6px;
          background: var(--navy);
          border: 1px solid rgba(121, 225, 215, 0.28);
          color: var(--accent-light);
          font-size: 0.73rem;
          font-weight: 600;
        }
        .citation-chip-btn:hover {
          border-color: var(--accent);
          background: rgba(121, 225, 215, 0.14);
        }

        .personas-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 920px) {
          .personas-grid { grid-template-columns: 1fr; }
        }
        .persona-card {
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .persona-card.tone-gap { border-top: 3px solid var(--gap); }
        .persona-card.tone-decay { border-top: 3px solid var(--decay); }
        .persona-card.tone-mastered { border-top: 3px solid var(--mastered); }
        .persona-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .persona-top h5 { font-size: 0.88rem; color: var(--ink); margin-bottom: 2px; }
        .persona-top small { font-size: 0.72rem; color: var(--muted); line-height: 1.35; display: block; }

        .meter-label-row {
          display: flex;
          justify-content: space-between;
          font-size: 0.73rem;
          color: var(--muted);
          margin-bottom: 4px;
        }
        .meter-label-row strong { color: var(--ink); }
        .meter-track {
          height: 6px;
          border-radius: 99px;
          background: rgba(255, 255, 255, 0.08);
          overflow: hidden;
        }
        .meter-fill { height: 100%; border-radius: 99px; }
        .fill-gap { background: var(--gap); }
        .fill-decay { background: var(--decay); }
        .fill-mastered { background: var(--mastered); }

        .persona-block {
          padding: 9px 11px;
          border-radius: 8px;
          background: var(--navy);
          border: 1px solid var(--line);
          font-size: 0.78rem;
        }
        .persona-block.question-block {
          border-color: rgba(121, 225, 215, 0.22);
        }
        .p-label {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 0.69rem;
          font-weight: 700;
          color: var(--quiet);
          text-transform: uppercase;
          letter-spacing: 0.04em;
          margin-bottom: 4px;
        }
        .persona-block p { color: var(--ink); line-height: 1.45; margin: 0; }
        .persona-foot {
          margin-top: auto;
          font-size: 0.74rem;
          color: var(--muted);
          line-height: 1.4;
          padding-top: 8px;
          border-top: 1px solid var(--line);
        }
        .persona-foot strong { color: var(--ink); }

        /* 2-Agent Feedback Specific */
        .fb-rubric-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px 16px;
          padding: 12px 14px;
          border-radius: 10px;
          background: var(--navy);
          border: 1px solid var(--line);
        }
        @media (max-width: 640px) {
          .fb-rubric-grid { grid-template-columns: 1fr; }
        }
        .audit-trail-box {
          display: grid;
          gap: 8px;
        }
        .audit-step {
          padding: 11px 14px;
          border-radius: 10px;
          background: var(--navy);
          border: 1px solid var(--line);
          font-size: 0.8rem;
        }
        .audit-step.critic-step {
          border-color: rgba(121, 225, 215, 0.3);
          background: rgba(121, 225, 215, 0.05);
        }
        .audit-badge-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 5px;
        }
        .audit-badge {
          display: inline-block;
          font-size: 0.66rem;
          font-weight: 700;
          letter-spacing: 0.06em;
          color: var(--muted);
          margin-bottom: 4px;
        }
        .audit-badge.critic { color: var(--accent-light); margin-bottom: 0; }
        .audit-step p { margin: 0; color: var(--ink); line-height: 1.5; }
        .refined-feedback-panel {
          padding: 12px 14px;
          border-radius: 10px;
          background: var(--paper-elevated);
          border: 1px solid var(--line-light);
          font-size: 0.84rem;
        }
        .refined-feedback-panel strong {
          display: block;
          font-size: 0.76rem;
          color: var(--accent-light);
          margin-bottom: 4px;
        }
        .refined-feedback-panel p { margin: 0; color: var(--ink); line-height: 1.55; }
      `}</style>
    </div>
  );
}
