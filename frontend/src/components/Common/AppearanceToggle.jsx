import { Moon, Sun } from 'lucide-react';

export default function AppearanceToggle({ appearance, onChange }) {
  const dark = appearance === 'dark';
  const label = dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';

  return (
    <button type="button" className="shell-icon appearance-toggle" onClick={onChange}
      aria-label={label} title={label}>
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}
