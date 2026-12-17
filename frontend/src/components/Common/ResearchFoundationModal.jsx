import React, { useEffect, useState } from 'react';
import {
  BookMarked,
  BrainCircuit,
  CheckCircle2,
  ExternalLink,
  FileText,
  GitBranch,
  GraduationCap,
  Layers,
  RefreshCw,
  ShieldCheck,
  Users,
  X
} from 'lucide-react';
import { apiClient } from '../../api/client';

const FALLBACK_BLUEPRINT = {
  paper_reference: {
    arxiv_id: '2503.11733',
    title: 'LLM Agents for Education: Advances and Applications',
    venue: 'Findings of EMNLP',
    authors: 'Zhendong Chu, Shen Wang, Jian Xie, Philip S. Yu, Qingsong Wen et al.',
    url: 'https://arxiv.org/abs/2503.11733'
  },
  core_agent_modules: [
    {
      section: '§ 2 · Memory Module',
      title: 'Trí nhớ Ngắn hạn & Dài hạn Có Cấu trúc',
      implementation:
        'Lưu ngữ cảnh hội thoại theo chủ đề (Short-term) kết hợp hồ sơ năng lực BKT, độ bền trí nhớ Ebbinghaus, lịch ôn SM-2 và chuỗi bằng chứng Evidence (Long-term).',
      live_metric: 'Đang đồng bộ theo lớp học'
    },
    {
      section: '§ 2 & § 4.3.2 · Tool-Use Module',
      title: 'Tích hợp Công cụ Truy xuất, Toán học & Sandbox Thực thi',
      implementation:
        'Truy xuất đoạn trích PDF tới từng trang, kiểm định DAG không chu trình bằng NetworkX, mô hình xác suất BKT/Decay và môi trường chạy Python WebAssembly (Pyodide).',
      live_metric: 'Gắn trực tiếp tài liệu gốc'
    },
    {
      section: '§ 2 & § 3.1.3 · Planning Module',
      title: 'Hoạch định Lộ trình Đa mục tiêu & Thích ứng Chiến lược',
      implementation:
        'Tối ưu hóa hành động tiếp theo theo quỹ thời gian (15–60 phút), cân bằng 4 mục tiêu: vá lỗ hổng tiên quyết, chống quên Ebbinghaus, luyện vận dụng và mở bài mới kèm giải thích tường minh.',
      live_metric: 'Tối ưu theo DAG tiên quyết'
    }
  ],
  pedagogical_agents: {
    teaching_assistance: [
      {
        section: '§ 3.1.1 · Classroom Simulation (CS)',
        name: 'Mô phỏng Lớp học Đa Persona & Giám sát Sư phạm',
        mechanism:
          'Mô phỏng 3 nhóm nhận thức (Hổng tiên quyết, Học bề mặt/Ngộ nhận, Phản biện) kết hợp Supervisor Agent dự báo điểm nghẽn và gợi ý chỉnh giáo án trước giờ dạy.'
      },
      {
        section: '§ 3.1.2 · Feedback Comment Generation (FCG)',
        name: 'Chấm & Phản biện Nhận xét 2 Tác tử (Generator + Critic)',
        mechanism:
          'Agent 1 chấm theo rubric 4 tiêu chí; Agent 2 kiểm chứng đối chiếu PDF gốc, cắt bỏ khen sáo rỗng (over-praise) và tạo câu hỏi gợi mở Socratic.'
      },
      {
        section: '§ 3.1.3 & § 5.3 · Graph-Grounded Resource & Assessment Studio',
        name: 'Trích xuất Knowledge Graph (FOKE-style) & Teacher-in-the-loop',
        mechanism:
          'Tự động xây dựng DAG khái niệm, câu hỏi ngộ nhận và thẻ nhớ từ PDF; giảng viên trực tiếp biên tập đồ thị và theo dõi Classroom Radar Heatmap.'
      }
    ],
    student_support: [
      {
        section: '§ 3.2.1 · Adaptive Learning (AL) & LBT',
        name: 'CAT Thích ứng Độ khó, Gia sư 3 Chiến lược & Feynman Teach-Back',
        mechanism:
          'Tự động nâng/hạ độ khó câu hỏi, đổi phong cách giảng (Ẩn dụ -> Socratic -> Phản biện biên) và học qua giảng lại (Learning-by-Teaching).'
      },
      {
        section: '§ 3.2.2 · Multi-Agent Knowledge Tracing (KT)',
        name: 'BKT Thích ứng + Vấn đáp Chẩn đoán 3 Tác tử (Admin · Judger · Critic)',
        mechanism:
          'Kết hợp BKT định lượng, suy giảm trí nhớ Ebbinghaus và vấn đáp ngôn ngữ tự nhiên có Critic chống đoán mò từ khóa.'
      },
      {
        section: '§ 3.2.3 · Error Correction & Detection (ECD)',
        name: 'Chẩn đoán Ngộ nhận & Rẽ nhánh Cứu trợ Tiên quyết',
        mechanism:
          'Phân tách lỗi PREREQUISITE_GAP, MISCONCEPTION và CARELESS; tự động lùi về kiểm tra khái niệm tiên quyết gốc trước khi quay lại bài chính.'
      }
    ]
  },
  ecosystem_safeguards: [
    'Chống ảo giác (§ 5.2): Mọi câu trả lời Gia sư, Bài giảng và Flashcard đều gắn trích dẫn trang PDF gốc có thể mở đối chiếu ngay.',
    'Chống lệ thuộc AI (§ 5.2): Phản hồi theo phương pháp Socratic và kiểm định 2 tác tử, hướng dẫn tự sửa thay vì làm bài hộ.',
    'Kiểm soát của Giảng viên (§ 5.2 & § 5.3): Teacher-in-the-loop trên toàn bộ Đồ thị tri thức, Ngân hàng đề và Radar năng lực lớp học.'
  ]
};

export default function ResearchFoundationModal({ isOpen, onClose, courseId, courseTitle }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    if (!courseId) {
      setData(FALLBACK_BLUEPRINT);
      return;
    }
    let cancelled = false;
    setLoading(true);
    apiClient
      .getAgentArchitecture(courseId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(FALLBACK_BLUEPRINT);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, courseId]);

  if (!isOpen) return null;

  const bp = data || FALLBACK_BLUEPRINT;
  const paper = bp.paper_reference || FALLBACK_BLUEPRINT.paper_reference;
  const telemetry = bp.live_telemetry || null;

  return (
    <div
      className="rf-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rf-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rf-dialog glass-panel">
        {/* Header */}
        <header className="rf-header">
          <div className="rf-header-main">
            <div className="rf-kicker-row">
              <span className="rf-badge font-mono">arXiv:{paper.arxiv_id}</span>
              <span className="rf-venue">{paper.venue}</span>
              {(bp.course_title || courseTitle) && (
                <span className="rf-course-pill">
                  Lớp: {bp.course_title || courseTitle}
                  {bp.course_code ? ` (${bp.course_code})` : ''}
                </span>
              )}
            </div>
            <h2 id="rf-modal-title" className="rf-title">
              Kiến trúc Sư phạm Đa Tác tử của LearnOS
            </h2>
            <p className="rf-subtitle">
              Đối chiếu trực tiếp từ công trình tổng quan nền tảng{' '}
              <strong>&ldquo;{paper.title}&rdquo;</strong> ({paper.authors}) vào hệ sinh thái hai chiều Giảng viên &ndash; Học viên.
            </p>
          </div>

          <div className="rf-header-actions">
            <a
              href={paper.url}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm rf-link-btn"
            >
              <span>Bài báo gốc</span>
              <ExternalLink size={13} />
            </a>
            <button
              type="button"
              className="rf-close-btn"
              onClick={onClose}
              aria-label="Đóng khung kiến trúc nghiên cứu"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="rf-body">
          {/* Live Telemetry Strip */}
          {loading ? (
            <div className="rf-loading-strip">
              <RefreshCw size={14} className="rf-spin" />
              <span>Đang đọc thông số trực tiếp từ lớp học…</span>
            </div>
          ) : (
            telemetry && (
              <section className="rf-telemetry-grid" aria-label="Thông số thực tế của học phần">
                <div className="rf-stat-card">
                  <span className="rf-stat-label">
                    <FileText size={13} /> Nguồn tri thức gốc
                  </span>
                  <strong className="rf-stat-value font-mono">
                    {telemetry.documents_count} PDF · {telemetry.indexed_pages_count} trang
                  </strong>
                </div>
                <div className="rf-stat-card">
                  <span className="rf-stat-label">
                    <GitBranch size={13} /> Đồ thị tri thức (DAG)
                  </span>
                  <strong className="rf-stat-value font-mono">
                    {telemetry.concepts_count} khái niệm · {telemetry.prerequisite_edges_count} cạnh
                  </strong>
                </div>
                <div className="rf-stat-card">
                  <span className="rf-stat-label">
                    <Layers size={13} /> Học liệu thích ứng
                  </span>
                  <strong className="rf-stat-value font-mono">
                    {telemetry.questions_count} câu hỏi · {telemetry.flashcards_count} thẻ
                  </strong>
                </div>
                <div className="rf-stat-card">
                  <span className="rf-stat-label">
                    <BrainCircuit size={13} /> Trí nhớ dài hạn BKT
                  </span>
                  <strong className="rf-stat-value font-mono">
                    {telemetry.learner_states_count} trạng thái · {telemetry.evidence_logs_count} bằng chứng
                  </strong>
                </div>
              </section>
            )
          )}

          {/* Core Modules (§ 2) */}
          <section className="rf-section">
            <div className="rf-section-head">
              <BookMarked size={16} />
              <h3>1. Ba Mô-đun Lõi của Tác tử Giáo dục (§ 2: Memory · Tool-Use · Planning)</h3>
            </div>
            <div className="rf-core-grid">
              {(bp.core_agent_modules || []).map((mod) => (
                <article key={mod.section} className="rf-card">
                  <div className="rf-card-top">
                    <span className="rf-sec-tag font-mono">{mod.section}</span>
                    {mod.live_metric && <span className="rf-metric-tag font-mono">{mod.live_metric}</span>}
                  </div>
                  <h4>{mod.title}</h4>
                  <p>{mod.implementation}</p>
                </article>
              ))}
            </div>
          </section>

          {/* Pedagogical Agents Two-Sided Ecosystem (§ 3.1 & § 3.2) */}
          <section className="rf-section">
            <div className="rf-section-head">
              <BrainCircuit size={16} />
              <h3>2. Hệ Sinh thái Hai Chiều: Trợ giảng AI (§ 3.1) &amp; Đồng hành Học viên (§ 3.2)</h3>
            </div>

            <div className="rf-dual-columns">
              {/* Educator Column */}
              <div className="rf-column">
                <div className="rf-col-header">
                  <Users size={15} />
                  <span>Nhánh Giảng viên — Pedagogical Teaching Agents (§ 3.1)</span>
                </div>
                <div className="rf-stack">
                  {(bp.pedagogical_agents?.teaching_assistance || []).map((item) => (
                    <article key={item.section} className="rf-card">
                      <span className="rf-sec-tag font-mono">{item.section}</span>
                      <h4>{item.name}</h4>
                      <p>{item.mechanism}</p>
                    </article>
                  ))}
                </div>
              </div>

              {/* Student Column */}
              <div className="rf-column">
                <div className="rf-col-header">
                  <GraduationCap size={15} />
                  <span>Nhánh Học viên — Student-Supporting Agents (§ 3.2)</span>
                </div>
                <div className="rf-stack">
                  {(bp.pedagogical_agents?.student_support || []).map((item) => (
                    <article key={item.section} className="rf-card">
                      <span className="rf-sec-tag font-mono">{item.section}</span>
                      <h4>{item.name}</h4>
                      <p>{item.mechanism}</p>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Safeguards (§ 5.2 & § 5.3) */}
          <section className="rf-section">
            <div className="rf-section-head">
              <ShieldCheck size={16} />
              <h3>3. Cơ chế Kiểm chứng &amp; Đạo đức Sư phạm (§ 5.2 &amp; § 5.3)</h3>
            </div>
            <div className="rf-safeguards">
              {(bp.ecosystem_safeguards || []).map((rule, idx) => (
                <div key={idx} className="rf-safeguard-item">
                  <CheckCircle2 size={15} />
                  <span>{rule}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <style>{`
        .rf-backdrop {
          position: fixed;
          inset: 0;
          z-index: 1200;
          background: rgba(9, 13, 22, 0.72);
          backdrop-filter: blur(6px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
        }
        .rf-dialog {
          width: min(1060px, 100%);
          max-height: 88vh;
          display: flex;
          flex-direction: column;
          background: var(--paper);
          border: 1px solid var(--line);
          border-radius: var(--radius-xl);
          box-shadow: var(--shadow-md);
          overflow: hidden;
        }
        .rf-header {
          padding: 20px 24px;
          border-bottom: 1px solid var(--line);
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
          background: var(--navy);
        }
        .rf-header-main {
          min-width: 0;
        }
        .rf-kicker-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 8px;
        }
        .rf-badge {
          font-size: 0.73rem;
          font-weight: 700;
          color: var(--accent-light);
          background: var(--tint);
          border: 1px solid var(--line-focus);
          padding: 2px 9px;
          border-radius: 999px;
        }
        .rf-venue {
          font-size: 0.75rem;
          font-weight: 650;
          color: var(--muted);
        }
        .rf-course-pill {
          font-size: 0.74rem;
          color: var(--ink);
          background: var(--paper);
          border: 1px solid var(--line);
          padding: 2px 9px;
          border-radius: 999px;
        }
        .rf-title {
          margin: 0 0 6px;
          font-size: 1.2rem;
          font-weight: 750;
          color: var(--ink);
        }
        .rf-subtitle {
          margin: 0;
          font-size: 0.84rem;
          line-height: 1.5;
          color: var(--muted);
        }
        .rf-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }
        .rf-link-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          text-decoration: none;
          white-space: nowrap;
        }
        .rf-close-btn {
          width: 34px;
          height: 34px;
          border-radius: var(--radius-sm);
          border: 1px solid var(--line);
          background: var(--paper);
          color: var(--muted);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: color 0.15s ease, border-color 0.15s ease;
        }
        .rf-close-btn:hover {
          color: var(--ink);
          border-color: var(--line-focus);
        }
        .rf-body {
          padding: 20px 24px 24px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .rf-loading-strip {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.82rem;
          color: var(--muted);
          padding: 10px 14px;
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
        }
        .rf-spin {
          animation: rf-spin-anim 0.9s linear infinite;
        }
        @keyframes rf-spin-anim {
          to { transform: rotate(360deg); }
        }
        .rf-telemetry-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        .rf-stat-card {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 11px 13px;
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .rf-stat-label {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 0.74rem;
          color: var(--muted);
          font-weight: 600;
        }
        .rf-stat-value {
          font-size: 0.85rem;
          color: var(--ink);
          font-weight: 700;
        }
        .rf-section {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .rf-section-head {
          display: flex;
          align-items: center;
          gap: 8px;
          color: var(--accent-light);
        }
        .rf-section-head h3 {
          margin: 0;
          font-size: 0.93rem;
          font-weight: 720;
          color: var(--ink);
        }
        .rf-core-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        .rf-dual-columns {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }
        .rf-column {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius-lg);
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .rf-col-header {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.81rem;
          font-weight: 700;
          color: var(--accent-light);
          padding-bottom: 8px;
          border-bottom: 1px solid var(--line);
        }
        .rf-stack {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .rf-card {
          background: var(--paper);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 13px 14px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .rf-card-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .rf-sec-tag {
          font-size: 0.71rem;
          font-weight: 700;
          color: var(--accent-light);
        }
        .rf-metric-tag {
          font-size: 0.69rem;
          color: var(--muted);
          background: var(--navy);
          border: 1px solid var(--line);
          padding: 1px 7px;
          border-radius: 999px;
        }
        .rf-card h4 {
          margin: 0;
          font-size: 0.86rem;
          font-weight: 700;
          color: var(--ink);
        }
        .rf-card p {
          margin: 0;
          font-size: 0.8rem;
          line-height: 1.52;
          color: var(--muted);
        }
        .rf-safeguards {
          display: flex;
          flex-direction: column;
          gap: 8px;
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 13px 15px;
        }
        .rf-safeguard-item {
          display: flex;
          align-items: flex-start;
          gap: 9px;
          font-size: 0.81rem;
          line-height: 1.5;
          color: var(--ink);
        }
        .rf-safeguard-item svg {
          color: var(--mastered);
          flex-shrink: 0;
          margin-top: 2px;
        }
        @media (max-width: 920px) {
          .rf-telemetry-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .rf-core-grid,
          .rf-dual-columns {
            grid-template-columns: 1fr;
          }
          .rf-header {
            flex-direction: column;
          }
        }
      `}</style>
    </div>
  );
}
