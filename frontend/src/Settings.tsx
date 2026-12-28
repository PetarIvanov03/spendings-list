import { Sheet } from './components';
import { IconCheck } from './icons';
import { changeLook, useLook, type Look } from './look';

const LOOKS: { value: Look['look']; label: string }[] = [
  { value: 'new', label: 'Нов' },
  { value: 'classic', label: 'Досегашен' },
];
const COLORS: { value: Look['color']; label: string }[] = [
  { value: 'soft', label: 'Меко синьо' },
  { value: 'graphite', label: 'Графит' },
  { value: 'green', label: 'Зелено' },
];
const THEMES: { value: Look['theme']; label: string }[] = [
  { value: 'auto', label: 'Авто' },
  { value: 'light', label: 'Светла' },
  { value: 'dark', label: 'Тъмна' },
];

function Segments<T extends string>({ id, items, value, onChange }: {
  id: string;
  items: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-labelledby={id}>
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          role="radio"
          aria-checked={i.value === value}
          className={i.value === value ? 'filter-chip on' : 'filter-chip'}
          onClick={() => onChange(i.value)}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

// Everything here shows at once behind the sheet and is kept on this device (look.ts).
export function SettingsSheet({ user, onClose }: { user: string; onClose: () => void }) {
  const look = useLook();
  const set = (change: Partial<Look>) => changeLook(user, change);
  return (
    <Sheet title="Настройки" onClose={onClose}>
      <div className="settings">
        {look.look === 'new' && (
          <>
            <span className="label" id="set-color">Основен цвят</span>
            <div className="set-colors" role="radiogroup" aria-labelledby="set-color">
              {COLORS.map((c) => (
                <button key={c.value} type="button" role="radio" aria-checked={c.value === look.color} onClick={() => set({ color: c.value })}>
                  <span className={`set-dot set-dot-${c.value}`}><IconCheck size={22} /></span>
                  {c.label}
                </button>
              ))}
            </div>
          </>
        )}
        <span className="label" id="set-theme">Тема</span>
        <Segments id="set-theme" items={THEMES} value={look.theme} onChange={(theme) => set({ theme })} />
        <span className="label" id="set-look">Вид на приложението</span>
        <Segments id="set-look" items={LOOKS} value={look.look} onChange={(v) => set({ look: v })} />
        <p className="set-note">Важи само за теб и само на това устройство.</p>
      </div>
    </Sheet>
  );
}
