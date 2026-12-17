import { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BrainCircuit,
  Eye,
  EyeOff,
  GraduationCap,
  ListChecks,
  LoaderCircle,
  Orbit,
  Shield
} from 'lucide-react';

export default function PortalAccess({ teacher = false, onSwitch, onSubmit }) {
  const [register, setRegister] = useState(false);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await onSubmit({ ...fields, email: fields.email.trim(), register });
    } catch (err) {
      setError(err.message || 'Chưa thể đăng nhập. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  function fillDemoAccount(roleType) {
    setRegister(false);
    setError('');
    if (roleType === 'teacher') {
      setEmailInput('teacher@learnos.edu.vn');
      setPasswordInput('teacher123');
    } else {
      setEmailInput('student@learnos.edu.vn');
      setPasswordInput('student123');
    }
  }

  return (
    <div className="access-page">
      <div className="access-cover">
        <div className="access-wordmark">
          <Orbit aria-hidden="true" />
          <span>LearnOS</span>
        </div>

        <div className="cover-caption">
          <span className="cover-line" />
          <h2>
            {teacher
              ? 'Không gian giảng dạy & cố vấn AI'
              : 'Hệ thống học tập thích ứng thông minh'}
          </h2>
          <p>
            Nền tảng kết hợp đồ thị tri thức, gia sư đa tác tử và theo dõi mức độ nắm vững kiến thức theo thời gian thực.
          </p>
        </div>

        <div className="cover-features" aria-hidden="true">
          <div className="cover-feature-item">
            <div className="cover-feature-icon"><BookOpen size={16} /></div>
            <div>
              <strong>Học tập cá nhân hóa</strong>
              <span>Gợi ý bài học theo tiến độ riêng</span>
            </div>
          </div>
          <div className="cover-feature-item">
            <div className="cover-feature-icon"><ListChecks size={16} /></div>
            <div>
              <strong>Vấn đáp &amp; Kiểm tra</strong>
              <span>Chẩn đoán lỗ hổng tiên quyết</span>
            </div>
          </div>
          <div className="cover-feature-item">
            <div className="cover-feature-icon"><BarChart3 size={16} /></div>
            <div>
              <strong>Theo dõi kết quả</strong>
              <span>Chống quên và đo độ nắm vững</span>
            </div>
          </div>
          <div className="cover-feature-item">
            <div className="cover-feature-icon"><BrainCircuit size={16} /></div>
            <div>
              <strong>Trợ giảng đa tác tử</strong>
              <span>Mô phỏng lớp &amp; phản biện bài làm</span>
            </div>
          </div>
        </div>
      </div>

      <section className="access-panel">
        <div className="access-content">
          <div className="access-roles" aria-label="Chọn cổng đăng nhập">
            <button type="button" disabled={busy} aria-pressed={!teacher} onClick={!teacher ? undefined : onSwitch}>
              <GraduationCap size={16} /> Học viên
            </button>
            <button type="button" disabled={busy} aria-pressed={teacher} onClick={teacher ? undefined : onSwitch}>
              <Shield size={15} /> Giảng viên
            </button>
          </div>

          <h1>{register ? 'Tạo tài khoản' : 'Đăng nhập'}</h1>
          <p className="access-intro">
            {register
              ? 'Đăng ký bằng email để tham gia lớp học.'
              : teacher
                ? 'Quản lý học liệu, đồ thị kiến thức và lớp học.'
                : 'Tiếp tục lộ trình học tập của bạn.'}
          </p>

          <form className={teacher ? 'educator-form' : 'student-form'} onSubmit={submit}>
            {register && (
              <label>
                Họ và tên
                <input name="fullName" autoComplete="name" placeholder="Nguyễn Văn A" required />
              </label>
            )}
            <label>
              Email
              <input
                type="email"
                name="email"
                autoComplete="username"
                placeholder="ban@learnos.edu.vn"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
              />
            </label>
            <label htmlFor="access-password">Mật khẩu</label>
            <div className="access-password">
              <input
                id="access-password"
                type={visible ? 'text' : 'password'}
                name="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                placeholder="Nhập mật khẩu"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                minLength={register ? 6 : undefined}
                required
              />
              <button type="button" aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setVisible(!visible)}>
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {error && <p role="alert" className="access-error">{error}</p>}
            <button type="submit" className="access-submit" disabled={busy}>
              {busy ? 'Đang xử lý…' : register ? 'Tạo tài khoản' : 'Đăng nhập'}
              {busy ? <LoaderCircle className="spin-icon" size={18} /> : <ArrowRight size={18} />}
            </button>
          </form>

          {!register && (
            <div className="access-demo-box">
              <span>Dùng thử nhanh:</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => fillDemoAccount(teacher ? 'teacher' : 'student')}
              >
                {teacher ? 'Điền tài khoản Giảng viên' : 'Điền tài khoản Học viên'}
              </button>
            </div>
          )}

          {!teacher && (
            <p className="access-register">
              {register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
              <button type="button" disabled={busy} onClick={() => { setRegister(!register); setError(''); }}>
                {register ? 'Đăng nhập' : 'Đăng ký học viên'}
              </button>
            </p>
          )}
          {teacher && (
            <p className="access-register">
              <BookOpen size={14} /> Dùng tài khoản giảng viên hoặc quản trị viên được cấp.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
