import './flashcards.css';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { 
  Sparkles, 
  RotateCw, 
  CheckCircle2, 
  Clock, 
  Layers, 
  Award, 
  Shuffle, 
  ChevronLeft, 
  ChevronRight, 
  BrainCircuit, 
  Eye, 
  AlertTriangle,
  Filter,
  Trash2,
  BookOpen,
  Lightbulb,
  ShieldAlert,
  RefreshCw,
  Cpu,
  FileText,
  Loader2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { apiClient } from '../../api/client';
import PdfCitationModal from '../Common/PdfCitationModal';

const cardRemarkPlugins = [remarkGfm, remarkMath];
const cardRehypePlugins = [[rehypeKatex, { trust: false, maxExpand: 200, maxSize: 16 }]];

function CardMarkdown({ children }) {
  return <Markdown skipHtml disallowedElements={['img', 'a', 'input']} unwrapDisallowed
    remarkPlugins={cardRemarkPlugins} rehypePlugins={cardRehypePlugins}>{children || ''}</Markdown>;
}

export default function FlashcardsView({
  courseId,
  concepts = [],
  selectedConceptId = null,
  onStateUpdated,
  onNavigateToTab,
  onSelectConcept
}) {
  // Flashcards Deck State (backed by SQLite API)
  const [deck, setDeck] = useState([]);
  const [loadingDeck, setLoadingDeck] = useState(true);
  const [deckError, setDeckError] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [pdfCitationTarget, setPdfCitationTarget] = useState(null);
  const [viewMode, setViewMode] = useState('flip'); // 'flip' | 'sheet'
  const [expandedExcerpts, setExpandedExcerpts] = useState({});

  const cleanText = (txt) => (txt ? String(txt).replace(/\s+&\s+/g, ' và ') : txt);
  const isRedundantAnalogy = (card) => {
    const a = String(card?.analogy || '').trim();
    if (!a) return true;
    if (a.startsWith('Trích trực tiếp giáo trình') || a.startsWith('Nội dung mở rộng tại')) return true;
    const ex = String(card?.source_excerpt || '').trim();
    if (ex.length > 40 && a.includes(ex.slice(0, 40))) return true;
    return false;
  };
  const toggleExcerpt = (cardId, e) => {
    if (e) e.stopPropagation();
    setExpandedExcerpts((prev) => ({ ...prev, [cardId]: !prev[cardId] }));
  };

  // Session Analytics & Memory Retention Tracking
  const [sessionStats, setSessionStats] = useState({
    easyCount: 0,
    goodCount: 0,
    hardCount: 0,
    hardCards: []
  });

  // Filters & Management State
  const [selectedConceptFilter, setSelectedConceptFilter] = useState(() => {
    if (selectedConceptId && concepts.some(c => c.id === selectedConceptId)) {
      return selectedConceptId;
    }
    return 'ALL';
  });
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');
  const [dueOnlyFilter, setDueOnlyFilter] = useState(false);

  useEffect(() => {
    if (selectedConceptId && concepts.some(c => c.id === selectedConceptId)) {
      setSelectedConceptFilter(selectedConceptId);
      setCurrentIndex(0);
      setIsFlipped(false);
      setSessionCompleted(false);
    }
  }, [selectedConceptId, concepts]);

  // AI Generation State & Elapsed Timer
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [genElapsedMs, setGenElapsedMs] = useState(0);
  const [aiGenMessage, setAiGenMessage] = useState(null);

  // 1. Load Persistent Flashcards Deck from Backend API
  const fetchDeck = useCallback(async () => {
    if (!courseId) {
      setDeck([]);
      setLoadingDeck(false);
      return;
    }
    setLoadingDeck(true);
    setDeckError('');
    try {
      const cards = await apiClient.getCourseFlashcards(courseId);
      setDeck(Array.isArray(cards) ? cards : []);
      setCurrentIndex(0);
      setIsFlipped(false);
      setSessionCompleted(false);
      setSessionStats({ easyCount: 0, goodCount: 0, hardCount: 0, hardCards: [] });
    } catch (err) {
      console.error('Lỗi tải Flashcards:', err);
      setDeckError(err.message || 'Không thể tải thẻ ghi nhớ.');
    } finally {
      setLoadingDeck(false);
    }
  }, [courseId]);

  useEffect(() => {
    fetchDeck();
  }, [fetchDeck]);

  // Live timer while generating AI flashcards
  useEffect(() => {
    if (!isGeneratingAI) return undefined;
    const started = performance.now();
    setGenElapsedMs(0);
    const id = setInterval(() => {
      setGenElapsedMs(performance.now() - started);
    }, 100);
    return () => clearInterval(id);
  }, [isGeneratingAI]);

  const dueCount = useMemo(() => deck.filter(c => c.due_now !== false).length, [deck]);

  // 2. Filter Deck by Concept, Category & Due Status
  const filteredDeck = useMemo(() => {
    return deck.filter(card => {
      const matchConcept = selectedConceptFilter === 'ALL' || card.concept_id === selectedConceptFilter;
      const matchCategory = selectedCategoryFilter === 'ALL' || card.category === selectedCategoryFilter;
      const matchDue = !dueOnlyFilter || card.due_now !== false;
      return matchConcept && matchCategory && matchDue;
    });
  }, [deck, selectedConceptFilter, selectedCategoryFilter, dueOnlyFilter]);

  // Keep currentIndex bounded
  const safeIndex = Math.min(currentIndex, Math.max(0, filteredDeck.length - 1));
  const currentCard = filteredDeck[safeIndex];

  // Flip Handler
  const handleFlip = useCallback(() => {
    setIsFlipped(prev => !prev);
  }, []);

  // Navigation Handlers
  const handleNext = useCallback(() => {
    setIsFlipped(false);
    if (safeIndex < filteredDeck.length - 1) {
      setCurrentIndex(safeIndex + 1);
    } else {
      setSessionCompleted(true);
      try {
        confetti({
          disableForReducedMotion: true,
          particleCount: 100,
          spread: 80,
          origin: { y: 0.6 }
        });
      } catch (e) {}
    }
  }, [safeIndex, filteredDeck.length]);

  const handlePrev = useCallback(() => {
    setIsFlipped(false);
    if (safeIndex > 0) {
      setCurrentIndex(safeIndex - 1);
    }
  }, [safeIndex]);

  const handleShuffle = () => {
    setIsFlipped(false);
    setDeck(prev => [...prev].sort(() => Math.random() - 0.5));
    setCurrentIndex(0);
    setSessionCompleted(false);
  };

  // 3. Per-card Spaced Repetition SRS Feedback (persisted to DB)
  const handleRating = useCallback(async (ratingType) => {
    if (!currentCard) return;

    setSessionStats(prev => {
      const isHard = ratingType === 'hard';
      const isGood = ratingType === 'good';
      const isEasy = ratingType === 'easy';

      const newHardCards = isHard && !prev.hardCards.some(c => c.id === currentCard.id)
        ? [...prev.hardCards, currentCard]
        : prev.hardCards;

      return {
        easyCount: prev.easyCount + (isEasy ? 1 : 0),
        goodCount: prev.goodCount + (isGood ? 1 : 0),
        hardCount: prev.hardCount + (isHard ? 1 : 0),
        hardCards: newHardCards
      };
    });

    const targetCardId = currentCard.id;
    try {
      const res = await apiClient.reviewFlashcard(courseId, targetCardId, ratingType);
      setDeck(prev => prev.map(c => c.id === targetCardId ? {
        ...c,
        interval_days: res.interval_days,
        repetitions: res.repetitions,
        next_review_at: res.next_review_at,
        last_rating: ratingType,
        due_now: false,
        mastery: res.new_mastery ?? c.mastery,
      } : c));
      if (onStateUpdated) onStateUpdated();
    } catch (e) {
      console.warn('Flashcard SRS review error:', e);
    }

    handleNext();
  }, [courseId, currentCard, handleNext, onStateUpdated]);

  // 4. Keyboard Shortcuts Navigation (ArrowRight >, ArrowLeft <, Space / Enter, 1, 2, 3)
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Do nothing if user is inside a form control
      const targetTag = e.target.tagName?.toLowerCase();
      if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select' || e.target.closest('button, summary, [contenteditable="true"]')) return;

      if (sessionCompleted || viewMode !== 'flip') return;

      // ArrowRight or '>' key
      if (e.key === 'ArrowRight' || e.key === '>') {
        e.preventDefault();
        handleNext();
      }
      // ArrowLeft or '<' key
      else if (e.key === 'ArrowLeft' || e.key === '<') {
        e.preventDefault();
        handlePrev();
      }
      // Space or Enter or ArrowUp / ArrowDown -> Flip Card
      else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        handleFlip();
      }
      // Number keys 1, 2, 3 when card is flipped (SRS Rating)
      else if (isFlipped) {
        if (e.key === '1') {
          e.preventDefault();
          handleRating('hard');
        } else if (e.key === '2') {
          e.preventDefault();
          handleRating('good');
        } else if (e.key === '3') {
          e.preventDefault();
          handleRating('easy');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrev, handleFlip, handleRating, isFlipped, sessionCompleted, viewMode]);

  // 5. AI Flashcards Generator Trigger (grounded in PDF pages & saved to DB)
  const hasSeedInScope = deck.some(
    (c) => c.source_type === 'seed' && (selectedConceptFilter === 'ALL' || c.concept_id === selectedConceptFilter)
  );

  const handleGenerateAIFlashcards = async () => {
    if (!courseId || isGeneratingAI) return;
    setIsGeneratingAI(true);
    setAiGenMessage(null);

    try {
      const targetConceptId = selectedConceptFilter !== 'ALL' ? selectedConceptFilter : null;
      const shouldReplaceSeeds = hasSeedInScope;
      const result = await apiClient.generateAIFlashcards(courseId, targetConceptId, 3, shouldReplaceSeeds);

      if (result && result.flashcards && result.flashcards.length > 0) {
        if (shouldReplaceSeeds) {
          await fetchDeck();
        } else {
          const existingIds = new Set(deck.map(c => c.id));
          const newCards = result.flashcards.filter(c => !existingIds.has(c.id));
          setDeck(prev => [...newCards, ...prev]);
          setCurrentIndex(0);
          setIsFlipped(false);
          setSessionCompleted(false);
          setDueOnlyFilter(false);
        }

        setAiGenMessage(`✓ Đã tạo và lưu ${result.flashcards.length} thẻ tiếng Việt bám sát giáo trình PDF!`);
        setTimeout(() => setAiGenMessage(null), 5000);
      }
    } catch (err) {
      console.error('Lỗi khi AI sinh Flashcard:', err);
      setAiGenMessage('Chưa thể tạo thẻ: ' + (err.message || 'Lỗi mạng'));
      setTimeout(() => setAiGenMessage(null), 5000);
    } finally {
      setIsGeneratingAI(false);
    }
  };

  // Delete card handler (persisted to DB)
  const handleDeleteCard = async (cardId, e) => {
    e.stopPropagation();
    if (!window.confirm('Bạn có chắc muốn xóa thẻ ghi nhớ này khỏi bộ bài?')) return;
    try {
      await apiClient.deleteFlashcard(courseId, cardId);
      setDeck(prev => prev.filter(c => c.id !== cardId));
      setIsFlipped(false);
    } catch (err) {
      alert('Lỗi xóa thẻ: ' + (err.message || 'Không thể xóa'));
    }
  };

  // Filter only hard cards to review
  const handleReviewOnlyHardCards = () => {
    if (sessionStats.hardCards.length === 0) return;
    const hardIds = new Set(sessionStats.hardCards.map(c => c.id));
    const onlyHard = deck.filter(c => hardIds.has(c.id));
    setDeck(onlyHard);
    setCurrentIndex(0);
    setIsFlipped(false);
    setSessionCompleted(false);
    setSessionStats({ easyCount: 0, goodCount: 0, hardCount: 0, hardCards: [] });
  };

  // Restart full deck review
  const handleRestartFullDeck = () => {
    setSelectedConceptFilter('ALL');
    setSelectedCategoryFilter('ALL');
    setDueOnlyFilter(false);
    fetchDeck();
    setCurrentIndex(0);
    setIsFlipped(false);
    setSessionCompleted(false);
    setSessionStats({ easyCount: 0, goodCount: 0, hardCount: 0, hardCards: [] });
  };

  // Category Badge Colors & Labels
  const categoryConfig = {
    DEFINITION: { label: 'Định nghĩa', color: 'cat-definition', icon: BookOpen },
    FORMULA: { label: 'Công thức', color: 'cat-formula', icon: Cpu },
    INTUITION: { label: 'Trực giác', color: 'cat-intuition', icon: Lightbulb },
    PITFALL: { label: 'Dễ nhầm', color: 'cat-pitfall', icon: ShieldAlert },
    APPLICATION: { label: 'Ứng dụng', color: 'cat-app', icon: BrainCircuit }
  };

  // Calculate Memory Retention / Recall Score
  const totalAnswers = sessionStats.easyCount + sessionStats.goodCount + sessionStats.hardCount;
  const retentionScore = totalAnswers > 0
    ? Math.round(((sessionStats.easyCount * 1.0 + sessionStats.goodCount * 0.7) / totalAnswers) * 100)
    : 0;

  let retentionRank = {
    title: 'Ghi nhớ rất tốt',
    color: 'text-emerald-400',
    desc: 'Bạn đã nhớ phần lớn thẻ trong lượt ôn này.'
  };
  if (retentionScore < 60) {
    retentionRank = {
      title: 'Nên ôn lại sớm',
      color: 'text-rose-400',
      desc: 'Một số thẻ còn khó. Hãy ôn lại theo lịch đã đặt.'
    };
  } else if (retentionScore < 80) {
    retentionRank = {
      title: 'Đang tiến bộ',
      color: 'text-amber-400',
      desc: 'Bạn đã nhớ nhiều thẻ; những thẻ còn khó cần thêm một lượt ôn.'
    };
  }
  if (totalAnswers === 0) {
    retentionRank = { title: 'Chưa đánh giá thẻ', color: 'text-sky-400', desc: 'Hãy lật thẻ và chọn mức độ ghi nhớ để xem kết quả.' };
  }

  if (loadingDeck) {
    return (
      <div className="flashcards-empty glass-panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '48px 24px' }}>
        <Loader2 size={32} className="spin-icon text-learning" />
        <p style={{ margin: 0, color: 'var(--muted)' }}>Đang tải bộ thẻ ghi nhớ từ cơ sở dữ liệu…</p>
      </div>
    );
  }

  if (deckError) {
    return (
      <div className="flashcards-empty glass-panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '40px 24px' }}>
        <AlertTriangle size={32} style={{ color: 'var(--gap)' }} />
        <p style={{ margin: 0 }}>{deckError}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={fetchDeck}>Thử lại</button>
      </div>
    );
  }

  if (!concepts || concepts.length === 0) {
    return (
      <div className="flashcards-empty glass-panel">
        <Layers size={40} className="text-learning mb-3" />
        <h4>Khóa học chưa có khái niệm nào để sinh Flashcard</h4>
        <p>Vui lòng nạp bài giảng PDF trong Cổng Giảng Viên để AI tự động trích xuất bộ thẻ ghi nhớ thông minh.</p>
      </div>
    );
  }

  return (
    <div className="flashcards-container">
      {/* =========================================================================
          TOP ACTION BAR & CONTROLS
          ========================================================================= */}
      <div className="flashcards-topbar glass-panel">
        <div className="topbar-left">
          <div className="icon-wrap learning-glow">
            <Layers size={20} className="text-learning" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="topbar-title">Thẻ ghi nhớ</h1>
              <span className="deck-total-badge font-mono">{filteredDeck.length} thẻ</span>
              {dueCount > 0 && (
                <span className="deck-total-badge due-badge font-mono">
                  {dueCount} cần ôn
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="topbar-actions-row">
          <div className="fc-mode-switch" role="group" aria-label="Chế độ xem thẻ">
            <button
              type="button"
              className={`fc-mode-btn ${viewMode === 'flip' ? 'active' : ''}`}
              aria-pressed={viewMode === 'flip'}
              onClick={() => setViewMode('flip')}
            >
              <RotateCw size={13} />
              <span>Lật thẻ</span>
            </button>
            <button
              type="button"
              className={`fc-mode-btn ${viewMode === 'sheet' ? 'active' : ''}`}
              aria-pressed={viewMode === 'sheet'}
              onClick={() => setViewMode('sheet')}
            >
              <BookOpen size={13} />
              <span>Sổ tay bài giảng</span>
            </button>
          </div>

          {/* AI Generator Button with live timer */}
          <button 
            className="btn btn-primary btn-sm ai-gen-btn"
            onClick={handleGenerateAIFlashcards}
            disabled={isGeneratingAI}
            title="Đọc các trang giáo trình PDF liên quan và trích xuất thêm thẻ mới"
          >
            {isGeneratingAI ? (
              <>
                <RefreshCw size={14} className="spin-icon" />
                <span>Đang trích xuất PDF… {(genElapsedMs / 1000).toFixed(1)}s</span>
              </>
            ) : (
              <>
                <Sparkles size={14} />
                <span>{hasSeedInScope ? 'Tạo lại thẻ chuẩn AI' : 'Tạo thêm từ PDF'}</span>
              </>
            )}
          </button>

          {/* Shuffle Button */}
          <button 
            className="btn btn-outline btn-sm" 
            onClick={handleShuffle} 
            title="Trộn ngẫu nhiên bộ thẻ"
          >
            <Shuffle size={14} />
            <span>Trộn thẻ</span>
          </button>
        </div>
      </div>

      {/* AI Notification Banner */}
      {aiGenMessage && (
        <div className="ai-notice-banner animate-fade-in">
          <span>{aiGenMessage}</span>
        </div>
      )}

      {/* =========================================================================
          FILTERS BAR (Concept, Category & Due Toggle)
          ========================================================================= */}
      <div className="flashcards-filters-bar glass-panel">
        <div className="filter-item">
          <Filter size={14} className="text-muted" />
          <span className="filter-label">Khái niệm</span>
          <select 
            value={selectedConceptFilter}
            onChange={(e) => {
              setSelectedConceptFilter(e.target.value);
              setCurrentIndex(0);
              setIsFlipped(false);
              setSessionCompleted(false);
            }}
            className="filter-select"
          >
            <option value="ALL">Tất cả khái niệm</option>
            {concepts.map(c => (
              <option key={c.id} value={c.id}>{c.code ? `[${c.code}] ` : ''}{c.name}</option>
            ))}
          </select>
        </div>

        <div className="filter-item">
          <span className="filter-label">Loại thẻ</span>
          <select 
            value={selectedCategoryFilter}
            onChange={(e) => {
              setSelectedCategoryFilter(e.target.value);
              setCurrentIndex(0);
              setIsFlipped(false);
              setSessionCompleted(false);
            }}
            className="filter-select"
          >
            <option value="ALL">Tất cả loại</option>
            <option value="DEFINITION">Định nghĩa</option>
            <option value="FORMULA">Công thức và Quy luật</option>
            <option value="INTUITION">Cơ chế và Trực giác</option>
            <option value="PITFALL">Điểm dễ nhầm</option>
            <option value="APPLICATION">Ứng dụng thực tế</option>
          </select>
        </div>

        <button
          type="button"
          className={`btn btn-sm ${dueOnlyFilter ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => {
            setDueOnlyFilter(prev => !prev);
            setCurrentIndex(0);
            setIsFlipped(false);
            setSessionCompleted(false);
          }}
          title="Chỉ lọc những thẻ đang đến hạn ôn tập hôm nay"
        >
          <Clock size={13} />
          <span>Đến hạn ({dueCount})</span>
        </button>

        <div className="filter-counter font-mono">
          {filteredDeck.length > 0 ? `${safeIndex + 1} / ${filteredDeck.length}` : '0 / 0'}
        </div>
      </div>

      {/* =========================================================================
          STAGE: STUDY SHEET (LIST) OR 3D FLIP FLASHCARD
          ========================================================================= */}
      {viewMode === 'sheet' && filteredDeck.length > 0 ? (
        <div className="fc-study-sheet">
          {filteredDeck.map((card, idx) => {
            const cfg = categoryConfig[card.category] || categoryConfig.DEFINITION;
            const CatIcon = cfg.icon;
            return (
              <article key={card.id} className="fc-sheet-card">
                <div className="fc-sheet-head">
                  <div className="fc-sheet-badges">
                    <span className="sheet-num font-mono">#{idx + 1}</span>
                    <span className={`category-pill ${cfg.color}`}>
                      <CatIcon size={12} />
                      <span>{cfg.label}</span>
                    </span>
                    <span className="sheet-concept-name">{card.concept_name}</span>
                  </div>
                  <div className="fc-sheet-meta">
                    <span className={`sheet-due-pill ${card.due_now !== false ? 'is-due' : ''}`}>
                      {card.due_now !== false ? 'Đến hạn ôn' : `Ôn sau ${card.interval_days || 1} ngày`}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setCurrentIndex(idx);
                        setIsFlipped(false);
                        setSessionCompleted(false);
                        setViewMode('flip');
                      }}
                    >
                      <RotateCw size={12} />
                      <span>Luyện thẻ này</span>
                    </button>
                    <button
                      type="button"
                      className="delete-card-btn"
                      onClick={(e) => handleDeleteCard(card.id, e)}
                      title="Xóa thẻ này"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="fc-sheet-question">
                  <CardMarkdown>{cleanText(card.front_title)}</CardMarkdown>
                </div>

                <div className="card-explanation-box">
                  <span className="sheet-section-kicker">Nội dung trọng tâm</span>
                  <div className="card-desc-text"><CardMarkdown>{cleanText(card.back_definition)}</CardMarkdown></div>
                </div>

                {((card.analogy && !isRedundantAnalogy(card)) || card.pitfall) && (
                  <div className="card-insights-grid">
                    {card.analogy && !isRedundantAnalogy(card) && (
                      <div className="insight-box analogy-box">
                        <div className="insight-header">
                          <Lightbulb size={14} className="text-amber-400" />
                          <span className="insight-label">Ví dụ thực tế</span>
                        </div>
                        <div className="insight-text"><CardMarkdown>{cleanText(card.analogy)}</CardMarkdown></div>
                      </div>
                    )}
                    {card.pitfall && (
                      <div className="insight-box pitfall-box">
                        <div className="insight-header">
                          <ShieldAlert size={14} className="text-rose-400" />
                          <span className="insight-label">Lưu ý dễ nhầm</span>
                        </div>
                        <div className="insight-text"><CardMarkdown>{cleanText(card.pitfall)}</CardMarkdown></div>
                      </div>
                    )}
                  </div>
                )}

                {card.source_excerpt && expandedExcerpts[card.id] && (
                  <div className="card-source-excerpt-box">
                    <span className="sheet-section-kicker">Trích đoạn nguyên văn từ giáo trình</span>
                    <p>“{card.source_excerpt}”</p>
                  </div>
                )}

                <div className="fc-sheet-footer">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {card.source_document_id ? (
                      <button
                        type="button"
                        className="citation-link-btn"
                        onClick={() => setPdfCitationTarget({
                          document_id: card.source_document_id,
                          filename: card.source_filename || 'Giáo trình.pdf',
                          page: card.source_page
                        })}
                      >
                        <FileText size={12} />
                        <span>Nguồn: {card.source_filename || 'Tài liệu'}{card.source_page != null ? ` · trang ${card.source_page}` : ''}</span>
                      </button>
                    ) : (
                      <span className="text-muted" style={{ fontSize: '0.75rem' }}>Kiến thức trong học phần</span>
                    )}
                    {card.source_excerpt && (
                      <button
                        type="button"
                        className="citation-link-btn excerpt-toggle-btn"
                        onClick={() => toggleExcerpt(card.id)}
                      >
                        <span>{expandedExcerpts[card.id] ? 'Ẩn trích đoạn gốc' : 'Xem trích đoạn gốc'}</span>
                      </button>
                    )}
                  </div>

                  {onNavigateToTab && onSelectConcept && (
                    <button
                      type="button"
                      className="citation-link-btn"
                      onClick={() => {
                        onSelectConcept(card.concept_id);
                        onNavigateToTab('tutor');
                      }}
                    >
                      <BookOpen size={12} />
                      <span>Đọc bài giảng khái niệm này</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : !sessionCompleted && currentCard ? (
        <div className="flashcard-stage">
          <div className="flashcard-stack">
            <div
              key={currentCard.id}
              className={`flashcard-3d ${isFlipped ? 'flipped' : ''}`}
              onClick={handleFlip}
            >
              {/* FRONT FACE */}
              <div className="card-face card-front" inert={isFlipped}>
                <div className="card-tag-row">
                  <div className="flex items-center gap-2">
                    {(() => {
                      const cfg = categoryConfig[currentCard.category] || categoryConfig.DEFINITION;
                      const CatIcon = cfg.icon;
                      return (
                        <span className={`category-pill ${cfg.color}`}>
                          <CatIcon size={12} />
                          <span>{cfg.label}</span>
                        </span>
                      );
                    })()}
                  </div>
                  <span className="card-code font-mono">{currentCard.concept_code || currentCard.code || 'THẺ'}</span>
                </div>

                <div className="card-body-center">
                  <span className="card-concept-sub">{currentCard.concept_name}</span>
                  <div className="card-front-title" role="heading" aria-level="2"><CardMarkdown>{cleanText(currentCard.front_title)}</CardMarkdown></div>
                </div>

                <div className="card-footer-info">
                  <span className="mastery-pill font-mono">
                    Nắm vững {Math.round((currentCard.mastery ?? 0) * 100)}%
                  </span>
                </div>
              </div>

              {/* BACK FACE */}
              <div className="card-face card-back" inert={!isFlipped}>
                <div className="card-tag-row">
                  <div className="flex items-center gap-2">
                    <span className="card-badge-answer">Đáp án</span>
                    {(() => {
                      const cfg = categoryConfig[currentCard.category] || categoryConfig.DEFINITION;
                      return (
                        <span className={`category-pill ${cfg.color}`}>
                          <span>{cfg.label}</span>
                        </span>
                      );
                    })()}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      className="delete-card-btn"
                      onClick={(e) => handleDeleteCard(currentCard.id, e)}
                      title="Xóa thẻ này"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="card-back-content" onClick={e => e.stopPropagation()}>
                  <h4 className="card-back-concept">{currentCard.concept_name}</h4>

                  {/* Core Lecture Explanation Box */}
                  <div className="card-explanation-box">
                    <div className="card-desc-text"><CardMarkdown>{cleanText(currentCard.back_definition)}</CardMarkdown></div>
                  </div>

                  {/* Always-visible Example & Pitfall Callouts */}
                  {((currentCard.analogy && !isRedundantAnalogy(currentCard)) || currentCard.pitfall) && (
                    <div className="card-insights-grid">
                      {currentCard.analogy && !isRedundantAnalogy(currentCard) && (
                        <div className="insight-box analogy-box">
                          <div className="insight-header">
                            <Lightbulb size={14} className="text-amber-400" />
                            <span className="insight-label">Ví dụ thực tế</span>
                          </div>
                          <div className="insight-text"><CardMarkdown>{cleanText(currentCard.analogy)}</CardMarkdown></div>
                        </div>
                      )}

                      {currentCard.pitfall && (
                        <div className="insight-box pitfall-box">
                          <div className="insight-header">
                            <ShieldAlert size={14} className="text-rose-400" />
                            <span className="insight-label">Lưu ý dễ nhầm</span>
                          </div>
                          <div className="insight-text"><CardMarkdown>{cleanText(currentCard.pitfall)}</CardMarkdown></div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Collapsible PDF Lecture Excerpt */}
                  {currentCard.source_excerpt && expandedExcerpts[currentCard.id] && (
                    <div className="card-source-excerpt-box" onClick={e => e.stopPropagation()}>
                      <span className="sheet-section-kicker">Trích đoạn nguyên văn từ giáo trình</span>
                      <p>“{currentCard.source_excerpt}”</p>
                    </div>
                  )}
                </div>

                <div className="card-back-footer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', textAlign: 'left' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {currentCard.source_document_id ? (
                      <button
                        type="button"
                        className="citation-link-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPdfCitationTarget({
                            document_id: currentCard.source_document_id,
                            filename: currentCard.source_filename || 'Giáo trình.pdf',
                            page: currentCard.source_page
                          });
                        }}
                        title="Mở trang giáo trình PDF gốc chứa nội dung này"
                      >
                        <FileText size={12} />
                        <span>
                          Nguồn: {currentCard.source_filename || 'Tài liệu'}{currentCard.source_page != null ? ` · trang ${currentCard.source_page}` : ''}
                        </span>
                      </button>
                    ) : (
                      <span>Kiến thức trong học phần</span>
                    )}
                    {currentCard.source_excerpt && (
                      <button
                        type="button"
                        className="citation-link-btn excerpt-toggle-btn"
                        onClick={(e) => toggleExcerpt(currentCard.id, e)}
                      >
                        <span>{expandedExcerpts[currentCard.id] ? 'Ẩn trích đoạn gốc' : 'Xem trích đoạn gốc'}</span>
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {onNavigateToTab && onSelectConcept && (
                      <button
                        type="button"
                        className="citation-link-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectConcept(currentCard.concept_id);
                          onNavigateToTab('tutor');
                        }}
                      >
                        <BookOpen size={12} />
                        <span>Đọc bài giảng đầy đủ</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleFlip();
                      }}
                    >
                      <RotateCw size={12} />
                      <span>Lật lại câu hỏi</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* =========================================================================
              CONTROLS & SPACED REPETITION FEEDBACK BUTTONS
              ========================================================================= */}
          <div className="stage-controls">
            <button 
              className="btn btn-secondary nav-arrow-btn" 
              onClick={handlePrev}
              disabled={safeIndex === 0}
              title="Quay lại thẻ trước (Phím ← hoặc <)"
            >
              <ChevronLeft size={16} />
              <span>Trước</span>
            </button>

            {isFlipped ? (
              <div className="srs-action-buttons">
                <button 
                  className="srs-btn srs-hard"
                  onClick={(e) => { e.stopPropagation(); handleRating('hard'); }}
                  title="Chưa nhớ rõ, cần ôn lại ngay ngày mai [Phím 1]"
                >
                  <AlertTriangle size={15} />
                  <span>Chưa nhớ <small>1 ngày</small></span>
                </button>

                <button 
                  className="srs-btn srs-good"
                  onClick={(e) => { e.stopPropagation(); handleRating('good'); }}
                  title="Nhớ tương đối, lên lịch ôn sau 3 ngày [Phím 2]"
                >
                  <Clock size={15} />
                  <span>Tạm ổn <small>3 ngày</small></span>
                </button>

                <button 
                  className="srs-btn srs-easy"
                  onClick={(e) => { e.stopPropagation(); handleRating('easy'); }}
                  title="Đã thuộc lòng vững vàng! +15% Mastery [Phím 3]"
                >
                  <CheckCircle2 size={15} />
                  <span>Đã nhớ <small>7 ngày</small></span>
                </button>
              </div>
            ) : (
              <button className="btn btn-primary btn-flip-prompt" onClick={handleFlip}>
                <Eye size={15} />
                <span>Xem đáp án</span>
              </button>
            )}

            <button 
              className="btn btn-secondary nav-arrow-btn" 
              onClick={handleNext}
              disabled={safeIndex === filteredDeck.length - 1}
              title="Chuyển sang thẻ tiếp theo (Phím → hoặc >)"
            >
              <span>Tiếp</span>
              <ChevronRight size={16} />
            </button>
          </div>

          <p className="keyboard-shortcuts-bar">Phím tắt: ← → chuyển thẻ · Space lật · 1–3 đánh giá</p>
        </div>
      ) : !sessionCompleted && filteredDeck.length === 0 ? (
        <div className="flashcards-empty glass-panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '44px 24px', textAlign: 'center' }}>
          <CheckCircle2 size={36} className="text-learning" />
          <h4 style={{ margin: 0 }}>{dueOnlyFilter ? 'Bạn đã ôn xong toàn bộ thẻ đến hạn hôm nay!' : 'Chưa có thẻ nào khớp với bộ lọc hiện tại'}</h4>
          <p style={{ margin: 0, color: 'var(--muted)', maxWidth: '460px' }}>
            {dueOnlyFilter
              ? 'Bạn đã hoàn tất các thẻ đến hạn. Có thể xem toàn bộ thẻ hoặc tạo thẻ mới.'
              : 'Hãy đổi bộ lọc hoặc tạo thêm thẻ từ giáo trình.'}
          </p>
          <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
            {dueOnlyFilter && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDueOnlyFilter(false)}>
                Xem tất cả thẻ ({deck.length})
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerateAIFlashcards} disabled={isGeneratingAI}>
              <Sparkles size={14} />
              <span>Tạo thẻ từ giáo trình</span>
            </button>
          </div>
        </div>
      ) : (
        /* =========================================================================
            COMPREHENSIVE SESSION EVALUATION & PEDAGOGICAL ANALYTICS
            ========================================================================= */
        <div className="session-complete-card glass-panel card-3d-tilt animate-fade-in">
          <div className="eval-header-row">
            <div className="eval-award-box">
              <Award size={48} className="text-yellow-400" />
            </div>
            <div>
              <span className="eval-badge">KẾT QUẢ ÔN TẬP</span>
              <h2 className="eval-main-title">{retentionRank.title}</h2>
              <p className="eval-desc-text">{retentionRank.desc}</p>
            </div>
          </div>

          {/* Metric KPI Grid */}
          <div className="eval-kpi-grid">
            <div className="eval-kpi-card glass-panel">
              <span className="kpi-label">Mức nhớ tự đánh giá</span>
              <div className="kpi-score font-mono text-emerald-400">
                {retentionScore}%
              </div>
            </div>

            <div className="eval-kpi-card glass-panel">
              <span className="kpi-label">Thẻ đã đánh giá</span>
              <div className="kpi-score font-mono text-accent">
                {totalAnswers}
              </div>
            </div>

            <div className="eval-kpi-card glass-panel">
              <span className="kpi-label">Thẻ cần ôn lại</span>
              <div className="kpi-score font-mono text-sky-400">
                {sessionStats.hardCount}
              </div>
            </div>
          </div>

          {/* Breakdown Feedback Bar */}
          <div className="eval-breakdown-box glass-panel">
            <h4 className="breakdown-title">Bạn đã đánh giá</h4>
            <div className="breakdown-pills-row">
              <div className="breakdown-pill pill-easy">
                <CheckCircle2 size={16} className="text-emerald-400" />
                <span>Đã nhớ: <strong>{sessionStats.easyCount}</strong></span>
              </div>
              <div className="breakdown-pill pill-good">
                <Clock size={16} className="text-amber-400" />
                <span>Tạm ổn: <strong>{sessionStats.goodCount}</strong></span>
              </div>
              <div className="breakdown-pill pill-hard">
                <AlertTriangle size={16} className="text-rose-400" />
                <span>Chưa nhớ: <strong>{sessionStats.hardCount}</strong></span>
              </div>
            </div>
          </div>

          {/* Weak Concepts List (Hard Cards) */}
          {sessionStats.hardCards.length > 0 && (
            <div className="weak-concepts-section glass-panel">
              <div className="flex items-center gap-2 mb-2">
                <ShieldAlert size={16} className="text-rose-400" />
                <h5 className="font-bold text-rose-300">Nên ôn lại</h5>
              </div>
              <p className="text-xs text-muted mb-3">
                Những thẻ bạn chọn “Chưa nhớ” có thể ôn riêng hoặc luyện thêm bằng bài tập.
              </p>
              <div className="weak-concepts-list">
                {sessionStats.hardCards.map(c => (
                  <div key={c.id} className="weak-concept-item">
                    <span className="weak-concept-name font-bold">{c.concept_name}</span>
                    <span className="weak-concept-title text-muted text-xs">— {c.front_title}</span>
                    <div className="weak-actions-row">
                      {onNavigateToTab && onSelectConcept && (
                        <>
                          <button 
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              onSelectConcept(c.concept_id);
                              onNavigateToTab('quiz');
                            }}
                          >
                            <span>Luyện Quiz</span>
                          </button>
                          <button 
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              onSelectConcept(c.concept_id);
                              onNavigateToTab('tutor');
                            }}
                          >
                            <span>Hỏi Gia Sư</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Row */}
          <div className="eval-actions-row">
            {sessionStats.hardCards.length > 0 && (
              <button 
                className="btn btn-secondary"
                onClick={handleReviewOnlyHardCards}
              >
                <AlertTriangle size={15} className="text-rose-400" />
                <span>Ôn {sessionStats.hardCards.length} thẻ khó</span>
              </button>
            )}

            <button 
              className="btn btn-primary"
              onClick={handleRestartFullDeck}
            >
              <RotateCw size={15} />
              <span>Ôn lại toàn bộ</span>
            </button>

            {onNavigateToTab && (
              <button 
                className="btn btn-outline"
                onClick={() => onNavigateToTab('dashboard')}
              >
                <span>Về kế hoạch học</span>
              </button>
            )}
          </div>
        </div>
      )}

      <PdfCitationModal
        citation={pdfCitationTarget}
        courseId={courseId}
        onClose={() => setPdfCitationTarget(null)}
      />

      {/* =========================================================================
          STYLES (Scoped to FlashcardsView)
          ========================================================================= */}

    </div>
  );
}
