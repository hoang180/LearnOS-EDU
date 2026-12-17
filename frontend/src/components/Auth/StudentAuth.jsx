import { apiClient } from '../../api/client';
import PortalAccess from './PortalAccess';

export default function StudentAuth({ onAuthSuccess, onSwitchToAdmin }) {
  async function submit({ email, password, fullName, register }) {
    if (register && !fullName.trim()) throw new Error('Vui lòng nhập họ và tên.');
    const session = register
      ? await apiClient.register({ email, password, full_name: fullName.trim(), role: 'student' })
      : await apiClient.login(email, password);
    onAuthSuccess(session.user);
  }
  return <PortalAccess onSubmit={submit} onSwitch={onSwitchToAdmin} />;
}
