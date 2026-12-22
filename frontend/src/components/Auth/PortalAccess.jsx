import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  BrainCircuit,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  HelpCircle,
  Layers,
  ListChecks,
  LoaderCircle,
  Lock,
  Mail,
  Orbit,
  Shield,
  Sparkles,
  User,
  X
} from 'lucide-react';

const REMEMBER_EMAIL_KEY = 'learnos_remembered_email';
const API_BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api/v1' : 'http://127.0.0.1:8000/api/v1');
const HEALTH_URL = `${API_BASE_URL.replace(/\/api\/v1\/?$/, '')}/health`;

const STUDENT_FEATURES = [
  {
    id: 'graph',
    icon: Layers,
    title: 'Đồ thị tri thức',
    subtitle: 'Học đúng thứ tự kiến thức tiên quyết'
  },
  {
    id: 'tutor',
    icon: BookOpen,
    title: 'Gia sư trích dẫn PDF',
    subtitle: 'Giải đáp bám sát từng trang giáo trình'
  },
  {
    id: 'probe',
    icon: ListChecks,
    title: 'Vấn đáp & Tự giải thích',
    subtitle: 'Kiểm tra hiểu bản chất, tìm lỗ hổng'
  },
  {
    id: 'memory',
    icon: BarChart3,
    title: 'Chống quên & Lịch ôn',
    subtitle: 'Nhắc ôn tập trước khi trí nhớ giảm'
  }
];

const TEACHER_FEATURES = [
  {
    id: 'extract',
    icon: FileText,
    title: 'Dựng đồ thị từ PDF',
    subtitle: 'Tự động tách khái niệm cốt lõi môn học'
  },
  {
    id: 'analytics',
    icon: BarChart3,
    title: 'Theo dõi lỗ hổng lớp',
    subtitle: 'Nhìn rõ khái niệm sinh viên hay vướng'
  },
  {
    id: 'sim',
    icon: BrainCircuit,
    title: 'Mô phỏng lớp học AI',
    subtitle: 'Kiểm thử độ rõ ràng của giáo án'
  },
  {
    id: 'bank',
    icon: Sparkles,
    title: 'Ngân hàng đề & Thẻ nhớ',
    subtitle: 'Sinh bài tập bám sát trang tài liệu gốc'
  }
];

const OVERVIEW_STEPS = [
  {
    num: '01',
    title: 'Tải học liệu PDF của môn học',
    desc: 'Giảng viên tải giáo trình hoặc slide PDF. Hệ thống tách nội dung theo từng trang và tự dựng danh sách khái niệm.'
  },
  {
    num: '02',
    title: 'Hình thành bản đồ kiến thức tiên quyết',
    desc: 'Các khái niệm được nối thành đồ thị có hướng (DAG), giúp biết rõ cần nắm nền tảng nào trước khi học phần nâng cao.'
  },
  {
    num: '03',
    title: 'Học với gia sư, vấn đáp và bài tập thích ứng',
    desc: 'Sinh viên hỏi đáp có trích dẫn đúng số trang PDF, làm trắc nghiệm theo năng lực và tự giải thích để kiểm tra độ hiểu.'
  },
  {
    num: '04',
    title: 'Theo dõi độ nắm vững và chống quên',
    desc: 'Hệ thống cập nhật mức độ thành thạo từng khái niệm và nhắc ôn thẻ nhớ đúng thời điểm trước khi quên.'
  }
];

function evaluatePassword(password) {
  const checks = {
    minLength: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password)
  };
  const requiredPassed = [checks.minLength, checks.upper, checks.lower, checks.digit].filter(Boolean).length;
  let level = 0;
  let label = '';
  if (password.length > 0) {
    if (requiredPassed <= 1) {
      level = 1;
      label = 'Yếu';
    } else if (requiredPassed <= 3) {
      level = 2;
      label = 'Trung bình';
    } else if (checks.special || password.length >= 12) {
      level = 4;
      label = 'Mạnh';
    } else {
      level = 3;
      label = 'Đạt chuẩn';
    }
  }
  return {
    checks,
    isValid: requiredPassed === 4,
    level,
    label
  };
}

export default function PortalAccess({ teacher = false, onSwitch, onSubmit }) {
  const [register, setRegister] = useState(false);
  const [visible, setVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [fullNameInput, setFullNameInput] = useState('');
  const [emailInput, setEmailInput] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [rememberEmail, setRememberEmail] = useState(() => {
    try {
      return Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY));
    } catch {
      return false;
    }
  });
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [capsLockOn, setCapsLockOn] = useState(false);

  const [healthStatus, setHealthStatus] = useState('checking'); // checking | online | offline
  const [overviewOpen, setOverviewOpen] = useState(false);

  const coverRef = useRef(null);

  const featureItems = teacher ? TEACHER_FEATURES : STUDENT_FEATURES;
  const isRegisterMode = register && !teacher;

  const passwordState = useMemo(() => evaluatePassword(passwordInput), [passwordInput]);
  const passwordsMatch = confirmPassword.length > 0 && confirmPassword === passwordInput;
  const passwordsMismatch = confirmPassword.length > 0 && confirmPassword !== passwordInput;

  function handleSwitchRole() {
    setRegister(false);
    setError('');
    setConfirmPassword('');
    if (onSwitch) onSwitch();
  }

  // Lightweight backend health check
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4500);
    fetch(HEALTH_URL, { signal: controller.signal })
      .then((res) => setHealthStatus(res.ok ? 'online' : 'offline'))
      .catch(() => {
        if (!controller.signal.aborted) setHealthStatus('offline');
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  // Close overview modal on Escape
  useEffect(() => {
    if (!overviewOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') setOverviewOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overviewOpen]);

  function handleCoverPointerMove(event) {
    const el = coverRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    el.style.setProperty('--px', x.toFixed(3));
    el.style.setProperty('--py', y.toFixed(3));
  }

  function handleCoverPointerLeave() {
    const el = coverRef.current;
    if (!el) return;
    el.style.setProperty('--px', '0');
    el.style.setProperty('--py', '0');
  }

  function handlePasswordKeyState(event) {
    if (typeof event.getModifierState === 'function') {
      setCapsLockOn(event.getModifierState('CapsLock'));
    }
  }

  function triggerError(message) {
    setError(message);
    setErrorKey((k) => k + 1);
  }

  async function submit(event) {
    event.preventDefault();
    const cleanEmail = emailInput.trim();
    if (!cleanEmail) {
      triggerError('Vui lòng nhập địa chỉ email.');
      return;
    }

    if (isRegisterMode) {
      if (!fullNameInput.trim()) {
        triggerError('Vui lòng nhập họ và tên.');
        return;
      }
      if (!passwordState.isValid) {
        triggerError('Mật khẩu đăng ký cần tối thiểu 8 ký tự, gồm chữ in hoa, chữ thường và chữ số.');
        return;
      }
      if (passwordInput !== confirmPassword) {
        triggerError('Mật khẩu xác nhận chưa khớp.');
        return;
      }
    }

    setBusy(true);
    setError('');
    try {
      try {
        if (rememberEmail) {
          localStorage.setItem(REMEMBER_EMAIL_KEY, cleanEmail);
        } else {
          localStorage.removeItem(REMEMBER_EMAIL_KEY);
        }
      } catch {
        // Ignore storage quota / privacy mode issues
      }
      await onSubmit({
        fullName: fullNameInput.trim(),
        email: cleanEmail,
        password: passwordInput,
        register: isRegisterMode
      });
    } catch (err) {
      triggerError(err.message || 'Chưa thể đăng nhập. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  function switchRegisterMode() {
    setRegister((prev) => !prev);
    setError('');
    setConfirmPassword('');
  }

  return (
    <div className="access-page">
      <div
        ref={coverRef}
        className="access-cover"
        onPointerMove={handleCoverPointerMove}
        onPointerLeave={handleCoverPointerLeave}
      >
        <div className="access-cover-grid" aria-hidden="true" />
        <div className="access-cover-orb access-cover-orb-a" aria-hidden="true" />
        <div className="access-cover-orb access-cover-orb-b" aria-hidden="true" />

        {/* Subtle animated knowledge-graph constellation */}
        <svg
          className="access-graph-bg"
          viewBox="0 0 640 520"
          fill="none"
          aria-hidden="true"
        >
          <g className="graph-edges">
            <path d="M90 110 L240 82 L390 135 L540 96" />
            <path d="M240 82 L290 225 L455 245 L540 96" />
            <path d="M90 110 L150 265 L290 225" />
            <path d="M150 265 L245 390 L425 365 L455 245" />
            <path d="M290 225 L425 365" />
          </g>
          <g className="graph-pulses">
            <path d="M90 110 L240 82 L390 135 L540 96" />
            <path d="M150 265 L290 225 L455 245" />
            <path d="M245 390 L425 365" />
          </g>
          <g className="graph-nodes">
            <circle cx="90" cy="110" r="5" />
            <circle cx="240" cy="82" r="6.5" className="graph-node-accent" />
            <circle cx="390" cy="135" r="5" />
            <circle cx="540" cy="96" r="5.5" />
            <circle cx="150" cy="265" r="5" />
            <circle cx="290" cy="225" r="7" className="graph-node-accent" />
            <circle cx="455" cy="245" r="5.5" />
            <circle cx="245" cy="390" r="4.5" />
            <circle cx="425" cy="365" r="6" className="graph-node-accent" />
          </g>
        </svg>

        <div className="access-cover-top">
          <div className="access-wordmark">
            <span className="access-wordmark-badge">
              <Orbit aria-hidden="true" />
            </span>
            <span>LearnOS</span>
          </div>

          <div className={`access-status-pill is-${healthStatus}`} title="Trạng thái máy chủ LearnOS">
            <span className="access-status-dot" aria-hidden="true" />
            <span>
              {healthStatus === 'online'
                ? 'Hệ thống sẵn sàng'
                : healthStatus === 'offline'
                  ? 'Đang chờ máy chủ'
                  : 'Đang kiểm tra kết nối'}
            </span>
          </div>
        </div>

        <div className="cover-caption" key={teacher ? 'teacher-caption' : 'student-caption'}>
          <span className="cover-kicker">
            {teacher ? 'CỔNG GIẢNG VIÊN & QUẢN TRỊ' : 'NỀN TẢNG HỌC TẬP THÍCH ỨNG'}
          </span>
          <h2>
            {teacher
              ? 'Quản trị giáo trình và theo sát từng lỗ hổng của lớp'
              : 'Học đúng kiến thức nền, đúng thời điểm bạn cần'}
          </h2>
          <p>
            {teacher
              ? 'Tự động dựng đồ thị kiến thức từ PDF, mô phỏng phản ứng lớp học và theo dõi mức độ nắm vững của từng sinh viên.'
              : 'Kết hợp đồ thị tiên quyết, gia sư trích dẫn trang tài liệu gốc và lộ trình ôn tập chống quên theo tiến độ cá nhân.'}
          </p>
        </div>

        <div className="cover-features" key={teacher ? 'teacher-features' : 'student-features'}>
          {featureItems.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.id} className="cover-feature-item">
                <div className="cover-feature-icon"><Icon size={16} /></div>
                <div className="cover-feature-text">
                  <strong>{item.title}</strong>
                  <span>{item.subtitle}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <section className="access-panel">
        <div className="access-content">
          <div className={`access-roles ${teacher ? 'is-teacher' : 'is-student'}`} aria-label="Chọn cổng đăng nhập">
            <span className="access-role-thumb" aria-hidden="true" />
            <button
              type="button"
              disabled={busy}
              aria-pressed={!teacher}
              onClick={!teacher ? undefined : handleSwitchRole}
            >
              <GraduationCap size={16} /> Học viên
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={teacher}
              onClick={teacher ? undefined : handleSwitchRole}
            >
              <Shield size={15} /> Giảng viên
            </button>
          </div>

          <div className="access-head" key={`${teacher ? 't' : 's'}-${isRegisterMode ? 'reg' : 'log'}`}>
            <h1>{isRegisterMode ? 'Tạo tài khoản học viên' : 'Đăng nhập'}</h1>
            <p className="access-intro">
              {isRegisterMode
                ? 'Tạo tài khoản mới để tham gia lớp học và lưu tiến độ.'
                : teacher
                  ? 'Quản lý học liệu PDF, đồ thị kiến thức và lớp học.'
                  : 'Tiếp tục lộ trình học tập và lịch ôn tập của bạn.'}
            </p>
          </div>

          <form
            className={`access-form ${teacher ? 'educator-form' : 'student-form'}`}
            onSubmit={submit}
            noValidate
          >
            {isRegisterMode && (
              <div className="access-field access-field-animated">
                <label htmlFor="access-fullname">Họ và tên</label>
                <div className="access-input-wrap">
                  <User size={16} className="access-input-icon" aria-hidden="true" />
                  <input
                    id="access-fullname"
                    name="fullName"
                    autoComplete="name"
                    placeholder="Nguyễn Văn A"
                    value={fullNameInput}
                    onChange={(e) => setFullNameInput(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div className="access-field">
              <label htmlFor="access-email">Email</label>
              <div className="access-input-wrap">
                <Mail size={16} className="access-input-icon" aria-hidden="true" />
                <input
                  id="access-email"
                  type="email"
                  name="email"
                  autoComplete="username"
                  placeholder="ban@learnos.edu.vn"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="access-field">
              <div className="access-label-row">
                <label htmlFor="access-password">Mật khẩu</label>
                {capsLockOn && (
                  <span className="access-capslock-badge">Đang bật Caps Lock</span>
                )}
              </div>
              <div className="access-input-wrap access-password">
                <Lock size={16} className="access-input-icon" aria-hidden="true" />
                <input
                  id="access-password"
                  type={visible ? 'text' : 'password'}
                  name="password"
                  autoComplete={isRegisterMode ? 'new-password' : 'current-password'}
                  placeholder={isRegisterMode ? 'Tối thiểu 8 ký tự, gồm hoa, thường, số' : 'Nhập mật khẩu'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  onKeyUp={handlePasswordKeyState}
                  onKeyDown={handlePasswordKeyState}
                  required
                />
                <button
                  type="button"
                  className="access-eye-btn"
                  aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            {isRegisterMode && (
              <div className="access-password-policy access-field-animated">
                <div className="access-strength-head">
                  <span>Độ mạnh mật khẩu</span>
                  <strong className={`strength-text level-${passwordState.level}`}>
                    {passwordState.label || 'Chưa nhập'}
                  </strong>
                </div>
                <div className="access-strength-bars" aria-hidden="true">
                  {[1, 2, 3, 4].map((seg) => (
                    <span
                      key={seg}
                      className={passwordState.level >= seg ? `is-filled level-${passwordState.level}` : ''}
                    />
                  ))}
                </div>
                <ul className="access-policy-list">
                  <li className={passwordState.checks.minLength ? 'is-met' : ''}>
                    <Check size={13} aria-hidden="true" /> Ít nhất 8 ký tự
                  </li>
                  <li className={passwordState.checks.upper ? 'is-met' : ''}>
                    <Check size={13} aria-hidden="true" /> Chữ in hoa (A–Z)
                  </li>
                  <li className={passwordState.checks.lower ? 'is-met' : ''}>
                    <Check size={13} aria-hidden="true" /> Chữ thường (a–z)
                  </li>
                  <li className={passwordState.checks.digit ? 'is-met' : ''}>
                    <Check size={13} aria-hidden="true" /> Chữ số (0–9)
                  </li>
                </ul>
              </div>
            )}

            {isRegisterMode && (
              <div className="access-field access-field-animated">
                <label htmlFor="access-confirm-password">Xác nhận mật khẩu</label>
                <div className={`access-input-wrap access-password ${passwordsMismatch ? 'is-invalid' : passwordsMatch ? 'is-valid' : ''}`}>
                  <Lock size={16} className="access-input-icon" aria-hidden="true" />
                  <input
                    id="access-confirm-password"
                    type={confirmVisible ? 'text' : 'password'}
                    name="confirmPassword"
                    autoComplete="new-password"
                    placeholder="Nhập lại mật khẩu"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onKeyUp={handlePasswordKeyState}
                    onKeyDown={handlePasswordKeyState}
                    required
                  />
                  <button
                    type="button"
                    className="access-eye-btn"
                    aria-label={confirmVisible ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                    onClick={() => setConfirmVisible(!confirmVisible)}
                  >
                    {confirmVisible ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                {passwordsMismatch && (
                  <span className="access-field-hint is-error">Mật khẩu nhập lại chưa khớp.</span>
                )}
                {passwordsMatch && (
                  <span className="access-field-hint is-ok">
                    <CheckCircle2 size={13} aria-hidden="true" /> Mật khẩu trùng khớp.
                  </span>
                )}
              </div>
            )}

            {!isRegisterMode && (
              <div className="access-options-row">
                <label className="access-remember">
                  <input
                    type="checkbox"
                    checked={rememberEmail}
                    onChange={(e) => setRememberEmail(e.target.checked)}
                  />
                  <span>Ghi nhớ email cho lần sau</span>
                </label>
              </div>
            )}

            {error && (
              <div key={errorKey} role="alert" className="access-error-banner">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" className="access-submit" disabled={busy}>
              <span>{busy ? 'Đang xử lý…' : isRegisterMode ? 'Tạo tài khoản' : 'Đăng nhập'}</span>
              {busy ? (
                <LoaderCircle className="spin-icon" size={18} />
              ) : (
                <ArrowRight className="access-submit-arrow" size={18} />
              )}
            </button>
          </form>

          <div className="access-footer-actions">
            {!teacher ? (
              <p className="access-register">
                {isRegisterMode ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
                <button type="button" disabled={busy} onClick={switchRegisterMode}>
                  {isRegisterMode ? 'Đăng nhập ngay' : 'Đăng ký học viên'}
                </button>
              </p>
            ) : (
              <p className="access-register">
                <BookOpen size={14} aria-hidden="true" />
                <span>Dùng tài khoản giảng viên hoặc quản trị viên được cấp.</span>
              </p>
            )}

            <button
              type="button"
              className="access-overview-trigger"
              onClick={() => setOverviewOpen(true)}
            >
              <HelpCircle size={14} aria-hidden="true" />
              <span>LearnOS hoạt động thế nào?</span>
            </button>
          </div>
        </div>
      </section>

      {overviewOpen && (
        <div
          className="access-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="access-overview-title"
          onClick={() => setOverviewOpen(false)}
        >
          <div className="access-modal" onClick={(e) => e.stopPropagation()}>
            <div className="access-modal-head">
              <div>
                <span className="access-modal-kicker">TỔNG QUAN QUY TRÌNH</span>
                <h2 id="access-overview-title">LearnOS hoạt động như thế nào?</h2>
              </div>
              <button
                type="button"
                className="access-modal-close"
                aria-label="Đóng giới thiệu"
                onClick={() => setOverviewOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="access-modal-steps">
              {OVERVIEW_STEPS.map((step) => (
                <div key={step.num} className="access-modal-step">
                  <span className="access-modal-num">{step.num}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="access-modal-foot">
              <button type="button" className="access-modal-done" onClick={() => setOverviewOpen(false)}>
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
