import React, { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { 
  BrainCircuit, 
  Sparkles, 
  Send, 
  Award, 
  HelpCircle, 
  CheckCircle2, 
  AlertCircle, 
  RotateCcw, 
  BookOpen,
  Layers,
  ChevronRight,
  Flame,
  FileText,
  Square,
  Clock,
  ShieldCheck,
  MessageSquare,
  RefreshCw,
  ArrowRight
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { apiClient } from '../../api/client';
import LectureStudio from './LectureStudio';
import PdfCitationModal from '../Common/PdfCitationModal';

const TutorAnswer = lazy(() => import('./TutorAnswer'));

const answerOrigins = {
  reference: 'Giải thích có sẵn trong LearnOS',
  course: 'Nội dung từ khóa học',
  gemini: 'Gia sư AI · Có dẫn chứng tài liệu',
  limited: 'Tạm thời chưa có câu trả lời',
};

export default function TutorView({ 
  courseId,
  concepts = [], 
  selectedConceptId, 
  onSelectConcept,
  learnerStates = [], 
  onStateUpdated,
  currentUser,
  onNavigateToTab
}) {
  const getDefaultGreeting = (concept) => ({
    role: 'assistant',
    content: concept ? `Bạn muốn mình giải thích phần nào của **${concept.name}**?` : 'Bạn muốn trao đổi về điều gì?',
    greeting: true
  });

  const userId = currentUser?.id || 'guest';
  const getStorageKey = (cId) => (cId ? `learnos_tutor_msgs_${userId}_${cId}` : null);

  const loadMessages = (cId, conceptObj) => {
    if (!cId) return [getDefaultGreeting(conceptObj)];
    try {
      const key = getStorageKey(cId);
      if (key) {
        const saved = localStorage.getItem(key);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch (e) {
      console.error('Error loading saved messages:', e);
    }
    return [getDefaultGreeting(conceptObj)];
  };

  const saveMessages = (cId, msgs) => {
    if (!cId || !msgs || msgs.length === 0) return;
    try {
      const key = getStorageKey(cId);
      if (key) {
        localStorage.setItem(key, JSON.stringify(msgs));
      }
    } catch (e) {
      console.error('Error saving messages:', e);
    }
  };

  const initialConceptId = selectedConceptId || (concepts[0]?.id || '');
  const [currentConceptId, setCurrentConceptId] = useState(initialConceptId);
  const [activeMode, setActiveMode] = useState('lecture'); // 'lecture', 'chat', or 'feynman'

  // Chat State initialized from localStorage if available
  const [messages, setMessages] = useState(() => {
    const initialConcept = concepts.find(c => c.id === initialConceptId) || concepts[0];
    return loadMessages(initialConceptId, initialConcept);
  });

  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [streamStatus, setStreamStatus] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [chatError, setChatError] = useState('');
  const [pdfCitationTarget, setPdfCitationTarget] = useState(null);
  const chatBottomRef = useRef(null);
  const loadedConceptIdRef = useRef(initialConceptId);
  const abortControllerRef = useRef(null);

  // Feynman State
  const [teachBackText, setTeachBackText] = useState('');
  const [isGrading, setIsGrading] = useState(false);
  const [gradingResult, setGradingResult] = useState(null);
  const [feynmanError, setFeynmanError] = useState('');
  const [feynmanVariant, setFeynmanVariant] = useState(0);
  const [feynmanPromptData, setFeynmanPromptData] = useState(null);
  const [loadingFeynmanPrompt, setLoadingFeynmanPrompt] = useState(false);

  // Multi-Agent Dialogue Knowledge Tracing State
  const [probeData, setProbeData] = useState(null);
  const [probeVariant, setProbeVariant] = useState(0);
  const [loadingProbe, setLoadingProbe] = useState(false);
  const [probeError, setProbeError] = useState('');
  const [probeAnswer, setProbeAnswer] = useState('');
  const [isEvaluatingProbe, setIsEvaluatingProbe] = useState(false);
  const [probeEvalResult, setProbeEvalResult] = useState(null);

  // Sync currentConceptId when props change
  useEffect(() => {
    if (selectedConceptId && selectedConceptId !== currentConceptId) {
      setCurrentConceptId(selectedConceptId);
    } else if (!currentConceptId && concepts.length > 0) {
      const firstId = concepts[0].id;
      setCurrentConceptId(firstId);
      if (onSelectConcept) onSelectConcept(firstId);
    }
  }, [selectedConceptId, concepts, currentConceptId, onSelectConcept]);

  // Load messages whenever currentConceptId changes (without overwriting!)
  useEffect(() => {
    if (!currentConceptId) return;
    if (loadedConceptIdRef.current !== currentConceptId) {
      loadedConceptIdRef.current = currentConceptId;
      const c = concepts.find(item => item.id === currentConceptId) || concepts[0];
      setMessages(loadMessages(currentConceptId, c));
      setChatError('');
      setInputMessage('');
    }
  }, [currentConceptId, concepts]);

  useEffect(() => {
    const area = chatBottomRef.current?.parentElement;
    if (!area) return;
    const rows = area.querySelectorAll('.chat-bubble-row');
    const row = rows[rows.length - 1];
    if (!isSending && row?.classList.contains('assistant-row') && row.offsetHeight > area.clientHeight - 32) {
      area.scrollTop += row.getBoundingClientRect().top - area.getBoundingClientRect().top - 12;
    } else {
      area.scrollTop = area.scrollHeight;
    }
  }, [messages, activeMode, streamingText, isSending]);

  useEffect(() => {
    if (!isSending && !isGrading && !isEvaluatingProbe) return undefined;
    const started = performance.now();
    setElapsedMs(0);
    const id = setInterval(() => {
      setElapsedMs(performance.now() - started);
    }, 100);
    return () => clearInterval(id);
  }, [isSending, isGrading, isEvaluatingProbe]);

  useEffect(() => () => {
    abortControllerRef.current?.abort();
  }, []);

  const handleResetChat = () => {
    const c = concepts.find(item => item.id === currentConceptId) || concepts[0];
    if (window.confirm(`Bạn có chắc muốn xóa lịch sử trao đổi với Gia sư AI về khái niệm "${c?.name || ''}" để bắt đầu lại từ đầu không?`)) {
      const fresh = [getDefaultGreeting(c)];
      setMessages(fresh);
      setChatError('');
      setInputMessage('');
      saveMessages(currentConceptId, fresh);
    }
  };

  const currentConcept = concepts.find(c => c.id === currentConceptId) || concepts[0];
  const currentState = learnerStates.find(s => s.concept_id === currentConceptId) || {
    effective_mastery: 0.1,
    raw_mastery: 0.1
  };
  const mastery = currentState.effective_mastery || 0;

  // Determine active strategy
  let strategyLabel = 'Trực quan & Ví dụ';
  let strategyBadgeClass = 'badge-decay';
  if (mastery >= 0.75) {
    strategyLabel = 'Mở rộng & Ngoại lệ';
    strategyBadgeClass = 'badge-mastered';
  } else if (mastery >= 0.40) {
    strategyLabel = 'Gợi mở từng bước';
    strategyBadgeClass = 'badge-learning';
  }

  const getLocalFeynmanPrompt = (conceptName, variantIdx) => {
    const name = conceptName || 'khái niệm này';
    const presets = [
      {
        angle_label: 'Giải thích cho người mới',
        prompt_text: `Hãy giải thích **${name}** cho một người chưa từng học môn này bằng lời dễ hiểu, kèm một ví dụ gần gũi.`,
        placeholder: `Ví dụ: Có thể hình dung ${name} giống như việc…`,
      },
      {
        angle_label: 'Cơ chế từng bước',
        prompt_text: `Trình bày ngắn gọn cách **${name}** hoạt động qua các bước chính và giải thích vì sao cách làm này giải quyết được bài toán.`,
        placeholder: `Bước 1 là… Sau đó ${name} xử lý bằng cách…`,
      },
      {
        angle_label: 'Lỗi dễ nhầm & cách tránh',
        prompt_text: `Nếu một bạn mới học hiểu sai hoặc áp dụng máy móc **${name}**, lỗi nào dễ xảy ra nhất và làm sao tránh? Nêu một tình huống minh họa.`,
        placeholder: `Lỗi hay gặp nhất khi dùng ${name} là…`,
      },
      {
        angle_label: 'So sánh & điều kiện áp dụng',
        prompt_text: `Khi nào nên dùng **${name}** và khi nào không phù hợp? Hãy so sánh ngắn với một cách tiếp cận hoặc khái niệm liên quan.`,
        placeholder: `Nên chọn ${name} trong trường hợp… Ngược lại, nếu…`,
      },
    ];
    return presets[Math.abs(variantIdx) % presets.length];
  };

  useEffect(() => {
    setFeynmanVariant(0);
    setFeynmanPromptData(null);
    setGradingResult(null);
    setFeynmanError('');
  }, [currentConceptId]);

  const activeFeynmanPrompt = feynmanPromptData || getLocalFeynmanPrompt(currentConcept?.name, feynmanVariant);

  const handleRotateFeynmanPrompt = async () => {
    if (!currentConceptId || loadingFeynmanPrompt || isGrading) return;
    const nextVariant = feynmanVariant + 1;
    const prevPrompt = activeFeynmanPrompt?.prompt_text || '';
    setFeynmanVariant(nextVariant);
    // Đổi ngay sang góc tiếp cận tiếp theo để phản hồi tức thì, đồng thời gọi backend sinh tình huống AI nếu khả dụng
    const instantLocal = getLocalFeynmanPrompt(currentConcept?.name, nextVariant);
    setFeynmanPromptData(instantLocal);
    setGradingResult(null);
    setFeynmanError('');
    setLoadingFeynmanPrompt(true);
    try {
      const data = await apiClient.getFeynmanPrompt(currentConceptId, {
        variant: nextVariant,
        excludePrompt: prevPrompt,
        useAi: true,
      });
      if (data?.prompt_text) {
        setFeynmanPromptData(data);
      }
    } catch {
      // Giữ nguyên đề bài vừa xoay vòng cục bộ nếu backend/AI đang offline
    } finally {
      setLoadingFeynmanPrompt(false);
    }
  };

  const handleStopStream = () => {
    abortControllerRef.current?.abort();
  };

  async function sendMessage(text) {
    const userMsg = text.trim();
    if (!userMsg || isSending || !currentConceptId) return;

    const conceptId = currentConceptId;
    const history = messages.filter(msg => !msg.greeting && !msg.error).slice(-8);
    const updatedWithUser = [...messages, { role: 'user', content: userMsg }];
    setInputMessage('');
    setChatError('');
    setStreamingText('');
    setStreamStatus('Đang gửi câu hỏi…');
    setMessages(updatedWithUser);
    setIsSending(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const startedAt = performance.now();
    let collectedText = '';
    let finalMeta = null;

    try {
      await apiClient.tutorChatStream(
        {
          concept_id: conceptId,
          message: userMsg,
          conversation_history: history.map(msg => ({ ...msg, content: msg.content.slice(0, 12000) })),
        },
        {
          signal: controller.signal,
          onEvent: (event) => {
            if (loadedConceptIdRef.current !== conceptId) return;
            if (event.type === 'status') {
              setStreamStatus(event.label || 'Đang xử lý…');
            } else if (event.type === 'delta') {
              collectedText += event.text || '';
              setStreamingText(collectedText);
              setStreamStatus('Đang phản hồi trực tiếp…');
            } else if (event.type === 'done') {
              finalMeta = event;
            } else if (event.type === 'error') {
              throw new Error(event.message || 'Lỗi luồng phản hồi.');
            }
          }
        }
      );

      const totalSec = ((performance.now() - startedAt) / 1000).toFixed(1);
      const updated = [...updatedWithUser, {
        role: 'assistant',
        content: collectedText.trim() || 'Mình đã tiếp nhận câu hỏi nhưng chưa nhận được nội dung phản hồi.',
        origin: finalMeta?.answer_source,
        citations: finalMeta?.citations || [],
        followups: finalMeta?.suggested_followups || [],
        elapsedSec: totalSec,
      }];
      saveMessages(conceptId, updated);
      if (loadedConceptIdRef.current === conceptId) setMessages(updated);
    } catch (err) {
      if (err.name === 'AbortError') {
        if (collectedText.trim() && loadedConceptIdRef.current === conceptId) {
          const totalSec = ((performance.now() - startedAt) / 1000).toFixed(1);
          const updated = [...updatedWithUser, {
            role: 'assistant',
            content: collectedText.trim() + '\n\n*(Đã dừng phản hồi theo yêu cầu)*',
            origin: 'gemini',
            citations: [],
            followups: [],
            elapsedSec: totalSec,
          }];
          saveMessages(conceptId, updated);
          setMessages(updated);
        }
      } else if (loadedConceptIdRef.current === conceptId) {
        setMessages(messages);
        setInputMessage(userMsg);
        setChatError(err.message);
      }
    } finally {
      abortControllerRef.current = null;
      setStreamingText('');
      setStreamStatus('');
      setIsSending(false);
    }
  }

  // Handle Submit Teach-Back
  const handleSubmitTeachBack = async () => {
    if (!teachBackText.trim() || isGrading) return;

    setIsGrading(true);
    setGradingResult(null);
    setFeynmanError('');

    try {
      const result = await apiClient.submitTeachBack({
        user_id: currentUser?.id,
        concept_id: currentConceptId,
        student_explanation: teachBackText.trim(),
        task_prompt: activeFeynmanPrompt?.prompt_text || ''
      });

      setGradingResult(result);

      if (result.passed_threshold) {
        try {
          confetti({
            particleCount: 80,
            spread: 70,
            origin: { y: 0.6 }
          });
        } catch (e) {}
      }

      if (onStateUpdated) onStateUpdated();
    } catch (err) {
      console.error('Lỗi chấm Feynman:', err);
      setFeynmanError(err.message || 'Không thể chấm bài Feynman lúc này. Vui lòng thử lại.');
    } finally {
      setIsGrading(false);
    }
  };

  // Load Multi-Agent Dialogue KT Probe
  const loadDialogueProbe = async (targetConceptId, { rotate = false } = {}) => {
    const cid = targetConceptId || currentConceptId;
    if (!cid) return;
    const nextVariant = rotate ? probeVariant + 1 : 0;
    const excludeQuestion = rotate ? (probeData?.probe_question || '') : '';
    if (rotate) setProbeVariant(nextVariant);
    else setProbeVariant(0);
    setLoadingProbe(true);
    setProbeError('');
    setProbeEvalResult(null);
    try {
      const data = await apiClient.getDialogueProbe(cid, { excludeQuestion, variant: nextVariant });
      setProbeData(data);
    } catch (err) {
      setProbeError(err.message || 'Không thể khởi tạo câu hỏi vấn đáp.');
    } finally {
      setLoadingProbe(false);
    }
  };

  useEffect(() => {
    if (activeMode === 'probe' && currentConceptId) {
      loadDialogueProbe(currentConceptId);
      setProbeAnswer('');
    }
  }, [activeMode, currentConceptId]);

  const handleSubmitDialogueKT = async () => {
    if (!probeData?.probe_question || !probeAnswer.trim() || isEvaluatingProbe) return;
    setIsEvaluatingProbe(true);
    setProbeError('');
    setProbeEvalResult(null);
    try {
      const res = await apiClient.submitDialogueKT({
        user_id: currentUser?.id,
        concept_id: currentConceptId,
        probe_question: probeData.probe_question,
        student_answer: probeAnswer.trim()
      });
      setProbeEvalResult(res);
      if (res.calibrated_is_correct && res.delta_boost > 0) {
        try {
          confetti({ particleCount: 55, spread: 60, origin: { y: 0.65 } });
        } catch (e) {}
      }
      if (onStateUpdated) onStateUpdated();
    } catch (err) {
      setProbeError(err.message || 'Không thể thẩm định câu trả lời vấn đáp.');
    } finally {
      setIsEvaluatingProbe(false);
    }
  };

  const handleContinueFollowupProbe = () => {
    if (!probeEvalResult?.followup_probe) return;
    setProbeData((prev) => ({
      ...(prev || {}),
      current_mastery: probeEvalResult.new_mastery,
      probe_question: probeEvalResult.followup_probe,
      administrator_plan:
        'Administrator Agent chuyển sang câu hỏi truy vấn tầng tiếp theo dựa trên kết quả thẩm định vừa rồi của Judger và Critic.'
    }));
    setProbeAnswer('');
    setProbeEvalResult(null);
  };

  return (
    <div className="tutor-container">
      {/* Header Bar */}
      <div className="tutor-header glass-panel">
        <div className="header-concept-group">
          <BrainCircuit className="concept-icon" size={20} />
          <div>
            <div className="concept-select-row">
              <span className="concept-label">Chủ đề</span>
              <select 
                className="tutor-concept-select" aria-label="Chọn chủ đề thảo luận" disabled={isSending}
                value={currentConceptId}
                onChange={(e) => {
                  const newId = e.target.value;
                  setCurrentConceptId(newId);
                  if (onSelectConcept) onSelectConcept(newId);
                }}
              >
                {concepts.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.code ? ` (${c.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="strategy-indicator-row">
              <span className="mastery-indicator font-mono">
                Nắm vững {Math.round(mastery * 100)}%
              </span>
              {activeMode !== 'chat' && <span className={`badge ${strategyBadgeClass}`}>{strategyLabel}</span>}
            </div>
          </div>
        </div>

        <div className="tutor-header-right">
          {activeMode === 'chat' && (
            <button 
              className="btn btn-secondary btn-sm"
              onClick={handleResetChat} disabled={isSending}
              title="Xóa lịch sử chat của khái niệm này để bắt đầu lại"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', fontSize: '12px' }}
            >
              <RotateCcw size={13} />
              <span>Làm mới hội thoại</span>
            </button>
          )}

          {/* Mode Switcher */}
          <div className="mode-toggle">
            <button 
              className={`mode-btn ${activeMode === 'lecture' ? 'active' : ''}`}
              onClick={() => setActiveMode('lecture')}
            >
              <BookOpen size={15} />
              <span>Bài giảng</span>
            </button>
            <button 
              className={`mode-btn ${activeMode === 'chat' ? 'active' : ''}`}
              onClick={() => setActiveMode('chat')}
            >
              <BrainCircuit size={15} />
              <span>Hỏi gia sư</span>
            </button>
            <button 
              className={`mode-btn ${activeMode === 'probe' ? 'active' : ''}`}
              onClick={() => setActiveMode('probe')}
              title="Vấn đáp kiểm tra mức độ hiểu bài"
            >
              <MessageSquare size={15} />
              <span>Vấn đáp chẩn đoán</span>
            </button>
            <button 
              className={`mode-btn ${activeMode === 'feynman' ? 'active' : ''}`}
              onClick={() => setActiveMode('feynman')}
            >
              <Sparkles size={15} />
              <span>Giải thích lại</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Pane */}
      {activeMode === 'lecture' ? (
        <LectureStudio 
          conceptId={currentConceptId}
          conceptName={currentConcept?.name || ''}
          onStateUpdated={onStateUpdated}
          currentUser={currentUser}
          onNavigateToTab={onNavigateToTab}
          onOpenChat={() => setActiveMode('chat')}
        />
      ) : activeMode === 'chat' ? (
        /* CHAT INTERFACE */
        <div className="chat-window glass-panel">
          <div className="chat-messages-area">
            {messages.map((msg, idx) => (
              <div key={idx} className={`chat-bubble-row ${msg.role === 'user' ? 'user-row' : 'assistant-row'}`}>
                {msg.role === 'assistant' && (
                  <div className="assistant-avatar">
                    <BrainCircuit size={16} />
                  </div>
                )}
                <div className={`chat-bubble ${msg.role === 'user' ? 'user-bubble' : 'assistant-bubble'}`}>
                  {(answerOrigins[msg.origin] || msg.elapsedSec) && (
                    <div className="tutor-meta-row">
                      {answerOrigins[msg.origin] ? <span className="tutor-answer-origin">{answerOrigins[msg.origin]}</span> : <span />}
                      {msg.elapsedSec && <span className="tutor-elapsed-pill">{msg.elapsedSec}s</span>}
                    </div>
                  )}
                  {msg.role === 'assistant'
                    ? <Suspense fallback={<p className="bubble-text">{msg.content}</p>}><TutorAnswer content={msg.content} /></Suspense>
                    : <p className="bubble-text">{msg.content}</p>}
                  {msg.citations?.length > 0 && (
                    <div className="tutor-citations">
                      <strong>Nguồn tài liệu (nhấn để mở trang PDF gốc)</strong>
                      <div className="tutor-citations-list">
                        {msg.citations.map(source => (
                          <button
                            type="button"
                            key={`${source.document_id}-${source.page}-${source.number}`}
                            className="citation-link-btn"
                            onClick={() => setPdfCitationTarget(source)}
                            title={`Mở ${source.filename}${source.page != null ? ` tại trang ${source.page}` : ''}`}
                          >
                            <FileText size={12} />
                            <span>
                              [{source.number}] {source.filename}{source.page != null ? ` · trang ${source.page}` : ''}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {!isSending && messages.at(-1)?.followups?.length > 0 && (
              <div className="tutor-followups" aria-label="Câu hỏi tiếp theo">
                {messages.at(-1).followups.map(question => (
                  <button type="button" key={question} onClick={() => sendMessage(question)}>{question}</button>
                ))}
              </div>
            )}
            {isSending && (
              <div className="chat-bubble-row assistant-row" role="status" aria-live="polite">
                <div className="assistant-avatar pulse">
                  <BrainCircuit size={16} />
                </div>
                <div className="chat-bubble assistant-bubble">
                  <div className="tutor-stream-status">
                    <Clock size={13} />
                    <span>{streamStatus || 'Đang xử lý…'}</span>
                    <span>· {(elapsedMs / 1000).toFixed(1)}s</span>
                  </div>
                  {streamingText ? (
                    <div className="streaming-content-wrap">
                      <Suspense fallback={<p className="bubble-text">{streamingText}</p>}>
                        <TutorAnswer content={streamingText} />
                      </Suspense>
                      <span className="stream-cursor" aria-hidden="true" />
                    </div>
                  ) : (
                    <p className="bubble-text" style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>
                      Đang tìm đoạn trích khớp với câu hỏi và khởi tạo luồng trả lời…
                    </p>
                  )}
                </div>
              </div>
            )}
            <div ref={chatBottomRef} />
          </div>

          {chatError && <p className="tutor-chat-error" role="alert">{chatError}</p>}
          <form className="chat-input-bar" onSubmit={event => { event.preventDefault(); sendMessage(inputMessage); }}>
            <input 
              type="text"
              placeholder="Viết câu hỏi…"
              aria-label="Câu hỏi cho gia sư"
              maxLength={4000}
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              disabled={isSending}
              className="chat-input"
            />
            {isSending ? (
              <button
                type="button"
                className="btn btn-secondary send-btn"
                onClick={handleStopStream}
                title="Dừng luồng trả lời"
              >
                <Square size={14} />
                <span>Dừng ({(elapsedMs / 1000).toFixed(1)}s)</span>
              </button>
            ) : (
              <button 
                type="submit" 
                className="btn btn-primary send-btn"
                disabled={!currentConceptId || !inputMessage.trim()}
              >
                <Send size={15} />
                <span>Gửi</span>
              </button>
            )}
          </form>
        </div>
      ) : activeMode === 'probe' ? (
        /* MULTI-AGENT CONVERSATIONAL KNOWLEDGE TRACING */
        <div className="probe-window">
          <div className="probe-card glass-panel">
            <div className="probe-header-row">
              <div>
                <div className="probe-kicker-row">
                  <span className="probe-arch-pill font-mono">Kiểm tra hiểu sâu</span>
                  {probeData?.probe_tier_label && (
                    <span className="probe-tier-pill">{probeData.probe_tier_label}</span>
                  )}
                </div>
                <h3 className="prompt-title">Vấn đáp chẩn đoán</h3>
                <p className="probe-subtitle">
                  Trả lời tự luận ngắn để hệ thống kiểm tra độ hiểu thực chất và cập nhật tiến độ.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => loadDialogueProbe(currentConceptId, { rotate: true })}
                disabled={loadingProbe || isEvaluatingProbe}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}
              >
                <RefreshCw size={13} className={loadingProbe ? 'probe-spin' : ''} />
                <span>Đổi câu vấn đáp</span>
              </button>
            </div>

            {loadingProbe ? (
              <div className="probe-loading-box">
                <RefreshCw size={15} className="probe-spin" />
                <span>Đang chuẩn bị câu hỏi phù hợp với mức nắm vững hiện tại…</span>
              </div>
            ) : probeData ? (
              <>
                <div className="probe-question-box">
                  <div className="probe-question-text">
                    <Suspense fallback={<p>{probeData.probe_question}</p>}>
                      <TutorAnswer content={probeData.probe_question || ''} />
                    </Suspense>
                  </div>
                </div>

                <div className="teachback-input-wrapper">
                  <textarea
                    className="teachback-textarea"
                    rows={5}
                    placeholder="Trình bày cách hiểu, cơ chế hoạt động, điều kiện áp dụng hoặc ví dụ minh họa bằng lời của bạn…"
                    value={probeAnswer}
                    onChange={(e) => setProbeAnswer(e.target.value)}
                    disabled={isEvaluatingProbe}
                  />
                  <div className="textarea-footer">
                    <span className="char-count font-mono">
                      {probeAnswer.trim() ? probeAnswer.trim().split(/\s+/).length : 0} từ · {probeAnswer.length} ký tự
                    </span>
                    <button
                      type="button"
                      className="btn btn-accent"
                      onClick={handleSubmitDialogueKT}
                      disabled={!probeAnswer.trim() || probeAnswer.trim().length < 3 || isEvaluatingProbe}
                    >
                      {isEvaluatingProbe
                        ? `Đang thẩm định câu trả lời… (${(elapsedMs / 1000).toFixed(1)}s)`
                        : 'Gửi câu trả lời và Cập nhật tiến độ'}
                    </button>
                  </div>
                </div>
              </>
            ) : null}

            {probeError && <p className="tutor-chat-error" role="alert">{probeError}</p>}
          </div>

          {probeEvalResult && (
            <div className={`rubric-result-card glass-panel animate-fade-in ${probeEvalResult.calibrated_is_correct ? 'pass-result' : 'fail-result'}`}>
              <div className="probe-result-top">
                <div>
                  <span className="probe-arch-pill font-mono">Kết quả đánh giá</span>
                  <h4 className="probe-verdict-title">{probeEvalResult.demonstrated_label}</h4>
                </div>
                <div className="probe-mastery-delta font-mono">
                  <span>Tiến độ: {Math.round((probeEvalResult.previous_mastery || 0) * 100)}%</span>
                  <ArrowRight size={14} />
                  <strong className={probeEvalResult.delta_boost >= 0 ? 'text-mastered' : 'text-decay'}>
                    {Math.round((probeEvalResult.new_mastery || 0) * 100)}% ({probeEvalResult.delta_boost >= 0 ? '+' : ''}
                    {(probeEvalResult.delta_boost * 100).toFixed(1)}%)
                  </strong>
                </div>
              </div>

              {/* Evaluation Trace */}
              {probeEvalResult.agent_trace && (
                <div className="agent-trace-grid">
                  <div className="agent-trace-card">
                    <span className="agent-step-label font-mono">1. Định hướng câu hỏi</span>
                    <p>{probeEvalResult.agent_trace.administrator_directive}</p>
                  </div>
                  <div className="agent-trace-card">
                    <span className="agent-step-label font-mono">
                      2. Đánh giá ban đầu
                    </span>
                    <p>{probeEvalResult.agent_trace.judger_observation}</p>
                  </div>
                  <div className="agent-trace-card critic-card">
                    <div className="critic-head-row">
                      <span className="agent-step-label font-mono">3. Kiểm tra chéo</span>
                      <span className={`critic-decision-pill ${probeEvalResult.agent_trace.critic_decision === 'CALIBRATED_DOWN' ? 'calibrated-down' : 'approved'} font-mono`}>
                        {probeEvalResult.agent_trace.critic_decision === 'CALIBRATED_DOWN'
                          ? 'Hiệu chỉnh giảm'
                          : probeEvalResult.agent_trace.critic_decision === 'CALIBRATED_UP'
                            ? 'Hiệu chỉnh tăng'
                            : 'Đồng thuận'}
                      </span>
                    </div>
                    <p>{probeEvalResult.agent_trace.critic_rationale}</p>
                  </div>
                </div>
              )}

              <div className="feedback-box strengths-box">
                <h5 className="fb-title text-mastered">Nhận xét và gợi ý cải thiện:</h5>
                <div className="fb-text">
                  <Suspense fallback={<p>{probeEvalResult.pedagogical_feedback}</p>}>
                    <TutorAnswer content={probeEvalResult.pedagogical_feedback || ''} />
                  </Suspense>
                </div>
              </div>

              {probeEvalResult.followup_probe && (
                <div className="probe-followup-box">
                  <div>
                    <span className="task-badge">Câu hỏi nối tiếp</span>
                    <div className="fb-text" style={{ marginTop: '4px' }}>
                      <Suspense fallback={<p>{probeEvalResult.followup_probe}</p>}>
                        <TutorAnswer content={probeEvalResult.followup_probe || ''} />
                      </Suspense>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleContinueFollowupProbe}
                    style={{ flexShrink: 0 }}
                  >
                    Trả lời câu hỏi này
                  </button>
                </div>
              )}

              {probeEvalResult.citations?.length > 0 && (
                <div className="tutor-citations">
                  <strong>Đối chiếu tài liệu gốc của học phần</strong>
                  <div className="tutor-citations-list">
                    {probeEvalResult.citations.map((source) => (
                      <button
                        type="button"
                        key={`probe-cit-${source.document_id}-${source.page}-${source.number}`}
                        className="citation-link-btn"
                        onClick={() => setPdfCitationTarget(source)}
                      >
                        <FileText size={12} />
                        <span>
                          [{source.number}] {source.filename}{source.page != null ? ` · trang ${source.page}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* FEYNMAN TEACH-BACK STUDIO */
        <div className="feynman-window">
          <div className="feynman-prompt-card glass-panel">
            <div className="probe-header-row">
              <div className="prompt-header">
                <Sparkles className="sparkle-icon" size={20} />
                <div>
                  <h3 className="prompt-title">Giải thích lại (Feynman)</h3>
                  <p className="prompt-subtitle">
                    Diễn đạt lại khái niệm theo cách dễ hiểu nhất để kiểm tra mức nắm vững (đạt ≥ 70 điểm để tăng tiến độ).
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleRotateFeynmanPrompt}
                disabled={loadingFeynmanPrompt || isGrading}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}
              >
                <RefreshCw size={13} className={loadingFeynmanPrompt ? 'probe-spin' : ''} />
                <span>{loadingFeynmanPrompt ? 'Đang đổi đề…' : 'Đổi đề bài'}</span>
              </button>
            </div>

            <div className="prompt-task-box">
              <div className="probe-kicker-row" style={{ marginBottom: '2px' }}>
                <span className="task-badge">Đề bài</span>
                {activeFeynmanPrompt?.angle_label && (
                  <span className="probe-tier-pill">{activeFeynmanPrompt.angle_label}</span>
                )}
              </div>
              <div className="task-desc">
                <Suspense fallback={<p>{activeFeynmanPrompt?.prompt_text}</p>}>
                  <TutorAnswer content={activeFeynmanPrompt?.prompt_text || ''} />
                </Suspense>
              </div>
            </div>

            <div className="teachback-input-wrapper">
              <textarea 
                className="teachback-textarea"
                rows={6}
                placeholder={activeFeynmanPrompt?.placeholder || `Ví dụ: Hãy hình dung ${currentConcept?.name || 'khái niệm này'} giống như việc…`}
                value={teachBackText}
                onChange={(e) => setTeachBackText(e.target.value)}
                disabled={isGrading}
              />

              <div className="textarea-footer">
                <span className="char-count font-mono">{teachBackText.length} ký tự</span>
                <button 
                  className="btn btn-accent"
                  onClick={handleSubmitTeachBack}
                  disabled={!teachBackText.trim() || isGrading}
                >
                  {isGrading ? `Đang chấm điểm theo rubric… (${(elapsedMs / 1000).toFixed(1)}s)` : 'Nộp bài và Chấm điểm'}
                </button>
              </div>
              {feynmanError && <p className="tutor-chat-error" role="alert">{feynmanError}</p>}
            </div>
          </div>

          {/* Feynman Rubric Scorecard */}
          {gradingResult && (
            <div className={`rubric-result-card glass-panel animate-fade-in ${gradingResult.passed_threshold ? 'pass-result' : 'fail-result'}`}>
              <div className="rubric-header">
                <div className="rubric-score-badge">
                  <span className="score-num font-mono">{gradingResult.total_score}</span>
                  <span className="score-max">/ 100</span>
                </div>

                <div className="rubric-status-text">
                  {gradingResult.passed_threshold ? (
                    <div>
                      <div className="status-title-row text-mastered">
                        <CheckCircle2 size={20} />
                        <h4>Tốt! Bạn đã vượt qua ngưỡng đạt!</h4>
                      </div>
                      <p className="status-sub">
                        Cộng <strong className="text-mastered">+{((gradingResult.mastery_boost || 0.12) * 100).toFixed(0)}% tiến độ</strong>. Mức nắm vững mới: <span className="font-mono">{((gradingResult.new_mastery || 0) * 100).toFixed(1)}%</span>
                      </p>
                    </div>
                  ) : (
                    <div>
                      <div className="status-title-row text-decay">
                        <AlertCircle size={20} />
                        <h4>Chưa đạt ngưỡng làm chủ sâu (Cần ≥ 70 điểm)</h4>
                      </div>
                      <p className="status-sub">
                        Xem gợi ý bên dưới để bổ sung thêm ý hoặc ví dụ cụ thể rồi thử lại nhé.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Rubric Criteria 4-Pillar Breakdown */}
              <div className="criteria-grid">
                <div className="criteria-card">
                  <span className="criteria-name">Trực quan và Ví dụ (30đ)</span>
                  <span className="criteria-score font-mono">{gradingResult.rubric_scores?.intuition_score || 0} / 30</span>
                  <p className="criteria-desc">Diễn đạt dễ hình dung kèm ví dụ minh họa cụ thể.</p>
                </div>

                <div className="criteria-card">
                  <span className="criteria-name">Độ chính xác kiến thức (30đ)</span>
                  <span className="criteria-score font-mono">{gradingResult.rubric_scores?.correctness_score || 0} / 30</span>
                  <p className="criteria-desc">Đúng bản chất và định nghĩa trong tài liệu môn học.</p>
                </div>

                <div className="criteria-card">
                  <span className="criteria-name">Mạch lạc và Dễ hiểu (20đ)</span>
                  <span className="criteria-score font-mono">{gradingResult.rubric_scores?.clarity_score || 0} / 20</span>
                  <p className="criteria-desc">Câu chữ rõ ràng, dễ theo dõi và tránh rườm rà.</p>
                </div>

                <div className="criteria-card">
                  <span className="criteria-name">Ứng dụng thực tế (20đ)</span>
                  <span className="criteria-score font-mono">{gradingResult.rubric_scores?.application_score || 0} / 20</span>
                  <p className="criteria-desc">Nêu được bối cảnh áp dụng hoặc giới hạn sử dụng.</p>
                </div>
              </div>

              {/* Strengths & Improvements */}
              <div className="rubric-feedback-boxes">
                <div className="feedback-box strengths-box">
                  <h5 className="fb-title text-mastered">Điểm mạnh ghi nhận:</h5>
                  <div className="fb-text">
                    <Suspense fallback={<p>{gradingResult.strengths}</p>}>
                      <TutorAnswer content={gradingResult.strengths || 'Lời giải thích rõ ý và có liên hệ tốt.'} />
                    </Suspense>
                  </div>
                </div>

                <div className="feedback-box areas-box">
                  <h5 className="fb-title text-decay">Gợi ý hoàn thiện thêm:</h5>
                  <div className="fb-text">
                    <Suspense fallback={<p>{gradingResult.areas_for_improvement}</p>}>
                      <TutorAnswer content={gradingResult.areas_for_improvement || 'Có thể bổ sung thêm ví dụ cụ thể hơn về cách áp dụng.'} />
                    </Suspense>
                  </div>
                </div>
              </div>

              {/* Cross-check Verification Trail */}
              {gradingResult.agent_audit && (
                <div className="feynman-audit-panel">
                  <div className="feynman-audit-header">
                    <div className="feynman-audit-title">
                      <ShieldCheck size={16} />
                      <span>Đối chiếu và kiểm tra chéo bài làm</span>
                    </div>
                    <div className="feynman-audit-badges font-mono">
                      {gradingResult.agent_audit.overpraise_checked && (
                        <span className="audit-tag">Chống chấm lỏng tay</span>
                      )}
                      <span className="audit-tag">
                        {gradingResult.agent_audit.grounding_verified ? 'Đã đối chiếu PDF gốc' : 'Đối chiếu nội dung môn học'}
                      </span>
                    </div>
                  </div>

                  {gradingResult.pedagogical_verdict && (
                    <div className="audit-verdict-line">
                      <Suspense fallback={<p>{gradingResult.pedagogical_verdict}</p>}>
                        <TutorAnswer content={gradingResult.pedagogical_verdict} />
                      </Suspense>
                    </div>
                  )}

                  <div className="feynman-audit-grid">
                    <div className="agent-trace-card">
                      <span className="agent-step-label font-mono">Bước 1 · Chấm nháp theo rubric</span>
                      <p>{gradingResult.agent_audit.generator_draft}</p>
                    </div>
                    <div className="agent-trace-card critic-card">
                      <span className="agent-step-label font-mono">Bước 2 · Kiểm tra chéo & Đối chiếu nguồn</span>
                      <p>{gradingResult.agent_audit.critic_verification}</p>
                    </div>
                  </div>

                  {gradingResult.agent_audit.next_revision_prompt && (
                    <div className="audit-socratic-box">
                      <span className="task-badge">Câu hỏi gợi mở để bổ sung ý:</span>
                      <div className="fb-text">
                        <Suspense fallback={<p>{gradingResult.agent_audit.next_revision_prompt}</p>}>
                          <TutorAnswer content={gradingResult.agent_audit.next_revision_prompt} />
                        </Suspense>
                      </div>
                    </div>
                  )}

                  {gradingResult.agent_audit.citations?.length > 0 && (
                    <div className="tutor-citations">
                      <strong>Trang giáo trình đối chiếu</strong>
                      <div className="tutor-citations-list">
                        {gradingResult.agent_audit.citations.map((source) => (
                          <button
                            type="button"
                            key={`feynman-cit-${source.document_id}-${source.page}-${source.number}`}
                            className="citation-link-btn"
                            onClick={() => setPdfCitationTarget(source)}
                          >
                            <FileText size={12} />
                            <span>
                              [{source.number}] {source.filename}{source.page != null ? ` · trang ${source.page}` : ''}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <PdfCitationModal
        citation={pdfCitationTarget}
        courseId={courseId}
        onClose={() => setPdfCitationTarget(null)}
      />

      <style>{`
        .tutor-container {
          max-width: 1040px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .tutor-header {
          padding: 18px 22px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-radius: var(--radius-lg);
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
          flex-wrap: wrap;
          gap: 14px;
        }
        .header-concept-group {
          display: flex;
          align-items: center;
          gap: 14px;
        }
        .header-concept-group, .header-concept-group > div { min-width: 0; }
        .concept-icon { color: var(--accent); flex-shrink: 0; }
        .tutor-header-right { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-width: 0; }
        .concept-select-row {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 4px;
          flex-wrap: wrap;
        }
        .concept-label {
          font-size: 0.82rem;
          font-weight: 600;
          color: var(--muted);
        }
        .tutor-concept-select {
          min-width: 0;
          max-width: 100%;
          text-overflow: ellipsis;
          background: var(--navy);
          border: 1px solid var(--line);
          color: var(--ink);
          padding: 6px 12px;
          border-radius: var(--radius-sm);
          font-size: 0.85rem;
          font-weight: 700;
          outline: none;
          cursor: pointer;
          transition: border-color 0.15s ease;
        }
        .tutor-concept-select:focus {
          border-color: var(--accent);
        }
        .tutor-concept-select option {
          background: var(--navy);
          color: var(--ink);
        }
        .strategy-indicator-row {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.75rem;
          flex-wrap: wrap;
        }
        .mastery-indicator {
          color: var(--mastered);
          font-weight: 750;
        }
        .mode-toggle {
          display: flex;
          background: var(--navy);
          padding: 4px;
          border-radius: var(--radius);
          border: 1px solid var(--line);
          gap: 4px;
        }
        .mode-btn {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 6px 14px;
          border-radius: var(--radius-sm);
          border: none;
          background: transparent;
          color: var(--muted);
          font-size: 0.8rem;
          font-weight: 650;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .mode-btn:hover {
          color: var(--ink);
        }
        .mode-btn.active {
          background: var(--paper);
          color: var(--accent-light);
          border: 1px solid var(--line-focus);
          box-shadow: var(--shadow-sm);
        }

        /* Chat Styles */
        .chat-window {
          display: flex;
          flex-direction: column;
          height: 620px;
          border-radius: var(--radius-xl);
          background: var(--paper);
          border: 1px solid var(--line);
          overflow: hidden;
          box-shadow: var(--shadow-sm);
        }
        .chat-messages-area {
          flex: 1;
          overflow-y: auto;
          padding: 22px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .chat-bubble-row {
          flex-shrink: 0;
          min-width: 0;
          display: flex;
          gap: 12px;
          max-width: 82%;
        }
        .user-row {
          margin-left: auto;
          flex-direction: row-reverse;
        }
        .assistant-row {
          margin-right: auto;
        }
        .assistant-avatar {
          width: 34px;
          height: 34px;
          border-radius: var(--radius);
          background: var(--tint);
          border: 1px solid rgba(121, 225, 215, 0.28);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--accent);
          flex-shrink: 0;
        }
        .assistant-avatar.pulse {
          animation: pulse-avatar 1.5s infinite;
        }
        @keyframes pulse-avatar {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.06); }
        }
        .chat-bubble {
          min-width: 0;
          max-width: 100%;
          padding: 13px 18px;
          border-radius: var(--radius-lg);
          display: flex;
          flex-direction: column;
          gap: 4px;
          line-height: 1.55;
          font-size: 0.9rem;
        }
        .user-bubble {
          background: var(--tint);
          border: 1px solid rgba(121, 225, 215, 0.22);
          color: var(--ink);
          border-bottom-right-radius: 4px;
        }
        .assistant-bubble {
          background: var(--navy);
          border: 1px solid var(--line);
          color: var(--ink);
          border-bottom-left-radius: 4px;
        }
        .bubble-text { color: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
        .chat-input-bar {
          padding: 14px 20px;
          background: var(--navy);
          border-top: 1px solid var(--line);
          display: flex;
          gap: 12px;
        }
        .chat-input {
          flex: 1;
          min-width: 0;
          background: var(--paper);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 11px 16px;
          color: var(--ink);
          font-size: 0.9rem;
          outline: none;
          transition: border-color 0.15s ease;
        }
        .chat-input:focus {
          border-color: var(--accent);
        }
        .send-btn {
          flex-shrink: 0;
        }

        /* Feynman Studio Styles */
        .feynman-window {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .feynman-prompt-card {
          padding: 26px;
          border-radius: var(--radius-xl);
          display: flex;
          flex-direction: column;
          gap: 18px;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .prompt-header {
          display: flex;
          align-items: flex-start;
          gap: 14px;
        }
        .sparkle-icon {
          color: var(--accent);
          margin-top: 3px;
        }
        .prompt-title {
          font-size: 1.15rem;
          font-weight: 700;
          color: var(--ink);
          margin: 0;
        }
        .prompt-subtitle {
          font-size: 0.82rem;
          color: var(--muted);
          font-style: italic;
          margin: 3px 0 0 0;
        }
        .prompt-task-box {
          background: var(--navy);
          border: 1px solid var(--line);
          border-left: 3px solid var(--accent);
          border-radius: var(--radius);
          padding: 14px 18px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .task-badge {
          font-size: 0.72rem;
          font-weight: 700;
          color: var(--accent-light);
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .task-desc {
          font-size: 0.88rem;
          color: var(--ink);
          line-height: 1.55;
          margin: 0;
        }
        .teachback-input-wrapper {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .teachback-textarea {
          width: 100%;
          background: var(--navy);
          border: 1.5px solid var(--line);
          border-radius: var(--radius);
          padding: 16px;
          color: var(--ink);
          font-family: var(--font-sans);
          font-size: 0.92rem;
          line-height: 1.6;
          resize: vertical;
          outline: none;
          transition: border-color 0.15s ease;
        }
        .teachback-textarea:focus {
          border-color: var(--accent);
        }
        .textarea-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .char-count {
          font-size: 0.75rem;
          color: var(--quiet);
        }

        .rubric-result-card {
          padding: 24px;
          border-radius: var(--radius-xl);
          display: flex;
          flex-direction: column;
          gap: 18px;
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
        }
        .pass-result {
          border-color: var(--mastered-border);
          border-left: 3px solid var(--mastered);
        }
        .fail-result {
          border-color: var(--decay-border);
          border-left: 3px solid var(--decay);
        }
        .rubric-header {
          display: flex;
          align-items: center;
          gap: 20px;
        }
        .rubric-score-badge {
          width: 80px;
          height: 80px;
          border-radius: var(--radius-lg);
          background: var(--navy);
          border: 1px solid var(--accent);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .score-num {
          font-size: 1.8rem;
          font-weight: 800;
          color: var(--ink);
          line-height: 1;
        }
        .score-max {
          font-size: 0.7rem;
          color: var(--muted);
        }
        .rubric-status-text {
          flex: 1;
        }
        .status-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 4px;
        }
        .status-title-row h4 {
          font-size: 1.15rem;
          font-weight: 750;
          color: var(--ink);
          margin: 0;
        }
        .status-sub {
          font-size: 0.84rem;
          color: var(--muted);
          margin: 0;
        }

        .criteria-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
          gap: 12px;
        }
        .criteria-card {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .criteria-name {
          font-size: 0.75rem;
          font-weight: 650;
          color: var(--muted);
        }
        .criteria-score {
          font-size: 1.3rem;
          font-weight: 800;
          color: var(--accent);
        }
        .criteria-desc {
          font-size: 0.72rem;
          color: var(--quiet);
          line-height: 1.45;
          margin: 0;
        }

        .rubric-feedback-boxes {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 14px;
        }
        .feedback-box {
          border-radius: var(--radius);
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .strengths-box {
          background: rgba(31, 179, 150, 0.08);
          border: 1px solid rgba(31, 179, 150, 0.25);
        }
        .areas-box {
          background: rgba(245, 158, 11, 0.08);
          border: 1px solid rgba(245, 158, 11, 0.25);
        }
        .fb-title {
          font-size: 0.78rem;
          font-weight: 750;
          margin: 0;
        }
        .fb-text {
          font-size: 0.84rem;
          color: var(--ink);
          line-height: 1.5;
          margin: 0;
        }

        /* Multi-Agent Dialogue KT & 2-Agent Feynman Audit */
        .probe-window {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .probe-card {
          padding: 24px;
          border-radius: var(--radius-xl);
          background: var(--paper);
          border: 1px solid var(--line);
          box-shadow: var(--shadow-sm);
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .probe-header-row {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 14px;
        }
        .probe-kicker-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 6px;
        }
        .probe-arch-pill {
          font-size: 0.71rem;
          font-weight: 700;
          color: var(--accent-light);
          background: var(--tint);
          border: 1px solid var(--line-focus);
          padding: 2px 8px;
          border-radius: 999px;
        }
        .probe-tier-pill {
          font-size: 0.72rem;
          font-weight: 650;
          color: var(--ink);
          background: var(--navy);
          border: 1px solid var(--line);
          padding: 2px 9px;
          border-radius: 999px;
        }
        .probe-subtitle {
          font-size: 0.83rem;
          color: var(--muted);
          margin: 4px 0 0;
          line-height: 1.5;
        }
        .probe-loading-box {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 16px;
          border-radius: var(--radius);
          background: var(--navy);
          border: 1px solid var(--line);
          font-size: 0.84rem;
          color: var(--muted);
        }
        .probe-spin {
          animation: probe-spin-anim 0.9s linear infinite;
        }
        @keyframes probe-spin-anim {
          to { transform: rotate(360deg); }
        }
        .probe-question-box {
          background: var(--navy);
          border: 1px solid var(--line);
          border-left: 3px solid var(--accent);
          border-radius: var(--radius);
          padding: 16px 18px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .probe-agent-tag {
          font-size: 0.72rem;
          font-weight: 700;
          color: var(--accent-light);
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }
        .probe-question-text {
          margin: 0;
          font-size: 1.02rem;
          font-weight: 600;
          line-height: 1.65;
          color: var(--ink);
        }
        .probe-question-text .tutor-answer,
        .task-desc .tutor-answer,
        .fb-text .tutor-answer,
        .audit-verdict-line .tutor-answer {
          font-size: inherit;
          line-height: inherit;
          color: inherit;
        }
        .probe-question-text .tutor-answer p,
        .task-desc .tutor-answer p,
        .fb-text .tutor-answer p,
        .audit-verdict-line .tutor-answer p {
          margin: 0;
        }
        .probe-question-text .tutor-answer p + p,
        .task-desc .tutor-answer p + p,
        .fb-text .tutor-answer p + p {
          margin-top: 8px;
        }
        .probe-plan-note {
          margin: 0;
          font-size: 0.79rem;
          color: var(--muted);
          line-height: 1.48;
        }
        .probe-prereq-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 0.76rem;
          color: var(--muted);
        }
        .probe-prereq-tag {
          background: var(--paper);
          border: 1px solid var(--line);
          color: var(--ink);
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 0.74rem;
        }
        .probe-criteria-list {
          margin: 2px 0 0;
          padding-left: 18px;
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 0.79rem;
          color: var(--muted);
        }
        .probe-result-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          flex-wrap: wrap;
        }
        .probe-verdict-title {
          margin: 6px 0 0;
          font-size: 1.08rem;
          font-weight: 750;
          color: var(--ink);
        }
        .probe-mastery-delta {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 8px 13px;
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          font-size: 0.83rem;
        }
        .agent-trace-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        .agent-trace-card {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 13px 14px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .agent-trace-card.critic-card {
          border-color: var(--line-focus);
        }
        .agent-trace-card p {
          margin: 0;
          font-size: 0.8rem;
          line-height: 1.5;
          color: var(--muted);
        }
        .agent-step-label {
          font-size: 0.72rem;
          font-weight: 700;
          color: var(--accent-light);
        }
        .critic-head-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          flex-wrap: wrap;
        }
        .critic-decision-pill {
          font-size: 0.68rem;
          font-weight: 700;
          padding: 1px 7px;
          border-radius: 999px;
        }
        .critic-decision-pill.approved {
          background: rgba(31, 179, 150, 0.14);
          color: var(--mastered);
          border: 1px solid rgba(31, 179, 150, 0.35);
        }
        .critic-decision-pill.calibrated-down {
          background: rgba(245, 158, 11, 0.14);
          color: var(--decay);
          border: 1px solid rgba(245, 158, 11, 0.35);
        }
        .probe-followup-box {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 14px 16px;
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          flex-wrap: wrap;
        }
        .feynman-audit-panel {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius-lg);
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .feynman-audit-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .feynman-audit-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.84rem;
          font-weight: 720;
          color: var(--accent-light);
        }
        .feynman-audit-badges {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .audit-tag {
          font-size: 0.69rem;
          padding: 2px 8px;
          border-radius: 999px;
          background: var(--paper);
          border: 1px solid var(--line);
          color: var(--muted);
        }
        .audit-verdict-line {
          margin: 0;
          font-size: 0.83rem;
          color: var(--ink);
          line-height: 1.5;
        }
        .feynman-audit-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        .audit-socratic-box {
          padding: 12px 14px;
          background: var(--paper);
          border: 1px solid var(--line);
          border-left: 3px solid var(--accent);
          border-radius: var(--radius);
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        @media (max-width: 768px) {
          .tutor-container { gap: 14px; }
          .tutor-header { padding: 13px; }
          .tutor-header-right { width: 100%; flex-direction: column-reverse; align-items: flex-start; gap: 8px; }
          .tutor-header-right .mode-toggle { width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .tutor-header-right .mode-btn { justify-content: center; padding: 7px 6px; text-align: center; }
          .mode-btn svg { flex-shrink: 0; }
          .chat-window { height: clamp(440px, 64svh, 620px); }
          .chat-messages-area { padding: 12px; }
          .chat-bubble-row { max-width: 100%; gap: 8px; }
          .assistant-avatar { width: 25px; height: 25px; }
          .chat-bubble { padding: 10px 12px; }
          .chat-input-bar { padding: 10px; gap: 8px; }
          .chat-input { padding-inline: 10px; font-size: 16px; }
          .tutor-followups { margin-left: 33px; }

          .rubric-feedback-boxes,
          .agent-trace-grid,
          .feynman-audit-grid {
            grid-template-columns: 1fr;
          }
          .probe-header-row {
            flex-direction: column;
          }
        }
      `}</style>
    </div>
  );
}
