import React, { useState, useEffect } from 'react';
import {
  Upload,
  Sparkles,
  Network,
  Users,
  Plus,
  Trash2,
  Edit3,
  Link as LinkIcon,
  CheckCircle2,
  AlertTriangle,
  FileText,
  RefreshCw,
  Clock,
  HelpCircle,
  Key,
  Eye,
  BookOpen,
  BarChart2,
  Lock,
  Check,
  X,
  Layers,
  ArrowRight,
  Zap,
  UserPlus,
  UserMinus,
  GraduationCap,
  BrainCircuit
} from 'lucide-react';
import { apiClient } from '../../api/client';
import ClassroomSimulationStudio from './ClassroomSimulationStudio';

export default function TeacherPortal({
  courses = [],
  selectedCourseId,
  onCourseChange,
  onRefreshData,
  currentUser,
  activeTab: externalActiveTab,
  onTabChange: externalOnTabChange
}) {
  const [internalActiveTab, setInternalActiveTab] = useState('documents');
  const activeTab = externalActiveTab !== undefined ? externalActiveTab : internalActiveTab;
  const setActiveTab = (tab) => {
    setInternalActiveTab(tab);
    if (externalOnTabChange) externalOnTabChange(tab);
  };
  const [currentCourseId, setCurrentCourseId] = useState(selectedCourseId || (courses[0]?.id || ''));
  const currentCourse = courses.find(c => c.id === currentCourseId) || courses[0];

  // Document Ingestion state
  const [documents, setDocuments] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionLog, setExtractionLog] = useState([]);
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState('');
  const [docDeleteTarget, setDocDeleteTarget] = useState(null);
  const [deleteConceptsWithDoc, setDeleteConceptsWithDoc] = useState(false);
  const [isDeletingDoc, setIsDeletingDoc] = useState(false);
  const [isClearingCurriculum, setIsClearingCurriculum] = useState(false);

  // Graph Studio state
  const [graphData, setGraphData] = useState({ nodes: [], edges: [] });
  const loadedGraphCourseRef = React.useRef('');
  const [loadingGraph, setLoadingGraph] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newConceptName, setNewConceptName] = useState('');
  const [newConceptDesc, setNewConceptDesc] = useState('');
  const [newConceptWeight, setNewConceptWeight] = useState(1.0);
  const [editingConcept, setEditingConcept] = useState(null);

  // Prerequisite edge modal
  const [showEdgeModal, setShowEdgeModal] = useState(false);
  const [edgeSourceId, setEdgeSourceId] = useState('');
  const [edgeTargetId, setEdgeTargetId] = useState('');

  // Question Studio & AI Quiz Generator state
  const [selectedConceptForQuestions, setSelectedConceptForQuestions] = useState('');
  const [conceptQuestions, setConceptQuestions] = useState([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiGenSuccessMsg, setAiGenSuccessMsg] = useState('');
  const [showAddQuestionModal, setShowAddQuestionModal] = useState(false);
  const [newQText, setNewQText] = useState('');
  const [newQOptA, setNewQOptA] = useState('');
  const [newQOptB, setNewQOptB] = useState('');
  const [newQOptC, setNewQOptC] = useState('');
  const [newQOptD, setNewQOptD] = useState('');
  const [newQCorrect, setNewQCorrect] = useState('A');
  const [newQExplanation, setNewQExplanation] = useState('');
  const [newQDifficulty, setNewQDifficulty] = useState(0.5);

  // Student Management state
  const [students, setStudents] = useState([]);
  const [courseStudents, setCourseStudents] = useState([]);
  const [availableStudents, setAvailableStudents] = useState([]);
  const [studentViewMode, setStudentViewMode] = useState('course'); // 'course' (Lớp này) or 'all' (Toàn trường)
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [selectedEnrollIds, setSelectedEnrollIds] = useState([]);
  const [autoEnrollInCurrentCourse, setAutoEnrollInCurrentCourse] = useState(true);
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentEmail, setNewStudentEmail] = useState('');
  const [newStudentPassword, setNewStudentPassword] = useState('');
  const [selectedStudentDossier, setSelectedStudentDossier] = useState(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  // Classroom radar state
  const [radarData, setRadarData] = useState(null);
  const [loadingRadar, setLoadingRadar] = useState(false);

  // Change Password state
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState({ type: '', text: '' });
  const [isChangingPass, setIsChangingPass] = useState(false);

  // AI Configuration state
  const [aiConfig, setAiConfig] = useState({ is_configured: false, masked_key: '', model_name: 'gemini-3.5-flash-lite' });
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [isSavingKey, setIsSavingKey] = useState(false);
  const [isTestingAI, setIsTestingAI] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState({ type: '', text: '' });
  const [isResettingData, setIsResettingData] = useState(false);
  const [serverLogs, setServerLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState('');

  // Add Course state
  const [showAddCourseModal, setShowAddCourseModal] = useState(false);
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseCode, setNewCourseCode] = useState('');
  const [newCourseDesc, setNewCourseDesc] = useState('');
  const [isCreatingCourse, setIsCreatingCourse] = useState(false);

  // Load AI configuration
  const loadAIConfig = async () => {
    try {
      const data = await apiClient.getAIConfig();
      setAiConfig(data);
    } catch (err) {
      console.error('Lỗi tải cấu hình AI:', err);
    }
  };

  const loadServerLogs = async () => {
    setLoadingLogs(true);
    setLogsError('');
    try {
      const data = await apiClient.getAdminLogs(80);
      setServerLogs(data.logs || []);
    } catch (err) {
      setLogsError(err.message || 'Không thể tải nhật ký máy chủ.');
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'admin') loadAIConfig();
  }, [currentUser?.role]);

  useEffect(() => {
    if (currentUser?.role === 'admin' && activeTab === 'settings') {
      loadServerLogs();
    }
  }, [currentUser?.role, activeTab]);

  useEffect(() => {
    if (selectedCourseId) {
      setCurrentCourseId(selectedCourseId);
    } else if (!currentCourseId && courses.length > 0) {
      setCurrentCourseId(courses[0].id);
    }
  }, [selectedCourseId, courses, currentCourseId]);

  // Load documents
  const loadDocuments = async (targetCourseId) => {
    const cid = targetCourseId || currentCourseId;
    if (!cid) return;
    setLoadingDocs(true);
    try {
      const data = await apiClient.getDocuments(cid);
      setDocuments(data);
    } catch (err) {
      console.error('Lỗi tải tài liệu:', err);
    } finally {
      setLoadingDocs(false);
    }
  };

  // Helper: Format and parse option text safely (whether string or {id, text} object)
  const formatOptionText = (opt) => {
    if (!opt && opt !== 0) return '';
    if (typeof opt === 'string') return opt;
    if (typeof opt === 'object') {
      if (opt.text) {
        return opt.id ? `${opt.id}. ${opt.text}` : opt.text;
      }
      return JSON.stringify(opt);
    }
    return String(opt);
  };

  // Helper: Safely compare if option is the correct answer
  const isOptionCorrect = (opt, correctAnswer) => {
    if (!opt || !correctAnswer) return false;
    const correctStr = String(correctAnswer).trim();
    const correctUpper = correctStr.toUpperCase();
    if (typeof opt === 'string') {
      const optStr = opt.trim();
      const optUpper = optStr.toUpperCase();
      return (
        optStr === correctStr ||
        optUpper === correctUpper ||
        optUpper.startsWith(correctUpper) ||
        optUpper.startsWith(`${correctUpper}.`) ||
        optUpper.startsWith(`${correctUpper}:`) ||
        optStr.endsWith(correctStr)
      );
    }
    if (typeof opt === 'object') {
      const optId = String(opt.id || '').trim().toUpperCase();
      const optText = String(opt.text || '').trim();
      return (
        optId === correctUpper ||
        optText.toUpperCase() === correctUpper ||
        optText === correctStr ||
        `${optId}. ${optText}` === correctStr ||
        optText.startsWith(correctStr)
      );
    }
    return false;
  };

  // Helper: Safely retrieve options array regardless of format
  const getParsedOptions = (options) => {
    if (!options) return [];
    if (Array.isArray(options)) return options;
    if (typeof options === 'string') {
      try {
        const parsed = JSON.parse(options);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        return [options];
      }
    }
    return [];
  };

  // Load graph data for studio & initialize concepts
  const loadStudioGraph = async (forcedConceptId, targetCourseId) => {
    const cid = targetCourseId || currentCourseId;
    if (!cid) return;
    setLoadingGraph(true);
    try {
      const data = await apiClient.getKnowledgeGraph(cid);
      loadedGraphCourseRef.current = cid;
      setGraphData(data);
      if (data.nodes?.length > 0) {
        const stillExists = data.nodes.some(n => n.id === selectedConceptForQuestions);
        const targetId = forcedConceptId || (stillExists ? selectedConceptForQuestions : data.nodes[0].id);
        setSelectedConceptForQuestions(targetId);
        loadQuestions(targetId, cid);
      } else {
        setSelectedConceptForQuestions('');
        setConceptQuestions([]);
      }
    } catch (err) {
      console.error('Lỗi tải graph:', err);
      setGraphData({ nodes: [], edges: [] });
      setSelectedConceptForQuestions('');
      setConceptQuestions([]);
    } finally {
      setLoadingGraph(false);
    }
  };

  // Load questions for selected concept
  const loadQuestions = async (conceptId, targetCourseId) => {
    const cid = targetCourseId || currentCourseId;
    if (!cid || !conceptId) return;
    setLoadingQuestions(true);
    try {
      const data = await apiClient.getConceptQuestionsManage(cid, conceptId);
      setConceptQuestions(data || []);
    } catch (err) {
      console.error('Lỗi tải câu hỏi:', err);
      setConceptQuestions([]);
    } finally {
      setLoadingQuestions(false);
    }
  };

  // Load students for current course and all school students
  const loadStudents = async (targetCourseId) => {
    const cid = targetCourseId || currentCourseId;
    setLoadingStudents(true);
    try {
      if (cid) {
        const cData = await apiClient.getCourseStudents(cid);
        setCourseStudents(cData);
      } else {
        setCourseStudents([]);
      }
      if (currentUser?.role === 'admin') {
        const allData = await apiClient.getStudents();
        setStudents(allData);
      }
    } catch (err) {
      console.error('Lỗi tải học viên:', err);
    } finally {
      setLoadingStudents(false);
    }
  };

  // Load classroom radar
  const loadRadar = async (targetCourseId) => {
    const cid = targetCourseId || currentCourseId;
    if (!cid) {
      setRadarData(null);
      return;
    }
    setLoadingRadar(true);
    try {
      const data = await apiClient.getClassroomRadar(cid);
      setRadarData(data);
    } catch (err) {
      console.error('Lỗi tải radar:', err);
    } finally {
      setLoadingRadar(false);
    }
  };

  // Reactively reload active tab's data whenever course or tab changes
  useEffect(() => {
    if (!currentCourseId) return;

    if (activeTab === 'documents') {
      loadDocuments(currentCourseId);
      loadStudioGraph(null, currentCourseId);
    } else if (activeTab === 'studio' || activeTab === 'simulation') {
      loadStudioGraph(null, currentCourseId);
    } else if (activeTab === 'questions') {
      const sameCourseGraph = loadedGraphCourseRef.current === currentCourseId && graphData.nodes?.length > 0;
      const targetId = sameCourseGraph ? (selectedConceptForQuestions || graphData.nodes[0].id) : '';
      if (targetId) {
        loadQuestions(targetId, currentCourseId);
      } else {
        loadStudioGraph(null, currentCourseId);
      }
    } else if (activeTab === 'students') {
      loadStudents(currentCourseId);
    } else if (activeTab === 'radar') {
      loadRadar(currentCourseId);
    }
  }, [currentCourseId, activeTab]);

  const handleConceptChangeForQuestions = (conceptId) => {
    setSelectedConceptForQuestions(conceptId);
    loadQuestions(conceptId);
  };

  // Handle PDF Upload
  const handleUploadPDF = async (e) => {
    e.preventDefault();
    if (!uploadFile || !currentCourseId) return;

    setIsUploading(true);
    setUploadSuccessMsg('');
    try {
      const res = await apiClient.uploadDocument(currentCourseId, uploadFile);
      setUploadSuccessMsg(`Tải lên thành công: ${res.filename} (${res.total_pages} trang, ${res.extracted_length} ký tự).`);
      setUploadFile(null);
      loadDocuments();
    } catch (err) {
      alert('Lỗi tải tài liệu: ' + err.message);
    } finally {
      setIsUploading(false);
    }
  };

  // Handle Document Deletion (with optional cleanup of old course concepts)
  const handleDeleteDocument = (docId, filename) => {
    setDocDeleteTarget({ id: docId, filename });
    setDeleteConceptsWithDoc(false);
  };

  const confirmDeleteDocument = async () => {
    if (!docDeleteTarget || isDeletingDoc) return;
    setIsDeletingDoc(true);
    try {
      await apiClient.deleteDocument(currentCourseId, docDeleteTarget.id, deleteConceptsWithDoc);
      const removedConcepts = deleteConceptsWithDoc;
      setDocDeleteTarget(null);
      setDeleteConceptsWithDoc(false);
      await loadDocuments();
      if (removedConcepts) {
        await loadStudioGraph(null, currentCourseId);
        loadStudents(currentCourseId);
        loadRadar(currentCourseId);
        if (onRefreshData) onRefreshData();
      }
    } catch (err) {
      alert('Lỗi xóa tài liệu: ' + err.message);
    } finally {
      setIsDeletingDoc(false);
    }
  };

  const handleClearCourseCurriculum = async () => {
    if (!currentCourseId || isClearingCurriculum) return;
    const courseName = currentCourse?.title || 'môn học này';
    if (!window.confirm(`Dọn sạch toàn bộ ${graphData.nodes?.length || 0} khái niệm, câu hỏi, thẻ nhớ và tiến độ học cũ của lớp "${courseName}"? (Tài liệu PDF nếu còn sẽ được giữ nguyên).`)) {
      return;
    }
    setIsClearingCurriculum(true);
    try {
      const res = await apiClient.clearCourseCurriculum(currentCourseId);
      setExtractionLog([]);
      await loadStudioGraph(null, currentCourseId);
      loadStudents(currentCourseId);
      loadRadar(currentCourseId);
      if (onRefreshData) onRefreshData();
      alert(res.message || 'Đã dọn sạch dữ liệu học cũ của môn học.');
    } catch (err) {
      alert('Lỗi dọn sạch dữ liệu môn: ' + err.message);
    } finally {
      setIsClearingCurriculum(false);
    }
  };
  // Handle AI Knowledge Graph Extraction
  const handleExtractGraph = async () => {
    if (!currentCourseId) return;

    setIsExtracting(true);
    setExtractionLog([
      '1. Khởi động AI Engine và Trình phân tích PDF...',
      '2. Đọc ngữ cảnh văn bản từ tài liệu bài giảng đã nạp...',
      '3. Trích xuất danh sách Concepts chuẩn hóa Bloom Taxonomy...',
      '4. Phân tích quan hệ phụ thuộc tiên quyết (Prerequisites)...',
      '5. Chạy thuật toán Cycle-Breaking bảo đảm đồ thị thuần DAG...'
    ]);

    try {
      const res = await apiClient.extractKnowledgeGraph(currentCourseId);
      const sourceNote = res.extraction_source === 'gemini'
        ? `Nguồn AI: ${res.extraction_model}`
        : `Chế độ dự phòng (${res.fallback_reason || 'chưa dùng được Gemini — xem thêm trong Cài đặt > Server Logs'})`;
      setExtractionLog(prev => [
        ...prev,
        `✓ Hoàn tất! Đã trích xuất ${res.total_concepts} Concepts và ${res.total_prerequisites} quan hệ tiên quyết.`,
        `• ${sourceNote}`
      ]);
      if (onRefreshData) onRefreshData();
      loadStudioGraph();
    } catch (err) {
      setExtractionLog(prev => [...prev, `✕ Lỗi: ${err.message}`]);
    } finally {
      setIsExtracting(false);
    }
  };

  // Add Concept
  const handleAddConcept = async (e) => {
    e.preventDefault();
    if (!newConceptName.trim()) return;

    try {
      await apiClient.addConcept(currentCourseId, {
        name: newConceptName.trim(),
        description: newConceptDesc.trim(),
        importance_weight: Number(newConceptWeight)
      });
      setShowAddModal(false);
      setNewConceptName('');
      setNewConceptDesc('');
      loadStudioGraph();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert('Lỗi thêm concept: ' + err.message);
    }
  };

  // Update Concept
  const handleUpdateConcept = async (e) => {
    e.preventDefault();
    if (!editingConcept) return;

    try {
      await apiClient.updateConcept(currentCourseId, editingConcept.id, {
        name: editingConcept.name,
        description: editingConcept.description,
        importance_weight: Number(editingConcept.importance_weight)
      });
      setEditingConcept(null);
      loadStudioGraph();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert('Lỗi cập nhật: ' + err.message);
    }
  };

  // Delete Concept
  const handleDeleteConcept = async (conceptId) => {
    if (!confirm('Bạn có chắc muốn xóa khái niệm này khỏi đồ thị?')) return;
    try {
      await apiClient.deleteConcept(currentCourseId, conceptId);
      loadStudioGraph();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert('Lỗi xóa concept: ' + err.message);
    }
  };

  // Add Edge
  const handleAddEdge = async (e) => {
    e.preventDefault();
    if (!edgeSourceId || !edgeTargetId || edgeSourceId === edgeTargetId) {
      alert('Vui lòng chọn 2 khái niệm khác nhau!');
      return;
    }

    try {
      await apiClient.addPrerequisite(currentCourseId, edgeSourceId, edgeTargetId);
      setShowEdgeModal(false);
      setEdgeSourceId('');
      setEdgeTargetId('');
      loadStudioGraph();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert('Lỗi thêm cạnh: ' + err.message);
    }
  };

  // Delete Edge
  const handleDeleteEdge = async (edgeId) => {
    if (!confirm('Bạn có chắc muốn xóa cạnh quan hệ tiên quyết này?')) return;
    try {
      await apiClient.deletePrerequisite(currentCourseId, edgeId);
      loadStudioGraph();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert('Lỗi xóa cạnh: ' + err.message);
    }
  };

  const currentSelectedConcept = selectedConceptForQuestions || (graphData.nodes?.[0]?.id || '');
  const selectedConceptObj = graphData.nodes?.find(n => n.id === currentSelectedConcept);

  // AI Generate Questions
  const handleAIGenerateQuestions = async () => {
    const targetConceptId = currentSelectedConcept;
    if (!targetConceptId || !currentCourseId) return;
    setIsGeneratingAI(true);
    setAiGenSuccessMsg('');
    try {
      const res = await apiClient.generateAIQuestions(currentCourseId, targetConceptId, 5);
      setAiGenSuccessMsg(res.message || 'AI đã sinh thành công câu hỏi trắc nghiệm mới.');
      loadQuestions(targetConceptId);
    } catch (err) {
      alert('Lỗi khi AI sinh câu hỏi: ' + err.message);
    } finally {
      setIsGeneratingAI(false);
    }
  };

  // Add Manual Question
  const handleAddQuestionManual = async (e) => {
    e.preventDefault();
    const targetConceptId = currentSelectedConcept;
    if (!targetConceptId || !currentCourseId) {
      alert('Vui lòng chọn một khái niệm trước!');
      return;
    }
    if (!newQText.trim() || !newQOptA.trim() || !newQOptB.trim()) {
      alert('Vui lòng điền đầy đủ câu hỏi và ít nhất phương án A, B');
      return;
    }

    const options = [
      `A. ${newQOptA.trim()}`,
      `B. ${newQOptB.trim()}`,
      newQOptC.trim() ? `C. ${newQOptC.trim()}` : 'C. Không có phương án này',
      newQOptD.trim() ? `D. ${newQOptD.trim()}` : 'D. Tất cả đều sai'
    ];

    let correctVal = options[0];
    if (newQCorrect === 'B') correctVal = options[1];
    else if (newQCorrect === 'C') correctVal = options[2];
    else if (newQCorrect === 'D') correctVal = options[3];

    try {
      await apiClient.createQuestion(currentCourseId, targetConceptId, {
        question_text: newQText.trim(),
        options: options,
        correct_answer: correctVal,
        explanation: newQExplanation.trim() || 'Giải thích đáp án cho câu hỏi.',
        difficulty: Number(newQDifficulty)
      });
      setShowAddQuestionModal(false);
      setNewQText('');
      setNewQOptA('');
      setNewQOptB('');
      setNewQOptC('');
      setNewQOptD('');
      setNewQExplanation('');
      loadQuestions(targetConceptId);
    } catch (err) {
      alert('Lỗi tạo câu hỏi: ' + err.message);
    }
  };

  // Delete Question
  const handleDeleteQuestion = async (questionId) => {
    if (!confirm('Bạn có chắc muốn xóa câu hỏi này khỏi ngân hàng?')) return;
    try {
      await apiClient.deleteQuestion(currentCourseId, questionId);
      loadQuestions(currentSelectedConcept);
    } catch (err) {
      alert('Lỗi xóa câu hỏi: ' + err.message);
    }
  };

  // Open Enroll Modal
  const openEnrollModal = async () => {
    if (!currentCourseId) return;
    try {
      const avail = await apiClient.getAvailableStudentsForCourse(currentCourseId);
      setAvailableStudents(avail);
      setSelectedEnrollIds([]);
      setShowEnrollModal(true);
    } catch (err) {
      alert('Lỗi tải danh sách học viên chưa ghi danh: ' + err.message);
    }
  };

  // Confirm Enrollment of Selected Students
  const handleEnrollSelectedStudents = async () => {
    if (!currentCourseId || selectedEnrollIds.length === 0) {
      alert('Vui lòng chọn ít nhất 1 học viên để ghi danh!');
      return;
    }
    setIsEnrolling(true);
    try {
      const res = await apiClient.enrollStudentInCourse(currentCourseId, { user_ids: selectedEnrollIds });
      setShowEnrollModal(false);
      setSelectedEnrollIds([]);
      await loadStudents(currentCourseId);
      loadRadar(currentCourseId);
      if (onRefreshData) onRefreshData();
      alert(res.message || 'Ghi danh học viên thành công!');
    } catch (err) {
      alert('Lỗi ghi danh: ' + err.message);
    } finally {
      setIsEnrolling(false);
    }
  };

  // Quick Enroll student into current course from All-Students table
  const handleQuickEnroll = async (studentId, studentName) => {
    if (!currentCourseId) return;
    try {
      setStudents(prev => prev.map(s => {
        if (s.id === studentId) {
          const coursesList = s.enrolled_courses || [];
          if (!coursesList.some(c => c.id === currentCourseId)) {
            return {
              ...s,
              enrolled_courses: [...coursesList, { id: currentCourse.id, title: currentCourse.title, code: currentCourse.code }]
            };
          }
        }
        return s;
      }));

      const res = await apiClient.enrollStudentInCourse(currentCourseId, { user_id: studentId });
      await loadStudents(currentCourseId);
      loadRadar(currentCourseId);
      if (onRefreshData) onRefreshData();
    } catch (err) {
      await loadStudents(currentCourseId);
      alert('Lỗi ghi danh: ' + err.message);
    }
  };

  // Unenroll student from current course
  const handleUnenrollStudent = async (studentId, studentName) => {
    const courseTitle = currentCourse ? currentCourse.title : 'lớp này';
    const confirmed = window.confirm(
      `Bạn có chắc chắn muốn rút học viên "${studentName}" khỏi lớp "${courseTitle}"?\n\n(Lưu ý: Học viên sẽ không còn thấy môn học này trong danh sách lớp của mình. Tài khoản và hồ sơ học tập của học viên vẫn được lưu giữ an toàn trong hệ thống trường).`
    );
    if (!confirmed) return;
    try {
      // Optimistic update: Xóa ngay lập tức khỏi bảng danh sách lớp
      setCourseStudents(prev => prev.filter(s => s.id !== studentId));
      // Cập nhật danh sách toàn trường: loại bỏ môn này khỏi enrolled_courses
      setStudents(prev => prev.map(s => {
        if (s.id === studentId) {
          return {
            ...s,
            enrolled_courses: (s.enrolled_courses || []).filter(c => c.id !== currentCourseId)
          };
        }
        return s;
      }));

      await apiClient.unenrollStudentFromCourse(currentCourseId, studentId);
      await loadStudents(currentCourseId);
      loadRadar(currentCourseId);
      if (onRefreshData) onRefreshData();
    } catch (err) {
      await loadStudents(currentCourseId);
      alert('Lỗi rút học viên: ' + err.message);
    }
  };

  // Add Student
  const handleAddStudent = async (e) => {
    e.preventDefault();
    if (!newStudentEmail.trim() || !newStudentName.trim() || !newStudentPassword.trim()) {
      alert('Vui lòng điền đầy đủ thông tin học viên');
      return;
    }

    try {
      await apiClient.createStudent({
        email: newStudentEmail.trim(),
        full_name: newStudentName.trim(),
        password: newStudentPassword.trim(),
        course_id: autoEnrollInCurrentCourse ? currentCourseId : null
      });
      setShowAddStudentModal(false);
      setNewStudentName('');
      setNewStudentEmail('');
      setNewStudentPassword('');
      await loadStudents(currentCourseId);
      loadRadar(currentCourseId);
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert('Lỗi thêm học viên: ' + err.message);
    }
  };

  // Delete Student
  const handleDeleteStudent = async (studentId, studentName) => {
    if (!confirm(`Bạn có chắc muốn xóa VĨNH VIỄN tài khoản học viên "${studentName}"?\n\nCẢNH BÁO: Toàn bộ dữ liệu học tập, tiến độ và lịch sử làm bài của học viên này trong TOÀN TRƯỜNG sẽ bị xóa hoàn toàn khỏi cơ sở dữ liệu.`)) return;
    try {
      // Optimistic update
      setStudents(prev => prev.filter(s => s.id !== studentId));
      setCourseStudents(prev => prev.filter(s => s.id !== studentId));

      await apiClient.deleteStudent(studentId);
      await loadStudents(currentCourseId);
      loadRadar(currentCourseId);
      if (onRefreshData) onRefreshData();
    } catch (err) {
      await loadStudents(currentCourseId);
      alert('Lỗi xóa học viên: ' + err.message);
    }
  };

  // View Student Dossier
  const handleViewDossier = async (studentId) => {
    setLoadingDossier(true);
    setSelectedStudentDossier(null);
    try {
      const data = await apiClient.getStudentDetail(studentId, studentViewMode === 'course' ? currentCourseId : null);
      setSelectedStudentDossier(data);
    } catch (err) {
      alert('Lỗi tải hồ sơ học viên: ' + err.message);
    } finally {
      setLoadingDossier(false);
    }
  };

  // Handle Change Password
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMsg({ type: '', text: '' });

    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'Mật khẩu xác nhận không khớp!' });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordMsg({ type: 'error', text: 'Mật khẩu mới phải có tối thiểu 6 ký tự.' });
      return;
    }

    setIsChangingPass(true);
    try {
      const email = currentUser?.email || 'admin@learnos.edu.vn';
      const res = await apiClient.changePassword(email, oldPassword, newPassword);
      setPasswordMsg({
        type: 'success',
        text: `${res.message} (Tài khoản: ${res.email})`
      });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordMsg({ type: 'error', text: err.message });
    } finally {
      setIsChangingPass(false);
    }
  };

  // Handle Save Gemini API Key
  const handleSaveApiKey = async (e) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) {
      alert('Vui lòng nhập Google Gemini API Key!');
      return;
    }
    setIsSavingKey(true);
    setAiTestMsg({ type: '', text: '' });
    try {
      const res = await apiClient.saveAIConfig(apiKeyInput.trim());
      setAiTestMsg({ type: 'success', text: res.message || 'Đã lưu Google Gemini API Key thành công!' });
      setApiKeyInput('');
      loadAIConfig();
    } catch (err) {
      setAiTestMsg({ type: 'error', text: err.message });
    } finally {
      setIsSavingKey(false);
    }
  };

  // Handle Test Gemini AI
  const handleTestAI = async () => {
    setIsTestingAI(true);
    setAiTestMsg({ type: '', text: '' });
    try {
      const res = await apiClient.testAIConnection(apiKeyInput.trim() || undefined);
      setAiTestMsg({ 
        type: 'success', 
        text: `${res.message} AI phản hồi: "${res.reply}"` 
      });
      loadAIConfig();
    } catch (err) {
      setAiTestMsg({ type: 'error', text: err.message });
    } finally {
      setIsTestingAI(false);
    }
  };

  // Handle Reset System Data
  const handleResetData = async () => {
    if (!confirm('CẢNH BÁO: Thao tác này sẽ xóa toàn bộ Concepts, Quan hệ tiên quyết, Ngân hàng câu hỏi và lịch sử học tập và PDF của tất cả lớp.\\n\\nBạn có chắc chắn muốn thực hiện?')) {
      return;
    }
    setIsResettingData(true);
    try {
      const res = await apiClient.resetSystemData();
      alert(res.message || 'Đã dọn sạch dữ liệu hệ thống thành công!');
      if (onRefreshData) onRefreshData();
      loadDocuments();
      loadStudioGraph();
      loadQuestions();
    } catch (err) {
      alert('Lỗi khi dọn dẹp dữ liệu: ' + err.message);
    } finally {
      setIsResettingData(false);
    }
  };

  // Handle Create Course
  const handleCreateCourse = async (e) => {
    e.preventDefault();
    if (!newCourseTitle.trim() || !newCourseCode.trim()) {
      alert('Vui lòng điền tên và mã khóa học!');
      return;
    }
    setIsCreatingCourse(true);
    try {
      const res = await apiClient.createCourse({
        title: newCourseTitle.trim(),
        code: newCourseCode.trim().toUpperCase(),
        description: newCourseDesc.trim()
      });
      setShowAddCourseModal(false);
      setNewCourseTitle('');
      setNewCourseCode('');
      setNewCourseDesc('');
      setCurrentCourseId(res.id);
      if (onCourseChange) onCourseChange(res.id);
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert('Lỗi tạo khóa học: ' + err.message);
    } finally {
      setIsCreatingCourse(false);
    }
  };

  const [isDeletingCourse, setIsDeletingCourse] = useState(false);

  const handleDeleteCourse = async () => {
    const courseToDelete = courses.find(c => c.id === currentCourseId);
    if (!courseToDelete) return;
    if (courses.length <= 1) {
      alert('Hệ thống cần duy trì ít nhất 1 khóa học. Bạn không thể xóa khóa học duy nhất này.');
      return;
    }
    const confirmed = window.confirm(
      `Bạn có chắc chắn muốn xóa vĩnh viễn khóa học "${courseToDelete.title}" (${courseToDelete.code}) cùng toàn bộ tài liệu, khái niệm và dữ liệu liên quan? Hành động này không thể hoàn tác!`
    );
    if (!confirmed) return;

    setIsDeletingCourse(true);
    try {
      await apiClient.deleteCourse(currentCourseId);
      alert(`Đã xóa thành công khóa học "${courseToDelete.title}".`);
      const remainingCourses = courses.filter(c => c.id !== currentCourseId);
      const nextCourseId = remainingCourses[0]?.id || '';
      setCurrentCourseId(nextCourseId);
      if (onCourseChange) onCourseChange(nextCourseId);
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert('Lỗi xóa khóa học: ' + err.message);
    } finally {
      setIsDeletingCourse(false);
    }
  };

  return (
    <div className="teacher-portal-root">
      {/* Top Banner & Course Selector */}
      <div className="portal-hero-card glass-panel">
        <div className="portal-hero-orb" />

        <div className="portal-hero-content">
          <div className="portal-hero-text">
            <p className="workspace-kicker">Không gian giảng dạy</p>
            <h1 className="portal-title">{{documents: 'Thư viện tài liệu', studio: 'Bản đồ tri thức', questions: 'Ngân hàng câu hỏi', simulation: 'Mô phỏng và Phản biện AI', students: 'Học viên', radar: 'Tiến độ lớp', settings: 'Cài đặt'}[activeTab]}</h1>
          </div>

          <div className="portal-course-picker">
            <label htmlFor="managed-course">Lớp đang quản lý</label>
            <div className="portal-course-picker-group">
              <select
                id="managed-course" value={currentCourseId}
                onChange={(e) => {
                  setCurrentCourseId(e.target.value);
                  if (onCourseChange) onCourseChange(e.target.value);
                }}
                className="portal-select"
              >
                {courses.length === 0 && <option value="">-- Chưa có khóa học --</option>}
                {courses.map(c => (
                  <option key={c.id} value={c.id}>{c.title} ({c.code})</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowAddCourseModal(true)}
                className="btn-portal btn-secondary btn-sm"
                title="Tạo môn học mới"
              >
                <Plus size={14} />
                <span>Tạo lớp</span>
              </button>
              {activeTab === 'settings' && <button
                type="button"
                onClick={handleDeleteCourse}
                disabled={isDeletingCourse || courses.length <= 1}
                className="btn-portal btn-danger-soft btn-sm"
                title={courses.length <= 1 ? "Hệ thống cần tối thiểu 1 khóa học" : "Xóa vĩnh viễn khóa học đang chọn"}
                style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  color: 'var(--gap)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  cursor: courses.length <= 1 ? 'not-allowed' : 'pointer',
                  opacity: courses.length <= 1 ? 0.5 : 1
                }}
              >
                <Trash2 size={14} />
                <span>Xóa lớp</span>
              </button>}
            </div>
          </div>
        </div>

        {!externalOnTabChange && <div className="portal-nav-bar">
          <button
            onClick={() => setActiveTab('documents')}
            className={`portal-tab-item ${activeTab === 'documents' ? 'active' : ''}`}
          >
            <BookOpen size={16} />
            <span>Tài liệu và Trích xuất</span>
            {documents.length > 0 && (
              <span className="portal-tab-count">{documents.length}</span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('studio')}
            className={`portal-tab-item ${activeTab === 'studio' ? 'active' : ''}`}
          >
            <Network size={16} />
            <span>Knowledge Graph Studio</span>
            {graphData.nodes?.length > 0 && (
              <span className="portal-tab-count">{graphData.nodes.length} nodes</span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('questions')}
            className={`portal-tab-item ${activeTab === 'questions' ? 'active' : ''}`}
          >
            <Sparkles size={16} />
            <span>Ngân hàng Quiz và AI</span>
          </button>

          <button
            onClick={() => setActiveTab('simulation')}
            className={`portal-tab-item ${activeTab === 'simulation' ? 'active' : ''}`}
          >
            <BrainCircuit size={16} />
            <span>Mô phỏng và Phản biện AI</span>
          </button>

          <button
            onClick={() => setActiveTab('students')}
            className={`portal-tab-item ${activeTab === 'students' ? 'active' : ''}`}
          >
            <Users size={16} />
            <span>Học Viên và Lớp Học</span>
            <span className="portal-tab-count">{courseStudents.length}</span>
          </button>

          <button
            onClick={() => setActiveTab('radar')}
            className={`portal-tab-item ${activeTab === 'radar' ? 'active' : ''}`}
          >
            <BarChart2 size={16} />
            <span>Radar Lớp học</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`portal-tab-item ${activeTab === 'settings' ? 'active' : ''}`}
          >
            <Zap size={16} />
            <span>Cài Đặt và AI</span>
          </button>
        </div>}
      </div>

      {/* Empty state when system starts completely clean with 0 courses */}
      {!currentCourseId && !['settings', 'students'].includes(activeTab) && (
        <div className="portal-card glass-panel" style={{ textAlign: 'center', padding: '44px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
          <GraduationCap size={36} className="text-accent" />
          <h2 className="card-title" style={{ margin: 0 }}>Chưa có khóa học nào trong hệ thống</h2>
          <p className="card-desc" style={{ maxWidth: '460px', margin: 0 }}>
            Hãy tạo khóa học đầu tiên để bắt đầu tải giáo trình PDF, trích xuất bản đồ tri thức và mời học viên tham gia.
          </p>
          <button
            type="button"
            onClick={() => setShowAddCourseModal(true)}
            className="btn-portal btn-primary-gradient btn-sm"
            style={{ marginTop: '6px' }}
          >
            <Plus size={15} />
            <span>Tạo khóa học đầu tiên</span>
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: DOCUMENTS & AI EXTRACTION                                         */}
      {/* ========================================================================= */}
      {activeTab === 'documents' && currentCourseId && (
        <div className="documents-grid-layout">
          {/* Left: Upload and AI Extraction */}
          <div className="layout-col-left">
            <div className="portal-card glass-panel">
              <h2 className="card-title">
                <Upload size={18} className="text-accent" />
                <span>Tải lên tài liệu PDF</span>
              </h2>
              <p className="card-desc">
                Nguồn kiến thức gốc dùng để tạo bản đồ khái niệm, câu hỏi và trích dẫn.
              </p>

              <form onSubmit={handleUploadPDF} className="portal-form">
                <div className="file-drop-zone">
                  <input
                    type="file"
                    accept=".pdf"
                    id="pdf-upload"
                    className="hidden-file-input"
                    onChange={(e) => setUploadFile(e.target.files[0])}
                  />
                  <label htmlFor="pdf-upload" className="file-drop-label">
                    <FileText size={32} className="file-icon" />
                    <span className="file-name-text">
                      {uploadFile ? uploadFile.name : 'Chọn file PDF bài giảng'}
                    </span>
                    <span className="file-size-hint">
                      {uploadFile ? `${(uploadFile.size / 1024).toFixed(1)} KB` : 'Click để tải lên tài liệu môn học'}
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!uploadFile || isUploading}
                  className="btn-portal btn-primary-gradient"
                >
                  {isUploading ? (
                    <>
                      <RefreshCw size={16} className="spin-icon" />
                      <span>Đang xử lý và trích xuất văn bản...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={16} />
                      <span>Lưu và Nạp Vào Ngân Hàng Tri Thức</span>
                    </>
                  )}
                </button>
              </form>

              {uploadSuccessMsg && (
                <div className="banner-success">
                  <CheckCircle2 size={16} />
                  <span>{uploadSuccessMsg}</span>
                </div>
              )}
            </div>

            {/* AI Graph Extraction Box */}
            <div className="portal-card glass-panel extract-box">
              <h2 className="card-title">
                <Sparkles size={18} className="text-accent" />
                <span>Tạo bản đồ tri thức (DAG)</span>
              </h2>
              <p className="card-desc">
                Tự động trích xuất khái niệm và thứ tự học từ giáo trình PDF.
              </p>

              <button
                onClick={handleExtractGraph}
                disabled={isExtracting || documents.length === 0}
                className="btn-portal btn-purple-gradient"
              >
                {isExtracting ? (
                  <>
                    <RefreshCw size={16} className="spin-icon" />
                    <span>AI Đang Xây Dựng Đồ Thị Tri Thức...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    <span>Kích Hoạt Xây Dựng Đồ Thị DAG</span>
                  </>
                )}
              </button>

              {extractionLog.length > 0 && (
                <div className="console-log-box">
                  {extractionLog.map((log, idx) => (
                    <div key={idx} className="console-line">
                      <span className="console-prompt">&gt;</span>
                      <span>{log}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Uploaded Documents List */}
          <div className="layout-col-right">
            <div className="portal-card glass-panel">
              <div className="card-header-row">
                <div>
                  <h2 className="card-title">
                    <FileText size={18} className="text-accent" />
                    <span>Tài liệu đã tải lên ({documents.length})</span>
                  </h2>
                  <p className="card-desc">
                    Danh sách giáo trình đang dùng cho môn học này.
                  </p>
                </div>
                <button
                  onClick={() => loadDocuments()}
                  className="icon-action-btn"
                  title="Làm mới danh sách"
                >
                  <RefreshCw size={16} className={loadingDocs ? 'spin-icon' : ''} />
                </button>
              </div>

              {loadingDocs ? (
                <div className="loading-state-box">
                  <RefreshCw size={24} className="spin-icon text-accent" />
                  <span>Đang tải danh sách tài liệu...</span>
                </div>
              ) : documents.length === 0 ? (
                <div className="empty-state-box">
                  <FileText size={40} className="empty-icon" />
                  <p className="empty-title">Chưa có tài liệu nào được nạp cho môn học này.</p>
                  <p className="empty-subtitle">Hãy tải lên một file giáo trình PDF ở khung bên trái.</p>
                </div>
              ) : (
                <div className="documents-list">
                  {documents.map((doc) => (
                    <div key={doc.id} className="doc-item-card">
                      <div className="doc-item-left">
                        <div className="doc-icon-badge">
                          <FileText size={20} />
                        </div>
                        <div className="doc-item-info">
                          <h3 className="doc-title">{doc.filename}</h3>
                          <div className="doc-meta-row">
                            <span>Dung lượng: {(doc.file_size / 1024).toFixed(1)} KB</span>
                            <span>•</span>
                            <span>Độ dài văn bản: {doc.extracted_length.toLocaleString()} ký tự</span>
                            <span>•</span>
                            <span>
                              {doc.created_at ? new Date(doc.created_at).toLocaleDateString('vi-VN') : '—'}
                            </span>
                          </div>
                          {doc.preview && (
                            <p className="doc-preview-quote">
                              "{doc.preview}"
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => handleDeleteDocument(doc.id, doc.filename)}
                        className="btn-delete-icon"
                        title="Xóa tài liệu"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {!loadingDocs && graphData.nodes?.length > 0 && (
                <div
                  style={{
                    marginTop: '14px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: documents.length === 0 ? 'var(--decay-bg)' : 'var(--navy)',
                    border: `1px solid ${documents.length === 0 ? 'var(--decay-border)' : 'var(--line)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap'
                  }}
                >
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink)', lineHeight: 1.45 }}>
                    {documents.length === 0
                      ? `Môn học không còn file PDF nhưng vẫn còn ${graphData.nodes.length} khái niệm và dữ liệu học cũ bên phía học viên.`
                      : `Môn học đang có ${graphData.nodes.length} khái niệm trên bản đồ tri thức.`}
                  </div>
                  <button
                    type="button"
                    onClick={handleClearCourseCurriculum}
                    disabled={isClearingCurriculum}
                    className="btn-portal btn-secondary btn-sm"
                    style={{ color: 'var(--gap)', borderColor: 'var(--gap-border)' }}
                  >
                    <Trash2 size={14} />
                    <span>{isClearingCurriculum ? 'Đang dọn...' : 'Xóa khái niệm và dữ liệu học cũ'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: GRAPH STUDIO (DAG EDITOR)                                          */}
      {/* ========================================================================= */}
      {activeTab === 'studio' && currentCourseId && (
        <div className="studio-container space-y-6">
          <div className="studio-header-row">
            <div>
              <h2 className="card-title">
                <Network size={20} className="text-accent" />
                <span>Bản đồ tri thức (DAG)</span>
              </h2>
              <p className="card-desc">
                Chỉnh sửa khái niệm và thứ tự học tiên quyết.
              </p>
            </div>

            <div className="studio-actions-group">
              <button
                onClick={() => setShowAddModal(true)}
                className="btn-portal btn-primary-gradient btn-sm"
              >
                <Plus size={15} />
                <span>Thêm Khái Niệm</span>
              </button>
              <button
                onClick={() => setShowEdgeModal(true)}
                className="btn-portal btn-secondary btn-sm"
              >
                <LinkIcon size={15} />
                <span>Nối Tiên Quyết</span>
              </button>
              {graphData.nodes?.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearCourseCurriculum}
                  disabled={isClearingCurriculum}
                  className="btn-portal btn-secondary btn-sm"
                  style={{ color: 'var(--gap)', borderColor: 'var(--gap-border)' }}
                  title="Xóa toàn bộ khái niệm, câu hỏi, thẻ nhớ và tiến độ cũ của môn này"
                >
                  <Trash2 size={14} />
                  <span>{isClearingCurriculum ? 'Đang xóa...' : 'Xóa sạch đồ thị môn'}</span>
                </button>
              )}
              <button
                onClick={() => loadStudioGraph()}
                className="icon-action-btn"
                title="Làm mới đồ thị"
              >
                <RefreshCw size={16} className={loadingGraph ? 'spin-icon' : ''} />
              </button>
            </div>
          </div>

          {graphData.nodes.length > 0 && graphData.topological_order?.length === 0 && <p role="alert">Đồ thị đang có vòng lặp. Hãy kiểm tra và gỡ quan hệ tiên quyết sai trước khi dùng thứ tự học.</p>}
          {/* Concepts Grid */}
          <div className="concepts-studio-grid">
            {graphData.nodes?.map((node) => {
              const incomingEdges = graphData.edges?.filter(e => e.target === node.id) || [];
              const outgoingEdges = graphData.edges?.filter(e => e.source === node.id) || [];

              return (
                <div key={node.id} className="concept-studio-card glass-panel">
                  <div>
                    <div className="concept-card-top">
                      <h3 className="concept-card-name">{node.name}</h3>
                      <div className="concept-card-controls">
                        <button
                          onClick={() => setEditingConcept(node)}
                          className="btn-icon-subtle"
                          title="Chỉnh sửa khái niệm"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          onClick={() => handleDeleteConcept(node.id)}
                          className="btn-icon-danger"
                          title="Xóa khái niệm"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <p className="concept-card-desc">
                      {node.description || 'Chưa có mô tả chi tiết cho khái niệm này.'}
                    </p>

                    <div className="concept-tags-row">
                      <span className="concept-tag-weight">Trọng số: {node.importance_weight ?? 1.0}</span>
                      <span className="concept-tag-slug">{node.slug}</span>
                    </div>
                  </div>

                  <div className="concept-card-footer">
                    <div className="edge-stat-line">
                      <span>Cần học trước ({incomingEdges.length}):</span>
                      <span className="font-semibold text-slate-200">
                        {incomingEdges.length === 0 ? 'Gốc (Không có)' : `${incomingEdges.length} khái niệm`}
                      </span>
                    </div>
                    <div className="edge-stat-line">
                      <span>Mở khóa cho ({outgoingEdges.length}):</span>
                      <span className="font-semibold text-accent">
                        {outgoingEdges.length} khái niệm
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Prerequisite Edges Table */}
          <div className="portal-card glass-panel">
            <h3 className="card-title">
              <LinkIcon size={18} className="text-accent" />
              <span>Danh Sách Cạnh Tiên Quyết (Prerequisite Relations)</span>
            </h3>

            <div className="table-responsive">
              <table className="portal-data-table">
                <thead>
                  <tr>
                    <th>Kiến Thức Tiên Quyết (Source)</th>
                    <th>Quan Hệ</th>
                    <th>Kiến Thức Đích (Target)</th>
                    <th>Độ Tin Cậy</th>
                    <th style={{ textAlign: 'right' }}>Thao Tác</th>
                  </tr>
                </thead>
                <tbody>
                  {graphData.edges?.map((edge) => {
                    const srcNode = graphData.nodes?.find(n => n.id === edge.source);
                    const tgtNode = graphData.nodes?.find(n => n.id === edge.target);

                    return (
                      <tr key={edge.id}>
                        <td className="font-semibold text-slate-200">
                          {srcNode?.name || edge.source}
                        </td>
                        <td className="edge-arrow-cell">
                          ───►
                        </td>
                        <td className="font-semibold text-emerald">
                          {tgtNode?.name || edge.target}
                        </td>
                        <td className="text-muted">
                          {edge.confidence_score ?? 1.0}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            onClick={() => handleDeleteEdge(edge.id)}
                            className="btn-delete-icon"
                            title="Xóa quan hệ tiên quyết"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: QUESTION STUDIO & AI QUIZ GENERATOR                                */}
      {/* ========================================================================= */}
      {activeTab === 'questions' && currentCourseId && (
        <div className="questions-container space-y-6">
          <div className="portal-card glass-panel quiz-toolbar-card">
            <div>
              <h2 className="card-title">
                <Sparkles size={20} className="text-accent" />
                <span>Ngân hàng câu hỏi</span>
              </h2>
              <p className="card-desc">
                Quản lý câu hỏi trắc nghiệm hoặc tạo nhanh câu hỏi mới từ tài liệu.
              </p>
            </div>

            <div className="quiz-toolbar-actions">
              <div className="concept-selector-inline">
                <label>Khái niệm:</label>
                <select
                  value={currentSelectedConcept}
                  onChange={(e) => handleConceptChangeForQuestions(e.target.value)}
                  className="portal-select"
                >
                  {graphData.nodes?.length === 0 && (
                    <option value="">-- Đang tải khái niệm... --</option>
                  )}
                  {graphData.nodes?.map(n => (
                    <option key={n.id} value={n.id}>{n.name}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={handleAIGenerateQuestions}
                disabled={isGeneratingAI || !currentSelectedConcept}
                className="btn-portal btn-purple-gradient btn-sm"
              >
                {isGeneratingAI ? (
                  <>
                    <RefreshCw size={15} className="spin-icon" />
                    <span>AI Đang Sinh Câu Hỏi...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={15} />
                    <span>AI Tự Động Sinh 5 Câu Hỏi</span>
                  </>
                )}
              </button>

              <button
                onClick={() => setShowAddQuestionModal(true)}
                disabled={!currentSelectedConcept}
                className="btn-portal btn-secondary btn-sm"
              >
                <Plus size={15} />
                <span>Thêm Thủ Công</span>
              </button>
            </div>
          </div>

          {aiGenSuccessMsg && (
            <div className="banner-success">
              <CheckCircle2 size={16} />
              <span>{aiGenSuccessMsg}</span>
            </div>
          )}

          {/* Questions List */}
          <div className="space-y-4">
            <div className="questions-list-header">
              <span>
                Đang hiển thị <strong className="text-slate-100">{conceptQuestions.length}</strong> câu hỏi cho: <strong className="text-accent">{selectedConceptObj?.name || 'Khái niệm đã chọn'}</strong>
              </span>
              <button
                onClick={() => loadQuestions(currentSelectedConcept)}
                className="icon-text-btn"
              >
                <RefreshCw size={14} className={loadingQuestions ? 'spin-icon' : ''} />
                <span>Làm mới</span>
              </button>
            </div>

            {loadingQuestions ? (
              <div className="loading-state-box">
                <RefreshCw size={24} className="spin-icon text-accent" />
                <span>Đang tải ngân hàng câu hỏi...</span>
              </div>
            ) : conceptQuestions.length === 0 ? (
              <div className="empty-state-box">
                <HelpCircle size={40} className="empty-icon" />
                <p className="empty-title">Chưa có câu hỏi nào cho khái niệm này.</p>
                <p className="empty-subtitle">
                  Nhấn nút <strong>"AI Tự Động Sinh 5 Câu Hỏi"</strong> ở trên để AI tạo ngay bộ đề chuẩn!
                </p>
              </div>
            ) : (
              conceptQuestions.map((q, idx) => (
                <div key={q.id} className="question-item-card glass-panel">
                  <div className="question-card-top">
                    <div className="question-title-group">
                      <span className="question-index-badge">{idx + 1}</span>
                      <div>
                        <h3 className="question-text-title">{q.question_text}</h3>
                        <div className="question-meta-tags">
                          <span className="tag-difficulty">Độ khó: {q.difficulty}</span>
                          <span>•</span>
                          <span>{q.question_type}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDeleteQuestion(q.id)}
                      className="btn-delete-icon"
                      title="Xóa câu hỏi"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  {/* Options */}
                  <div className="options-grid">
                    {getParsedOptions(q.options).map((opt, optIdx) => {
                      const isCorrect = isOptionCorrect(opt, q.correct_answer);
                      return (
                        <div
                          key={optIdx}
                          className={`option-box ${isCorrect ? 'correct' : ''}`}
                        >
                          <span>{formatOptionText(opt)}</span>
                          {isCorrect && (
                            <span className="correct-pill">
                              <Check size={12} /> Đáp án đúng
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Explanation */}
                  {q.explanation && (
                    <div className="explanation-callout">
                      <strong>Giải thích đáp án:</strong>
                      <p>{q.explanation}</p>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3.5: MULTI-AGENT CLASSROOM SIMULATION & 2-AGENT FEEDBACK (arXiv)      */}
      {/* ========================================================================= */}
      {activeTab === 'simulation' && currentCourseId && (
        <ClassroomSimulationStudio
          courseId={currentCourseId}
          courseTitle={currentCourse?.title}
          graphData={graphData}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 4: STUDENTS DIRECTORY & DOSSIER                                       */}
      {/* ========================================================================= */}
      {activeTab === 'students' && (
        <div className="students-container space-y-6">
          {/* View Mode Switcher */}
          <div style={{ display: 'flex', gap: '8px', paddingBottom: '4px' }}>
            <button
              type="button"
              onClick={() => setStudentViewMode('course')}
              className={`portal-tab-item ${studentViewMode === 'course' ? 'active' : ''}`}
              style={{ padding: '8px 16px', borderRadius: '8px', fontSize: '13px' }}
            >
              <GraduationCap size={15} />
              <span>Lớp Học Phần: {currentCourse?.title}</span>
              <span className="portal-tab-count">{courseStudents.length}</span>
            </button>
            {currentUser?.role === 'admin' && <button
              type="button"
              onClick={() => setStudentViewMode('all')}
              className={`portal-tab-item ${studentViewMode === 'all' ? 'active' : ''}`}
              style={{ padding: '8px 16px', borderRadius: '8px', fontSize: '13px' }}
            >
              <Users size={15} />
              <span>Toàn Bộ Học Viên Trường</span>
              <span className="portal-tab-count">{students.length}</span>
            </button>}
          </div>

          {studentViewMode === 'course' ? (
            /* COURSE ROSTER VIEW */
            <>
              <div className="studio-header-row">
                <div>
                  <h2 className="card-title">
                    <GraduationCap size={20} className="text-accent" />
                    <span>Học Viên Lớp Học Phần: {currentCourse?.title} ({courseStudents.length})</span>
                  </h2>
                  <p className="card-desc">
                    Danh sách sinh viên chính thức được ghi danh trong học phần này. Bạn có thể thêm hoặc rút sinh viên khỏi lớp mà không ảnh hưởng tài khoản.
                  </p>
                </div>

                <div className="studio-actions-group">
                  <button
                    onClick={openEnrollModal}
                    className="btn-portal btn-primary-gradient btn-sm"
                    title="Ghi danh học viên có sẵn vào lớp"
                  >
                    <UserPlus size={15} />
                    <span>Ghi Danh Vào Lớp</span>
                  </button>
                  <button
                    onClick={() => setShowAddStudentModal(true)}
                    className="btn-portal btn-secondary btn-sm"
                    title="Tạo mới tài khoản sinh viên"
                  >
                    <Plus size={15} />
                    <span>+ Tạo Học Viên Mới</span>
                  </button>
                  <button
                    onClick={() => loadStudents()}
                    className="icon-action-btn"
                    title="Làm mới danh sách"
                  >
                    <RefreshCw size={16} className={loadingStudents ? 'spin-icon' : ''} />
                  </button>
                </div>
              </div>

              <div className="portal-card glass-panel no-padding">
                <div className="table-responsive">
                  <table className="portal-data-table">
                    <thead>
                      <tr>
                        <th>Họ Và Tên</th>
                        <th>Email</th>
                        <th>Khái Niệm Đã Học (Môn Này)</th>
                        <th>Mastery Môn Học</th>
                        <th>Cảnh Báo Quên (Decay)</th>
                        <th>Ngày Ghi Danh</th>
                        <th style={{ textAlign: 'right' }}>Thao Tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courseStudents.length === 0 ? (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--muted)' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                              <GraduationCap size={36} style={{ color: 'var(--quiet)' }} />
                              <p style={{ margin: 0, fontSize: '15px' }}>Chưa có học viên nào được ghi danh vào lớp học phần này.</p>
                              <button
                                type="button"
                                onClick={openEnrollModal}
                                className="btn-portal btn-primary-gradient btn-sm"
                                style={{ marginTop: '8px' }}
                              >
                                <UserPlus size={14} />
                                <span>Ghi Danh Học Viên Ngay</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        courseStudents.map((st) => (
                          <tr key={st.id}>
                            <td className="font-semibold text-slate-100">{st.full_name}</td>
                            <td className="font-mono text-slate-300">{st.email}</td>
                            <td>{st.concepts_practiced} khái niệm</td>
                            <td>
                              <span className={`mastery-pill ${st.avg_mastery >= 0.75 ? 'pill-high' : st.avg_mastery >= 0.50 ? 'pill-med' : 'pill-low'}`}>
                                {(st.avg_mastery * 100).toFixed(0)}%
                              </span>
                            </td>
                            <td>
                              {st.decay_warning_count > 0 ? (
                                <span className="decay-alert-pill">
                                  <AlertTriangle size={12} />
                                  <span>{st.decay_warning_count} cần ôn</span>
                                </span>
                              ) : (
                                <span className="text-muted">Tốt (0)</span>
                              )}
                            </td>
                            <td className="text-muted">
                              {st.enrolled_at ? new Date(st.enrolled_at).toLocaleDateString('vi-VN') : '—'}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="actions-cell">
                                <button
                                  onClick={() => handleViewDossier(st.id)}
                                  className="btn-view-dossier"
                                  title="Xem hồ sơ năng lực chi tiết"
                                >
                                  <Eye size={13} />
                                  <span>Hồ Sơ</span>
                                </button>
                                <button
                                  onClick={() => handleUnenrollStudent(st.id, st.full_name)}
                                  className="btn-delete-icon"
                                  title="Rút học viên khỏi lớp này (không xóa tài khoản)"
                                  style={{ color: 'var(--decay)', borderColor: 'rgba(245, 158, 11, 0.3)' }}
                                >
                                  <UserMinus size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            /* ALL SCHOOL STUDENTS VIEW */
            <>
              <div className="studio-header-row">
                <div>
                  <h2 className="card-title">
                    <Users size={20} className="text-accent" />
                    <span>Tất Cả Học Viên Trong Toàn Trường ({students.length})</span>
                  </h2>
                  <p className="card-desc">
                    Danh sách tổng hợp tài khoản sinh viên trong toàn bộ hệ thống trường. Xem các môn học viên đang theo học hoặc xóa tài khoản.
                  </p>
                </div>

                <div className="studio-actions-group">
                  <button
                    onClick={() => setShowAddStudentModal(true)}
                    className="btn-portal btn-primary-gradient btn-sm"
                  >
                    <Plus size={15} />
                    <span>Thêm Học Viên Mới</span>
                  </button>
                  <button
                    onClick={() => loadStudents()}
                    className="icon-action-btn"
                    title="Làm mới danh sách"
                  >
                    <RefreshCw size={16} className={loadingStudents ? 'spin-icon' : ''} />
                  </button>
                </div>
              </div>

              <div className="portal-card glass-panel no-padding">
                <div className="table-responsive">
                  <table className="portal-data-table">
                    <thead>
                      <tr>
                        <th>Họ Và Tên</th>
                        <th>Email</th>
                        <th>Các Môn Đang Học</th>
                        <th>Khái Niệm Đã Học</th>
                        <th>Mastery Chung</th>
                        <th>Ngày Tạo Tài Khoản</th>
                        <th style={{ textAlign: 'right' }}>Thao Tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((st) => {
                        const isEnrolledInCurrent = st.enrolled_courses?.some(c => c.id === currentCourseId);
                        return (
                          <tr key={st.id}>
                            <td className="font-semibold text-slate-100">{st.full_name}</td>
                            <td className="font-mono text-slate-300">{st.email}</td>
                            <td>
                              {st.enrolled_courses && st.enrolled_courses.length > 0 ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                  {st.enrolled_courses.map(c => {
                                    const isCurrent = c.id === currentCourseId;
                                    return (
                                      <span
                                        key={c.id}
                                        style={{
                                          padding: '2px 8px',
                                          borderRadius: '4px',
                                          fontSize: '11px',
                                          fontWeight: isCurrent ? 600 : 400,
                                          background: isCurrent ? 'rgba(56, 189, 248, 0.2)' : 'rgba(148, 163, 184, 0.1)',
                                          color: isCurrent ? 'var(--learning)' : '#cbd5e1',
                                          border: isCurrent ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(148, 163, 184, 0.2)'
                                        }}
                                        title={isCurrent ? 'Đang học lớp này' : ''}
                                      >
                                        {isCurrent ? '★ ' : ''}{c.code || c.title}
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <span style={{ color: 'var(--quiet)', fontSize: '12px', fontStyle: 'italic' }}>Chưa ghi danh môn nào</span>
                              )}
                            </td>
                            <td>{st.concepts_practiced} khái niệm</td>
                            <td>
                              <span className={`mastery-pill ${st.avg_mastery >= 0.75 ? 'pill-high' : st.avg_mastery >= 0.50 ? 'pill-med' : 'pill-low'}`}>
                                {(st.avg_mastery * 100).toFixed(0)}%
                              </span>
                            </td>
                            <td className="text-muted">
                              {st.created_at ? new Date(st.created_at).toLocaleDateString('vi-VN') : '—'}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="actions-cell">
                                <button
                                  onClick={() => handleViewDossier(st.id)}
                                  className="btn-view-dossier"
                                  title="Xem hồ sơ học tập toàn diện"
                                >
                                  <Eye size={13} />
                                  <span>Hồ Sơ</span>
                                </button>
                                {isEnrolledInCurrent ? (
                                  <button
                                    onClick={() => handleUnenrollStudent(st.id, st.full_name)}
                                    className="btn-delete-icon"
                                    title={`Rút khỏi lớp "${currentCourse?.title}"`}
                                    style={{ color: 'var(--decay)', borderColor: 'rgba(245, 158, 11, 0.35)' }}
                                  >
                                    <UserMinus size={15} />
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleQuickEnroll(st.id, st.full_name)}
                                    className="btn-view-dossier"
                                    title={`Ghi danh vào lớp "${currentCourse?.title}"`}
                                    style={{ color: 'var(--mastered)', borderColor: 'rgba(16, 185, 129, 0.35)' }}
                                  >
                                    <UserPlus size={13} />
                                    <span>Vào Lớp</span>
                                  </button>
                                )}
                                <button
                                  onClick={() => handleDeleteStudent(st.id, st.full_name)}
                                  className="btn-delete-icon"
                                  title="Xóa vĩnh viễn tài khoản học viên khỏi toàn trường"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: CLASSROOM RADAR                                                    */}
      {/* ========================================================================= */}
      {activeTab === 'radar' && currentCourseId && (
        <div className="radar-container space-y-6">
          <div className="studio-header-row">
            <div>
              <h2 className="card-title">
                <BarChart2 size={20} className="text-accent" />
                <span>Bản đồ Năng lực Lớp học (Radar Heatmap)</span>
              </h2>
              <p className="card-desc">
                Quét toàn bộ học viên để phát hiện các lỗ hổng kiến thức tiên quyết và nguy cơ suy giảm trí nhớ Ebbinghaus.
              </p>
            </div>
            <button
              onClick={() => loadRadar()}
              className="icon-action-btn"
            >
              <RefreshCw size={16} className={loadingRadar ? 'spin-icon' : ''} />
            </button>
          </div>

          {loadingRadar ? (
            <div className="loading-state-box">
              <RefreshCw size={28} className="spin-icon text-accent" />
              <span>Đang tính toán ma trận tri thức lớp học...</span>
            </div>
          ) : radarData ? (
            <div className="radar-grid">
              {radarData.concept_heatmaps?.map((c) => (
                <div key={c.concept_id} className="radar-concept-card glass-panel">
                  <h3 className="radar-card-name" title={c.concept_name}>{c.concept_name}</h3>
                  <span className="radar-card-slug">{c.slug}</span>

                  <div className="radar-stat-metric">
                    <span className="metric-label">Mastery Trung Bình:</span>
                    <span className="metric-val">{(c.avg_mastery * 100).toFixed(0)}%</span>
                  </div>

                  <div className="radar-stat-breakdown">
                    <div className="breakdown-item text-emerald">
                      <span>Đã làm chủ (&ge;70%):</span>
                      <strong>{c.mastered_students} SV</strong>
                    </div>
                    <div className="breakdown-item text-decay">
                      <span>Nguy cơ suy giảm trí nhớ:</span>
                      <strong>{c.decay_risk_students} SV</strong>
                    </div>
                    <div className="breakdown-item text-gap">
                      <span>Hổng kiến thức (&lt;40%):</span>
                      <strong>{c.gap_students} SV</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: SYSTEM SETTINGS, AI ENGINE & ADMIN SECURITY                        */}
      {/* ========================================================================= */}
      {activeTab === 'settings' && (
        <div className="settings-tab-layout">
          {currentUser?.role === 'admin' && <>
          <div className="settings-card glass-panel">
            <div className="settings-header">
              <div className="settings-icon-badge">
                <Zap size={24} className="text-accent" />
              </div>
              <h2 className="settings-title">Trạng Thái Kết Nối Google Gemini AI</h2>
              <p className="settings-desc">
                Cốt lõi trí tuệ nhân tạo điều hành toàn bộ pipeline: Bóc tách đồ thị tri thức, sinh câu hỏi trắc nghiệm và Gia sư AI tương tác.
              </p>
            </div>

            {/* AI Status Banner */}
            <div className="ai-status-banner">
              <div className="ai-status-left">
                <span className="ai-pulse-dot" style={{ background: aiConfig.is_configured ? 'var(--mastered)' : 'var(--decay)' }} />
                <div>
                  <div className="ai-status-heading">
                    {aiConfig.is_configured
                      ? 'Google Gemini AI: Đang Hoạt Động'
                      : 'Chế độ Đánh giá Nội bộ (Chưa gắn Gemini API Key)'}
                  </div>
                  <div className="ai-status-sub">
                    Model: <strong>{aiConfig.model_name || 'gemini-3.5-flash-lite'}</strong> • Nạp qua biến môi trường backend <code>.env</code>
                  </div>
                </div>
              </div>
              <span className="badge-active-ai" style={aiConfig.is_configured ? undefined : { background: 'var(--decay-bg)', color: 'var(--decay)', borderColor: 'var(--decay-border)' }}>
                {aiConfig.is_configured ? 'SẴN SÀNG' : 'NỘI BỘ'}
              </span>
            </div>

            <div className="gemini-info-grid">
              <div className="gemini-info-box">
                <span className="info-label">Khóa API hiện hành:</span>
                <span className="info-value">
                  {aiConfig.is_configured ? aiConfig.masked_key : 'Chưa cấu hình (đang dùng thuật toán nội bộ)'}
                </span>
              </div>
              <div className="gemini-info-box">
                <span className="info-label">Trạng thái cấu hình:</span>
                <span className={`info-value ${aiConfig.is_configured ? 'text-accent' : ''}`}>
                  {aiConfig.is_configured ? 'Đã kích hoạt Gemini API' : 'Chế độ dự phòng nội bộ'}
                </span>
              </div>
            </div>

            {/* AI Test Action */}
            <div className="ai-test-control-section">
              <div className="ai-test-desc">
                Kiểm tra khả năng phản hồi trực tiếp từ Google Gemini API:
              </div>
              <div className="settings-btn-row">
                <button
                  type="button"
                  onClick={handleTestAI}
                  disabled={isTestingAI}
                  className="btn-portal btn-primary-gradient"
                >
                  {isTestingAI ? (
                    <>
                      <RefreshCw size={15} className="spin-icon" />
                      <span>Đang ping Gemini AI...</span>
                    </>
                  ) : (
                    <>
                      <Zap size={15} />
                      <span>Kiểm Tra Kết Nối AI (Live Ping)</span>
                    </>
                  )}
                </button>
              </div>

              {aiTestMsg.text && (
                <div className={aiTestMsg.type === 'success' ? 'banner-success mt-3' : 'banner-error mt-3'}>
                  {aiTestMsg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  <span>{aiTestMsg.text}</span>
                </div>
              )}
            </div>

            {/* Optional Key Update Accordion */}
            <details className="mt-4 advanced-key-details">
              <summary className="advanced-key-summary">
                <span>Tuỳ chọn: Cập nhật API Key mới (nếu muốn thay đổi)</span>
              </summary>
              <form onSubmit={handleSaveApiKey} className="portal-form mt-3">
                <div className="portal-form-group">
                  <label>Nhập Google Gemini API Key mới:</label>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="Dán API Key mới tại đây..."
                    className="portal-input"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSavingKey || !apiKeyInput.trim()}
                  className="btn-portal btn-secondary btn-sm"
                >
                  {isSavingKey ? 'Đang lưu...' : 'Lưu Vào .env'}
                </button>
              </form>
            </details>
          </div>

          {/* Card 2: Data Management & Clean Slate Reset */}
          <div className="settings-card glass-panel">
            <div className="settings-header">
              <div className="settings-icon-badge" style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.35)' }}>
                <Trash2 size={24} style={{ color: 'var(--gap)' }} />
              </div>
              <h2 className="settings-title">Quản Lý Dữ Liệu và Làm Sạch Hệ Thống</h2>
              <p className="settings-desc">
                Áp dụng cho mọi lớp, kể cả dữ liệu học thật.
              </p>
            </div>

            <div className="danger-zone-box">
              <div className="danger-zone-content">
                <div className="danger-zone-title">Dọn Sạch Dữ Liệu Hệ Thống (Clean Slate)</div>
                <div className="danger-zone-desc">
                  Thao tác này sẽ xóa toàn bộ các Khái niệm, Quan hệ tiên quyết, Ngân hàng câu hỏi và lịch sử học tập và tài liệu PDF của tất cả lớp. Khóa học và tài khoản người dùng sẽ được giữ nguyên.
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetData}
                disabled={isResettingData}
                className="btn-portal btn-danger-gradient"
              >
                {isResettingData ? (
                  <>
                    <RefreshCw size={15} className="spin-icon" />
                    <span>Đang dọn dẹp...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={15} />
                    <span>Dọn Sạch Dữ Liệu Hệ Thống</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Card 3: Server Runtime Logs Viewer */}
          <div className="settings-card glass-panel">
            <div className="settings-header">
              <div className="settings-icon-badge">
                <FileText size={24} />
              </div>
              <h2 className="settings-title">Nhật ký máy chủ gần nhất (Server Logs)</h2>
              <p className="settings-desc">
                Hiển thị cảnh báo, lỗi tải PDF hoặc lỗi cơ sở dữ liệu ngay tại trình duyệt (tối đa 80 dòng mới nhất, tự ẩn khóa bí mật).
              </p>
            </div>

            <div className="settings-btn-row" style={{ marginBottom: '0.75rem' }}>
              <button
                type="button"
                onClick={loadServerLogs}
                disabled={loadingLogs}
                className="btn-portal btn-secondary btn-sm"
              >
                <RefreshCw size={14} className={loadingLogs ? 'spin-icon' : ''} />
                <span>{loadingLogs ? 'Đang tải nhật ký...' : 'Làm mới nhật ký'}</span>
              </button>
            </div>

            {logsError && (
              <div className="banner-error mb-3">
                <AlertTriangle size={16} />
                <span>{logsError}</span>
              </div>
            )}

            <div
              style={{
                maxHeight: '260px',
                overflowY: 'auto',
                background: 'rgba(15, 23, 42, 0.04)',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '0.75rem',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: '0.78rem',
                lineHeight: 1.5,
              }}
            >
              {serverLogs.length === 0 ? (
                <div style={{ color: 'var(--muted)' }}>
                  Chưa có bản ghi lỗi hoặc cảnh báo nào trong phiên máy chủ hiện tại.
                </div>
              ) : (
                serverLogs.map((log, idx) => (
                  <div
                    key={`${log.time}-${idx}`}
                    style={{
                      padding: '0.35rem 0',
                      borderBottom: idx < serverLogs.length - 1 ? '1px dashed var(--border)' : 'none',
                      color: log.level === 'ERROR' || log.level === 'CRITICAL' ? 'var(--gap)' : 'inherit',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    <strong>[{log.time}] [{log.level}]</strong> {log.logger}: {log.message}
                  </div>
                ))
              )}
            </div>
          </div>

          </>}
          {/* Account password */}
          <div className="settings-card glass-panel">
            <div className="settings-header">
              <div className="settings-icon-badge">
                <Lock size={24} />
              </div>
              <h2 className="settings-title">Đổi mật khẩu tài khoản</h2>
              <p className="settings-desc">
                Phục vụ bàn giao quyền quản trị hệ điều hành học tập LearnOS cho giảng viên hoặc ban quản trị kế nhiệm.
              </p>
            </div>

            <form onSubmit={handleChangePassword} className="portal-form">
              <div className="portal-form-group">
                <label>Tài khoản Quản trị hiện tại:</label>
                <input
                  type="text"
                  disabled
                  value={currentUser?.email || 'admin@learnos.edu.vn'}
                  className="portal-input disabled"
                />
              </div>

              <div className="portal-form-group">
                <label>Mật khẩu hiện tại:</label>
                <input
                  type="password"
                  required
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Mật khẩu hiện tại"
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group">
                <label>Mật khẩu mới:</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group">
                <label>Xác nhận mật khẩu mới:</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className="portal-input"
                />
              </div>

              {passwordMsg.text && (
                <div className={passwordMsg.type === 'success' ? 'banner-success' : 'banner-error'}>
                  {passwordMsg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  <span>{passwordMsg.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isChangingPass}
                className="btn-portal btn-primary-gradient mt-2"
              >
                {isChangingPass ? (
                  <>
                    <RefreshCw size={16} className="spin-icon" />
                    <span>Đang cập nhật mật khẩu...</span>
                  </>
                ) : (
                  <>
                    <Key size={16} />
                    <span>Cập Nhật Mật Khẩu Mới</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODALS                                                                    */}
      {/* ========================================================================= */}
      {/* Delete Document Confirmation Modal */}
      {docDeleteTarget && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel" style={{ maxWidth: '460px' }}>
            <h3 className="modal-heading">Xóa tài liệu PDF</h3>
            <p className="card-desc" style={{ marginBottom: '12px' }}>
              Bạn có chắc muốn xóa tệp <strong className="text-slate-100">{docDeleteTarget.filename}</strong> khỏi thư viện?
            </p>
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '12px',
                borderRadius: '10px',
                background: 'var(--navy)',
                border: '1px solid var(--line)',
                cursor: 'pointer',
                fontSize: '0.84rem',
                lineHeight: 1.45,
                color: 'var(--ink)',
                marginBottom: '16px'
              }}
            >
              <input
                type="checkbox"
                checked={deleteConceptsWithDoc}
                onChange={(e) => setDeleteConceptsWithDoc(e.target.checked)}
                style={{ width: '16px', height: '16px', marginTop: '2px', flexShrink: 0 }}
              />
              <span>
                <strong>Xóa luôn các khái niệm cũ của môn học</strong>
                <small style={{ display: 'block', color: 'var(--muted)', marginTop: '3px' }}>
                  Nếu chọn, toàn bộ khái niệm trên bản đồ tri thức, câu hỏi, thẻ nhớ và tiến độ học cũ của môn này sẽ bị xóa theo để bạn nạp giáo trình mới từ đầu.
                </small>
              </span>
            </label>
            <div className="modal-actions">
              <button
                type="button"
                onClick={() => setDocDeleteTarget(null)}
                disabled={isDeletingDoc}
                className="btn-portal btn-secondary btn-sm"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={confirmDeleteDocument}
                disabled={isDeletingDoc}
                className="btn-portal btn-danger-gradient btn-sm"
              >
                {isDeletingDoc ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Concept Modal */}
      {showAddModal && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel">
            <h3 className="modal-heading">Thêm Khái Niệm Mới Vào Đồ Thị</h3>
            <form onSubmit={handleAddConcept} className="portal-form">
              <div className="portal-form-group">
                <label>Tên khái niệm:</label>
                <input
                  type="text"
                  required
                  value={newConceptName}
                  onChange={(e) => setNewConceptName(e.target.value)}
                  placeholder="Ví dụ: Hồi quy Logistic"
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group">
                <label>Mô tả khái niệm:</label>
                <textarea
                  rows={3}
                  value={newConceptDesc}
                  onChange={(e) => setNewConceptDesc(e.target.value)}
                  placeholder="Giải thích bản chất toán học hoặc giải thuật..."
                  className="portal-input resize-none"
                />
              </div>

              <div className="portal-form-group">
                <label>Trọng số quan trọng (0.5 - 2.0):</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="2.0"
                  value={newConceptWeight}
                  onChange={(e) => setNewConceptWeight(e.target.value)}
                  className="portal-input"
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn-portal btn-secondary btn-sm"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn-portal btn-primary-gradient btn-sm"
                >
                  Thêm Khái Niệm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Concept Modal */}
      {editingConcept && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel">
            <h3 className="modal-heading">Chỉnh Sửa Khái Niệm</h3>
            <form onSubmit={handleUpdateConcept} className="portal-form">
              <div className="portal-form-group">
                <label>Tên khái niệm:</label>
                <input
                  type="text"
                  required
                  value={editingConcept.name}
                  onChange={(e) => setEditingConcept({ ...editingConcept, name: e.target.value })}
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group">
                <label>Mô tả khái niệm:</label>
                <textarea
                  rows={3}
                  value={editingConcept.description || ''}
                  onChange={(e) => setEditingConcept({ ...editingConcept, description: e.target.value })}
                  className="portal-input resize-none"
                />
              </div>

              <div className="portal-form-group">
                <label>Trọng số quan trọng:</label>
                <input
                  type="number"
                  step="0.1"
                  value={editingConcept.importance_weight || 1.0}
                  onChange={(e) => setEditingConcept({ ...editingConcept, importance_weight: e.target.value })}
                  className="portal-input"
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  onClick={() => setEditingConcept(null)}
                  className="btn-portal btn-secondary btn-sm"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn-portal btn-primary-gradient btn-sm"
                >
                  Lưu Thay Đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Prerequisite Edge Modal */}
      {showEdgeModal && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel">
            <h3 className="modal-heading">Nối Quan Hệ Tiên Quyết Mới</h3>
            <form onSubmit={handleAddEdge} className="portal-form">
              <div className="portal-form-group">
                <label>Khái niệm tiên quyết (Source - Học trước):</label>
                <select
                  required
                  value={edgeSourceId}
                  onChange={(e) => setEdgeSourceId(e.target.value)}
                  className="portal-select"
                >
                  <option value="">-- Chọn Khái niệm tiên quyết --</option>
                  {graphData.nodes?.map(n => (
                    <option key={n.id} value={n.id}>{n.name}</option>
                  ))}
                </select>
              </div>

              <div className="edge-connector-indicator">▼ Mở khóa cho ▼</div>

              <div className="portal-form-group">
                <label>Khái niệm đích (Target - Học sau):</label>
                <select
                  required
                  value={edgeTargetId}
                  onChange={(e) => setEdgeTargetId(e.target.value)}
                  className="portal-select"
                >
                  <option value="">-- Chọn Khái niệm đích --</option>
                  {graphData.nodes?.map(n => (
                    <option key={n.id} value={n.id}>{n.name}</option>
                  ))}
                </select>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  onClick={() => setShowEdgeModal(false)}
                  className="btn-portal btn-secondary btn-sm"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn-portal btn-primary-gradient btn-sm"
                >
                  Nối Tiên Quyết
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Manual Question Modal */}
      {showAddQuestionModal && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel wide-modal">
            <h3 className="modal-heading">
              Thêm Câu Hỏi Cho: <span className="text-accent">{selectedConceptObj?.name}</span>
            </h3>
            <form onSubmit={handleAddQuestionManual} className="portal-form">
              <div className="portal-form-group">
                <label>Nội dung câu hỏi:</label>
                <textarea
                  rows={2}
                  required
                  value={newQText}
                  onChange={(e) => setNewQText(e.target.value)}
                  placeholder="Nhập nội dung câu hỏi trắc nghiệm..."
                  className="portal-input resize-none"
                />
              </div>

              <div className="options-input-grid">
                <div className="portal-form-group">
                  <label>Phương án A:</label>
                  <input
                    type="text"
                    required
                    value={newQOptA}
                    onChange={(e) => setNewQOptA(e.target.value)}
                    className="portal-input"
                  />
                </div>
                <div className="portal-form-group">
                  <label>Phương án B:</label>
                  <input
                    type="text"
                    required
                    value={newQOptB}
                    onChange={(e) => setNewQOptB(e.target.value)}
                    className="portal-input"
                  />
                </div>
                <div className="portal-form-group">
                  <label>Phương án C:</label>
                  <input
                    type="text"
                    value={newQOptC}
                    onChange={(e) => setNewQOptC(e.target.value)}
                    className="portal-input"
                  />
                </div>
                <div className="portal-form-group">
                  <label>Phương án D:</label>
                  <input
                    type="text"
                    value={newQOptD}
                    onChange={(e) => setNewQOptD(e.target.value)}
                    className="portal-input"
                  />
                </div>
              </div>

              <div className="options-input-grid">
                <div className="portal-form-group">
                  <label>Đáp án đúng:</label>
                  <select
                    value={newQCorrect}
                    onChange={(e) => setNewQCorrect(e.target.value)}
                    className="portal-select"
                  >
                    <option value="A">Phương án A</option>
                    <option value="B">Phương án B</option>
                    <option value="C">Phương án C</option>
                    <option value="D">Phương án D</option>
                  </select>
                </div>
                <div className="portal-form-group">
                  <label>Độ khó (0.3 - 0.9):</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="1.0"
                    value={newQDifficulty}
                    onChange={(e) => setNewQDifficulty(e.target.value)}
                    className="portal-input"
                  />
                </div>
              </div>

              <div className="portal-form-group">
                <label>Lời giải thích sư phạm:</label>
                <textarea
                  rows={2}
                  value={newQExplanation}
                  onChange={(e) => setNewQExplanation(e.target.value)}
                  placeholder="Giải thích vì sao đáp án đúng và làm rõ ngộ nhận..."
                  className="portal-input resize-none"
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  onClick={() => setShowAddQuestionModal(false)}
                  className="btn-portal btn-secondary btn-sm"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn-portal btn-primary-gradient btn-sm"
                >
                  Lưu Câu Hỏi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Student Modal */}
      {showAddStudentModal && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel">
            <h3 className="modal-heading">Thêm Tài Khoản Học Viên Mới</h3>
            <form onSubmit={handleAddStudent} className="portal-form">
              <div className="portal-form-group">
                <label>Họ và tên học viên:</label>
                <input
                  type="text"
                  required
                  value={newStudentName}
                  onChange={(e) => setNewStudentName(e.target.value)}
                  placeholder="Ví dụ: Hoàng Tuấn Anh"
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group">
                <label>Email học viên:</label>
                <input
                  type="email"
                  required
                  value={newStudentEmail}
                  onChange={(e) => setNewStudentEmail(e.target.value)}
                  placeholder="student@learnos.edu.vn"
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group">
                <label>Mật khẩu khởi tạo:</label>
                <input
                  type="text"
                  required
                  value={newStudentPassword}
                  onChange={(e) => setNewStudentPassword(e.target.value)}
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group" style={{ marginTop: '6px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', color: 'var(--muted)' }}>
                  <input
                    type="checkbox"
                    disabled={currentUser?.role === 'teacher'}
                    checked={autoEnrollInCurrentCourse}
                    onChange={(e) => setAutoEnrollInCurrentCourse(e.target.checked)}
                    style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                  />
                  <span>Tự động ghi danh vào lớp: <strong className="text-slate-200">{currentCourse?.title}</strong></span>
                </label>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  onClick={() => setShowAddStudentModal(false)}
                  className="btn-portal btn-secondary btn-sm"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn-portal btn-primary-gradient btn-sm"
                >
                  Tạo Học Viên
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enroll Existing Student Modal */}
      {showEnrollModal && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel" style={{ maxWidth: '520px' }}>
            <h3 className="modal-heading" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <UserPlus size={18} className="text-accent" />
              <span>Ghi Danh Học Viên Vào Lớp</span>
            </h3>
            <p className="card-desc" style={{ marginBottom: '16px', fontSize: '13px' }}>
              Môn học: <strong className="text-accent">{currentCourse?.title} ({currentCourse?.code})</strong>
            </p>

            {availableStudents.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--muted)' }}>
                <CheckCircle2 size={36} style={{ margin: '0 auto 10px', color: 'var(--mastered)' }} />
                <p style={{ fontSize: '14px', margin: 0 }}>Tất cả học viên trong trường đều đã được ghi danh vào lớp học phần này!</p>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '13px', color: 'var(--muted)' }}>
                    Chọn học viên ({selectedEnrollIds.length}/{availableStudents.length}):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedEnrollIds.length === availableStudents.length) {
                        setSelectedEnrollIds([]);
                      } else {
                        setSelectedEnrollIds(availableStudents.map(s => s.id));
                      }
                    }}
                    style={{ background: 'none', border: 'none', color: 'var(--learning)', fontSize: '12px', cursor: 'pointer', padding: 0 }}
                  >
                    {selectedEnrollIds.length === availableStudents.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                  </button>
                </div>

                <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', paddingRight: '4px' }}>
                  {availableStudents.map(s => {
                    const isChecked = selectedEnrollIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          background: isChecked ? 'rgba(56, 189, 248, 0.12)' : 'rgba(255, 255, 255, 0.03)',
                          border: isChecked ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(255, 255, 255, 0.06)',
                          cursor: 'pointer'
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedEnrollIds(prev => [...prev, s.id]);
                            } else {
                              setSelectedEnrollIds(prev => prev.filter(id => id !== s.id));
                            }
                          }}
                          style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                        />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, color: 'var(--ink)', fontSize: '14px' }}>{s.full_name}</div>
                          <div style={{ color: 'var(--muted)', fontSize: '12px', fontFamily: 'monospace' }}>{s.email}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="modal-actions" style={{ marginTop: '20px' }}>
              <button
                type="button"
                onClick={() => setShowEnrollModal(false)}
                className="btn-portal btn-secondary btn-sm"
              >
                Hủy
              </button>
              {availableStudents.length > 0 && (
                <button
                  type="button"
                  onClick={handleEnrollSelectedStudents}
                  disabled={isEnrolling || selectedEnrollIds.length === 0}
                  className="btn-portal btn-primary-gradient btn-sm"
                >
                  <UserPlus size={14} />
                  <span>{isEnrolling ? 'Đang ghi danh...' : `Ghi Danh (${selectedEnrollIds.length})`}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Student Dossier Modal */}
      {selectedStudentDossier && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel wide-modal">
            <div className="dossier-modal-header">
              <div>
                <span className="portal-tag-badge">Hồ Sơ Toàn Diện (Learner Dossier)</span>
                <h3 className="dossier-student-name">{selectedStudentDossier.student?.full_name}</h3>
                <span className="dossier-student-email">{selectedStudentDossier.student?.email}</span>
              </div>
              <button
                onClick={() => setSelectedStudentDossier(null)}
                className="btn-close-modal"
              >
                <X size={18} />
              </button>
            </div>

            {/* Enrolled Courses Section */}
            <div className="dossier-section">
              <h4 className="dossier-section-title">
                <GraduationCap size={16} className="text-accent" />
                <span>Các Lớp Học Phần Đang Ghi Danh ({selectedStudentDossier.enrolled_courses?.length || 0})</span>
              </h4>
              {(!selectedStudentDossier.enrolled_courses || selectedStudentDossier.enrolled_courses.length === 0) ? (
                <p className="empty-text">Học viên chưa được ghi danh vào môn học nào.</p>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
                  {selectedStudentDossier.enrolled_courses.map(c => (
                    <span
                      key={c.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        background: 'rgba(56, 189, 248, 0.12)',
                        border: '1px solid rgba(56, 189, 248, 0.3)',
                        color: 'var(--learning)',
                        fontSize: '13px',
                        fontWeight: 500
                      }}
                    >
                      <BookOpen size={13} />
                      {c.title} ({c.code})
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Concept States */}
            <div className="dossier-section">
              <h4 className="dossier-section-title">
                <BarChart2 size={16} className="text-accent" />
                <span>Trạng Thái Năng Lực (BKT và Ebbinghaus Decay)</span>
              </h4>

              {selectedStudentDossier.learner_states?.length === 0 ? (
                <p className="empty-text">Học viên chưa thực hành khái niệm nào.</p>
              ) : (
                <div className="dossier-states-grid">
                  {selectedStudentDossier.learner_states?.map((st) => (
                    <div key={st.concept_id} className="dossier-state-card">
                      <div className="state-card-top">
                        <span className="state-concept-name" title={st.concept_name}>
                          {st.concept_name}
                        </span>
                        {st.is_decay_warning && (
                          <span className="decay-mini-pill">
                            <AlertTriangle size={10} /> Quên
                          </span>
                        )}
                      </div>

                      <div className="state-metric-line">
                        <span>Mastery:</span>
                        <strong className="text-accent">{(st.mastery_score * 100).toFixed(0)}%</strong>
                      </div>
                      <div className="state-metric-line">
                        <span>Khả năng ghi nhớ:</span>
                        <strong className="text-slate-200">{(st.retention_rate * 100).toFixed(0)}%</strong>
                      </div>
                      <div className="state-metric-footer">
                        <span>Lặp lại: {st.repetition_count} lần</span>
                        <span>Độ bền: {st.stability} ngày</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Evidences */}
            <div className="dossier-section">
              <h4 className="dossier-section-title">
                <Clock size={16} className="text-accent" />
                <span>Lịch Sử Đánh Giá và Bằng Chứng Học Tập Gần Đây</span>
              </h4>

              {selectedStudentDossier.recent_evidences?.length === 0 ? (
                <p className="empty-text">Chưa có bài nộp nào được ghi nhận.</p>
              ) : (
                <div className="dossier-evidence-list">
                  {selectedStudentDossier.recent_evidences?.map((ev) => (
                    <div key={ev.id} className="evidence-item-row">
                      <div className="evidence-info">
                        <div className="evidence-title-line">
                          <span className={`evidence-dot ${ev.is_correct ? 'dot-correct' : 'dot-wrong'}`} />
                          <strong className="text-slate-100">{ev.concept_name}</strong>
                          <span className="text-muted">•</span>
                          <span className={ev.is_correct ? 'text-emerald font-semibold' : 'text-gap font-semibold'}>
                            {ev.is_correct ? 'Trả lời đúng' : 'Trả lời sai'}
                          </span>
                        </div>
                        {ev.ai_feedback && (
                          <p className="evidence-feedback">{ev.ai_feedback}</p>
                        )}
                      </div>
                      <span className="evidence-time">
                        {ev.created_at ? new Date(ev.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Course Modal */}
      {showAddCourseModal && (
        <div className="modal-backdrop">
          <div className="modal-box glass-panel">
            <h3 className="modal-heading">Tạo Môn Học / Khóa Học Mới</h3>
            <form onSubmit={handleCreateCourse} className="portal-form">
              <div className="portal-form-group">
                <label>Tên môn học / Khóa học:</label>
                <input
                  type="text"
                  required
                  value={newCourseTitle}
                  onChange={(e) => setNewCourseTitle(e.target.value)}
                  placeholder="Ví dụ: Cấu Trúc Dữ Liệu và Giải Thuật"
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group">
                <label>Mã môn học:</label>
                <input
                  type="text"
                  required
                  value={newCourseCode}
                  onChange={(e) => setNewCourseCode(e.target.value)}
                  placeholder="Ví dụ: CS-DSA-201"
                  className="portal-input"
                />
              </div>

              <div className="portal-form-group">
                <label>Mô tả môn học:</label>
                <textarea
                  rows={3}
                  value={newCourseDesc}
                  onChange={(e) => setNewCourseDesc(e.target.value)}
                  placeholder="Mô tả tóm tắt nội dung giáo trình..."
                  className="portal-input resize-none"
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  onClick={() => setShowAddCourseModal(false)}
                  className="btn-portal btn-secondary btn-sm"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isCreatingCourse}
                  className="btn-portal btn-primary-gradient btn-sm"
                >
                  {isCreatingCourse ? 'Đang tạo...' : 'Tạo Khóa Học'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SCOPED COMPREHENSIVE CYBER-PEDAGOGICAL CSS                                */}
      {/* ========================================================================= */}
      <style>{`
        .teacher-portal-root {
          display: flex;
          flex-direction: column;
          gap: 24px;
        }

        /* Top Hero Card */
        .portal-hero-card {
          position: relative;
          background: var(--paper);
          border: 1px solid var(--line);
          border-radius: var(--radius-xl);
          padding: 26px;
          box-shadow: var(--shadow-sm);
          overflow: hidden;
        }
        .portal-hero-orb {
          display: none;
        }
        .portal-hero-content {
          display: flex;
          flex-direction: row;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          position: relative;
          z-index: 5;
        }
        @media (max-width: 768px) {
          .portal-hero-content {
            flex-direction: column;
            align-items: flex-start;
          }
        }
        .portal-hero-tags {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 6px;
        }
        .portal-tag-badge {
          font-size: 0.72rem;
          font-weight: 750;
          color: var(--accent-light);
          background: var(--accent-soft);
          border: 1px solid rgba(121, 225, 215, 0.28);
          padding: 3px 10px;
          border-radius: var(--radius-full);
        }
        .portal-tag-subtitle {
          font-size: 0.72rem;
          color: var(--muted);
        }
        .portal-title {
          font-size: 1.6rem;
          font-weight: 800;
          color: var(--ink);
          letter-spacing: -0.02em;
          margin: 0 0 4px 0;
        }
        .portal-description {
          font-size: 0.84rem;
          color: var(--muted);
          margin: 0;
        }

        .portal-course-picker {
          display: flex;
          align-items: center;
          gap: 8px;
          background: var(--navy);
          border: 1px solid var(--line);
          padding: 8px 14px;
          border-radius: var(--radius);
        }
        .portal-course-picker label {
          font-size: 0.76rem;
          color: var(--muted);
          white-space: nowrap;
          font-weight: 600;
        }

        /* Portal Nav Bar */
        .portal-nav-bar {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-top: 22px;
          padding-top: 18px;
          border-top: 1px solid var(--line);
          overflow-x: auto;
          position: relative;
          z-index: 5;
        }
        .portal-tab-item {
          display: flex;
          align-items: center;
          gap: 7px;
          background: transparent;
          border: none;
          color: var(--muted);
          padding: 8px 16px;
          border-radius: var(--radius-sm);
          font-size: 0.82rem;
          font-weight: 650;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.15s ease;
        }
        .portal-tab-item:hover {
          color: var(--ink);
          background: var(--navy);
        }
        .portal-tab-item.active {
          color: var(--accent-light);
          background: var(--paper);
          border: 1px solid var(--line-focus);
          box-shadow: var(--shadow-sm);
        }
        .portal-tab-count {
          font-size: 0.68rem;
          background: var(--navy);
          border: 1px solid var(--line);
          padding: 1px 7px;
          border-radius: var(--radius-full);
          font-weight: 700;
        }

        /* Layout Grid */
        .documents-grid-layout {
          display: grid;
          grid-template-columns: 1fr 2fr;
          gap: 20px;
        }
        @media (max-width: 1024px) {
          .documents-grid-layout {
            grid-template-columns: 1fr;
          }
        }
        .layout-col-left {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .layout-col-right {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        /* Generic Portal Card */
        .portal-card {
          background: var(--paper);
          border: 1px solid var(--line);
          border-radius: var(--radius-xl);
          padding: 24px;
          box-shadow: var(--shadow-sm);
        }
        .portal-card.no-padding {
          padding: 0;
          overflow: hidden;
        }
        .card-title {
          font-size: 1.05rem;
          font-weight: 750;
          color: var(--ink);
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0 0 4px 0;
        }
        .card-desc {
          font-size: 0.78rem;
          color: var(--muted);
          line-height: 1.5;
          margin: 0 0 14px 0;
        }
        .card-header-row {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          margin-bottom: 14px;
        }

        /* File Drop Zone */
        .file-drop-zone {
          border: 2px dashed var(--line);
          border-radius: var(--radius);
          padding: 22px;
          text-align: center;
          background: var(--navy);
          transition: all 0.18s ease;
          cursor: pointer;
        }
        .file-drop-zone:hover {
          border-color: var(--accent);
          background: rgba(31, 179, 150, 0.05);
        }
        .hidden-file-input {
          display: none;
        }
        .file-drop-label {
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
        }
        .file-icon {
          color: var(--accent);
        }
        .file-name-text {
          font-size: 0.84rem;
          font-weight: 650;
          color: var(--ink);
        }
        .file-size-hint {
          font-size: 0.72rem;
          color: var(--quiet);
        }

        /* Buttons */
        .btn-portal {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          border: none;
          border-radius: var(--radius);
          padding: 10px 18px;
          font-size: 0.82rem;
          font-weight: 650;
          cursor: pointer;
          transition: all 0.18s ease;
        }
        .btn-primary-gradient {
          background: var(--accent);
          color: var(--on-accent);
          border: 1px solid var(--accent);
          box-shadow: var(--shadow-sm);
        }
        .btn-primary-gradient:hover:not(:disabled) {
          background: var(--accent-light);
          border-color: var(--accent-light);
          transform: translateY(-1px);
          box-shadow: var(--shadow-md);
        }
        .btn-purple-gradient {
          background: var(--tint);
          color: var(--accent-light);
          border: 1px solid rgba(121, 225, 215, 0.35);
          box-shadow: var(--shadow-sm);
        }
        .btn-purple-gradient:hover:not(:disabled) {
          background: var(--tint);
          border-color: var(--accent);
          transform: translateY(-1px);
        }
        .btn-secondary {
          background: var(--navy);
          border: 1px solid var(--line);
          color: var(--ink);
        }
        .btn-secondary:hover:not(:disabled) {
          background: var(--paper-hover);
          border-color: var(--line-focus);
        }
        .btn-sm {
          padding: 6px 14px;
          font-size: 0.78rem;
        }
        .btn-portal:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        /* Console log box */
        .console-log-box {
          margin-top: 12px;
          background: var(--canvas);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 12px 14px;
          font-family: var(--font-mono);
          font-size: 0.72rem;
          color: var(--mastered);
          max-height: 140px;
          overflow-y: auto;
          line-height: 1.5;
        }
        .console-line {
          display: flex;
          align-items: flex-start;
          gap: 6px;
        }
        .console-prompt {
          color: var(--accent);
          user-select: none;
        }

        /* Documents List */
        .documents-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .doc-item-card {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 14px;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          transition: all 0.2s ease;
        }
        .doc-item-card:hover {
          border-color: var(--line-focus);
          background: var(--paper-hover);
        }
        .doc-item-left {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          flex: 1;
        }
        .doc-icon-badge {
          width: 38px;
          height: 38px;
          border-radius: 10px;
          background: var(--accent-soft);
          border: 1px solid rgba(121, 225, 215, 0.28);
          color: var(--accent-light);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .doc-title {
          font-size: 0.85rem;
          font-weight: 700;
          color: var(--ink);
        }
        .doc-meta-row {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.72rem;
          color: var(--muted);
          margin-top: 2px;
        }
        .doc-preview-quote {
          margin-top: 8px;
          background: var(--canvas);
          border: 1px solid var(--line);
          border-radius: 8px;
          padding: 6px 10px;
          font-size: 0.72rem;
          color: var(--muted);
          line-height: 1.5;
          font-style: italic;
        }
        .btn-delete-icon {
          background: none;
          border: none;
          color: var(--muted);
          padding: 6px;
          border-radius: 6px;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .btn-delete-icon:hover {
          background: rgba(244, 63, 94, 0.15);
          color: var(--gap);
        }

        /* Studio Grid */
        .studio-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }
        .studio-actions-group {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .concepts-studio-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
          gap: 16px;
        }
        .concept-studio-card {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius-lg);
          padding: 16px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          transition: all 0.2s ease;
        }
        .concept-studio-card:hover {
          border-color: var(--line-focus);
          transform: translateY(-2px);
        }
        .concept-card-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 8px;
        }
        .concept-card-name {
          font-size: 0.9rem;
          font-weight: 700;
          color: var(--ink);
        }
        .concept-card-controls {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .btn-icon-subtle {
          background: none;
          border: none;
          color: var(--muted);
          padding: 4px;
          border-radius: 6px;
          cursor: pointer;
        }
        .btn-icon-subtle:hover {
          background: var(--navy-surface);
          color: var(--accent-light);
        }
        .btn-icon-danger {
          background: none;
          border: none;
          color: var(--muted);
          padding: 4px;
          border-radius: 6px;
          cursor: pointer;
        }
        .btn-icon-danger:hover {
          background: rgba(244, 63, 94, 0.15);
          color: var(--gap);
        }
        .concept-card-desc {
          font-size: 0.73rem;
          color: var(--text-secondary);
          line-height: 1.45;
          margin-bottom: 12px;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .concept-tags-row {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-bottom: 12px;
        }
        .concept-tag-weight {
          font-size: 0.68rem;
          background: var(--paper);
          border: 1px solid var(--line);
          color: var(--muted);
          padding: 2px 6px;
          border-radius: 6px;
        }
        .concept-tag-slug {
          font-size: 0.68rem;
          font-family: var(--font-mono);
          background: var(--accent-soft);
          border: 1px solid rgba(121, 225, 215, 0.26);
          color: var(--accent-light);
          padding: 2px 6px;
          border-radius: 6px;
        }
        .concept-card-footer {
          border-top: 1px solid var(--line);
          padding-top: 10px;
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 0.72rem;
          color: var(--muted);
        }
        .edge-stat-line {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        /* Tables */
        .table-responsive {
          width: 100%;
          overflow-x: auto;
        }
        .portal-data-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.78rem;
          text-align: left;
        }
        .portal-data-table th {
          background: var(--canvas);
          color: var(--muted);
          font-weight: 700;
          padding: 12px 16px;
          border-bottom: 1px solid var(--line);
        }
        .portal-data-table td {
          padding: 12px 16px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          color: var(--ink);
        }
        .portal-data-table tr:hover td {
          background: var(--navy);
        }
        .edge-arrow-cell {
          font-family: var(--font-mono);
          color: var(--accent);
          font-weight: 700;
        }
        .actions-cell {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 6px;
        }
        .btn-view-dossier {
          display: flex;
          align-items: center;
          gap: 4px;
          background: var(--accent-soft);
          border: 1px solid rgba(121, 225, 215, 0.28);
          color: var(--accent-light);
          padding: 4px 8px;
          border-radius: 6px;
          font-size: 0.72rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .btn-view-dossier:hover {
          background: var(--tint);
          color: var(--ink);
        }

        /* Quiz Toolbar */
        .quiz-toolbar-card {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 16px;
        }
        .quiz-toolbar-actions {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px;
        }
        .concept-selector-inline {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .concept-selector-inline label {
          font-size: 0.74rem;
          color: var(--text-secondary);
        }

        /* Question Item Card */
        .questions-list-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 0.76rem;
          color: var(--text-secondary);
        }
        .question-item-card {
          background: var(--paper);
          border: 1px solid var(--line);
          border-radius: var(--radius-lg);
          padding: 18px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .question-title-group {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          flex: 1;
        }
        .question-index-badge {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          background: var(--accent-soft);
          border: 1px solid rgba(121, 225, 215, 0.32);
          color: var(--accent-light);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.72rem;
          font-weight: 800;
          flex-shrink: 0;
          margin-top: 2px;
        }
        .question-text-title {
          font-size: 0.88rem;
          font-weight: 700;
          color: var(--ink);
          line-height: 1.5;
        }
        .question-meta-tags {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.7rem;
          color: var(--text-muted);
          margin-top: 4px;
        }
        .tag-difficulty {
          background: var(--paper);
          padding: 1px 6px;
          border-radius: 4px;
        }

        .options-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 8px;
        }
        .option-box {
          background: var(--navy);
          border: 1px solid var(--border-subtle);
          border-radius: 10px;
          padding: 10px 12px;
          font-size: 0.76rem;
          color: var(--ink);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .option-box.correct {
          background: rgba(16, 185, 129, 0.12);
          border-color: rgba(16, 185, 129, 0.4);
          color: var(--mastered);
          font-weight: 600;
        }
        .correct-pill {
          display: flex;
          align-items: center;
          gap: 3px;
          font-size: 0.65rem;
          font-weight: 700;
          background: rgba(16, 185, 129, 0.2);
          color: var(--mastered);
          padding: 2px 6px;
          border-radius: 4px;
        }
        .explanation-callout {
          background: var(--navy);
          border: 1px solid var(--line);
          border-left: 3px solid var(--accent);
          border-radius: 10px;
          padding: 10px 12px;
          font-size: 0.74rem;
          color: var(--ink);
          line-height: 1.5;
        }
        .explanation-callout strong {
          color: var(--accent-light);
          display: block;
          margin-bottom: 2px;
        }

        /* Radar Heatmap */
        .radar-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
          gap: 16px;
        }
        .radar-concept-card {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius-lg);
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .radar-card-name {
          font-size: 0.88rem;
          font-weight: 700;
          color: var(--ink);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .radar-card-slug {
          font-size: 0.68rem;
          color: var(--muted);
          font-family: var(--font-mono);
        }
        .radar-stat-metric {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          padding: 6px 0;
          border-top: 1px solid var(--line);
          border-bottom: 1px solid var(--line);
        }
        .metric-label {
          font-size: 0.74rem;
          color: var(--muted);
        }
        .metric-val {
          font-size: 1.15rem;
          font-weight: 800;
          color: var(--accent-light);
        }
        .radar-stat-breakdown {
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 0.72rem;
        }
        .breakdown-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        /* Settings Card */
        /* Settings Tab Layout */
        .settings-tab-layout {
          display: flex;
          flex-direction: column;
          gap: 24px;
          max-width: 820px;
          margin: 0 auto;
          width: 100%;
        }
        .settings-card {
          width: 100%;
          background: var(--paper);
          border: 1px solid var(--line);
          border-radius: var(--radius-xl);
          padding: 28px;
          box-shadow: var(--shadow-sm);
        }
        .ai-status-banner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: var(--mastered-bg);
          border: 1px solid var(--mastered-border);
          border-radius: var(--radius);
          padding: 14px 18px;
          margin-bottom: 18px;
        }
        .ai-status-left {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .ai-pulse-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: var(--mastered);
          animation: pulse 2s infinite;
        }
        .ai-status-heading {
          font-weight: 700;
          color: var(--mastered);
          font-size: 0.92rem;
        }
        .ai-status-sub {
          font-size: 0.75rem;
          color: var(--muted);
          margin-top: 2px;
        }
        .ai-status-sub code {
          color: var(--accent-light);
          font-weight: 600;
        }
        .badge-active-ai {
          font-size: 0.68rem;
          font-weight: 800;
          letter-spacing: 0.08em;
          padding: 4px 10px;
          border-radius: 20px;
          background: var(--mastered-bg);
          color: var(--mastered);
          border: 1px solid var(--mastered-border);
        }
        .gemini-info-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          margin-bottom: 18px;
        }
        .gemini-info-box {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .info-label {
          font-size: 0.72rem;
          color: var(--muted);
        }
        .info-value {
          font-size: 0.84rem;
          font-weight: 700;
          color: var(--ink);
          font-family: var(--font-mono);
        }
        .ai-test-control-section {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 16px;
        }
        .ai-test-desc {
          font-size: 0.78rem;
          color: var(--muted);
          margin-bottom: 10px;
        }
        .settings-btn-row {
          display: flex;
          gap: 10px;
        }
        .advanced-key-details {
          border-top: 1px solid var(--line);
          padding-top: 12px;
        }
        .advanced-key-summary {
          font-size: 0.76rem;
          color: var(--muted);
          cursor: pointer;
          user-select: none;
        }
        .advanced-key-summary:hover {
          color: var(--accent-light);
        }
        .danger-zone-box {
          background: rgba(239, 68, 68, 0.06);
          border: 1px solid rgba(239, 68, 68, 0.25);
          border-radius: 14px;
          padding: 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
        }
        .danger-zone-title {
          font-size: 0.95rem;
          font-weight: 700;
          color: var(--gap);
          margin-bottom: 4px;
        }
        .danger-zone-desc {
          font-size: 0.76rem;
          color: var(--ink);
          line-height: 1.5;
        }
        .btn-danger-gradient {
          background: var(--gap);
          color: var(--ink);
          border: 1px solid rgba(255, 255, 255, 0.15);
          padding: 10px 18px;
          font-size: 0.82rem;
          font-weight: 700;
          border-radius: 10px;
          white-space: nowrap;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 8px;
          transition: all 0.2s;
        }
        .btn-danger-gradient:hover {
          filter: brightness(1.08);
          transform: translateY(-1px);
        }
        .portal-course-picker-group {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .settings-header {
          text-align: center;
          margin-bottom: 20px;
        }
        .settings-icon-badge {
          width: 50px;
          height: 50px;
          border-radius: 14px;
          background: var(--accent-soft);
          border: 1px solid rgba(121, 225, 215, 0.3);
          color: var(--accent-light);
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto 10px;
        }
        .settings-title {
          font-size: 1.25rem;
          font-weight: 800;
          color: var(--ink);
          margin-bottom: 4px;
        }
        .settings-desc {
          font-size: 0.74rem;
          color: var(--muted);
          line-height: 1.4;
        }

        /* Forms & Inputs */
        .portal-form {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .portal-form-group {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .portal-form-group label {
          font-size: 0.74rem;
          font-weight: 600;
          color: var(--muted);
        }
        .portal-input {
          width: 100%;
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: 10px;
          padding: 8px 12px;
          color: var(--ink);
          font-size: 0.8rem;
          outline: none;
          transition: all 0.2s ease;
        }
        .portal-input:focus {
          border-color: var(--accent);
          background: var(--canvas);
        }
        .portal-input.disabled {
          opacity: 0.6;
          cursor: not-allowed;
          font-family: var(--font-mono);
        }
        .portal-select {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: 10px;
          padding: 8px 12px;
          color: var(--ink);
          font-size: 0.78rem;
          outline: none;
          cursor: pointer;
        }
        .portal-select:focus {
          border-color: var(--accent);
        }
        .portal-select option {
          background: var(--paper);
          color: var(--ink);
        }
        .resize-none {
          resize: none;
        }

        /* Badges & Pills */
        .mastery-pill {
          padding: 2px 8px;
          border-radius: 10px;
          font-size: 0.72rem;
          font-weight: 700;
          display: inline-block;
        }
        .pill-high {
          background: rgba(16, 185, 129, 0.18);
          color: var(--mastered);
          border: 1px solid rgba(16, 185, 129, 0.35);
        }
        .pill-med {
          background: rgba(245, 158, 11, 0.18);
          color: var(--decay);
          border: 1px solid rgba(245, 158, 11, 0.35);
        }
        .pill-low {
          background: rgba(239, 68, 68, 0.18);
          color: var(--gap);
          border: 1px solid rgba(239, 68, 68, 0.35);
        }
        .decay-alert-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: rgba(245, 158, 11, 0.15);
          border: 1px solid rgba(245, 158, 11, 0.3);
          color: var(--decay);
          padding: 2px 7px;
          border-radius: 8px;
          font-size: 0.7rem;
          font-weight: 600;
        }

        /* Banner alerts */
        .banner-success {
          display: flex;
          align-items: center;
          gap: 8px;
          background: rgba(16, 185, 129, 0.12);
          border: 1px solid rgba(16, 185, 129, 0.35);
          border-radius: 10px;
          padding: 10px 12px;
          color: var(--mastered);
          font-size: 0.76rem;
        }
        .banner-error {
          display: flex;
          align-items: center;
          gap: 8px;
          background: rgba(239, 68, 68, 0.12);
          border: 1px solid rgba(239, 68, 68, 0.35);
          border-radius: 10px;
          padding: 10px 12px;
          color: var(--gap);
          font-size: 0.76rem;
        }

        /* State boxes */
        .loading-state-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 40px;
          gap: 10px;
          color: var(--text-secondary);
          font-size: 0.8rem;
        }
        .empty-state-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 40px;
          text-align: center;
          border: 1px dashed var(--border-medium);
          border-radius: 14px;
        }
        .empty-icon {
          color: var(--muted);
          margin-bottom: 8px;
        }
        .empty-title {
          font-size: 0.84rem;
          font-weight: 600;
          color: var(--ink);
        }
        .empty-subtitle {
          font-size: 0.72rem;
          color: var(--text-muted);
          margin-top: 3px;
        }

        /* Modals */
        .modal-backdrop {
          position: fixed;
          inset: 0;
          z-index: 999;
          background: var(--scrim);
          backdrop-filter: blur(8px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
        }
        .modal-box {
          width: 100%;
          max-width: 460px;
          background: var(--paper);
          border: 1px solid var(--line-focus);
          border-radius: var(--radius-xl);
          padding: 24px;
          box-shadow: var(--shadow-pop);
          max-height: 90vh;
          overflow-y: auto;
        }
        .modal-box.wide-modal {
          max-width: 680px;
        }
        .modal-heading {
          font-size: 1.15rem;
          font-weight: 750;
          color: var(--ink);
          margin-bottom: 16px;
        }
        .modal-actions {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 8px;
          padding-top: 10px;
        }
        .options-input-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .edge-connector-indicator {
          text-align: center;
          font-family: var(--font-mono);
          font-size: 0.72rem;
          color: var(--accent-light);
          font-weight: 700;
          padding: 4px 0;
        }

        /* Dossier Modal */
        .dossier-modal-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          padding-bottom: 16px;
          border-bottom: 1px solid var(--border-subtle);
          margin-bottom: 16px;
        }
        .dossier-student-name {
          font-size: 1.3rem;
          font-weight: 800;
          color: var(--ink);
          margin-top: 4px;
        }
        .dossier-student-email {
          font-family: var(--font-mono);
          font-size: 0.75rem;
          color: var(--muted);
        }
        .btn-close-modal {
          background: none;
          border: none;
          color: var(--muted);
          padding: 6px;
          border-radius: 8px;
          cursor: pointer;
        }
        .btn-close-modal:hover {
          background: var(--navy-surface);
          color: var(--ink);
        }
        .dossier-section {
          margin-bottom: 20px;
        }
        .dossier-section-title {
          font-size: 0.85rem;
          font-weight: 700;
          color: var(--ink);
          display: flex;
          align-items: center;
          gap: 6px;
          margin-bottom: 10px;
        }
        .dossier-states-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          gap: 10px;
        }
        .dossier-state-card {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: var(--radius);
          padding: 10px 12px;
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .state-card-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .state-concept-name {
          font-size: 0.76rem;
          font-weight: 700;
          color: var(--ink);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .decay-mini-pill {
          font-size: 0.6rem;
          background: rgba(245, 158, 11, 0.2);
          color: var(--decay);
          padding: 1px 4px;
          border-radius: 4px;
          display: flex;
          align-items: center;
          gap: 2px;
        }
        .state-metric-line {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 0.72rem;
          color: var(--text-secondary);
        }
        .state-metric-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 0.68rem;
          color: var(--text-muted);
          border-top: 1px solid rgba(255, 255, 255, 0.04);
          padding-top: 4px;
          margin-top: 2px;
        }
        .dossier-evidence-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .evidence-item-row {
          background: var(--navy);
          border: 1px solid var(--line);
          border-radius: 10px;
          padding: 10px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .evidence-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          display: inline-block;
        }
        .dot-correct {
          background: #10b981;
          box-shadow: 0 0 6px rgba(16, 185, 129, 0.5);
        }
        .dot-wrong {
          background: #ef4444;
          box-shadow: 0 0 6px rgba(239, 68, 68, 0.5);
        }
        .evidence-title-line {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.76rem;
        }
        .evidence-feedback {
          font-size: 0.7rem;
          color: var(--text-secondary);
          margin-top: 3px;
          font-style: italic;
        }
        .evidence-time {
          font-size: 0.7rem;
          color: var(--text-muted);
          white-space: nowrap;
        }

        /* Color classes */
        .text-accent { color: var(--accent); }
        .text-purple { color: var(--accent-light); }
        .text-emerald { color: var(--mastered); }
        .text-decay { color: var(--decay); }
        .text-gap { color: var(--gap); }
        .text-muted { color: var(--muted); }

        .spin-icon {
          animation: spin 0.8s linear infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
