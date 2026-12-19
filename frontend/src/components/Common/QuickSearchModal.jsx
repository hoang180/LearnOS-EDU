import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  BookOpen,
  Layers,
  ListChecks,
  Compass,
  Network,
  ClipboardCheck,
  ChartNoAxesCombined,
  X,
  ArrowRight
} from 'lucide-react';

function foldText(str) {
  return (str || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const navTargets = [
  { id: 'dashboard', label: 'Tổng quan khóa học', desc: 'Lộ trình hôm nay và danh mục chủ đề', icon: Compass },
  { id: 'tutor', label: 'Bài giảng và Gia sư AI', desc: 'Đọc tóm tắt giáo trình PDF, hỏi AI và tự giảng lại', icon: BookOpen },
  { id: 'flashcards', label: 'Thẻ ghi nhớ (Flashcards)', desc: 'Lật thẻ Active Recall và Sổ tay bài giảng', icon: Layers },
  { id: 'quiz', label: 'Luyện tập Quiz', desc: 'Câu hỏi trắc nghiệm thích ứng theo năng lực', icon: ListChecks },
  { id: 'graph', label: 'Bản đồ tri thức', desc: 'Xem phụ thuộc tiên quyết và mô phỏng quên', icon: Network },
  { id: 'exam', label: 'Thi thử tổng hợp', desc: 'Đề thi bấm giờ và phân tích Radar kỹ năng', icon: ClipboardCheck },
  { id: 'timeline', label: 'Tiến trình học tập', desc: 'Lịch sử luyện tập và mức nắm vững theo thời gian', icon: ChartNoAxesCombined },
];

export default function QuickSearchModal({
  isOpen,
  onClose,
  concepts = [],
  learnerStates = [],
  onSelectDestination
}) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const stateByConcept = useMemo(() => {
    const map = {};
    learnerStates.forEach((s) => {
      map[s.concept_id] = s;
    });
    return map;
  }, [learnerStates]);

  const qFolded = foldText(query.trim());

  const matchedConcepts = useMemo(() => {
    if (!qFolded) return concepts.slice(0, 8);
    return concepts.filter((c) => {
      const hay = foldText(`${c.name} ${c.code || ''} ${c.description || ''}`);
      return hay.includes(qFolded);
    }).slice(0, 10);
  }, [concepts, qFolded]);

  const matchedViews = useMemo(() => {
    if (!qFolded) return navTargets;
    return navTargets.filter((v) => foldText(`${v.label} ${v.desc}`).includes(qFolded));
  }, [qFolded]);

  if (!isOpen) return null;

  const jump = (tab, conceptId = null) => {
    onSelectDestination(tab, conceptId);
    onClose();
  };

  return (
    <div className="quick-search-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Tìm kiếm nhanh">
      <div className="quick-search-box" onClick={(e) => e.stopPropagation()}>
        <div className="quick-search-input-row">
          <Search size={17} className="qs-icon" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm chủ đề, khái niệm hoặc chuyển nhanh sang mục khác..."
            className="quick-search-input"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (matchedConcepts.length > 0) {
                  jump('tutor', matchedConcepts[0].id);
                } else if (matchedViews.length > 0) {
                  jump(matchedViews[0].id, null);
                }
              }
            }}
          />
          <button type="button" className="shell-icon" onClick={onClose} aria-label="Đóng">
            <X size={16} />
          </button>
        </div>

        <div className="quick-search-body">
          {matchedConcepts.length > 0 && (
            <div className="qs-section">
              <div className="qs-section-title">Chủ đề và Khái niệm trong môn học ({matchedConcepts.length})</div>
              <div className="qs-list">
                {matchedConcepts.map((c) => {
                  const st = stateByConcept[c.id];
                  const m = Math.round((st?.effective_mastery ?? 0) * 100);
                  return (
                    <div key={c.id} className="qs-concept-row">
                      <button
                        type="button"
                        className="qs-concept-main"
                        onClick={() => jump('tutor', c.id)}
                      >
                        <div className="qs-concept-title">
                          <strong>{c.name}</strong>
                          <span className="qs-mastery-pill font-mono">{m}%</span>
                        </div>
                        {c.description && <p className="qs-concept-desc">{c.description}</p>}
                      </button>

                      <div className="qs-concept-actions">
                        <button type="button" className="qs-chip" onClick={() => jump('tutor', c.id)} title="Đọc bài giảng">
                          <BookOpen size={12} />
                          <span>Bài giảng</span>
                        </button>
                        <button type="button" className="qs-chip" onClick={() => jump('flashcards', c.id)} title="Ôn thẻ ghi nhớ">
                          <Layers size={12} />
                          <span>Thẻ nhớ</span>
                        </button>
                        <button type="button" className="qs-chip" onClick={() => jump('quiz', c.id)} title="Làm Quiz">
                          <ListChecks size={12} />
                          <span>Quiz</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {matchedViews.length > 0 && (
            <div className="qs-section">
              <div className="qs-section-title">Chức năng học tập</div>
              <div className="qs-views-grid">
                {matchedViews.map((v) => {
                  const Icon = v.icon;
                  return (
                    <button key={v.id} type="button" className="qs-view-item" onClick={() => jump(v.id, null)}>
                      <span className="qs-view-icon"><Icon size={15} /></span>
                      <div className="qs-view-text">
                        <strong>{v.label}</strong>
                        <small>{v.desc}</small>
                      </div>
                      <ArrowRight size={14} className="qs-view-arrow" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedConcepts.length === 0 && matchedViews.length === 0 && (
            <div className="qs-empty">
              Không tìm thấy chủ đề hoặc chức năng nào khớp với "{query}".
            </div>
          )}
        </div>

        <div className="quick-search-footer">
          <span>Nhấn <kbd>Enter</kbd> để mở nhanh mục đầu tiên</span>
          <span><kbd>Esc</kbd> để đóng</span>
        </div>
      </div>
    </div>
  );
}
