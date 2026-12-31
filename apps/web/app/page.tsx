'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import {
  ApiError,
  getCurrentAuth,
  getNotices,
  getNotice,
  type NoticeSummary,
  type Notice,
  getPortalDashboard,
  logout,
  type PortalCharacter,
  type PortalContent,
  type PortalDashboard,
  type PortalRankingCategory,
  type PortalRankingRow,
  type PortalRankings,
  type PortalSystem,
} from '@/lib/api';
import {
  charactersWithDisplayFallback,
  defaultCharacterName,
  isDisplayFallbackCharacter,
  orderCharacterJobsForDisplay,
  resolveAccountGender,
  resolveCharacterImage,
  resolveEffectiveGender,
  resolvePortalCurrentJob,
  resolvePortalNickname,
} from '@/lib/character-image';
import {
  EQUIPMENT_MOBILE_SYSTEMS,
  GROWTH_MOBILE_SYSTEMS,
  stableMobileSystems,
} from '@/lib/mobile-system-menu';
import { shouldRefreshDashboard } from '@/lib/dashboard-refresh';
import { fortuneView } from '@/lib/fortune-display';
import { anniversaryView } from '@/lib/anniversary-display';
import { equipmentRenameView } from '@/lib/equipment-rename-display';
import { palaceLawView } from '@/lib/palace-law-display';
import {
  AUTH_SESSION_BROWSER_NOTICE,
  AUTH_SESSION_PRIMARY_NOTICE,
} from '@/lib/auth-session-policy';
import { SiteFooter } from '@/components/site-footer';
import { MembershipProfileFrame } from '@/components/membership-profile-frame';
import { EquippedRing } from '@/components/equipped-ring';
import { MembershipRankingInsights } from '@/components/membership-ranking-insights';
import { resolveMembershipEntitlement, shouldUseMembershipProfileFrame } from '@/lib/membership-features';

type AuthState =
  | { status: 'loading' | 'guest' | 'error' }
  | { status: 'authenticated'; botUid: string };
type DashboardState =
  | { status: 'idle' | 'loading' | 'unconfigured' | 'not-found' | 'error' }
  | { status: 'success'; data: PortalDashboard };
type MobileTabId = 'characters' | 'equipment' | 'growth' | 'rankings';

const characterVisuals = {
  warrior: { label: '전사' },
  archer: { label: '궁수' },
  mage: { label: '마법사' },
} as const;

const galleryVisuals = [
  { id: 'premium', image: '/assets/premium-profile.webp', title: '프리미엄 일러스트', description: '고화질 원본과 프로필 이미지' },
  { id: 'rebirth', image: '/assets/rebirth.webp', title: '환생 일러스트', description: '환생 달성 기록' },
  { id: 'level100', image: '/assets/level100.webp', title: '레벨 100 일러스트', description: '성장 달성 기록' },
  { id: 'palace', image: '/assets/palace.webp', title: '왕궁 일러스트', description: '왕궁 달성 기록' },
] as const;
const emptyPortalCharacters: readonly PortalCharacter[] = [];

const mobileTabs: readonly { id: MobileTabId; label: string; icon: string }[] = [
  { id: 'characters', label: '캐릭터', icon: '◈' },
  { id: 'equipment', label: '장비·가방', icon: '⚔' },
  { id: 'growth', label: '재화·성장', icon: '✦' },
  { id: 'rankings', label: '랭킹·기록', icon: '♛' },
];

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });
  const [dashboard, setDashboard] = useState<DashboardState>({ status: 'idle' });
  const [selectedSystem, setSelectedSystem] = useState('');
  const [selectedCharacter, setSelectedCharacter] = useState('warrior');
  const [mobileTab, setMobileTab] = useState<MobileTabId>('characters');
  const [toast, setToast] = useState('');
  const authenticatedBotUid = auth.status === 'authenticated' ? auth.botUid : null;

  useEffect(() => {
    function selectLinkedTab() {
      if (!window.matchMedia('(max-width: 768px)').matches) return;
      const hash = window.location.hash;
      if (hash === '#dashboard') setMobileTab('growth');
      else if (hash === '#ranking') setMobileTab('rankings');
      else if (hash === '#characters' || hash === '#gallery') setMobileTab('characters');
    }
    const initial = window.requestAnimationFrame(selectLinkedTab);
    window.addEventListener('hashchange', selectLinkedTab);
    return () => {
      window.cancelAnimationFrame(initial);
      window.removeEventListener('hashchange', selectLinkedTab);
    };
  }, []);

  useEffect(() => {
    let active = true;
    getCurrentAuth()
      .then((result) => {
        if (!active) return;
        if (result.authenticated) setDashboard({ status: 'loading' });
        setAuth(result.authenticated
          ? { status: 'authenticated', botUid: result.botUid }
          : { status: 'guest' });
      })
      .catch(() => {
        if (active) { setAuth({ status: 'error' }); setDashboard({status:'error'}); }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!authenticatedBotUid) {
      return;
    }
    let active = true;
    let requestInFlight = false;
    let lastRequestedAt = 0;

    const refreshDashboard = async (initial: boolean) => {
      const requestedAt = Date.now();
      if (requestInFlight || (!initial && !shouldRefreshDashboard(lastRequestedAt, requestedAt))) {
        return;
      }
      requestInFlight = true;
      lastRequestedAt = requestedAt;
      if (initial) setDashboard({ status: 'loading' });
      try {
        const data = await getPortalDashboard();
        if (!active) return;
        const currentJob = resolvePortalCurrentJob(data);
        setDashboard({ status: 'success', data });
        setSelectedSystem((selected) => (
          data.systems.some(({ id }) => id === selected)
            ? selected
            : data.systems[0]?.id ?? ''
        ));
        setSelectedCharacter(
          currentJob === 'unknown'
            ? data.characters?.[0]?.job ?? 'warrior'
            : currentJob,
        );
      } catch (error: unknown) {
        if (!active) return;
        if (initial) {
          const status = error instanceof ApiError && error.code === 'PORTAL_USER_NOT_FOUND'
            ? 'not-found'
            : error instanceof ApiError && error.code === 'PORTAL_DASHBOARD_NOT_CONFIGURED'
              ? 'unconfigured'
              : 'error';
          setDashboard({ status });
        }
      } finally {
        requestInFlight = false;
      }
    };

    const refreshVisibleDashboard = () => {
      if (document.visibilityState === 'visible') void refreshDashboard(false);
    };
    const refreshRestoredDashboard = () => {
      void refreshDashboard(false);
    };

    void refreshDashboard(true);
    document.addEventListener('visibilitychange', refreshVisibleDashboard);
    window.addEventListener('focus', refreshVisibleDashboard);
    window.addEventListener('pageshow', refreshRestoredDashboard);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', refreshVisibleDashboard);
      window.removeEventListener('focus', refreshVisibleDashboard);
      window.removeEventListener('pageshow', refreshRestoredDashboard);
    };
  }, [authenticatedBotUid]);

  async function signOut() {
    try {
      await logout();
      setAuth({ status: 'guest' });
      setDashboard({ status: 'idle' });
      setSelectedSystem('');
      setSelectedCharacter('warrior');
      setMobileTab('characters');
      setToast('로그아웃되었습니다.');
    } catch (error) {
      setToast(error instanceof Error ? error.message : '로그아웃하지 못했습니다.');
    }
  }

  return (
    <>
      <Header
        auth={auth}
        menuOpen={menuOpen}
        closeMenu={() => setMenuOpen(false)}
        toggleMenu={() => setMenuOpen((open) => !open)}
        signOut={signOut}
        selectMobileTab={setMobileTab}
      />
      <main id="home">
        {auth.status === 'error' && <p className="policy-box" role="alert">로그인 서버에 연결하지 못했습니다. 계정이 없다는 뜻은 아닙니다. 잠시 후 다시 확인해 주세요.</p>}
        <div className="desktop-home">
          <WorldHero authenticated={auth.status === 'authenticated'} dashboard={dashboard} />
          <DashboardSection
            auth={auth}
            state={dashboard}
            selectedCharacter={selectedCharacter}
            selectedSystem={selectedSystem}
            selectSystem={setSelectedSystem}
          />
          <CharacterSection
            state={dashboard}
            selected={selectedCharacter}
            select={setSelectedCharacter}
          />
          <GallerySection state={dashboard} />
          <PremiumSection />
          <NoticesSection />
          <RankingSection state={dashboard} />
        </div>
        <MobileDashboard
          auth={auth}
          state={dashboard}
          activeTab={mobileTab}
          selectTab={setMobileTab}
          selectedCharacter={selectedCharacter}
          selectCharacter={setSelectedCharacter}
          selectedSystem={selectedSystem}
          selectSystem={setSelectedSystem}
        />
      </main>
      <div className="desktop-footer"><SiteFooter showSectionLinks /></div>
      <div className={`toast ${toast ? 'show' : ''}`} role="status" onTransitionEnd={() => {
        if (toast) window.setTimeout(() => setToast(''), 1800);
      }}>{toast}</div>
    </>
  );
}

function Header({ auth, menuOpen, closeMenu, toggleMenu, signOut, selectMobileTab }: {
  auth: AuthState;
  menuOpen: boolean;
  closeMenu: () => void;
  toggleMenu: () => void;
  signOut: () => void;
  selectMobileTab: (tab: MobileTabId) => void;
}) {
  function navigate(event: React.MouseEvent<HTMLAnchorElement>, tab: MobileTabId) {
    closeMenu();
    if (window.matchMedia('(max-width: 768px)').matches) {
      event.preventDefault();
      selectMobileTab(tab);
    }
  }

  return (
    <header className="topbar">
      <a className="brand" href="#home" aria-label="홈으로 이동" onClick={closeMenu}>
        <span className="brand-logo">N</span>
        <span><b>나테베 RPG</b><small>FRIENDSHIP ADVENTURE</small></span>
      </a>
      <button className="menu-button" type="button" aria-label="메뉴 열기" aria-expanded={menuOpen} onClick={toggleMenu}>☰</button>
      <nav className={menuOpen ? 'open' : ''}>
        <a href="#dashboard" onClick={(event) => navigate(event, 'growth')}>게임 대시보드</a>
        <a href="#characters" onClick={(event) => navigate(event, 'characters')}>내 캐릭터</a>
        <a href="#gallery" onClick={(event) => navigate(event, 'characters')}>일러스트</a>
        <a href="#ranking" onClick={(event) => navigate(event, 'rankings')}>랭킹</a>
        <Link href="/updates" onClick={closeMenu}>업데이트</Link>
        <Link href="/membership" onClick={closeMenu}>멤버십</Link>
      </nav>
      {auth.status === 'authenticated' ? (
        <div className="account-cluster">
          <button className="account-button" type="button" onClick={signOut}>로그아웃</button>
        </div>
      ) : (
        <Link className="account-button" href="/connect">웹 인증</Link>
      )}
    </header>
  );
}

function WorldHero({ authenticated, dashboard }: { authenticated: boolean; dashboard: DashboardState }) {
  const dataStatus = dashboard.status === 'success' ? '조회 완료'
    : !authenticated ? '인증 후 제공'
    : dashboard.status === 'error' ? '조회 실패'
    : dashboard.status === 'not-found' ? '캐릭터 없음'
    : dashboard.status === 'unconfigured' ? '연결 대기'
    : '확인 중';
  return (
    <section className="world-hero" aria-label="나테베 RPG 메인 이미지">
      <Image className="world-hero-image" src="/assets/rpg-world-main.webp" alt="전사, 궁수, 마법사가 함께 서 있는 나테베 RPG 세계관 일러스트" fill priority sizes="100vw" />
      <div className="world-shade" />
      <div className="world-copy">
        <p className="eyebrow">NATEBE RPG PORTAL</p>
        <h1><span>내 캐릭터와 모험 기록을 한눈에</span></h1>
        <p>캐릭터 정보와 주요 콘텐츠 진행 상황을 확인하세요.</p>
        <div className="world-actions">
          <a className="button primary" href="#dashboard">게임 현황 보기</a>
          <Link className="button glass" href={authenticated ? '#characters' : '/connect'}>
            {authenticated ? '내 캐릭터 보기' : '카카오톡 웹 인증'}
          </Link>
        </div>
      </div>
      <div className="world-status">
        <div><small>웹 인증</small><b><i /> {authenticated ? '연결됨' : '로그인 필요'}</b></div>
        <div><small>게임 데이터</small><b>{dataStatus}</b></div>
        <div><small>레이드</small><b>진행 현황 조회</b></div>
        <div><small>시즌</small><b>현재·이전 순위 조회</b></div>
      </div>
    </section>
  );
}

function MobileDashboard({
  auth,
  state,
  activeTab,
  selectTab,
  selectedCharacter,
  selectCharacter,
  selectedSystem,
  selectSystem,
}: {
  auth: AuthState;
  state: DashboardState;
  activeTab: MobileTabId;
  selectTab: (tab: MobileTabId) => void;
  selectedCharacter: string;
  selectCharacter: (job: string) => void;
  selectedSystem: string;
  selectSystem: (id: string) => void;
}) {
  const dashboard = state.status === 'success' ? state.data : undefined;
  const accountNickname = resolvePortalNickname(dashboard);
  const currentJob = resolvePortalCurrentJob(dashboard);
  const characters = useMemo(
    () => dashboard
      ? charactersWithDisplayFallback(
        dashboard.characters,
        accountNickname,
        dashboard.accountGender,
        currentJob,
      )
      : [],
    [accountNickname, currentJob, dashboard],
  );
  const currentCharacter = characters.find((character) => character.job === currentJob)
    ?? characters[0];
  const equipmentSystems = useMemo(
    () => stableMobileSystems(dashboard?.systems, EQUIPMENT_MOBILE_SYSTEMS),
    [dashboard],
  );
  const growthSystems = useMemo(
    () => stableMobileSystems(dashboard?.systems, GROWTH_MOBILE_SYSTEMS),
    [dashboard],
  );
  const activeTabDefinition = mobileTabs.find((tab) => tab.id === activeTab) ?? mobileTabs[0];

  return (
    <section className="mobile-dashboard" id="mobile-dashboard" aria-label="모바일 게임 대시보드">
      <header className="mobile-dashboard-summary">
        <div className="mobile-summary-heading">
          <div>
            <span>{state.status === 'success' ? '오늘의 모험가' : '나테베 RPG'}</span>
            <strong>{currentCharacter ? characterDisplayName(currentCharacter) : '웹 인증이 필요합니다'}</strong>
            <small>{currentCharacter ? characterJobLevel(currentCharacter) : '카카오톡 계정으로 연결해 주세요.'}</small>
          </div>
          <span className={`sync-chip ${state.status === 'success' ? 'live' : ''}`}>
            <i /> {dashboardBadge(auth, state)}
          </span>
        </div>
        {dashboard?.summary && (
          <div className="mobile-summary-metrics">
            {dashboard.summary.slice(1, 3).map(([label, value]) => (
              <div key={label}><small>{label}</small><b>{value}</b></div>
            ))}
          </div>
        )}
        {dashboard && <FortuneCard fortune={dashboard.fortune} compact />}
        {dashboard && <AnniversaryCard anniversary={dashboard.anniversary} birthday={dashboard.birthday} compact />}
      </header>

      <div
        className="mobile-dashboard-panel"
        id={`mobile-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`mobile-tab-${activeTab}`}
        tabIndex={0}
      >
        {auth.status !== 'authenticated' ? (
          <MobileStateMessage title="웹 인증 후 내 캐릭터를 확인하세요.">
            <span>{AUTH_SESSION_PRIMARY_NOTICE}<br />{AUTH_SESSION_BROWSER_NOTICE}</span>
            <Link className="button primary" href="/connect">웹 인증 시작</Link>
          </MobileStateMessage>
        ) : state.status === 'loading' ? (
          <MobileStateMessage title="게임 데이터를 불러오는 중입니다.">잠시만 기다려 주세요.</MobileStateMessage>
        ) : state.status !== 'success' ? (
          <MobileStateMessage title="게임 데이터를 표시하지 못했습니다.">잠시 후 다시 시도해 주세요.</MobileStateMessage>
        ) : activeTab === 'characters' ? (
          <>
            <CharacterSection
              state={state}
              selected={selectedCharacter}
              select={selectCharacter}
              mobile
            />
            <GallerySection state={state} mobile />
            <PremiumSection mobile />
          </>
        ) : activeTab === 'equipment' ? (
          <MobileSystemGroup
            systems={equipmentSystems}
            selectedSystem={selectedSystem}
            selectSystem={selectSystem}
            generatedAt={state.data.meta.generatedAt}
            characterContext={`${characterDisplayName(currentCharacter)} · ${characterJobLevel(currentCharacter)}`}
            palaceLaw={state.data.palaceLaw}
          />
        ) : activeTab === 'growth' ? (
          <>
            {state.data.summary && state.data.summary.length > 0 && (
              <div className="mobile-growth-summary">
                {state.data.summary.map((metric) => <Metric key={metric[0]} metric={metric} />)}
              </div>
            )}
            <MobileSystemGroup
              systems={growthSystems}
              selectedSystem={selectedSystem}
              selectSystem={selectSystem}
              generatedAt={state.data.meta.generatedAt}
              characterContext={`${characterDisplayName(currentCharacter)} · ${characterJobLevel(currentCharacter)}`}
              palaceLaw={state.data.palaceLaw}
            />
          </>
        ) : (
          <RankingSection state={state} mobile />
        )}
      </div>

      <MobileTabBar activeTab={activeTabDefinition.id} selectTab={selectTab} />
      <SiteFooter className="mobile-legal-footer" compact />
    </section>
  );
}

function MobileSystemGroup({ systems, selectedSystem, selectSystem, generatedAt, characterContext, palaceLaw }: {
  systems: PortalSystem[];
  selectedSystem: string;
  selectSystem: (id: string) => void;
  generatedAt: string;
  characterContext: string;
  palaceLaw: PortalDashboard['palaceLaw'];
}) {
  const active = systems.find((system) => system.id === selectedSystem) ?? systems[0];
  if (!active) {
    return <MobileStateMessage title="표시할 정보가 없습니다.">게임 데이터가 추가되면 이곳에 표시됩니다.</MobileStateMessage>;
  }
  return (
    <div className="mobile-system-group">
      <div className="feature-buttons mobile-feature-buttons" aria-label="세부 정보 선택">
        {systems.map((system) => (
          <button
            className={`feature-button ${active.id === system.id ? 'active' : ''}`}
            type="button"
            key={system.id}
            onClick={() => selectSystem(system.id)}
          >
            <span className="feature-button-icon" aria-hidden="true">{system.icon}</span>
            <span className="feature-button-label">{system.title}</span>
          </button>
        ))}
      </div>
      <SystemPanel system={active} generatedAt={generatedAt} characterContext={characterContext} palaceLaw={palaceLaw} />
    </div>
  );
}

function MobileTabBar({ activeTab, selectTab }: {
  activeTab: MobileTabId;
  selectTab: (tab: MobileTabId) => void;
}) {
  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % mobileTabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + mobileTabs.length) % mobileTabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = mobileTabs.length - 1;
    else return;
    event.preventDefault();
    const next = mobileTabs[nextIndex];
    selectTab(next.id);
    document.getElementById(`mobile-tab-${next.id}`)?.focus();
  }

  return (
    <div className="mobile-dashboard-tabs" role="tablist" aria-label="대시보드 영역">
      {mobileTabs.map((tab, index) => (
        <button
          className={activeTab === tab.id ? 'active' : ''}
          id={`mobile-tab-${tab.id}`}
          role="tab"
          aria-selected={activeTab === tab.id}
          aria-controls={`mobile-panel-${tab.id}`}
          tabIndex={activeTab === tab.id ? 0 : -1}
          type="button"
          key={tab.id}
          onClick={() => selectTab(tab.id)}
          onKeyDown={(event) => moveTab(event, index)}
        >
          <span aria-hidden="true">{tab.icon}</span>
          <b>{tab.label}</b>
        </button>
      ))}
    </div>
  );
}

function MobileStateMessage({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mobile-state-message"><strong>{title}</strong><p>{children}</p></div>;
}

function DashboardSection({ auth, state, selectedCharacter, selectedSystem, selectSystem }: {
  auth: AuthState;
  state: DashboardState;
  selectedCharacter: string;
  selectedSystem: string;
  selectSystem: (id: string) => void;
}) {
  const systems = state.status === 'success' ? state.data.systems : [];
  const generatedAt = state.status === 'success' ? state.data.meta.generatedAt : '';
  const palaceLaw = state.status === 'success' ? state.data.palaceLaw : undefined;
  const accountNickname = state.status === 'success'
    ? resolvePortalNickname(state.data)
    : '';
  const currentJob = state.status === 'success'
    ? resolvePortalCurrentJob(state.data)
    : 'unknown';
  const characters = state.status === 'success'
    ? charactersWithDisplayFallback(
      state.data.characters,
      accountNickname,
      state.data.accountGender,
      currentJob,
    )
    : [];
  const character = characters.find((item) => item.job === selectedCharacter)
    ?? characters.find((item) => item.current)
    ?? characters[0];
  const characterName = characterDisplayName(character);
  const characterContext = characterJobLevel(character);
  const active = systems.find((system) => system.id === selectedSystem) ?? systems[0];
  return (
    <section className="dashboard-section" id="dashboard">
      <div className="dashboard-status-line">
        <p className="eyebrow">LIVE CHARACTER STATUS</p>
        <span className={`sync-chip ${state.status === 'success' ? 'live' : ''}`}><i /> {dashboardBadge(auth, state)}</span>
      </div>
      {state.status === 'success' && character && (
        <div className="dashboard-character-identity">
          <strong>{characterName}</strong>
          <span>{characterContext}</span>
        </div>
      )}
      {state.status === 'success' && state.data.summary && state.data.summary.length > 0 && (
        <div className="summary-grid">
          {state.data.summary.map(([label, value, detail], index) => (
            <Metric
              key={label}
              metric={index === 0 && character
                ? ['캐릭터', characterName, [characterContext, character.current ? detail : undefined].filter(Boolean).join(' · ')]
                : [label, value, detail]}
            />
          ))}
        </div>
      )}
      {state.status === 'success' && <FortuneCard fortune={state.data.fortune} />}
      {state.status === 'success' && <AnniversaryCard anniversary={state.data.anniversary} birthday={state.data.birthday} />}
      {auth.status !== 'authenticated' ? (
        <DashboardMessage title="개인 게임 데이터는 로그인 후 표시됩니다.">
          <span>{AUTH_SESSION_PRIMARY_NOTICE}<br />{AUTH_SESSION_BROWSER_NOTICE}</span>
          <Link className="button primary" href="/connect">웹 인증 시작</Link>
        </DashboardMessage>
      ) : state.status === 'loading' ? (
        <DashboardMessage title="게임 데이터를 불러오는 중입니다.">잠시만 기다려 주세요.</DashboardMessage>
      ) : state.status === 'unconfigured' ? (
        <DashboardMessage title="게임 대시보드 연결 준비중">
          실제 RPG 데이터 공급자가 아직 연결되지 않았습니다. 가상 게임 수치는 표시하지 않습니다.
        </DashboardMessage>
      ) : state.status === 'not-found' ? (
        <DashboardMessage title="연결된 RPG 캐릭터 정보를 찾지 못했습니다.">
          카카오톡 계정의 RPG 가입 상태를 확인해 주세요.
        </DashboardMessage>
      ) : state.status === 'error' ? (
        <DashboardMessage title="게임 데이터를 불러오지 못했습니다.">잠시 후 다시 시도해 주세요.</DashboardMessage>
      ) : systems.length === 0 ? (
        <DashboardMessage title="등록된 게임 시스템 정보가 없습니다.">새 시스템은 API의 systems 배열에서 자동으로 표시됩니다.</DashboardMessage>
      ) : (
        <div className="dashboard-shell">
          <aside className="feature-nav">
            <div className="feature-nav-title"><b>게임 기능</b><small>기능을 눌러 상세 확인</small></div>
            <div className="feature-buttons">
              {systems.map((system) => (
                <button className={`feature-button ${active?.id === system.id ? 'active' : ''}`} type="button" key={system.id} onClick={() => selectSystem(system.id)}>
                  <span className="feature-button-icon" aria-hidden="true">{system.icon}</span>
                  <span className="feature-button-label">{system.title}</span>
                </button>
              ))}
            </div>
          </aside>
          {active && <SystemPanel system={active} generatedAt={generatedAt} characterContext={`${characterName} · ${characterContext}`} palaceLaw={palaceLaw} />}
        </div>
      )}
    </section>
  );
}

function FortuneCard({ fortune, compact = false }: {
  fortune: PortalDashboard['fortune'];
  compact?: boolean;
}) {
  const view = fortuneView(fortune);
  return (
    <article className={`fortune-card ${view.active ? 'active' : 'pending'} ${compact ? 'compact' : ''}`} aria-label="오늘의 운세">
      <span className="fortune-symbol" aria-hidden="true">🔮</span>
      <div className="fortune-copy">
        <small>{view.eyebrow}</small>
        <strong>{view.title}</strong>
        <p>{view.description}</p>
      </div>
      {view.expiry && <span className="fortune-expiry">{view.expiry}</span>}
    </article>
  );
}

function AnniversaryCard({ anniversary, birthday, compact = false }: {
  anniversary: PortalDashboard['anniversary'];
  birthday: PortalDashboard['birthday'];
  compact?: boolean;
}) {
  const view = anniversaryView(anniversary, birthday);
  return (
    <article className={`anniversary-card ${compact ? 'compact' : ''}`} aria-label="가입 기념일과 생일">
      <header>
        <span aria-hidden="true">🎉</span>
        <div><small>ANNIVERSARY</small><strong>가입 기념일 · 생일</strong></div>
      </header>
      <dl>
        <div><dt>가입일</dt><dd>{view.joinedDate}</dd></div>
        <div><dt>가입 일수</dt><dd>{view.joinedDays}</dd></div>
        <div><dt>다음 기념일</dt><dd>{view.nextMilestone}</dd></div>
        <div><dt>생일</dt><dd>{view.birthday}<small>{view.birthdayDetail}</small></dd></div>
      </dl>
      {(view.joinCelebration || view.birthdayCelebration) && (
        <div className="anniversary-celebrations" role="status">
          {view.joinCelebration && <p>{view.joinCelebration}</p>}
          {view.birthdayCelebration && <p>{view.birthdayCelebration}</p>}
        </div>
      )}
    </article>
  );
}

function SystemPanel({ system, generatedAt, characterContext, palaceLaw }: {
  system: PortalSystem;
  generatedAt: string;
  characterContext: string;
  palaceLaw: PortalDashboard['palaceLaw'];
}) {
  const [copied, setCopied] = useState(false);
  const renameView = equipmentRenameView(system);
  async function copy() {
    try {
      await navigator.clipboard.writeText(system.command);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <section className="feature-panel" aria-live="polite">
      <div className="feature-panel-head">
        <div><span className="feature-icon">{system.icon}</span><div><small>{system.command}</small><h3>{system.title}</h3><p className="feature-character-context">{characterContext}</p></div></div>
        <span className="data-badge">실제 API · 읽기 전용</span>
      </div>
      <p className="feature-description">{system.description}</p>
      {system.id === 'palace' && palaceLaw && <PalaceLawCard law={palaceLaw} />}
      {renameView && (
        <aside className="equipment-rename-readonly" aria-label="장비 이름 변경 안내">
          <span aria-hidden="true">✏️</span>
          <div><small>장비 이름 변경권</small><strong>보유 {renameView.ticketQuantity}</strong></div>
          <p>이름 변경은 카카오톡에서만 가능합니다.<code>{renameView.command}</code></p>
        </aside>
      )}
      {system.metrics.length > 0 && <div className="feature-metrics">{system.metrics.map((metric) => <Metric key={metric[0]} metric={metric} />)}</div>}
      <div className="feature-content">
        {system.rankings
          ? <PortalRankingPanel categories={system.rankings.categories} />
          : <SystemContent content={system.content} />}
      </div>
      <div className="feature-footer">
        <span>동기화 · {formatTimestamp(generatedAt)}</span>
        <button className="command-copy" type="button" onClick={copy}>{copied ? '복사됨' : '카톡 명령어 복사'}</button>
      </div>
    </section>
  );
}

function PalaceLawCard({ law }: { law: NonNullable<PortalDashboard['palaceLaw']> }) {
  const view = palaceLawView(law);
  return (
    <aside className={`palace-law-card ${view.active ? '' : 'inactive'}`} aria-label="왕궁 법령">
      <header><span aria-hidden="true">👑</span><div><small>PALACE LAW</small><strong>{view.name}</strong></div></header>
      <p>{view.description}</p>
      <dl>
        <div><dt>선포 시각</dt><dd>{view.proclaimedAt}</dd></div>
        <div><dt>다음 변경</dt><dd>{view.nextChangeAt}</dd></div>
        <div><dt>강화 지원령</dt><dd>{view.enhancementStatus}</dd></div>
      </dl>
      <small className="palace-law-readonly">카카오톡 /법령선포 · 홈페이지는 조회 전용</small>
    </aside>
  );
}

function PortalRankingPanel({ categories }: { categories: PortalRankingCategory[] }) {
  const available = categories.filter((category) => category.rows.length > 0);
  const [selected, setSelected] = useState(available[0]?.id ?? '');
  const active = available.find((category) => category.id === selected) ?? available[0];
  if (!active) return <div className="ranking-message"><b>아직 랭킹 데이터가 없습니다.</b></div>;
  const mine = active.rows.find((row) => row.current);
  return (
    <div className="portal-ranking">
      <div className="tabs portal-ranking-tabs" role="tablist" aria-label="RPG 랭킹 종류">
        {available.map((category) => (
          <button
            className={`tab ${active.id === category.id ? 'active' : ''}`}
            role="tab"
            aria-selected={active.id === category.id}
            type="button"
            key={category.id}
            onClick={() => setSelected(category.id)}
          >
            {category.label}
          </button>
        ))}
      </div>
      <div className="table-wrap">
        <table className="portal-ranking-table">
          <thead><tr><th>순위</th><th>캐릭터 닉네임</th><th>직업</th><th>{active.label}</th></tr></thead>
          <tbody>
            {active.rows.map((row) => (
              <tr className={`${row.rank !== null && row.rank <= 3 ? 'top-rank' : ''} ${row.current ? 'current-rank' : ''}`} key={row.id ?? `${active.id}-${row.rank}-${row.nickname}-${row.job}`}>
                <td className="rank">{row.rank === null ? '미산정' : `${row.rank}위`}</td>
                <td><b>{row.nickname || '이름 없는 캐릭터'}</b></td>
                <td>{row.job}</td>
                <td>{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="my-ranking">{mine ? (mine.rank === null ? '내 기록: 미산정' : `내 순위: ${mine.rank}위`) : '현재 페이지에 내 기록이 없습니다. 다른 페이지 또는 대상 범위를 확인해 주세요.'}</p>
    {active.pagination && <p>표시 {active.pagination.from}–{active.pagination.to} / {active.pagination.total}명 · 0기록 {active.pagination.zero}명 · 미산정 {active.pagination.unassessed}명</p>}
    </div>
  );
}

function SystemContent({ content }: { content: PortalContent }) {
  return (
    <div className="content-card">
      <div className="content-title"><h4>{content.title}</h4><span>서버 제공 데이터</span></div>
      {content.type === 'progress' && (
        <div className="progress-block">{content.rows.map(([label, percent, detail]) => (
          <div className="progress-row" key={label}><label>{label}</label><div className="progress-track"><i style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} /></div><span>{detail ?? `${percent}%`}</span></div>
        ))}</div>
      )}
      {content.type === 'items' && (
        <div className="item-list">{content.rows.map(([icon, label, value]) => (
          <div className="item-row" key={`${label}-${value}`}><span className="item-icon">{icon}</span><b>{label}</b><strong>{value}</strong></div>
        ))}</div>
      )}
      {content.type === 'table' && (
        <div className="table-wrap"><table className="data-table"><thead><tr>{content.headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{content.rows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={`${cell}-${value}`}>{value}</td>)}</tr>)}</tbody></table></div>
      )}
    </div>
  );
}

function CharacterSection({ state, selected, select, mobile = false }: {
  state: DashboardState;
  selected: string;
  select: (job: string) => void;
  mobile?: boolean;
}) {
  const sourceCharacters = state.status === 'success'
    ? state.data.characters ?? emptyPortalCharacters
    : emptyPortalCharacters;
  const accountNickname = state.status === 'success'
    ? resolvePortalNickname(state.data)
    : '';
  const currentJob = state.status === 'success'
    ? resolvePortalCurrentJob(state.data)
    : 'unknown';
  const characters = useMemo(
    () => state.status === 'success'
      ? charactersWithDisplayFallback(
        sourceCharacters,
        accountNickname,
        state.data.accountGender,
        currentJob,
      )
      : [],
    [accountNickname, currentJob, sourceCharacters, state],
  );
  const orderedJobs = useMemo(
    () => orderCharacterJobsForDisplay(currentJob),
    [currentJob],
  );
  const accountGender = resolveAccountGender(characters);
  const selectedData = characters.find((character) => character.job === selected);
  const membership = resolveMembershipEntitlement(state.status === 'success' ? state.data : undefined);
  return (
    <section className={`character-section ${mobile ? 'mobile-character-section' : ''}`} id={mobile ? undefined : 'characters'}>
      <SectionHeading eyebrow="MY CHARACTER SLOTS" title="내 캐릭터 슬롯" description="직업별 기본 외형과 실제 슬롯 데이터를 확인합니다.">
        <span className="collection-count">{sourceCharacters.length ? `${sourceCharacters.length}개 슬롯` : '기본 외형 3종'}</span>
      </SectionHeading>
      <div className="character-grid">
        {orderedJobs.map((job) => {
          const visual = characterVisuals[job];
          const character = characters.find((item) => item.job === job);
          const displayFallback = isDisplayFallbackCharacter(character);
          const isCurrentJob = currentJob === job;
          return (
            <article className={`character-card ${selected === job ? 'active' : ''} ${isCurrentJob ? 'current-job' : ''}`} key={job}>
              <div className="character-image-wrap"><div className="character-art"><Image src={resolveCharacterImage(job, resolveEffectiveGender(character?.gender, accountGender), 'card')} alt={`${visual.label} 기본 캐릭터`} fill sizes={mobile ? '31vw' : '(max-width: 960px) 270px, 33vw'} /></div><span className="slot-label">{visual.label.toUpperCase()}</span>{character && <span className="selected-mark">{isCurrentJob ? '현재 직업' : displayFallback ? '기본 외형' : '보유 슬롯'}</span>}</div>
              <div className="character-card-body"><small>{visual.label} 기본 외형</small><h3>{character?.name ?? defaultCharacterName(job, accountNickname)}</h3>
                {character && !displayFallback ? <CharacterFacts character={character} /> : <p>저장된 캐릭터 설정이 없어 화면 기본 외형을 표시합니다.</p>}
                <button type="button" onClick={() => select(job)}>{character && !displayFallback ? '상세 보기' : '기본 외형 보기'}</button>
              </div>
            </article>
          );
        })}
      </div>
      <SelectedCharacter selected={selected} character={selectedData} accountGender={accountGender} accountNickname={accountNickname} membershipActive={shouldUseMembershipProfileFrame(membership)} />
    </section>
  );
}

function CharacterFacts({ character }: { character: PortalCharacter }) {
  return <p>{[character.level, character.power && `전투력 ${character.power}`, character.weapon].filter(Boolean).join(' · ')}</p>;
}

function characterDisplayName(character?: PortalCharacter) {
  const name = character?.name?.trim();
  return name || '이름 없는 캐릭터';
}

function characterJobLevel(character?: PortalCharacter) {
  if (!character) return '직업 정보 없음';
  const visual = characterVisuals[character.job];
  return [visual.label, character.level].filter(Boolean).join(' · ');
}

function SelectedCharacter({ selected, character, accountGender, accountNickname, membershipActive }: {
  selected: string;
  character?: PortalCharacter;
  accountGender: PortalCharacter['gender'];
  accountNickname: string;
  membershipActive: boolean;
}) {
  const key = selected in characterVisuals ? selected as keyof typeof characterVisuals : 'warrior';
  const visual = characterVisuals[key];
  const displayFallback = isDisplayFallbackCharacter(character);
  const facts = [
    ['직업', visual.label], ['레벨', character?.level], ['전투력', character?.power],
    ['장착 무기', character?.weapon], ['환생', character?.rebirth], ['탑', character?.tower], ['레이드', character?.raid],
  ].filter((item): item is [string, string] => Boolean(item[1]));
  return (
    <article className="selected-dashboard">
      <div className="selected-profile"><MembershipProfileFrame src={resolveCharacterImage(key, resolveEffectiveGender(character?.gender, accountGender), 'profile')} alt={`${visual.label} 프로필`} active={membershipActive} /><div><small>{membershipActive ? '오리진 멤버십 캐릭터' : character && !displayFallback ? '선택 캐릭터' : '기본 직업 소개'}</small><h3>{character ? characterDisplayName(character) : defaultCharacterName(key, accountNickname)}</h3><p>{displayFallback ? '저장된 설정 없이 화면 기본 외형만 표시합니다.' : character?.title ?? '게임 데이터 연결 시 상세정보가 표시됩니다.'}</p></div></div>
      <div className="selected-stats">{facts.map(([label, value]) => <div key={label}><small>{label}</small><b>{value}</b></div>)}{!displayFallback && <EquippedRing character={character} />}</div>
    </article>
  );
}

function GallerySection({ state, mobile = false }: { state: DashboardState; mobile?: boolean }) {
  const artworks = state.status === 'success' ? state.data.artworks ?? [] : [];
  return (
    <section className={`section ${mobile ? 'mobile-gallery-section' : ''}`} id={mobile ? undefined : 'gallery'}>
      <SectionHeading eyebrow="GROWTH ARCHIVE" title="일러스트 갤러리" description="제공된 일러스트 미리보기입니다. 소유·다운로드 권한은 서버 데이터로만 결정합니다.">
        <span className="collection-count">{artworks.length ? `보유 ${artworks.filter((art) => art.owned).length}개` : '소유 정보 연동 대기'}</span>
      </SectionHeading>
      <div className="gallery-grid">
        {galleryVisuals.map((visual) => {
          const ownership = artworks.find((art) => art.id === visual.id);
          return (
            <article className="gallery-card" key={visual.id}>
              <div className="art-thumb"><Image src={visual.image} alt={visual.title} fill sizes="(max-width: 620px) 100vw, 33vw" />{ownership?.owned && <span className="owned-badge">보유중</span>}</div>
              <div className="gallery-copy"><small>{visual.description}</small><h3>{ownership?.title ?? visual.title}</h3><p>{ownership?.owned ? (ownership.acquiredAt ?? '계정 귀속 일러스트') : '소유 정보는 로그인 데이터로 확인됩니다.'}</p></div>
              <button type="button" disabled>{ownership?.owned ? '다운로드 서버 검증 준비중' : '미리보기'}</button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function PremiumSection({ mobile = false }: { mobile?: boolean }) {
  return (
    <section className={`section premium-section ${mobile ? 'mobile-premium-section' : ''}`} id={mobile ? undefined : 'premium'}>
      <SectionHeading eyebrow="COSMETIC SUPPORT" title="프리미엄 일러스트" description="능력치·재화·아이템 변화 없이 캐릭터 이미지와 개인 사용권만 제공합니다.">
        <span className="cosmetic-chip">결제 연동 준비중</span>
      </SectionHeading>
      <div className="premium-grid">
        <article className="premium-visual"><Image src="/assets/basic-warrior-profile.webp" alt="무료 기본 일러스트" width={512} height={512} /><div><span>FREE</span><h3>기본 일러스트</h3><p>모든 유저에게 제공되는 직업별 기본 외형</p></div></article>
        <div className="compare-arrow">→</div>
        <article className="premium-visual paid-visual"><Image src="/assets/premium-profile.webp" alt="프리미엄 일러스트" width={512} height={512} /><div><span>PREMIUM</span><h3>후원 일러스트</h3><p>고화질 원본·프로필 이미지·개인 사용권</p></div></article>
        <article className="premium-info"><h3>내 캐릭터를 실제 프로필로</h3><ul><li>해당 UID에 서버 검증 후 귀속</li><li>대표 이미지와 성장 갤러리에 보관</li><li>개인 프로필과 개인 SNS 사용</li><li>고화질 원본과 1:1 프로필 이미지 제공</li></ul><button className="button primary" type="button" disabled>후원 시스템 준비중</button></article>
      </div>
      <div className="premium-wide-art"><Image src="/assets/premium-original.webp" alt="프리미엄 고화질 원본 예시" fill sizes="100vw" /></div>
      <div className="policy-box"><b>개인 사용권</b><p>개인 프로필·배경화면·개인 SNS에 사용할 수 있습니다. 재판매·양도·상품화·상업적 재배포는 허용되지 않습니다.</p></div>
    </section>
  );
}

function RankingSection({ state: initialState, mobile = false }: { state: DashboardState; mobile?: boolean }) {
  const [page, setPage] = useState(1);
  const [pageState, setPageState] = useState<{basis:PortalDashboard;page:number;view:DashboardState}|null>(null);
  if (initialState.status !== 'success' && (page !== 1 || pageState !== null)) {
    setPage(1);
    setPageState(null);
  }
  function selectPage(nextPage: number) {
    setPage(nextPage);
    setPageState(null);
  }
  useEffect(() => {
    if (initialState.status !== 'success' || page === 1) return;
    let active = true;
    const basis = initialState.data;
    getPortalDashboard(page).then(data=>{if(active)setPageState({basis,page,view:{status:'success',data}});}).catch(()=>{if(active)setPageState({basis,page,view:{status:'error'}});});
    return ()=>{active=false;};
  }, [page, initialState]);
  const state: DashboardState = initialState.status !== 'success' || page === 1 ? initialState
    : pageState?.basis === initialState.data && pageState.page === page ? pageState.view : {status:'loading'};
  const [group, setGroup] = useState<'overall' | 'byJob' | 'hallOfFame'>('overall');
  const [overallId, setOverallId] = useState<PortalRankingCategory['id']>('power');
  const [jobId, setJobId] = useState<'warrior' | 'archer' | 'mage'>('warrior');
  const rankings = state.status === 'success'
    ? state.data.systems.find((system) => system.id === 'rankings')?.rankings
    : undefined;
  const overall = rankings?.categories.filter((category) => (
    !['warrior', 'archer', 'mage'].includes(category.id)
  )) ?? [];
  const activeOverall = overall.find((category) => category.id === overallId) ?? overall[0];
  const byJob = jobRankingCategories(rankings);
  const activeJob = byJob.find((category) => category.id === jobId) ?? byJob[0];
  const active = group === 'overall' ? activeOverall : group === 'byJob' ? activeJob : undefined;
  const rows = active?.rows ?? [];
  const podium = rows.filter(row=>row.rank !== null && row.rank <= 3);
  const ordered = podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium;
  const hallOfFame = rankings?.hallOfFame ?? [];
  const membership = resolveMembershipEntitlement(state.status === 'success' ? state.data : undefined);

  return (
    <section className={`section ${mobile ? 'mobile-ranking-section' : ''}`} id={mobile ? undefined : 'ranking'}>
      <SectionHeading eyebrow="HALL OF FAME" title="명예의 전당">
        <div className="tabs ranking-group-tabs" role="tablist" aria-label="랭킹 상위 분류">
          {([
            ['overall', '종합'],
            ['byJob', '직업별'],
            ['hallOfFame', '명예의 전당'],
          ] as const).map(([id, label]) => (
            <button className={`tab ${group === id ? 'active' : ''}`} role="tab" aria-selected={group === id} type="button" key={id} onClick={() => {setGroup(id);selectPage(1);}}>{label}</button>
          ))}
        </div>
      </SectionHeading>
      {state.status === 'loading' && <RankingMessage title="랭킹 정보를 불러오는 중입니다." />}
      {state.status !== 'success' && state.status !== 'loading' && (
        <RankingMessage
          title={state.status === 'idle' ? '로그인 후 실제 RPG 랭킹을 확인할 수 있습니다.' : '랭킹 정보를 불러오지 못했습니다.'}
          detail={state.status === 'idle' ? '가상 순위는 표시하지 않습니다.' : '잠시 후 다시 시도해 주세요.'}
        />
      )}
      {state.status === 'success' && group === 'overall' && (
        activeOverall
          ? <RankingRows category={activeOverall} tabs={overall} select={(id) => {setOverallId(id);selectPage(1);}} ordered={ordered} rankings={rankings} membershipActive={membership.active} />
          : <RankingMessage title="등록된 종합 랭킹 정보가 없습니다." />
      )}
      {state.status === 'success' && group === 'byJob' && (
        activeJob
          ? <RankingRows category={activeJob} tabs={byJob} select={(id) => {setJobId(id as typeof jobId);selectPage(1);}} ordered={ordered} rankings={rankings} membershipActive={membership.active} />
          : <RankingMessage title="등록된 직업별 랭킹 정보가 없습니다." />
      )}
      {state.status === 'success' && group === 'hallOfFame' && (
        hallOfFame.length
          ? <div className="hall-grid">{hallOfFame.map((row) => (
            <article className="hall-card" key={row.id}>
              <span>HONOR RECORD</span>
              <h3>{row.title}</h3>
              <b>{row.nickname} · {row.job}</b>
              <p>{row.value}</p>
              {row.achievedAt && <time dateTime={row.achievedAt}>{formatTimestamp(row.achievedAt)}</time>}
            </article>
          ))}</div>
          : <RankingMessage title="명예의 전당 기록이 아직 없습니다." detail="게임 내 기록이 쌓이면 이곳에 표시됩니다." />
      )}
      {group !== 'hallOfFame' && <div className="tabs" aria-label="랭킹 페이지">
        <button type="button" className="button" disabled={page<=1} onClick={()=>selectPage(page-1)}>이전 페이지</button>
        <span>{page}페이지 · 전체 {active?.pagination?.total ?? '확인 중'}명 · 총 {active?.pagination?.pages ?? '확인 중'}페이지</span>
        <button type="button" className="button" disabled={state.status !== 'success' || page >= (active?.pagination?.pages ?? 1)} onClick={()=>selectPage(page+1)}>다음 페이지</button>
        {page>1 && <button type="button" className="button" onClick={()=>selectPage(1)}>첫 페이지</button>}
      </div>}
      {rankings && <p className="my-ranking">조회 기준: RPG sequence {rankings.revision ?? '확인 필요'}. 활동이 발생하면 다음 페이지의 기준이 달라질 수 있습니다.</p>}
      {rankings?.unavailableCategories?.map(item=><p className="my-ranking" key={item.id}>{item.reason}</p>)}
    </section>
  );
}

function jobRankingCategories(rankings?: PortalRankings): PortalRankingCategory[] {
  if (!rankings?.byJob) return [];
  return ([
    ['warrior', '전사'],
    ['archer', '궁수'],
    ['mage', '마법사'],
  ] as const).flatMap(([id, label]) => {
    const rows = rankings.byJob?.[id] ?? [];
    return [{ id, label, rows, pagination:rankings.byJobPagination?.[id] }];
  });
}

function RankingRows({ category, tabs, select, ordered, rankings, membershipActive }: {
  category: PortalRankingCategory;
  tabs: PortalRankingCategory[];
  select: (id: PortalRankingCategory['id']) => void;
  ordered: PortalRankingRow[];
  rankings?: PortalRankings;
  membershipActive: boolean;
}) {
  const mine = category.rows.find((row) => row.current);
  return <>
    <div className="tabs ranking-subtabs" role="tablist" aria-label={`${category.label} 랭킹 종류`}>
      {tabs.map((tab) => (
        <button className={`tab ${tab.id === category.id ? 'active' : ''}`} role="tab" aria-selected={tab.id === category.id} type="button" key={tab.id} onClick={() => select(tab.id)}>{tab.label}</button>
      ))}
    </div>
    <div className="podium">{ordered.map((row) => (
      <article className={`podium-card ${row.rank === 1 ? 'first' : ''} ${row.current ? 'current-rank' : ''}`} key={row.id ?? `${category.id}-${row.rank}-${row.nickname}`}>
        <div className="podium-rank">{row.rank}</div><h3>{row.nickname}</h3><p>{row.job} · {row.value}</p>
      </article>
    ))}</div>
    <div className="table-wrap"><table><thead><tr><th>순위</th><th>모험가</th><th>직업</th><th>{category.label}</th></tr></thead><tbody>
      {category.rows.map((row) => <tr className={row.current ? 'current-rank' : ''} key={row.id ?? `${category.id}-${row.rank}-${row.nickname}`}><td className="rank">{row.rank ?? '미산정'}</td><td><b>{row.nickname}</b></td><td>{row.job}</td><td>{row.value}</td></tr>)}
    </tbody></table></div>
    <p className="my-ranking">{mine ? (mine.rank === null ? '내 기록: 미산정' : `내 순위: ${mine.rank}위`) : '현재 페이지에 내 기록이 없습니다. 다른 페이지 또는 대상 범위를 확인해 주세요.'}</p>
    {category.pagination && <p>표시 {category.pagination.from}–{category.pagination.to} / {category.pagination.total}명 · 0기록 {category.pagination.zero}명 · 미산정 {category.pagination.unassessed}명</p>}
    <MembershipRankingInsights rankings={rankings} active={membershipActive} />
  </>;
}

function RankingMessage({ title, detail }: { title: string; detail?: string }) {
  return <div className="ranking-message"><b>{title}</b>{detail && <p>{detail}</p>}</div>;
}

function SectionHeading({ eyebrow, title, description, children }: { eyebrow: string; title: string; description?: string; children?: React.ReactNode }) {
  return <div className="section-heading"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2>{description && <p>{description}</p>}</div>{children}</div>;
}

function Metric({ metric: [label, value, detail] }: { metric: [string, string, string?] }) {
  return <article className="metric-card"><small>{label}</small><b>{value}</b>{detail && <span>{detail}</span>}</article>;
}

function DashboardMessage({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="dashboard-message"><Image src="/assets/rpg-world.webp" alt="" fill sizes="100vw" /><div><span className="data-badge">READ ONLY</span><h3>{title}</h3><p>{children}</p></div></div>;
}

function dashboardBadge(auth: AuthState, state: DashboardState) {
  if (auth.status !== 'authenticated') return '웹 인증 필요';
  if (state.status === 'loading') return '데이터 확인 중';
  if (state.status === 'success') return '실제 API 연결';
  if (state.status === 'unconfigured') return 'API 연결 준비중';
  return '연결 상태 확인 필요';
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '시간 정보 없음' : date.toLocaleString('ko-KR');
}

function NoticesSection() {
  const [items,setItems]=useState<NoticeSummary[]|null>(null),[error,setError]=useState(false),[detail,setDetail]=useState<Notice|null>(null);
  useEffect(()=>{let active=true;getNotices().then(result=>{if(active)setItems(result.items);}).catch(()=>{if(active)setError(true);});return()=>{active=false;};},[]);
  async function show(id:string){try{setDetail(await getNotice(id));setError(false);}catch{setError(true);}}
  return <section className="section" id="notices"><SectionHeading eyebrow="NOTICE" title="공지사항" />
    {error?<p role="alert">공지 서버에 연결할 수 없습니다. 공지 없음으로 처리하지 않았습니다.</p>:items===null?<p>공지사항을 불러오는 중입니다.</p>:items.length===0?<p>현재 게시된 공지사항이 없습니다.</p>:<div className="tabs">{items.map(item=><button className="button" type="button" key={item.id} onClick={()=>void show(item.id)}>{item.title}</button>)}</div>}
    {detail&&<article className="policy-box"><h3>{detail.title}</h3><p style={{whiteSpace:'pre-wrap'}}>{detail.content}</p></article>}
  </section>;
}
