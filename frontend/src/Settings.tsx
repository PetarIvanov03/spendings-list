import { useState, type CSSProperties, type ReactNode } from 'react';
import { Fold, Sheet } from './components';
import { IconCheck, IconChevronDown } from './icons';
import { changeLook, HUES, useLook, type Look } from './look';

type Items<K extends keyof Look> = { value: Look[K]; label: string }[];

const LOOKS: Items<'look'> = [
  { value: 'new', label: 'Нов' },
  { value: 'classic', label: 'Досегашен' },
];
const THEMES: Items<'theme'> = [
  { value: 'auto', label: 'Авто' },
  { value: 'light', label: 'Светла' },
  { value: 'dark', label: 'Тъмна' },
];
const COLORS: Items<'color'> = [
  { value: 'soft', label: 'Меко синьо' },
  { value: 'graphite', label: 'Графит' },
  { value: 'green', label: 'Зелено' },
  { value: 'petrol', label: 'Петрол' },
  { value: 'purple', label: 'Лилаво' },
  { value: 'plum', label: 'Слива' },
  { value: 'brick', label: 'Керемида' },
  { value: 'brown', label: 'Кафяво' },
];
const BGS: Items<'bg'> = [
  { value: 'plain', label: 'Чист' },
  { value: 'fade', label: 'Преливащ' },
  { value: 'wave', label: 'Вълна' },
];
const FIELDS: Items<'field'> = [
  { value: 'light', label: 'Леко' },
  { value: 'mid', label: 'Средно' },
  { value: 'full', label: 'Силно' },
];
const CATS: Items<'cats'> = [
  { value: 'fill', label: 'Цветни' },
  { value: 'outline', label: 'Контур' },
];
const SHAPES: Items<'shape'> = [
  { value: 'soft', label: 'Мека' },
  { value: 'round', label: 'Кръгла' },
  { value: 'firm', label: 'Твърда' },
];

const labelOf = <T extends string>(items: { value: T; label: string }[], value: T) => items.find((i) => i.value === value)?.label ?? '';

function Segments<T extends string>({ label, items, value, onChange }: {
  label: string;
  items: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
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

function Dots({ label, value, onChange }: { label: string; value: Look['color']; onChange: (v: Look['color']) => void }) {
  return (
    <div className="set-dots" role="radiogroup" aria-label={label}>
      {COLORS.map((c) => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-label={c.label}
          aria-checked={c.value === value}
          style={{ '--c': HUES[c.value] } as CSSProperties}
          onClick={() => onChange(c.value)}
        >
          <span><IconCheck size={17} /></span>
        </button>
      ))}
    </div>
  );
}

// One setting: its name and what is chosen, the choices open under it.
function SetRow({ name, chosen, dot, open, onToggle, children }: {
  name: string;
  chosen: string;
  dot?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="set-item">
      <button type="button" className="set-line" aria-expanded={open} onClick={onToggle}>
        {name}
        <span className="set-chosen">
          {dot && <span className="set-mark" style={{ background: dot }} />}
          {chosen}
        </span>
        <IconChevronDown size={18} />
      </button>
      <Fold open={open}>
        <div className="set-choices">{children}</div>
      </Fold>
    </div>
  );
}

// Everything here shows at once behind the sheet and is kept on this device (look.ts).
export function SettingsSheet({ user, onClose }: { user: string; onClose: () => void }) {
  const look = useLook();
  const [open, setOpen] = useState<string | null>('color');
  const set = (change: Partial<Look>) => changeLook(user, change);
  const row = (id: string) => ({ open: open === id, onToggle: () => setOpen(open === id ? null : id) });
  const theme = <Segments label="Тема" items={THEMES} value={look.theme} onChange={(v) => set({ theme: v })} />;
  const kind = <Segments label="Вид на приложението" items={LOOKS} value={look.look} onChange={(v) => set({ look: v })} />;
  return (
    <Sheet title="Настройки" onClose={onClose}>
      <div className="settings">
        {look.look === 'new' ? (
          <div className="set-panel">
            <div className="set-head">Тема {theme}</div>
            <SetRow name="Основен цвят" chosen={labelOf(COLORS, look.color)} dot={HUES[look.color]} {...row('color')}>
              <Dots label="Основен цвят" value={look.color} onChange={(color) => set({ color })} />
            </SetRow>
            <SetRow name="Цвят на фона" chosen={labelOf(COLORS, look.tone)} dot={HUES[look.tone]} {...row('tone')}>
              <Dots label="Цвят на фона" value={look.tone} onChange={(tone) => set({ tone })} />
            </SetRow>
            <SetRow name="Вид на фона" chosen={labelOf(BGS, look.bg)} {...row('bg')}>
              <Segments label="Вид на фона" items={BGS} value={look.bg} onChange={(bg) => set({ bg })} />
            </SetRow>
            <SetRow name="Поле за сумата" chosen={labelOf(FIELDS, look.field)} {...row('field')}>
              <Segments label="Поле за сумата" items={FIELDS} value={look.field} onChange={(field) => set({ field })} />
            </SetRow>
            <SetRow name="Категории" chosen={labelOf(CATS, look.cats)} {...row('cats')}>
              <Segments label="Категории" items={CATS} value={look.cats} onChange={(cats) => set({ cats })} />
            </SetRow>
            <SetRow name="Форма" chosen={labelOf(SHAPES, look.shape)} {...row('shape')}>
              <Segments label="Форма" items={SHAPES} value={look.shape} onChange={(shape) => set({ shape })} />
            </SetRow>
            <SetRow name="Вид на приложението" chosen={labelOf(LOOKS, look.look)} {...row('look')}>{kind}</SetRow>
          </div>
        ) : (
          <>
            <span className="label">Тема</span>
            {theme}
            <span className="label">Вид на приложението</span>
            {kind}
          </>
        )}
        <p className="set-note">Важи само за теб и само на това устройство.<br />Версия {__VERSION__}</p>
      </div>
    </Sheet>
  );
}
