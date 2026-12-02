import type { Locale, MeResponse } from "@dopusk/contract";
import {
  Avatar,
  Button,
  CheckIcon,
  CheckSquareIcon,
  ChevronDownIcon,
  CountBadge,
  FileTextIcon,
  FolderIcon,
  GitCompareIcon,
  GlobeIcon,
  GridIcon,
  InboxIcon,
  KeyIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  PopoverMenu,
  SearchIcon,
  SearchModal,
  ServerIcon,
  SettingsIcon,
  SignMark,
  Skeleton,
  SkeletonRows,
  SlideDrawer,
  SunIcon,
  UserCogIcon,
  UserPlusIcon,
  UsersIcon,
  useTheme,
  Wordmark,
  XIcon,
} from "@dopusk/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n";
import {
  approvalsListQueryOptions,
  catalogListQueryOptions,
  meKeys,
  meQueryOptions,
  peopleListQueryOptions,
  setupStateQueryOptions,
  signOutMutationOptions,
  updateLocaleMutationOptions,
} from "../../services";
import { useRequestDraftCount } from "../catalog/draftStore";
import {
  canAccessRoute,
  getNavGroups,
  getRequiredRouteAccess,
  getRoleLabelKey,
  isNavItemActive,
  isOwnerOrAdmin,
  type NavIconName,
} from "./navigation";
import { AdminCountBanner, BlockErrorState, NoAccessState } from "./StateScreens";

function renderNavIcon(name: NavIconName) {
  switch (name) {
    case "key":
      return <KeyIcon />;
    case "catalog":
      return <GridIcon />;
    case "requests":
      return <InboxIcon />;
    case "people":
      return <UsersIcon />;
    case "approvals":
      return <CheckSquareIcon />;
    case "onboarding":
      return <UserPlusIcon />;
    case "reconciliation":
      return <GitCompareIcon />;
    case "audit":
      return <FileTextIcon />;
    case "catalogAdmin":
      return <FolderIcon />;
    case "users":
      return <UserCogIcon />;
    case "systems":
      return <ServerIcon />;
    case "settings":
      return <SettingsIcon />;
    case "setup":
      return <CheckIcon />;
  }
}

function BrandWordmark({ productName }: { productName: string }) {
  const { t } = useI18n();
  const isDefault = productName.toLowerCase() === "dopusk";

  return (
    <Link to="/" className={isDefault ? "brand" : "brand custom"} aria-label={t("app.nav.home")}>
      {isDefault ? (
        <Wordmark height={24} decorative />
      ) : (
        <>
          <SignMark size={20} />
          <span>{productName}</span>
        </>
      )}
    </Link>
  );
}

interface SearchResultsProps {
  query: string;
  onSelect: () => void;
}

function SearchResults({ query, onSelect }: SearchResultsProps) {
  const { t } = useI18n();
  const trimmed = query.trim();
  const enabled = trimmed.length >= 2;

  const peopleQuery = useQuery({
    ...peopleListQueryOptions({ q: trimmed, limit: 5 }),
    enabled,
  });
  const catalogQuery = useQuery({
    ...catalogListQueryOptions({ q: trimmed, limit: 5 }),
    enabled,
  });

  if (!enabled) {
    return null;
  }

  const people = peopleQuery.data?.items ?? [];
  const catalog = catalogQuery.data?.items ?? [];
  const isLoading = peopleQuery.isLoading || catalogQuery.isLoading;

  if (isLoading) {
    return <SkeletonRows rows={2} />;
  }

  if (people.length === 0 && catalog.length === 0) {
    return <p className="sm mu">{t("shell.searchNoResults")}</p>;
  }

  return (
    <>
      {people.length > 0 ? (
        <>
          <div className="tb-search-grp">{t("shell.searchPeople")}</div>
          {people.map((person) => (
            <Link
              key={`p-${person.id}`}
              to={"/people" as "/"}
              className="menu-item"
              onClick={onSelect}
            >
              <Avatar seed={person.login} size={24} />
              <span className="cut" title={person.fullName}>
                {person.fullName}
              </span>
              <span className="sm mu mono cut" title={person.login}>
                {person.login}
              </span>
            </Link>
          ))}
        </>
      ) : null}
      {catalog.length > 0 ? (
        <>
          <div className="tb-search-grp">{t("shell.searchCatalog")}</div>
          {catalog.map((item) => (
            <Link
              key={`c-${item.id}`}
              to={"/catalog" as "/"}
              className="menu-item"
              onClick={onSelect}
            >
              <span className="cut" title={item.name}>
                {item.name}
              </span>
              <span className="sm mu mono cut" title={item.system.name}>
                {item.system.name}
              </span>
            </Link>
          ))}
        </>
      ) : null}
    </>
  );
}

export interface AppShellProps {
  productName: string;
  children: ReactNode;
}

export function AppShell({ productName, children }: AppShellProps) {
  const { locale, setLocale, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  const meQuery = useQuery(meQueryOptions());
  const me: MeResponse | undefined = meQuery.data;

  const canSeeApprovals = me ? isOwnerOrAdmin(me) : false;
  const approvalsQuery = useQuery({
    ...approvalsListQueryOptions(),
    enabled: canSeeApprovals,
  });

  const setupQuery = useQuery({
    ...setupStateQueryOptions(),
    enabled: me?.role === "admin",
  });
  const setupOpenSteps =
    setupQuery.data && setupQuery.data.completedAt === undefined
      ? setupQuery.data.openSteps
      : undefined;

  const approvalsCount = useMemo(() => {
    if (!approvalsQuery.data) return 0;
    return approvalsQuery.data.items.filter((item) => !item.isOwn).length;
  }, [approvalsQuery.data]);
  const cartCount = useRequestDraftCount(me?.person.id);

  const signOutMutation = useMutation(signOutMutationOptions());

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const syncedMeLocaleRef = useRef<Locale | undefined>(undefined);
  const localeRequestSeqRef = useRef(0);
  const selectedLocaleRef = useRef(locale);
  const localeSavingRef = useRef(false);
  const activeShellRef = useRef(true);
  const isLocaleSessionCurrentRef = useRef<() => boolean>(() => false);
  const localeMutationOptions = updateLocaleMutationOptions();
  const updateLocaleMutation = useMutation({
    mutationFn: ({ locale }: { locale: Locale; isSessionCurrent: () => boolean }, context) => {
      if (!localeMutationOptions.mutationFn) throw new Error("Missing locale mutation function");
      return localeMutationOptions.mutationFn({ locale }, context);
    },
    meta: {
      isSessionCurrent: (variables: { isSessionCurrent: () => boolean }) =>
        variables.isSessionCurrent(),
    },
  });

  useEffect(() => {
    activeShellRef.current = true;
    return () => {
      activeShellRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = (matches: boolean) => {
      if (matches) {
        setDrawerOpen(false);
      }
    };
    onChange(mql.matches);
    const handler = (event: MediaQueryListEvent) => onChange(event.matches);
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    if (localeSavingRef.current && !isLocaleSessionCurrentRef.current()) {
      localeSavingRef.current = false;
      syncedMeLocaleRef.current = undefined;
    }
    if (!me?.locale || localeSavingRef.current) {
      return;
    }
    if (syncedMeLocaleRef.current === me.locale) {
      return;
    }
    syncedMeLocaleRef.current = me.locale;
    selectedLocaleRef.current = me.locale;
    setLocale(me.locale);
  }, [me?.locale, me?.person.id, setLocale]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target?.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === "Escape") {
        setSearchFocused(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleToggleLocale = () => {
    if (!activeShellRef.current) return;
    const nextLocale = selectedLocaleRef.current === "ru" ? "en" : "ru";
    const previousMe = queryClient.getQueryData<MeResponse>(meKeys.all);
    const previousLocale = selectedLocaleRef.current;
    localeRequestSeqRef.current += 1;
    selectedLocaleRef.current = nextLocale;

    syncedMeLocaleRef.current = nextLocale;
    setLocale(nextLocale);
    void queryClient.cancelQueries({ queryKey: meKeys.all });
    if (previousMe) {
      queryClient.setQueryData<MeResponse>(meKeys.all, { ...previousMe, locale: nextLocale });
    }

    if (localeSavingRef.current) return;
    if (!previousMe) return;
    const sessionQuery = queryClient.getQueryCache().find({ queryKey: meKeys.all, exact: true });
    const isSessionCurrent = () =>
      activeShellRef.current &&
      sessionQuery !== undefined &&
      queryClient.getQueryCache().find({ queryKey: meKeys.all, exact: true }) === sessionQuery &&
      queryClient.getQueryData<MeResponse>(meKeys.all)?.person.id === previousMe.person.id;
    isLocaleSessionCurrentRef.current = isSessionCurrent;
    localeSavingRef.current = true;

    const saveLocale = async () => {
      let confirmedMe = previousMe;
      let confirmedLocale = previousMe?.locale ?? previousLocale;
      for (;;) {
        const seq = localeRequestSeqRef.current;
        const requestedLocale = selectedLocaleRef.current;
        let failed = false;
        try {
          confirmedMe = await updateLocaleMutation.mutateAsync({
            locale: requestedLocale,
            isSessionCurrent,
          });
          confirmedLocale = confirmedMe.locale;
        } catch {
          failed = true;
        }
        if (!isSessionCurrent()) return;
        await queryClient.cancelQueries({ queryKey: meKeys.all });
        if (!isSessionCurrent()) return;
        if (seq !== localeRequestSeqRef.current) continue;

        const resultLocale = failed ? confirmedLocale : (confirmedMe?.locale ?? requestedLocale);
        selectedLocaleRef.current = resultLocale;
        syncedMeLocaleRef.current = resultLocale;
        if (confirmedMe) queryClient.setQueryData(meKeys.all, confirmedMe);
        setLocale(resultLocale);
        localeSavingRef.current = false;
        return;
      }
    };
    void saveLocale();
  };

  const handleSignOut = () => {
    activeShellRef.current = false;
    setDrawerOpen(false);
    signOutMutation.mutate(undefined, {
      onSettled: () => {
        queryClient.clear();
        void router.navigate({ to: "/login" });
      },
    });
  };

  const navGroups = useMemo(
    () => (me ? getNavGroups(me, approvalsCount, setupOpenSteps) : []),
    [me, approvalsCount, setupOpenSteps],
  );

  const renderNavItems = (onNavigate?: () => void) =>
    navGroups.map((group) => (
      <div key={group.id} className="col" style={{ gap: 4 }}>
        {group.labelKey ? <div className="nav-grp">{t(group.labelKey)}</div> : null}
        {group.items.map((item) => {
          const active = isNavItemActive(pathname, item.to);
          return (
            <Link
              key={item.id}
              to={item.to as "/"}
              className={active ? "mi on" : "mi"}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
            >
              {renderNavIcon(item.icon)}
              <span className="mi-label">{t(item.labelKey)}</span>
              {item.badgeCount !== undefined ? (
                <CountBadge count={item.badgeCount} tone={item.badgeTone ?? "me"} />
              ) : item.id === "catalog" && cartCount > 0 ? (
                <span className="mono mu">{cartCount}</span>
              ) : null}
            </Link>
          );
        })}
      </div>
    ));

  const roleLabel = me ? t(getRoleLabelKey(me)) : "";
  const showDesktopSearchPopover = searchFocused && searchValue.trim().length >= 2;
  const showSingleAdminBanner =
    me?.role === "admin" &&
    typeof me.adminCount === "number" &&
    me.adminCount < 2 &&
    pathname !== "/admin/setup";
  const routeAllowed = me ? canAccessRoute(me, pathname) : true;

  const userMenuItems = [
    {
      id: "sign-out",
      label: t("shell.signOut"),
      icon: <LogOutIcon />,
      onSelect: handleSignOut,
    },
  ];

  const renderSideFoot = () => (
    <div className="side-foot">
      <Button
        className="side-foot-btn"
        variant="secondary"
        size="sm"
        aria-label={t("app.language.aria")}
        onClick={handleToggleLocale}
      >
        <GlobeIcon />
        <span>{locale.toUpperCase()}</span>
      </Button>
      <Button
        className="side-foot-btn"
        variant="secondary"
        size="sm"
        aria-label={t("app.theme.switch")}
        onClick={toggleTheme}
      >
        {theme === "light" ? <MoonIcon /> : <SunIcon />}
        <span>{theme === "light" ? t("shell.themeShort.dark") : t("shell.themeShort.light")}</span>
      </Button>
    </div>
  );

  return (
    <div className="app">
      <aside className="app-side">
        <div className="side-head">
          <BrandWordmark productName={productName} />
        </div>
        <nav className="side-nav" aria-label={t("nav.primaryAria")}>
          {me ? (
            renderNavItems()
          ) : (
            <div className="col" style={{ gap: 12 }}>
              <Skeleton width="80%" height={8} />
              <Skeleton width="65%" height={8} />
              <Skeleton width="75%" height={8} />
              <Skeleton width="60%" height={8} />
            </div>
          )}
        </nav>
        {renderSideFoot()}
      </aside>

      <div className="app-main">
        <header className="app-top">
          <div className="tb-m">
            <BrandWordmark productName={productName} />
          </div>

          <div className="tb-search-wrap">
            <div className="fld c">
              <SearchIcon />
              <input
                ref={searchInputRef}
                type="search"
                value={searchValue}
                aria-label={t("shell.searchAria")}
                placeholder={t("shell.searchPlaceholder")}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => {
                  // Delay closing slightly so link clicks inside popover register before unmount
                  window.setTimeout(() => setSearchFocused(false), 150);
                }}
                onChange={(e) => setSearchValue(e.target.value)}
              />
              <span className="tb-kbd" aria-hidden="true">
                /
              </span>
            </div>
            {showDesktopSearchPopover ? (
              <div className="tb-search-pop">
                <SearchResults
                  query={searchValue}
                  onSelect={() => {
                    setSearchValue("");
                    setSearchFocused(false);
                  }}
                />
              </div>
            ) : null}
          </div>

          <div className="row" style={{ gap: 8 }}>
            <div className="tb-d">
              {me ? (
                <PopoverMenu
                  triggerLabel={t("shell.userMenuAria")}
                  trigger={
                    <>
                      <Avatar seed={me.person.login} size={24} />
                      <span className="b">{me.person.fullName}</span>
                      <span className="tb-role">{roleLabel}</span>
                      <ChevronDownIcon />
                    </>
                  }
                  header={
                    <>
                      <span className="b">{me.person.fullName}</span>
                      <span className="sm mu mono">{me.person.login}</span>
                      <span className="sm mu">{roleLabel}</span>
                    </>
                  }
                  items={userMenuItems}
                />
              ) : null}
            </div>

            <div className="tb-m">
              <Button
                variant="tertiary"
                size="md"
                iconOnly
                aria-label={t("shell.searchOpenAria")}
                onClick={() => setMobileSearchOpen(true)}
              >
                <SearchIcon />
              </Button>
            </div>

            <Button
              className="app-menu-btn"
              variant="tertiary"
              size="md"
              iconOnly
              aria-label={t("shell.menuAria", { person: me?.person.fullName ?? productName })}
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <MenuIcon />
            </Button>
          </div>
        </header>

        <main className="page">
          {showSingleAdminBanner ? <AdminCountBanner /> : null}
          {meQuery.isPending ? (
            <div className="panel">
              <SkeletonRows rows={4} />
            </div>
          ) : meQuery.isError ? (
            <div className="panel">
              <BlockErrorState onRetry={() => void meQuery.refetch()} />
            </div>
          ) : !routeAllowed ? (
            <NoAccessState requiredAccess={getRequiredRouteAccess(pathname)} />
          ) : (
            children
          )}
        </main>
      </div>

      <SlideDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={<BrandWordmark productName={productName} />}
        closeLabel={t("common.close")}
        footer={
          me ? (
            <>
              <div className="row" style={{ gap: 12 }}>
                <Avatar seed={me.person.login} size={32} />
                <div className="col" style={{ minWidth: 0 }}>
                  <span className="b cut" title={me.person.fullName}>
                    {me.person.fullName}
                  </span>
                  <span className="sm mu">{roleLabel}</span>
                </div>
              </div>
              {renderSideFoot()}
              <Button variant="secondary" size="md" onClick={handleSignOut}>
                <LogOutIcon />
                <span>{t("shell.signOut")}</span>
              </Button>
            </>
          ) : (
            renderSideFoot()
          )
        }
      >
        <nav className="col" style={{ gap: 4 }} aria-label={t("nav.primaryAria")}>
          {renderNavItems(() => setDrawerOpen(false))}
        </nav>
      </SlideDrawer>

      <SearchModal
        open={mobileSearchOpen}
        onOpenChange={setMobileSearchOpen}
        title={t("shell.searchAria")}
      >
        <div className="row" style={{ gap: 8 }}>
          <div className="fld">
            <SearchIcon />
            <input
              type="search"
              value={searchValue}
              aria-label={t("shell.searchAria")}
              placeholder={t("shell.searchPlaceholder")}
              onChange={(e) => setSearchValue(e.target.value)}
            />
          </div>
          <Button
            variant="tertiary"
            size="md"
            iconOnly
            aria-label={t("common.close")}
            onClick={() => setMobileSearchOpen(false)}
          >
            <XIcon />
          </Button>
        </div>
        <SearchResults
          query={searchValue}
          onSelect={() => {
            setSearchValue("");
            setMobileSearchOpen(false);
          }}
        />
      </SearchModal>
    </div>
  );
}
