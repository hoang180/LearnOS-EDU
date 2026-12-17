import React, { useState, useEffect, useCallback, useRef } from 'react';
import Navbar from './components/Navbar';
import AppearanceToggle from './components/Common/AppearanceToggle';
import { readAppearance, saveAppearance } from './appearance';
import AutopilotDashboard from './components/Dashboard/AutopilotDashboard';
import QuizView from './components/Quiz/QuizView';
import TutorView from './components/Tutor/TutorView';
import MasteryTimeline from './components/Timeline/MasteryTimeline';
import AdminLogin from './components/Auth/AdminLogin';
import StudentAuth from './components/Auth/StudentAuth';
import ExamSimulatorView from './components/Exam/ExamSimulatorView';
import LearningPassportModal from './components/Passport/LearningPassportModal';
import ResearchFoundationModal from './components/Common/ResearchFoundationModal';
import { apiClient } from './api/client';
import { AlertTriangle, RefreshCw } from 'lucide-react';

const KnowledgeGraphViewer = React.lazy(() => import('./components/Graph/KnowledgeGraphViewer'));
const FlashcardsView = React.lazy(() => import('./components/Flashcards/FlashcardsView'));

const TeacherPortal = React.lazy(() => import('./components/Teacher/TeacherPortal'));

export default function App() {
  const [appearance, setAppearance] = useState(readAppearance);
  function toggleAppearance() {
    const next = appearance === 'dark' ? 'light' : 'dark';
    saveAppearance(next);
    setAppearance(next);
  }

  // Top-level Portal Mode: 'student' or 'admin'
  const [portalMode, setPortalModeState] = useState(() => {
    try {
      return localStorage.getItem('learnos_portal_mode') || 'student';
    } catch {
      return 'student';
    }
  });

  const setPortalMode = (mode) => {
    setPortalModeState(mode);
    try {
      localStorage.setItem('learnos_portal_mode', mode);
    } catch (e) {
      console.error(e);
    }
  };

  // State with LocalStorage Persistence across F5
  const [activeTab, setActiveTabState] = useState(() => {
    try {
      return localStorage.getItem('learnos_active_tab') || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });
  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    try {
      localStorage.setItem('learnos_active_tab', tab);
    } catch (e) {
      console.error(e);
    }
  };

  // Admin Active Tab State with LocalStorage Persistence
  const [adminActiveTab, setAdminActiveTabState] = useState(() => {
    try {
      return localStorage.getItem('learnos_admin_active_tab') || 'documents';
    } catch {
      return 'documents';
    }
  });
  const setAdminActiveTab = (tab) => {
    setAdminActiveTabState(tab);
    try {
      localStorage.setItem('learnos_admin_active_tab', tab);
    } catch (e) {
      console.error(e);
    }
  };

  const [availableTime, setAvailableTime] = useState(45);

  const [selectedConceptId, setSelectedConceptIdState] = useState(() => {
    try {
      return localStorage.getItem('learnos_selected_concept_id') || null;
    } catch {
      return null;
    }
  });
  const setSelectedConceptId = (id) => {
    setSelectedConceptIdState(id);
    try {
      if (id) localStorage.setItem('learnos_selected_concept_id', id);
      else localStorage.removeItem('learnos_selected_concept_id');
    } catch (e) {
      console.error(e);
    }
  };

  // Authentication State
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('learnos_user');
      return saved && localStorage.getItem('learnos_token') ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });


  // Sidebar Collapse State with Persistence across F5
  const [isSidebarCollapsed, setIsSidebarCollapsedState] = useState(() => {
    try {
      return localStorage.getItem('learnos_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const setIsSidebarCollapsed = (val) => {
    setIsSidebarCollapsedState(val);
    try {
      localStorage.setItem('learnos_sidebar_collapsed', val ? 'true' : 'false');
    } catch (e) {
      console.error(e);
    }
  };

  // Data states
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseIdState] = useState(() => {
    try {
      return localStorage.getItem('learnos_selected_course_id') || '';
    } catch {
      return '';
    }
  });
  const setSelectedCourseId = (id) => {
    setSelectedCourseIdState(id);
    try {
      if (id) localStorage.setItem('learnos_selected_course_id', id);
      else localStorage.removeItem('learnos_selected_course_id');
    } catch (e) {
      console.error(e);
    }
  };

  const handleCourseChange = useCallback((courseId) => {
    try {
      localStorage.setItem('learnos_course_manual_selected', 'true');
      if (courseId) localStorage.setItem('learnos_selected_course_id', courseId);
    } catch (e) {}
    setSelectedCourseId(courseId);
    setSelectedConceptId(null);
  }, []);

  const [graphData, setGraphData] = useState({ nodes: [], edges: [] });
  const [learnerStates, setLearnerStates] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [evidenceLogs, setEvidenceLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasWorkspaceData, setHasWorkspaceData] = useState(false);
  const [apiError, setApiError] = useState(null);

  // Modals State
  const [isPassportModalOpen, setIsPassportModalOpen] = useState(false);
  const [isResearchModalOpen, setIsResearchModalOpen] = useState(false);

  const streakDays = React.useMemo(() => {
    if (!evidenceLogs || evidenceLogs.length === 0) return 0;
    const toDateKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    const activeDays = new Set();
    evidenceLogs.forEach((ev) => {
      if (ev.created_at) {
        const dt = new Date(ev.created_at);
        if (!Number.isNaN(dt.getTime())) activeDays.add(toDateKey(dt));
      }
    });
    if (activeDays.size === 0) return 0;

    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    let cursor = activeDays.has(toDateKey(today))
      ? new Date(today)
      : activeDays.has(toDateKey(yesterday))
        ? yesterday
        : null;

    if (!cursor) return 0;
    let count = 0;
    while (activeDays.has(toDateKey(cursor))) {
      count += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }, [evidenceLogs]);

  useEffect(() => {
    const ended = () => setCurrentUser(null);
    window.addEventListener('learnos-session-ended', ended);
    return () => window.removeEventListener('learnos-session-ended', ended);
  }, []);

  const workspaceRequest = useRef(null);
  const loadedStudentCourse = useRef(null);
  const fetchData = useCallback(async () => {
    workspaceRequest.current?.abort();
    const request = new AbortController();
    workspaceRequest.current = request;
    const deadline = AbortSignal.timeout(12000);
    const signal = AbortSignal.any([request.signal, deadline]);
    const isCurrent = () => !request.signal.aborted;
    const student = currentUser?.role === 'student';
    const isStaff = ['admin', 'teacher'].includes(currentUser?.role);
    const inStudyPortal = portalMode === 'student' && (student || isStaff);
    let resolvingCourse = false;
    setApiError(null);

    try {
      const hasAccess = currentUser && (portalMode === 'student' ? (student || isStaff) : isStaff);
      if (!hasAccess) {
        loadedStudentCourse.current = null;
        setCourses([]);
        setGraphData({ nodes: [], edges: [] });
        setLearnerStates([]);
        setRecommendations([]);
        setEvidenceLogs([]);
        setHasWorkspaceData(false);
        return;
      }

      const uid = currentUser.id;
      const list = await apiClient.getCourses(student ? uid : null, signal);
      if (!isCurrent()) return;
      const courseId = list.some(course => course.id === selectedCourseId) ? selectedCourseId : list[0]?.id || '';
      setCourses(list);
      if (courseId !== selectedCourseId) {
        setSelectedCourseId(courseId);
        if (courseId) {
          resolvingCourse = true;
          return;
        }
      }

      if (!courseId || !inStudyPortal) {
        loadedStudentCourse.current = null;
        setGraphData({ nodes: [], edges: [] });
        setLearnerStates([]);
        setRecommendations([]);
        setEvidenceLogs([]);
        setHasWorkspaceData(true);
        return;
      }

      // A different class must never render the previous class's plan or progress.
      const dataKey = `${uid}:${courseId}`;
      if (loadedStudentCourse.current !== dataKey) {
        setHasWorkspaceData(false);
        setLearnerStates([]);
        setRecommendations([]);
        setEvidenceLogs([]);
      }
      const graph = await apiClient.getKnowledgeGraph(courseId, uid, signal);
      if (!isCurrent()) return;
      const ids = new Set(graph.nodes.map(node => node.id));
      loadedStudentCourse.current = dataKey;
      setGraphData(graph);
      setHasWorkspaceData(true);
      setLoading(false);

      const supplemental = [
        ['mức nắm vững', apiClient.getLearnerState(uid, signal), data => setLearnerStates((data?.states || []).filter(state => ids.has(state.concept_id)))],
        ['kế hoạch học', apiClient.getTodayRecommendations(courseId, uid, availableTime, signal), setRecommendations],
        ['lịch sử học', apiClient.getUserEvidences(uid, courseId, signal), setEvidenceLogs],
      ];
      const unavailable = [];
      await Promise.all(supplemental.map(async ([label, promise, apply]) => {
        try {
          const data = await promise;
          if (isCurrent()) apply(data);
        } catch {
          unavailable.push(label);
        }
      }));
      if (isCurrent() && unavailable.length) {
        setApiError(`Chưa tải được ${unavailable.join(', ')}. Bạn vẫn có thể mở các mục khác.`);
      }
    } catch (err) {
      if (isCurrent()) {
        setApiError(deadline.aborted
          ? 'Máy chủ LearnOS phản hồi quá lâu. Hãy thử lại.'
          : err instanceof TypeError ? 'Không kết nối được máy chủ LearnOS. Hãy kiểm tra backend rồi thử lại.'
            : err.message || 'Không tải được dữ liệu lớp học.');
      }
    } finally {
      if (isCurrent() && !resolvingCourse) setLoading(false);
    }
  }, [availableTime, currentUser, portalMode, selectedCourseId]);

  useEffect(() => {
    fetchData();
    return () => workspaceRequest.current?.abort();
  }, [fetchData]);

  const handleAdminLoginSuccess = (adminUser) => {
    setLoading(true);
    setHasWorkspaceData(false);
    setCurrentUser(adminUser);
    localStorage.setItem('learnos_user', JSON.stringify(adminUser));
    setPortalMode('admin');
  };

  const handleStudentAuthSuccess = (studentUser) => {
    setLoading(true);
    setHasWorkspaceData(false);
    setCurrentUser(studentUser);
    localStorage.setItem('learnos_user', JSON.stringify(studentUser));
    setPortalMode(studentUser.role === 'student' ? 'student' : 'admin');
    setActiveTab('dashboard');
  };

  const handleLogout = () => {
    apiClient.logout().catch(console.error);
    localStorage.removeItem('learnos_token');
    localStorage.removeItem('learnos_user');
    setCurrentUser(null);
  };

  // Compute telemetry stats for Student
  const stats = React.useMemo(() => {
    const totalConcepts = graphData.nodes?.length || 0;
    const statesMap = {};
    let totalMastery = 0;
    let masteredCount = 0;
    let decayCount = 0;
    let gapCount = 0;

    learnerStates.forEach(s => {
      statesMap[s.concept_id] = s;
      const m = s.effective_mastery || 0;
      totalMastery += m;
      if (m >= 0.70) masteredCount++;
      if (s.decay_risk_flag) decayCount++;
    });

    (graphData.edges || []).forEach(e => {
      const sourceState = statesMap[e.source];
      if (!sourceState || (sourceState.effective_mastery || 0) < 0.50) {
        gapCount++;
      }
    });

    const avgMastery = (totalConcepts > 0 && learnerStates.length > 0)
      ? Math.round((totalMastery / totalConcepts) * 100) / 100
      : 0;

    return {
      avgMastery,
      masteredCount,
      decayCount,
      gapCount,
      totalConcepts
    };
  }, [graphData, learnerStates]);

  const handleActionStart = (action) => {
    const conceptId = action.concept_id || action.concept?.id;
    if (conceptId) setSelectedConceptId(conceptId);

    if (action.action_type === 'REVIEW_PREREQUISITE' || action.action_type === 'LEARN_NEW_CONCEPT') {
      setActiveTab('tutor');
    } else if (action.action_type === 'DECAY_REFRESH') {
      setActiveTab('flashcards');
    } else {
      setActiveTab('quiz');
    }
  };

  const handleSelectConceptForAction = (conceptId, actionType) => {
    if (conceptId) setSelectedConceptId(conceptId);
    if (actionType === 'tutor' || actionType === 'teach-back') {
      setActiveTab('tutor');
    } else if (actionType === 'flashcards') {
      setActiveTab('flashcards');
    } else if (actionType === 'quiz') {
      setActiveTab('quiz');
    } else if (actionType && actionType !== 'lab') {
      setActiveTab(actionType);
    }
  };

  const canAccessStudy = currentUser && ['student', 'teacher', 'admin'].includes(currentUser.role);
  const inWorkspace = currentUser && (portalMode === 'admin'
    ? ['teacher', 'admin'].includes(currentUser.role)
    : canAccessStudy);

  return (
    <div className={`learnos-app ${inWorkspace ? 'workspace' : 'access'} ${isSidebarCollapsed ? 'rail-compact' : ''}`}>
      {inWorkspace && <Navbar 
        portalMode={portalMode}
        setPortalMode={setPortalMode}
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        availableTime={availableTime}
        setAvailableTime={setAvailableTime}
        currentUser={currentUser}
        onLogout={handleLogout}
        courses={courses}
        selectedCourseId={selectedCourseId}
        onCourseChange={handleCourseChange}
        onOpenPassport={() => setIsPassportModalOpen(true)}
        onOpenResearch={() => setIsResearchModalOpen(true)}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        adminActiveTab={adminActiveTab}
        setAdminActiveTab={setAdminActiveTab}
        concepts={graphData.nodes}
        learnerStates={learnerStates}
        onQuickOpenConcept={(cId, tab) => handleSelectConceptForAction(cId, tab)}
        appearanceControl={<AppearanceToggle appearance={appearance} onChange={toggleAppearance} />}
      />}
      {!inWorkspace && <div className="access-appearance"><AppearanceToggle appearance={appearance} onChange={toggleAppearance} /></div>}

      {apiError && (
        <div className="api-error-banner" role="alert">
          <AlertTriangle size={18} />
          <span>{apiError}</span>
          <button className="btn btn-secondary btn-sm" onClick={fetchData}>
            <RefreshCw size={13} />
            <span>Thử lại</span>
          </button>
        </div>
      )}

      <main className={`main-content-area ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        {loading ? (
          <div className="app-loading-state">
            <div className="loading-spinner" />
            <p>Đang tải không gian học tập…</p>
          </div>
        ) : inWorkspace && !hasWorkspaceData ? null : (
          <React.Suspense fallback={<div className="app-loading-state" role="status">Đang mở trang…</div>}>
            {/* ======================================================= */}
            {/* ADMIN / TEACHER PORTAL                                 */}
            {/* ======================================================= */}
            {portalMode === 'admin' && (
              ['admin', 'teacher'].includes(currentUser?.role) ? (
                <div className="workspace-content">
                  <TeacherPortal 
                    courses={courses}
                    selectedCourseId={selectedCourseId}
                    onCourseChange={handleCourseChange}
                    onRefreshData={fetchData}
                    currentUser={currentUser}
                    activeTab={adminActiveTab}
                    onTabChange={setAdminActiveTab}
                  />
                </div>
              ) : (
                <AdminLogin 
                  onLoginSuccess={handleAdminLoginSuccess}
                  onSwitchToStudent={() => setPortalMode('student')}
                />
              )
            )}

            {/* ======================================================= */}
            {/* STUDENT PORTAL (OR STAFF PREVIEW)                       */}
            {/* ======================================================= */}
            {portalMode === 'student' && (
              canAccessStudy ? (
                <div className="workspace-content">
                  {!courses.length ? <p className="glass-panel" role="status">Bạn chưa được ghi danh vào lớp nào. Giảng viên có thể thêm bạn vào lớp bằng email đăng ký.</p> : <>
                  {activeTab === 'dashboard' && (
                    <AutopilotDashboard 
                      recommendations={recommendations}
                      stats={stats}
                      selectedCourse={courses.find(c => c.id === selectedCourseId)}
                      concepts={graphData.nodes}
                      learnerStates={learnerStates}
                      streakDays={streakDays}
                      currentUser={currentUser}
                      onActionStart={handleActionStart}
                      onOpenConcept={handleSelectConceptForAction}
                      onNavigateToTab={setActiveTab}
                      onOpenPassport={() => setIsPassportModalOpen(true)}
                    />
                  )}

                  {activeTab === 'graph' && (
                    <KnowledgeGraphViewer 
                      graphData={graphData}
                      learnerStates={learnerStates}
                      evidenceLogs={evidenceLogs}
                      onSelectConceptForAction={handleSelectConceptForAction}
                    />
                  )}

                  {activeTab === 'quiz' && (
                    <QuizView 
                      key={`quiz-${selectedCourseId}`}
                      courseId={selectedCourseId}
                      concepts={graphData.nodes}
                      selectedConceptId={selectedConceptId}
                      onSelectConcept={setSelectedConceptId}
                      onStateUpdated={fetchData}
                      currentUser={currentUser}
                      onNavigateToTutor={(cId) => {
                        setSelectedConceptId(cId);
                        setActiveTab('tutor');
                      }}
                    />
                  )}

                  {activeTab === 'tutor' && (
                    <TutorView 
                      key={`tutor-${selectedCourseId}`}
                      courseId={selectedCourseId}
                      concepts={graphData.nodes}
                      selectedConceptId={selectedConceptId}
                      onSelectConcept={setSelectedConceptId}
                      learnerStates={learnerStates}
                      onStateUpdated={fetchData}
                      currentUser={currentUser}
                      onNavigateToTab={setActiveTab}
                    />
                  )}

                  {activeTab === 'flashcards' && (
                    <FlashcardsView 
                      key={`flashcards-${selectedCourseId}`}
                      courseId={selectedCourseId}
                      concepts={graphData.nodes}
                      selectedConceptId={selectedConceptId}
                      learnerStates={learnerStates}
                      onStateUpdated={fetchData}
                      currentUser={currentUser}
                      onNavigateToTab={setActiveTab}
                      onSelectConcept={setSelectedConceptId}
                    />
                  )}

                  {activeTab === 'exam' && (
                    <ExamSimulatorView key={selectedCourseId}
                      courseTitle={courses.find(c => c.id === selectedCourseId)?.title || 'Khóa học'}
                      courseId={selectedCourseId}
                      concepts={graphData.nodes}
                      onStateUpdated={fetchData}
                      onBackToDashboard={() => setActiveTab('dashboard')}
                      onRemediateConcept={(conceptName, targetTab) => {
                        const matched = graphData.nodes.find(n => n.name === conceptName);
                        if (matched) setSelectedConceptId(matched.id);
                        setActiveTab(targetTab || 'tutor');
                      }}
                    />
                  )}

                  {(activeTab === 'timeline' || activeTab === 'lab') && (
                    <MasteryTimeline 
                      concepts={graphData.nodes}
                      learnerStates={learnerStates}
                      evidenceLogs={evidenceLogs}
                    />
                  )}
                  </>}
                </div>
              ) : (
                <StudentAuth 
                  onAuthSuccess={handleStudentAuthSuccess}
                  onSwitchToAdmin={() => setPortalMode('admin')}
                />
              )
            )}
          </React.Suspense>
        )}
      </main>

      <LearningPassportModal 
        isOpen={isPassportModalOpen}
        onClose={() => setIsPassportModalOpen(false)}
        currentUser={currentUser}
        course={courses.find(c => c.id === selectedCourseId)}
        stats={stats}
        concepts={graphData.nodes}
        learnerStates={learnerStates}
        streakDays={streakDays}
        evidenceLogs={evidenceLogs}
      />

      <ResearchFoundationModal
        isOpen={isResearchModalOpen}
        onClose={() => setIsResearchModalOpen(false)}
        courseId={selectedCourseId}
        courseTitle={courses.find(c => c.id === selectedCourseId)?.title || ''}
      />

      <style>{`
        .learnos-app {
          min-height: 100vh;
          background-color: var(--canvas);
          color: var(--ink);
        }
        .main-content-area {
          min-height: 100svh;
          transition: margin-left 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .api-error-banner {
          background: var(--gap-bg);
          border-bottom: 1px solid var(--gap-border);
          color: var(--gap);
          padding: 10px 24px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          font-size: 0.85rem;
        }
        .app-loading-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 60vh;
          gap: 16px;
          color: var(--muted);
          font-size: 0.9rem;
        }
        .loading-spinner {
          width: 38px;
          height: 38px;
          border: 3px solid rgba(31, 179, 150, 0.2);
          border-top-color: var(--accent);
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        @media (max-width: 1024px) {
          .main-content-area {
            margin-left: 0;
          }
        }
      `}</style>
    </div>
  );
}
