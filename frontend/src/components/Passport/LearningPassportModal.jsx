import React, { useEffect, useState } from 'react';
import './learning-passport.css';
import { 
  Award, 
  CheckCircle2, 
  Printer, 
  Share2, 
  Download, 
  X, 
  Check,
  FileCheck2
} from 'lucide-react';

export default function LearningPassportModal({
  isOpen,
  onClose,
  currentUser,
  course,
  stats = {},
  concepts = [],
  learnerStates = [],
  streakDays = 0,
  evidenceLogs = []
}) {
  const [copiedSummary, setCopiedSummary] = useState(false);

  const studentName = currentUser?.full_name || currentUser?.name || currentUser?.email || 'Học viên';
  const studentCode = `LOS-${(currentUser?.id || '000000').slice(0, 8).toUpperCase()}`;
  const courseTitle = course?.title || 'Học phần hiện tại';
  const avgMasteryPercent = Math.round((stats.avgMastery || 0) * 100);
  const issueDate = new Date().toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  const passportId = `LOS-${(currentUser?.id || '0000').slice(0, 4).toUpperCase()}-${(course?.id || '0000').slice(0, 4).toUpperCase()}`;

  useEffect(() => {
    if (!isOpen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  let gradeBadge = { label: 'Khởi đầu', color: 'var(--muted)', bg: 'rgba(148, 163, 184, 0.14)' };
  if (avgMasteryPercent >= 85) {
    gradeBadge = { label: 'Vững vàng', color: 'var(--mastered)', bg: 'var(--mastered-bg)' };
  } else if (avgMasteryPercent >= 70) {
    gradeBadge = { label: 'Đạt mục tiêu', color: 'var(--learning)', bg: 'var(--learning-bg)' };
  } else if (avgMasteryPercent >= 35) {
    gradeBadge = { label: 'Đang tiến bộ', color: 'var(--decay)', bg: 'var(--decay-bg)' };
  }

  const handlePrint = () => {
    window.print();
  };

  const handleCopySummary = () => {
    const summaryText = [
      `HỒ SƠ NĂNG LỰC LEARNOS (${passportId})`,
      `Học viên: ${studentName} (${currentUser?.email || studentCode})`,
      `Học phần: ${courseTitle}`,
      `Chỉ số nắm vững BKT: ${avgMasteryPercent}% (${stats.masteredCount || 0}/${stats.totalConcepts || 0} khái niệm đạt chuẩn)`,
      `Hoạt động ghi nhận: ${evidenceLogs.length} lượt`,
      `Ngày xuất: ${issueDate}`,
    ].join('\n');
    navigator.clipboard.writeText(summaryText).then(() => {
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    }).catch(() => {});
  };

  const handleExportJSON = () => {
    const dossierData = {
      passport_id: passportId,
      issued_date: issueDate,
      student: {
        name: studentName,
        code: studentCode,
        email: currentUser?.email
      },
      course: {
        id: course?.id,
        title: courseTitle
      },
      telemetry: {
        bkt_avg_mastery: stats.avgMastery,
        mastered_concepts: stats.masteredCount,
        total_concepts: stats.totalConcepts,
        streak_days: streakDays,
        evidence_count: evidenceLogs.length
      },
      concepts_breakdown: concepts.map(c => {
        const st = learnerStates.find(s => s.concept_id === c.id);
        return {
          code: c.code || c.id,
          name: c.name,
          mastery: st?.mastery_score || 0,
          stability_days: st?.stability || 0,
          repetition_count: st?.repetition_count || 0
        };
      }),
      exported_at: new Date().toISOString()
    };

    const blob = new Blob([JSON.stringify(dossierData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LearnOS-Passport-${studentCode}-${passportId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="passport-modal-overlay animate-fade-in" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="passport-modal-container glass-panel" role="dialog" aria-modal="true" aria-labelledby="passport-title">
        {/* Actions are hidden when printing. */}
        <div className="passport-actions-bar no-print">
          <div className="bar-left">
            <Award className="text-accent" size={20} />
            <span className="font-bold text-ink">LearnOS / Hồ sơ năng lực</span>
          </div>

          <div className="bar-right">
            <button className="btn btn-secondary btn-sm" onClick={handleCopySummary} aria-label="Sao chép tóm tắt hồ sơ">
              {copiedSummary ? <Check size={14} className="text-mastered" /> : <Share2 size={14} />}
              <span>{copiedSummary ? 'Đã sao chép tóm tắt' : 'Sao chép'}</span>
            </button>

            <button className="btn btn-secondary btn-sm" onClick={handleExportJSON} aria-label="Xuất hồ sơ dạng JSON">
              <Download size={14} />
              <span>Xuất JSON</span>
            </button>

            <button className="btn btn-primary btn-sm" onClick={handlePrint} aria-label="In hoặc tải hồ sơ PDF">
              <Printer size={14} />
              <span>In / Tải PDF</span>
            </button>

            <button className="close-btn" onClick={onClose} aria-label="Đóng hồ sơ">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="passport-document" id="printable-passport">
          <div className="official-frame">
            <div className="doc-header">
              <div className="emblem-wrapper">
                <Award size={27} className="emblem-icon" />
              </div>
              <div className="doc-title-block">
                <span className="inst-sub">TIẾN TRÌNH HỌC TẬP</span>
                <h1 className="doc-main-title" id="passport-title">Hồ sơ năng lực<span className="title-dot">.</span></h1>
                <span className="doc-en-title">Tổng quan mức nắm vững theo từng khái niệm</span>
              </div>
              <div className="doc-id-box font-mono">
                <span className="doc-id-label">MÃ HỒ SƠ</span>
                <span className="doc-id-value">{passportId}</span>
                <span className="doc-id-date">Cập nhật {issueDate}</span>
              </div>
            </div>

            <div className="doc-divider gold-divider" />

            <div className="credentials-grid">
              <div className="credential-item">
                <span className="cred-label">Họ và tên học viên:</span>
                <span className="cred-val highlight">{studentName}</span>
              </div>
              <div className="credential-item">
                <span className="cred-label">Mã định danh học viên:</span>
                <span className="cred-val font-mono">{studentCode}</span>
              </div>
              <div className="credential-item">
                <span className="cred-label">Học phần / Khóa học:</span>
                <span className="cred-val">{courseTitle}</span>
              </div>
              <div className="credential-item">
                <span className="cred-label">Phương pháp ước lượng</span>
                <span className="cred-val">Bayesian Knowledge Tracing</span>
              </div>
            </div>

            <div className="metrics-summary-row">
              <div className="metric-badge-box">
                <span className="m-title">Mức nắm vững trung bình</span>
                <div className="m-val-row">
                  <span className="m-num font-mono">{avgMasteryPercent}%</span>
                  <span className="grade-pill font-mono" style={{ color: gradeBadge.color, background: gradeBadge.bg }}>
                    {gradeBadge.label}
                  </span>
                </div>
              </div>

              <div className="metric-badge-box">
                <span className="m-title">Khái niệm đã vững</span>
                <div className="m-val-row">
                  <span className="m-num font-mono">{stats.masteredCount} / {stats.totalConcepts}</span>
                  <span className="sub-hint">M ≥ 70% trên DAG</span>
                </div>
              </div>

              <div className="metric-badge-box">
                <span className="m-title">Hoạt động học</span>
                <div className="m-val-row">
                  <span className="m-num font-mono">{evidenceLogs.length}</span>
                  <span className="sub-hint">Lượt được ghi nhận</span>
                </div>
              </div>
            </div>

            <div className="transcript-section">
              <h3 className="section-head">
                <FileCheck2 size={16} />
                <span>Tiến độ theo khái niệm</span>
              </h3>

              <table className="transcript-table">
                <thead>
                  <tr>
                    <th style={{ width: '80px' }}>Mã số</th>
                    <th>Khái niệm</th>
                    <th style={{ width: '130px', textAlign: 'center' }}>Nắm vững</th>
                    <th style={{ width: '130px', textAlign: 'center' }}>Ôn tập</th>
                    <th style={{ width: '120px', textAlign: 'center' }}>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {concepts.length > 0 ? (
                    concepts.map((concept, idx) => {
                      const state = learnerStates.find(s => s.concept_id === concept.id);
                      const mScore = state ? Math.round((state.effective_mastery ?? state.mastery_score ?? 0) * 100) : 0;
                      const stability = state?.stability ? `${state.stability} ngày` : 'Chưa thực hành';
                      const isMastered = mScore >= 70;

                      return (
                        <tr key={concept.id || idx}>
                          <td className="font-mono text-muted">{concept.code || `C-${idx + 1}`}</td>
                          <td className="font-medium text-ink">{concept.name}</td>
                          <td style={{ textAlign: 'center' }} className="font-mono">
                            <span className={isMastered ? 'text-mastered font-bold' : 'text-quiet'}>
                              {mScore}%
                            </span>
                          </td>
                          <td style={{ textAlign: 'center' }} className="font-mono text-muted text-xs">
                            {stability}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {isMastered ? (
                              <span className="status-verified-pill">
                                <CheckCircle2 size={12} />
                                <span>Đạt chuẩn</span>
                              </span>
                            ) : (
                              <span className="status-progress-pill">
                                <span>Đang học</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr className="empty-transcript">
                      <td colSpan="5" style={{ textAlign: 'center', padding: '16px' }} className="text-muted">
                        Chưa có khái niệm được nạp trong khóa học này.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="doc-footer"><Check size={16}/><span>Dữ liệu được tổng hợp từ hoạt động học trong LearnOS. Mức nắm vững là ước lượng và thay đổi khi bạn tiếp tục luyện tập.</span></div>
          </div>
        </div>
      </div>


    </div>
  );
}

