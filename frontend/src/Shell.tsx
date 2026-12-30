import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { useRetrying } from './api';
import type { Session } from './auth';
import { Fold, Sheet } from './components';
import { markAction } from './debug';
import { IconChart, IconGear, IconKey, IconList, IconLogout, IconMore, IconPlus, IconReport, IconSliders, IconWifiOff, LogoMark } from './icons';
import { useOnline } from './online';
import { AddScreen } from './AddScreen';
import { AdminScreen } from './AdminScreen';
import { ChangePinSheet } from './ChangePin';
import { IS_DEMO } from './config';
import { DemoBanner } from './Login';
import { ListScreen } from './ListScreen';
import { currentTab, goToTab, onBackToTab, resetAddress, type Tab } from './nav';
import { reportUrl } from './report';
import { SettingsSheet } from './Settings';
import { SummaryScreen } from './SummaryScreen';
import { useScreens } from './swipe';

const ICONS: Record<Tab, ReactElement> = {
  add: <IconPlus />,
  list: <IconList />,
  summary: <IconChart />,
  admin: <IconGear />,
};

// Page heading, shown only next to the side menu (elsewhere the tab says it).
const TITLES: Record<Tab, string> = {
  add: 'Нов разход',
  list: 'Списък',
  summary: 'Справка',
  admin: 'Админ',
};

// Layout for a logged-in user. Phones: top bar, the active screen, bottom tab bar.
// Tablet (styles.css, from 768px): the tabs stand in the top bar. Desktop (from 1024px): a sidebar
// replaces both bars. Fingers can also pull the screens left and right (swipe.ts).
// Only the Add screen stays mounted (hidden) so its unsaved fields survive tab switches;
// the other screens load fresh data each time they open.
export function Shell({ user, onLogout, onPinChanged }: {
  user: Session['user'];
  onLogout: () => void;
  onPinChanged: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const online = useOnline();
  const retrying = useRetrying();
  const isAdmin = user.role === 'admin'; // cosmetic only: the server enforces roles

  const tabs: { id: Tab; label: string }[] = [
    { id: 'add', label: 'Добави' },
    { id: 'list', label: 'Списък' },
    { id: 'summary', label: 'Справка' },
    ...(isAdmin ? [{ id: 'admin' as Tab, label: 'Админ' }] : []),
  ];

  const [chosen, setTab] = useState<Tab>(currentTab);
  const tab = tabs.some((t) => t.id === chosen) ? chosen : 'add'; // an address this role does not have
  // new look: the side the next screen slides in from; 'still' when a finger has brought it
  const [enter, setEnter] = useState<'' | 'from-left' | 'still'>('');
  const indexOf = (t: Tab) => tabs.findIndex((x) => x.id === t);
  const index = indexOf(tab);

  function show(t: Tab) {
    if (t === tab) return;
    markAction(`tab:${t}`);
    setEnter(indexOf(t) < index ? 'from-left' : '');
    setTab(t);
    window.scrollTo(0, 0);
  }

  function open(t: Tab) {
    show(t);
    goToTab(t);
  }

  const showRef = useRef(show);
  showRef.current = show;
  useEffect(() => onBackToTab((t) => showRef.current(t)), []);
  useEffect(() => {
    if (tab !== chosen) resetAddress();
  }, [tab, chosen]);

  const content = useRef<HTMLElement>(null);
  const peek = useScreens({
    content,
    index,
    count: tabs.length,
    onStart: () => setEnter('still'),
    onArrive: (i) => {
      markAction(`swipe:${tabs[i].id}`);
      setTab(tabs[i].id);
      goToTab(tabs[i].id);
    },
  });

  const badge = isAdmin ? (
    <span className="badge badge-admin">админ</span>
  ) : user.role === 'parent' ? (
    <span className="badge badge-admin">родител</span>
  ) : null;

  return (
    <div className="shell">
      <aside className="sidebar">
        <span className="sidebar-brand">
          <LogoMark size={32} />
          Разходи
        </span>
        <nav className="side-nav" aria-label="Основна навигация">
          {tabs.map((t) => (
            <button
              key={t.id}
              className={t.id === tab ? 'side-link on' : 'side-link'}
              aria-current={t.id === tab ? 'page' : undefined}
              onClick={() => open(t.id)}
            >
              {ICONS[t.id]}
              {t.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-user">
            <span className="avatar" aria-hidden="true">{user.name.slice(0, 1).toUpperCase()}</span>
            <span className="who">{user.name}</span>
            {badge}
          </div>
          <button className="side-link" onClick={() => setSettingsOpen(true)}>
            <IconSliders size={20} /> Настройки
          </button>
          <button className="side-link" onClick={() => setPinOpen(true)}>
            <IconKey size={20} /> Смяна на ПИН
          </button>
          <button className="side-link" onClick={onLogout}>
            <IconLogout size={20} /> Изход
          </button>
        </div>
      </aside>

      <div className="main">
        {IS_DEMO && <DemoBanner />}
        <Fold open={!online}>
          <div className="offline" role="status">
            <IconWifiOff size={18} />
            Няма връзка. Новите разходи се пазят и се изпращат, когато връзката се върне.
          </div>
        </Fold>
        {retrying && online && (
          <div className="retrying" role="status">
            Опитвам пак…
          </div>
        )}
        <header className="topbar">
          <span className="brand">
            <LogoMark size={28} />
            <span className="who">{user.name}</span>
            {badge}
          </span>
          <button className="icon-btn" aria-label="Меню" aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
            <IconMore />
          </button>
        </header>

        <main ref={content} className={`content ${enter}`}>
          <h1 className="page-title">{TITLES[tab]}</h1>
          {/* the open screen, and beside it the one a finger is pulling in */}
          {tabs.map((t, i) => {
            const near = i === peek;
            if (t.id !== 'add' && t.id !== tab && !near) return null;
            return (
              <div key={t.id} className={near ? 'screen near' : 'screen'} data-i={i} hidden={t.id !== tab && !near} inert={near}>
                {t.id === 'add' && <AddScreen user={user} active={tab === 'add'} onShowList={() => open('list')} />}
                {t.id === 'list' && <ListScreen user={user} />}
                {t.id === 'summary' && <SummaryScreen user={user} />}
                {t.id === 'admin' && <AdminScreen />}
              </div>
            );
          })}
        </main>

        <nav className="tabbar" aria-label="Основна навигация">
          <span className="tab-pill" aria-hidden="true" style={{ '--n': tabs.length, '--i': index } as CSSProperties} />
          {tabs.map((t) => (
            <button
              key={t.id}
              className={t.id === tab ? 'tab on' : 'tab'}
              aria-current={t.id === tab ? 'page' : undefined}
              onClick={() => open(t.id)}
            >
              <span className="tab-icon">{ICONS[t.id]}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {menuOpen && (
        <Sheet title={user.name} onClose={() => setMenuOpen(false)}>
          <div className="menu-list">
            <button className="menu-item" onClick={() => { setMenuOpen(false); setSettingsOpen(true); }}>
              <IconSliders /> Настройки
            </button>
            <button className="menu-item" onClick={() => { setMenuOpen(false); setPinOpen(true); }}>
              <IconKey /> Смяна на ПИН
            </button>
            <a className="menu-item" href={reportUrl(TITLES[tab])} target="_blank" rel="noopener">
              <IconReport /> Докладвай проблем
            </a>
            <button className="menu-item" onClick={onLogout}>
              <IconLogout /> Изход
            </button>
          </div>
        </Sheet>
      )}
      {settingsOpen && <SettingsSheet user={user.name} onClose={() => setSettingsOpen(false)} />}
      {pinOpen && <ChangePinSheet user={user} onClose={() => setPinOpen(false)} onChanged={onPinChanged} />}
    </div>
  );
}
