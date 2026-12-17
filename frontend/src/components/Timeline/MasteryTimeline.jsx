import React from 'react';
import { 
  Activity, 
  TrendingUp, 
  CheckCircle2, 
  XCircle, 
  Sparkles, 
  Clock, 
  Layers, 
  ArrowUpRight, 
  ArrowDownRight 
} from 'lucide-react';

export default function MasteryTimeline({ 
  concepts = [], 
  learnerStates = [], 
  evidenceLogs = [] 
}) {
  const learnerStatesMap = {};
  learnerStates.forEach(s => {
    learnerStatesMap[s.concept_id] = s;
  });

  return (
    <div className="timeline-container">
      {/* Header */}
      <div className="timeline-header glass-panel">
        <Activity className="timeline-icon" size={20} />
        <div>
          <h3 className="timeline-title">Tiến trình học tập</h3>
          <p className="timeline-subtitle">
            Theo dõi mức nắm vững từng khái niệm và xem lại hoạt động học.
          </p>
        </div>
      </div>

      <div className="timeline-content-grid">
        {/* Concept Mastery Breakdown List */}
        <div className="concept-status-panel glass-panel">
          <h4 className="panel-title">
            <Layers size={16} />
            Mức nắm vững theo khái niệm
          </h4>

          <div className="concept-rows-list">
            {concepts.map(concept => {
              const state = learnerStatesMap[concept.id] || {};
              const rawMastery = state.raw_mastery || 0;
              const effectiveMastery = state.effective_mastery || 0;
              const retentionRate = state.retention_rate !== undefined ? state.retention_rate : 1.0;
              const decayRisk = state.decay_risk_flag || false;
              const masteryPercent = Math.round(effectiveMastery * 100);

              let statusColor = 'var(--quiet)';
              let statusLabel = 'Chưa học';
              if (decayRisk) {
                statusColor = 'var(--decay)';
                statusLabel = 'Cần ôn tập';
              } else if (effectiveMastery >= 0.70) {
                statusColor = 'var(--mastered)';
                statusLabel = 'Đã vững';
              } else if (effectiveMastery > 0.20) {
                statusColor = 'var(--learning)';
                statusLabel = 'Đang học';
              }

              return (
                <div key={concept.id} className="concept-row-item">
                  <div className="concept-row-top">
                    <div>
                      <span className="concept-code font-mono">{concept.code}</span>
                      <h5 className="concept-name">{concept.name}</h5>
                    </div>
                    <div className="concept-metrics-right">
                      <span className="effective-score font-mono" style={{ color: statusColor }}>
                        {masteryPercent}%
                      </span>
                      <span 
                        className="status-pill"
                        style={{ color: statusColor, borderColor: statusColor }}
                      >
                        {statusLabel}
                      </span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="row-progress-track">
                    <div 
                      className="row-progress-fill" 
                      style={{ width: `${masteryPercent}%`, backgroundColor: statusColor }}
                    />
                  </div>

                  <div className="row-sub-telemetry">
                    <span>P(L) Raw: {(rawMastery * 100).toFixed(1)}%</span>
                    <span>•</span>
                    <span>Retention R: {(retentionRate * 100).toFixed(1)}%</span>
                    <span>•</span>
                    <span>Số lần ôn: {state.repetition_count || 0}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Evidence Interaction Log */}
        <div className="evidence-log-panel glass-panel">
          <h4 className="panel-title">
            <Clock size={16} />
            Lịch sử Bằng chứng Tương tác gần đây
          </h4>

          {evidenceLogs && evidenceLogs.length > 0 ? (
            <div className="evidence-timeline-list">
              {evidenceLogs.map((log, idx) => {
                const isCorrect = log.is_correct;
                const concept = concepts.find(c => c.id === log.concept_id);
                return (
                  <div key={log.id || idx} className="evidence-item">
                    <div className="evidence-icon-col">
                      {isCorrect ? (
                        <div className="icon-badge correct-badge">
                          <CheckCircle2 size={14} />
                        </div>
                      ) : (
                        <div className="icon-badge wrong-badge">
                          <XCircle size={14} />
                        </div>
                      )}
                      {idx < evidenceLogs.length - 1 && <div className="timeline-connector-line" />}
                    </div>

                    <div className="evidence-info-col">
                      <div className="evidence-top-line">
                        <span className="evidence-concept">{concept?.name || `Khái niệm #${log.concept_id}`}</span>
                        <span className="evidence-type">{log.activity}</span>
                      </div>
                      <p className="evidence-detail">
                        {log.question_text || log.ai_feedback}
                        {log.mastery_after != null && <strong> · {(log.mastery_before * 100).toFixed(1)}% → {(log.mastery_after * 100).toFixed(1)}%</strong>}
                      </p>
                      <span className="evidence-time font-mono">
                        {log.created_at ? new Date(log.created_at).toLocaleTimeString('vi-VN') : 'Vừa xong'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="empty-evidence-box">
              <Clock size={28} className="text-secondary" />
              <p>Chưa có dữ liệu bằng chứng mới trong phiên hiện tại.</p>
              <span className="empty-hint">Hãy làm bài trắc nghiệm hoặc thử thách Feynman để tích lũy bằng chứng năng lực!</span>
            </div>
          )}
        </div>
      </div>

      <style>{`
        .timeline-container {
          max-width: 1240px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .timeline-header {
          padding: 18px 24px;
          display: flex;
          align-items: center;
          gap: 14px;
          border-radius: var(--radius-lg);
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .timeline-icon {
          color: var(--accent);
        }
        .timeline-title {
          font-size: 1.15rem;
          font-weight: 750;
          color: var(--ink);
          margin: 0;
        }
        .timeline-subtitle {
          font-size: 0.8rem;
          color: var(--muted);
          margin: 2px 0 0 0;
        }

        .timeline-content-grid {
          display: grid;
          grid-template-columns: 1.4fr 1fr;
          gap: 20px;
        }
        @media (max-width: 900px) {
          .timeline-content-grid {
            grid-template-columns: 1fr;
          }
        }
        .panel-title {
          font-size: 0.92rem;
          font-weight: 750;
          color: var(--ink);
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0 0 16px 0;
        }
        .concept-status-panel, .evidence-log-panel {
          padding: 24px;
          border-radius: var(--radius-xl);
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .concept-rows-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .concept-row-item {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          transition: border-color 0.15s ease;
        }
        .concept-row-item:hover {
          border-color: var(--line-focus);
        }
        .concept-row-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 10px;
        }
        .concept-code {
          font-size: 0.7rem;
          color: var(--accent-light);
          text-transform: uppercase;
          font-weight: 650;
        }
        .concept-name {
          font-size: 0.95rem;
          font-weight: 750;
          color: var(--ink);
          margin: 2px 0 0 0;
        }
        .concept-metrics-right {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .effective-score {
          font-size: 1.1rem;
          font-weight: 800;
        }
        .status-pill {
          font-size: 0.68rem;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: var(--radius-full);
          border: 1px solid;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .row-progress-track {
          height: 6px;
          background: var(--navy-surface);
          border-radius: var(--radius-full);
          overflow: hidden;
        }
        .row-progress-fill {
          height: 100%;
          border-radius: var(--radius-full);
          transition: width 0.4s ease;
        }
        .row-sub-telemetry {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.72rem;
          color: var(--quiet);
          font-family: var(--font-mono);
          flex-wrap: wrap;
        }

        .evidence-timeline-list {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .evidence-item {
          display: flex;
          gap: 14px;
          position: relative;
        }
        .evidence-icon-col {
          display: flex;
          flex-direction: column;
          align-items: center;
        }
        .icon-badge {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .correct-badge {
          background: var(--mastered-bg);
          color: var(--mastered);
          border: 1px solid var(--mastered-border);
        }
        .wrong-badge {
          background: var(--gap-bg);
          color: var(--gap);
          border: 1px solid var(--gap-border);
        }
        .timeline-connector-line {
          width: 2px;
          flex: 1;
          background: var(--line);
          margin: 4px 0;
        }
        .evidence-info-col {
          flex: 1;
          padding-bottom: 18px;
        }
        .evidence-top-line {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          margin-bottom: 3px;
          flex-wrap: wrap;
          gap: 6px;
        }
        .evidence-concept {
          font-size: 0.88rem;
          font-weight: 750;
          color: var(--ink);
        }
        .evidence-type {
          font-size: 0.7rem;
          color: var(--accent-light);
          font-family: var(--font-mono);
          font-weight: 600;
        }
        .evidence-detail {
          font-size: 0.8rem;
          color: var(--muted);
          line-height: 1.45;
          margin: 0;
        }
        .evidence-time {
          font-size: 0.7rem;
          color: var(--quiet);
          margin-top: 2px;
          display: block;
        }
        .empty-evidence-box {
          padding: 36px 16px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
        }
        .empty-evidence-box p {
          font-size: 0.85rem;
          color: var(--muted);
          margin: 0;
        }
        .empty-hint {
          font-size: 0.74rem;
          color: var(--quiet);
          margin: 0;
        }
      `}</style>
    </div>
  );
}
