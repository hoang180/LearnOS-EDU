// LearnOS API Client — Full Suite (Student & Educator)
const API_BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api/v1' : 'http://127.0.0.1:8000/api/v1');

async function apiFetch(url, options = {}) {
  const token = localStorage.getItem('learnos_token');
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401 && token === localStorage.getItem('learnos_token') && token) {
    localStorage.removeItem('learnos_token');
    localStorage.removeItem('learnos_user');
    window.dispatchEvent(new Event('learnos-session-ended'));
  }
  return response;
}

export const apiClient = {
  // Auth & User Management
  async login(email, password) {
    const res = await apiFetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Đăng nhập không thành công');
    }
    const session = await res.json();
    localStorage.setItem('learnos_token', session.access_token);
    return session;
  },

  async register(payload) {
    const res = await apiFetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Đăng ký không thành công');
    }
    const session = await res.json();
    localStorage.setItem('learnos_token', session.access_token);
    return session;
  },

  async logout() {
    await apiFetch(`${API_BASE_URL}/auth/logout`, { method: 'POST' });
  },

  async startExam(course_id, count) {
    const response = await apiFetch(`${API_BASE_URL}/quizzes/exam-start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ course_id, count })
    });
    if (!response.ok) throw new Error((await response.json()).detail || 'Không thể mở đề thi.');
    return response.json();
  },

  async documentPdf(courseId, docId) {
    const response = await apiFetch(`${API_BASE_URL}/courses/${courseId}/documents/${docId}/pdf`);
    if (!response.ok) throw new Error('Không thể mở tệp PDF gốc.');
    return response.blob();
  },

  async changePassword(email, oldPassword, newPassword) {
    const res = await apiFetch(`${API_BASE_URL}/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        old_password: oldPassword,
        new_password: newPassword
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể đổi mật khẩu');
    }
    localStorage.removeItem('learnos_token');
    localStorage.removeItem('learnos_user');
    window.dispatchEvent(new Event('learnos-session-ended'));
    return res.json();
  },

  // Admin Student Management
  async getStudents() {
    const res = await apiFetch(`${API_BASE_URL}/admin/students`);
    if (!res.ok) throw new Error('Không thể tải danh sách học viên');
    return res.json();
  },

  // Course-specific student enrollment & roster
  async getCourseStudents(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/students`);
    if (!res.ok) throw new Error('Không thể tải danh sách học viên của lớp');
    return res.json();
  },

  async getAvailableStudentsForCourse(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/available-students`);
    if (!res.ok) throw new Error('Không thể tải danh sách học viên chưa ghi danh');
    return res.json();
  },

  async enrollStudentInCourse(courseId, payload) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/enroll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(typeof payload === 'string' ? { user_id: payload } : payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể ghi danh học viên vào lớp');
    }
    return res.json();
  },

  async unenrollStudentFromCourse(courseId, userId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/students/${userId}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể rút học viên khỏi lớp');
    }
    return res.json();
  },

  async createStudent(payload) {
    const res = await apiFetch(`${API_BASE_URL}/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tạo học viên');
    }
    return res.json();
  },

  async deleteStudent(userId) {
    const res = await apiFetch(`${API_BASE_URL}/admin/students/${userId}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể xóa học viên');
    }
    return res.json();
  },

  async getStudentDetail(userId, courseId) {
    const res = await apiFetch(`${API_BASE_URL}/admin/students/${userId}/detail${courseId ? `?course_id=${encodeURIComponent(courseId)}` : ''}`);
    if (!res.ok) throw new Error('Không thể tải hồ sơ chi tiết học viên');
    return res.json();
  },

  // Admin AI Config & Reset
  async getAIConfig() {
    const res = await apiFetch(`${API_BASE_URL}/admin/ai-config`);
    if (!res.ok) throw new Error('Không thể tải cấu hình AI');
    return res.json();
  },

  async saveAIConfig(apiKey) {
    const res = await apiFetch(`${API_BASE_URL}/admin/ai-config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể lưu API Key');
    }
    return res.json();
  },

  async testAIConnection(apiKey) {
    const res = await apiFetch(`${API_BASE_URL}/admin/ai-test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(apiKey ? { api_key: apiKey } : {})
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể kết nối tới Google Gemini API');
    }
    return res.json();
  },

  async resetSystemData() {
    const res = await apiFetch(`${API_BASE_URL}/admin/reset-data`, {
      method: 'POST'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể dọn dẹp dữ liệu');
    }
    return res.json();
  },

  async getAdminLogs(limit = 80, level = '') {
    const params = new URLSearchParams({ limit: String(limit) });
    if (level) params.set('level', level);
    const res = await apiFetch(`${API_BASE_URL}/admin/logs?${params.toString()}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tải nhật ký hệ thống');
    }
    return res.json();
  },

  async createCourse(data) {
    const formData = new FormData();
    formData.append('title', data.title);
    formData.append('code', data.code);
    if (data.description) formData.append('description', data.description);

    const res = await apiFetch(`${API_BASE_URL}/courses/`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tạo khóa học mới');
    }
    return res.json();
  },

  async deleteCourse(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể xóa khóa học');
    }
    return res.json();
  },

  // Courses & Knowledge Graph
  async getCourses(userId, signal) {
    const url = userId ? `${API_BASE_URL}/courses/?user_id=${encodeURIComponent(userId)}` : `${API_BASE_URL}/courses/`;
    const res = await apiFetch(url, { signal });
    if (!res.ok) throw new Error('Không thể tải danh sách khóa học');
    return res.json();
  },

  async getKnowledgeGraph(courseId, userId, signal) {
    let url = `${API_BASE_URL}/courses/${courseId}/graph`;
    if (userId) url += `?user_id=${userId}`;
    const res = await apiFetch(url, { signal });
    if (!res.ok) throw new Error('Không thể tải đồ thị kiến thức');
    return res.json();
  },

  // Teacher / Admin: Document Ingestion & AI Graph Extraction
  async getDocuments(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/documents`);
    if (!res.ok) throw new Error('Không thể tải danh sách tài liệu');
    return res.json();
  },

  async deleteDocument(courseId, docId, deleteConcepts = false) {
    const res = await apiFetch(
      `${API_BASE_URL}/courses/${courseId}/documents/${docId}?delete_concepts=${Boolean(deleteConcepts)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) throw new Error('Không thể xóa tài liệu');
    return res.json();
  },

  async clearCourseCurriculum(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/curriculum`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể dọn sạch dữ liệu môn học');
    }
    return res.json();
  },

  async uploadDocument(courseId, file) {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/upload-document`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Lỗi khi tải tài liệu lên (mã ${res.status})`);
    }
    return res.json();
  },

  async extractKnowledgeGraph(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/extract-graph`, {
      method: 'POST'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Lỗi trích xuất đồ thị bằng AI');
    }
    return res.json();
  },

  // Teacher / Admin: Question Studio & AI Quiz Generator
  async getConceptQuestionsManage(courseId, conceptId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/concepts/${conceptId}/questions-manage`);
    if (!res.ok) throw new Error('Không thể tải ngân hàng câu hỏi');
    return res.json();
  },

  async createQuestion(courseId, conceptId, data) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/concepts/${conceptId}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tạo câu hỏi');
    }
    return res.json();
  },

  async deleteQuestion(courseId, questionId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/questions/${questionId}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Không thể xóa câu hỏi');
    return res.json();
  },

  async generateAIQuestions(courseId, conceptId, count = 3) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/concepts/${conceptId}/generate-questions?count=${count}`, {
      method: 'POST'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Lỗi khi AI sinh câu hỏi');
    }
    return res.json();
  },

  async getCourseFlashcards(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/flashcards`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tải bộ thẻ ghi nhớ');
    }
    return res.json();
  },

  async createFlashcard(courseId, data) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/flashcards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể lưu thẻ mới');
    }
    return res.json();
  },

  async deleteFlashcard(courseId, cardId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/flashcards/${cardId}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể xóa thẻ ghi nhớ');
    }
    return res.json();
  },

  async reviewFlashcard(courseId, cardId, rating) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/flashcards/${cardId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể cập nhật tiến độ thẻ');
    }
    return res.json();
  },

  async generateAIFlashcards(courseId, conceptId = null, countPerConcept = 3, replaceSeeds = false) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/flashcards/generate-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        concept_id: conceptId || null,
        count_per_concept: countPerConcept,
        replace_seeds: Boolean(replaceSeeds)
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Lỗi khi AI sinh Flashcards');
    }
    return res.json();
  },

  // Teacher / Admin: Graph Studio (Human-in-the-loop)
  async addConcept(courseId, data) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/concepts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Không thể thêm khái niệm');
    return res.json();
  },

  async updateConcept(courseId, conceptId, data) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/concepts/${conceptId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Không thể cập nhật khái niệm');
    return res.json();
  },

  async deleteConcept(courseId, conceptId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/concepts/${conceptId}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Không thể xóa khái niệm');
    return res.json();
  },

  async addPrerequisite(courseId, sourceId, targetId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/prerequisites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_id: sourceId, target_id: targetId })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể nối quan hệ tiên quyết');
    }
    return res.json();
  },

  async deletePrerequisite(courseId, edgeId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/prerequisites/${edgeId}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Không thể xóa quan hệ tiên quyết');
    return res.json();
  },

  // Teacher / Admin: Classroom Radar
  async getClassroomRadar(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/classroom-radar`);
    if (!res.ok) throw new Error('Không thể tải radar phân tích lớp học');
    return res.json();
  },

  // Learner State
  async getLearnerState(userId = 'default', signal) {
    const res = await apiFetch(`${API_BASE_URL}/quizzes/learner/${userId}/state`, { signal });
    if (!res.ok) throw new Error('Không thể tải trạng thái người học');
    return res.json();
  },

  async getUserEvidences(userId, courseId, signal) {
    const res = await apiFetch(`${API_BASE_URL}/quizzes/learner-state/${userId}/evidences?course_id=${encodeURIComponent(courseId)}`, { signal });
    if (!res.ok) throw new Error('Không thể tải lịch sử học tập');
    return res.json();
  },

  // Recommendations
  async getTodayRecommendations(courseId, userId = 'default', timeAvailableMinutes = 45, signal) {
    let url = `${API_BASE_URL}/recommendations/today?time_available_minutes=${timeAvailableMinutes}`;
    if (courseId) url += `&course_id=${courseId}`;
    if (userId) url += `&user_id=${userId}`;

    const res = await apiFetch(url, { signal });
    if (!res.ok) throw new Error('Không thể tải danh sách khuyến nghị');
    const data = await res.json();
    const actions = data.recommended_actions || [];
    return actions.map(a => ({
      id: a.id,
      concept_id: a.concept_id,
      concept: {
        id: a.concept_id,
        name: a.concept_name,
        slug: a.concept_slug
      },
      action_type: a.action_type,
      priority_score: a.priority_score,
      estimated_minutes: a.estimated_duration_minutes,
      reason: a.why_explanation,
      metrics_breakdown: a.metrics_breakdown,
      is_completed: a.is_completed
    }));
  },

  async completeRecommendation(recommendationId) {
    const res = await apiFetch(`${API_BASE_URL}/recommendations/${recommendationId}/complete`, {
      method: 'POST'
    });
    if (!res.ok) throw new Error('Không thể đánh dấu hoàn thành');
    return res.json();
  },

  // Quizzes & Misconception
  async getConceptQuiz(conceptId) {
    const res = await apiFetch(`${API_BASE_URL}/quizzes/concept/${conceptId}`);
    if (!res.ok) throw new Error('Không thể tải câu hỏi trắc nghiệm');
    const data = await res.json();
    return data.map(q => {
      let optionsList = [];
      if (Array.isArray(q.options)) {
        optionsList = q.options.map(opt => typeof opt === 'string' ? opt : opt.text || opt.id);
      }
      return {
        id: q.id,
        content: q.question_text,
        options: optionsList,
        difficulty: q.difficulty,
        raw_options: q.options
      };
    });
  },

  async submitQuiz(payload) {
    const optionLetter = String.fromCharCode(65 + (payload.selected_option ?? 0));
    const body = {
      user_id: payload.user_id ? String(payload.user_id) : undefined,
      concept_id: payload.concept_id,
      question_id: payload.question_id,
      user_answer: optionLetter,
      selected_index: payload.selected_option,
      response_time_seconds: payload.response_time_seconds || 25
    };

    const res = await apiFetch(`${API_BASE_URL}/quizzes/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('Lỗi khi nộp bài trắc nghiệm');
    const data = await res.json();
    return {
      is_correct: data.is_correct,
      user_answer: data.user_answer,
      correct_answer: data.correct_answer,
      correct_option_index: data.correct_index,
      suspected_prerequisite: data.suspected_prerequisite,
      explanation: data.explanation,
      new_mastery: data.new_mastery,
      mastery_change: data.delta_mastery,
      effective_mastery: data.effective_mastery,
      misconception_analysis: data.error_type !== "NONE" ? {
        category: data.error_type,
        pedagogical_feedback: data.ai_feedback,
        remediation_suggestion: data.remediation_suggestion
      } : null
    };
  },

  async submitExamSession(payload) {
    const res = await apiFetch(`${API_BASE_URL}/quizzes/exam-submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Lỗi khi lưu kết quả bài thi vào hệ thống');
    return res.json();
  },

  async getAdaptiveNextQuestion(payload) {
    const res = await apiFetch(`${API_BASE_URL}/quizzes/adaptive-next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Lỗi khi kích hoạt CAT chọn câu hỏi thích ứng');
    }
    const data = await res.json();
    const q = data.question;
    let optionsList = [];
    if (Array.isArray(q.options)) {
      optionsList = q.options.map(opt => typeof opt === 'string' ? opt : opt.text || opt.id);
    }
    return {
      adaptive_strategy: data.adaptive_strategy,
      adaptive_reason: data.adaptive_reason,
      theta_mastery: data.theta_mastery,
      is_prerequisite_remediation: data.is_prerequisite_remediation,
      remediation_concept_name: data.remediation_concept_name,
      total_remaining: data.total_remaining,
      question: {
        id: q.id,
        content: q.question_text,
        options: optionsList,
        difficulty: q.difficulty,
        concept_id: q.concept_id,
        concept_name: q.concept_name,
        raw_options: q.options
      }
    };
  },

  // Tutor & Teach-Back
  async tutorChat(payload) {
    const chatHistory = (payload.conversation_history || []).map(m => ({
      role: m.role,
      content: m.content
    }));

    const body = {
      user_id: payload.user_id ? String(payload.user_id) : undefined,
      concept_id: payload.concept_id,
      user_message: payload.message,
      chat_history: chatHistory
    };

    const res = await apiFetch(`${API_BASE_URL}/tutor/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(typeof error.detail === 'string' ? error.detail : 'Chưa gửi được câu hỏi. Hãy thử lại.');
    }
    const data = await res.json();
    return {
      reply: data.tutor_reply,
      origin: data.answer_source,
      citations: data.citations,
      followups: data.suggested_followups
    };
  },

  async tutorChatStream(payload, { signal, onEvent } = {}) {
    const chatHistory = (payload.conversation_history || []).map(m => ({
      role: m.role,
      content: m.content
    }));

    const body = {
      user_id: payload.user_id ? String(payload.user_id) : undefined,
      concept_id: payload.concept_id,
      user_message: payload.message,
      chat_history: chatHistory
    };

    const res = await apiFetch(`${API_BASE_URL}/tutor/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal
    });

    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(typeof error.detail === 'string' ? error.detail : 'Chưa gửi được câu hỏi. Hãy thử lại.');
    }

    if (!res.body) {
      throw new Error('Trình duyệt không hỗ trợ đọc luồng phản hồi.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() || '';
      for (const frame of frames) {
        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const event = JSON.parse(jsonStr);
            if (onEvent) onEvent(event);
          } catch (e) {
            console.warn('SSE parse skip:', e);
          }
        }
      }
    }

    if (buffer.trim()) {
      for (const line of buffer.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const event = JSON.parse(jsonStr);
          if (onEvent) onEvent(event);
        } catch (e) {}
      }
    }
  },

  async submitTeachBack(payload) {
    const body = {
      user_id: payload.user_id ? String(payload.user_id) : undefined,
      concept_id: payload.concept_id,
      explanation_text: payload.student_explanation,
      task_prompt: payload.task_prompt || undefined
    };

    const res = await apiFetch(`${API_BASE_URL}/tutor/teach-back`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('Lỗi chấm điểm Feynman Teach-Back');
    const data = await res.json();
    return {
      total_score: data.overall_score,
      passed_threshold: data.passed,
      mastery_boost: data.delta_boost,
      new_mastery: data.new_mastery,
      pedagogical_verdict: data.pedagogical_verdict,
      agent_audit: data.agent_audit || null,
      rubric_scores: {
        intuition_score: data.rubric.intuition_and_analogy,
        correctness_score: data.rubric.scientific_correctness,
        clarity_score: data.rubric.clarity_and_simplicity,
        application_score: data.rubric.boundary_and_application
      },
      strengths: data.strengths?.join('; '),
      areas_for_improvement: data.areas_for_improvement?.join('; ')
    };
  },

  async getFeynmanPrompt(conceptId, { variant = 0, excludePrompt = '', useAi = false } = {}) {
    const params = new URLSearchParams();
    params.set('variant', String(variant));
    if (excludePrompt) params.set('exclude_prompt', excludePrompt.slice(0, 400));
    if (useAi) params.set('use_ai', 'true');
    const res = await apiFetch(`${API_BASE_URL}/tutor/feynman-prompt/${conceptId}?${params.toString()}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tạo đề bài mới');
    }
    return res.json();
  },

  async getDialogueProbe(conceptId, { excludeQuestion = '', variant = 0 } = {}) {
    const params = new URLSearchParams();
    if (excludeQuestion) params.set('exclude_question', excludeQuestion.slice(0, 400));
    if (variant) params.set('variant', String(variant));
    const qs = params.toString();
    const res = await apiFetch(`${API_BASE_URL}/tutor/dialogue-probe/${conceptId}${qs ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể khởi tạo câu hỏi vấn đáp chẩn đoán');
    }
    return res.json();
  },

  async submitDialogueKT(payload) {
    const res = await apiFetch(`${API_BASE_URL}/tutor/dialogue-kt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể thẩm định câu trả lời vấn đáp');
    }
    return res.json();
  },

  async runClassroomSimulation(courseId, payload) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/classroom-simulation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể chạy mô phỏng lớp học');
    }
    return res.json();
  },

  async generateTwoAgentFeedback(courseId, payload) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/agent-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể chạy quy trình chấm phản biện 2 tác tử');
    }
    return res.json();
  },

  async getAgentArchitecture(courseId) {
    const res = await apiFetch(`${API_BASE_URL}/courses/${courseId}/agent-architecture`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Không thể tải thông tin kiến trúc hệ thống');
    }
    return res.json();
  },

  async getConceptLecture(conceptId) {
    const res = await apiFetch(`${API_BASE_URL}/tutor/lecture/${conceptId}`);
    if (!res.ok) throw new Error('Lỗi khi tải bài giảng mini từ AI');
    return res.json();
  },

  async submitLectureCheckpoint(payload) {
    const res = await apiFetch(`${API_BASE_URL}/tutor/checkpoint-submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Lỗi khi nộp câu trả lời bài giảng');
    return res.json();
  }
};
