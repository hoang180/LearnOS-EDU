import { apiClient } from '../../api/client';
import PortalAccess from './PortalAccess';

export default function AdminLogin({ onLoginSuccess, onSwitchToStudent }) {
  async function submit({ email, password }) {
    const session = await apiClient.login(email, password);
    if (!['admin', 'teacher'].includes(session.user.role)) {
      try {
        await apiClient.logout();
      } finally {
        localStorage.removeItem('learnos_token');
        localStorage.removeItem('learnos_user');
        window.dispatchEvent(new Event('learnos-session-ended'));
      }
      throw new Error('Tài khoản này dành cho học viên. Hãy chọn cổng Học viên.');
    }
    onLoginSuccess(session.user);
  }
  return <PortalAccess teacher onSubmit={submit} onSwitch={onSwitchToStudent} />;
}
