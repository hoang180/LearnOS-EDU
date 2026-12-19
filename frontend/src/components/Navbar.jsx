import { useEffect, useRef, useState } from 'react';
import {
  Orbit, PanelLeftClose, PanelLeftOpen, Menu, X, Compass, Network, ListChecks, BookOpen,
  Layers, ClipboardCheck, ChartNoAxesCombined, FileText, Users, SlidersHorizontal,
  FileCheck2, Clock, ChevronDown, LogOut, ArrowLeftRight, Library, Search, BrainCircuit, BookMarked
} from 'lucide-react';
import QuickSearchModal from './Common/QuickSearchModal';

const studyGroups = [
  { label: 'Tổng quan', items: [['dashboard', 'Tổng quan khóa học', Compass], ['graph', 'Bản đồ tri thức', Network]] },
  { label: 'Học tập và Ôn luyện', items: [['tutor', 'Bài giảng và Gia sư', BookOpen], ['flashcards', 'Thẻ ghi nhớ', Layers], ['quiz', 'Luyện tập Quiz', ListChecks], ['exam', 'Thi thử tổng hợp', ClipboardCheck]] },
  { label: 'Kết quả', items: [['timeline', 'Tiến trình học tập', ChartNoAxesCombined]] }
];
const manageGroups = [
  { label: 'Xây dựng khóa học', items: [['documents', 'Thư viện tài liệu', Library], ['studio', 'Bản đồ tri thức', Network], ['questions', 'Ngân hàng câu hỏi', FileText], ['simulation', 'Mô phỏng và Phản biện AI', BrainCircuit]] },
  { label: 'Quản lý và Phân tích', items: [['students', 'Học viên', Users], ['radar', 'Tiến độ lớp', ChartNoAxesCombined], ['settings', 'Cài đặt', SlidersHorizontal]] }
];

export default function Navbar({
  portalMode, setPortalMode, activeTab, setActiveTab, availableTime,
  setAvailableTime, currentUser, onLogout, courses, selectedCourseId, onCourseChange,
  onOpenPassport, onOpenResearch, isSidebarCollapsed, onToggleSidebar, adminActiveTab, setAdminActiveTab,
  concepts = [], learnerStates = [], onQuickOpenConcept, appearanceControl
}) {
  const drawer = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const teacher = portalMode === 'admin';
  const groups = teacher ? manageGroups : studyGroups;
  const items = groups.flatMap(group => group.items);
  const active = teacher ? adminActiveTab : activeTab;

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1025px)');
    const close = () => { if (desktop.matches && drawer.current?.open) drawer.current.close(); };
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);

  useEffect(() => {
    if (teacher) return undefined;
    const onShortcut = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [teacher]);

  function navigate(callback) {
    drawer.current?.close();
    callback();
  }

  function menu(mobile) {
    const compact = !mobile && isSidebarCollapsed;
    return <>
      <div className="rail-brand"><Orbit size={26} /><strong>LearnOS</strong>
        {mobile && <button className="shell-icon" aria-label="Đóng menu" onClick={() => drawer.current.close()}><X size={18} /></button>}
      </div>
      <div className="rail-links">
        {groups.map((group, index) => <div className="rail-group" key={group.label}>
          <p className={`rail-caption ${index ? 'secondary' : ''}`}>{group.label}</p>
          <nav aria-label={group.label}>{group.items.map(([id, label, Icon]) => (
            <button key={id} title={label} aria-label={label} aria-current={id === active ? 'page' : undefined}
              onClick={() => navigate(() => (teacher ? setAdminActiveTab : setActiveTab)(id))}>
              <Icon size={17} /><span>{label}</span>
            </button>
          ))}</nav>
        </div>)}
        {!teacher && <><p className="rail-caption secondary">Cá nhân và Học thuật</p><nav aria-label="Hồ sơ cá nhân">
          <button title="Hồ sơ năng lực" onClick={() => navigate(onOpenPassport)}><FileCheck2 size={17} /><span>Hồ sơ năng lực</span></button>
          {onOpenResearch && <button title="Nền tảng nghiên cứu (arXiv:2503.11733)" onClick={() => navigate(onOpenResearch)}><BookMarked size={17} /><span>Nền tảng nghiên cứu</span></button>}
        </nav></>}
        {teacher && onOpenResearch && <><p className="rail-caption secondary">Học thuật</p><nav aria-label="Nền tảng học thuật">
          <button title="Nền tảng nghiên cứu (arXiv:2503.11733)" onClick={() => navigate(onOpenResearch)}><BookMarked size={17} /><span>Nền tảng nghiên cứu</span></button>
        </nav></>}
      </div>
      <div className="rail-account">
        {['admin', 'teacher'].includes(currentUser?.role) && (
          <button className="switch-portal" title="Chuyển cổng" onClick={() => navigate(() => setPortalMode(teacher ? 'student' : 'admin'))}>
            <ArrowLeftRight size={16} /><span>{teacher ? 'Xem giao diện Học viên' : 'Cổng Giảng viên'}</span>
          </button>
        )}
        <div className="rail-user"><b aria-hidden="true">{currentUser.full_name?.trim().split(/\s+/).at(-1)?.[0] || 'L'}</b>
          {!compact && <div><strong>{currentUser.full_name}</strong><small>{teacher ? 'Giảng viên' : 'Học viên'}</small></div>}
          <button className="shell-icon" onClick={() => navigate(onLogout)} title="Đăng xuất" aria-label="Đăng xuất"><LogOut size={16} /></button>
        </div>
      </div>
    </>;
  }

  return <>
    <aside className={`workspace-rail ${isSidebarCollapsed ? 'compact' : ''}`}>{menu(false)}</aside>
    <dialog className="rail-dialog" ref={drawer} aria-label="Menu điều hướng" onClick={e => {
      if (e.target === drawer.current) drawer.current.close();
    }}><aside className="workspace-rail mobile">{menu(true)}</aside></dialog>
    <header className="workspace-bar">
      <button className="shell-icon desktop-toggle" onClick={onToggleSidebar} aria-label={isSidebarCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'}>
        {isSidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
      </button>
      <button className="shell-icon mobile-toggle" aria-label="Mở menu" onClick={() => drawer.current.showModal()}>
        <Menu size={20} />
      </button>
      <span className="bar-page">{items.find(([id]) => id === active)?.[1]}</span>

      {!teacher && (
        <button
          type="button"
          className="bar-search-trigger"
          onClick={() => setSearchOpen(true)}
          aria-label="Tìm nhanh khái niệm hoặc bài học"
          title="Tìm nhanh bài giảng, khái niệm hoặc chức năng (Ctrl+K / Cmd+K)"
        >
          <Search size={14} />
          <span>Tìm khái niệm, bài học...</span>
          <kbd className="font-mono">⌘K</kbd>
        </button>
      )}

      {!teacher && courses.length > 0 && <label className="bar-course"><BookOpen size={15} /><select aria-label="Khóa học" value={selectedCourseId} onChange={e => onCourseChange(e.target.value)}>
        {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select><ChevronDown size={14} /></label>}
      {!teacher && <label className="bar-time"><Clock size={15} /><select aria-label="Thời gian học hôm nay" value={availableTime} onChange={e => setAvailableTime(Number(e.target.value))}>{[15, 30, 45, 60].map(t => <option key={t} value={t}>{t} phút</option>)}</select><ChevronDown size={13} /></label>}
      {appearanceControl}
    </header>

    {!teacher && (
      <QuickSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        concepts={concepts}
        learnerStates={learnerStates}
        onSelectDestination={(tab, cId) => {
          if (onQuickOpenConcept) {
            onQuickOpenConcept(cId, tab);
          } else {
            setActiveTab(tab);
          }
        }}
      />
    )}
  </>;
}
