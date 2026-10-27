import { Monitor, Moon, Sun } from 'lucide-react';
import { type Theme, useTheme } from './theme';

export default function ThemeSwitcher() {
  const { theme, changeTheme } = useTheme();
  const options: { value: Theme; label: string; description: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', description: '浅色主题', icon: Sun },
    { value: 'dark', label: 'Dark', description: '深色主题', icon: Moon },
    { value: 'system', label: 'System', description: '跟随系统', icon: Monitor },
  ];
  return <div className="theme-switcher" role="group" aria-label="页面主题">{options.map(({ value, label, description, icon: Icon }) => <button key={value} aria-label={`${label} · ${description}`} aria-pressed={theme === value} title={`${label} · ${description}`} onClick={() => changeTheme(value)}><Icon size={14} strokeWidth={1.6} /><span>{label}</span></button>)}</div>;
}
