"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useAuth } from "@clerk/nextjs";
import LogoViaAtlixco from "@/app/(icon)/icon.png";
import ActionButton from "@/components/ui/ActionButton";
import LevelProgressBar from "@/components/gamification/LevelProgressBar";
import GamificationDrawer from "@/components/gamification/GamificationDrawer";
import BadgeUnlockDialog from "@/components/gamification/BadgeUnlockDialog";
import AuthorityNotifications from "@/components/ui/AuthorityNotifications";
import MapLoading from "@/components/map/MapLoading";
import ReportDetail from "@/components/map/ReportDetail";
import ReportForm from "@/components/ui/ReportForm";
import MyReportsPanel from "@/components/ui/MyReportsPanel";
import OfficialClosureForm from "@/components/ui/OfficialClosureForm";
import OfficialClosuresPanel from "@/components/ui/OfficialClosuresPanel";
import { Show, SignInButton, UserButton } from '@clerk/nextjs';
import type {
  GamificationBadge,
  GamificationProfile,
} from "@/lib/gamification";
import type { SelectedStreetLocation } from "@/lib/street-selection";

const MapViewer = dynamic(() => import("@/components/map/MapViewer"), { 
  ssr: false, 
  loading: () => <MapLoading /> 
});

interface UserGamification {
  clerkUserId: string;
  profile: GamificationProfile;
}

interface OfficialClosureSummary {
  id: string;
  folio: string | null;
  streetName: string;
  betweenStreet1: string | null;
  betweenStreet2: string | null;
  category: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  impactLevel: string;
  alternativeRoute: string | null;
  affectedTransport: string | null;
  status: string;
}

interface AuthorityWorkspace {
  clerkUserId: string;
  canScheduleClosures: boolean;
  closures: OfficialClosureSummary[];
}

export default function Home() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [isReportFormOpen, setIsReportFormOpen] = useState(false);
  const [isMyReportsOpen, setIsMyReportsOpen] = useState(false);
  const [isCoverageVisible, setIsCoverageVisible] = useState(false);
  const [isPublicTransportVisible, setIsPublicTransportVisible] = useState(false);
  const [isGamificationMenuOpen, setIsGamificationMenuOpen] = useState(false);
  const [gamification, setGamification] = useState<UserGamification | null>(null);
  const previousGamification = useRef<UserGamification | null>(null);
  const [badgeUnlockQueue, setBadgeUnlockQueue] = useState<{
    userId: string;
    badges: GamificationBadge[];
  } | null>(null);
  const loadedGamificationForUser = useRef<string | null>(null);
  const [isGamificationLoading, setIsGamificationLoading] = useState(true);
  const [gamificationError, setGamificationError] = useState<string | null>(null);
  const [gamificationRefreshKey, setGamificationRefreshKey] = useState(0);
  const [authorityWorkspace, setAuthorityWorkspace] =
    useState<AuthorityWorkspace | null>(null);
  const [selectedAuthorityReportId, setSelectedAuthorityReportId] =
    useState<string | null>(null);
  const [authorityError, setAuthorityError] = useState<string | null>(null);
  const [isAuthorityLoading, setIsAuthorityLoading] = useState(true);
  const [officialClosuresRefreshKey, setOfficialClosuresRefreshKey] = useState(0);
  const [isOfficialClosuresOpen, setIsOfficialClosuresOpen] = useState(false);
  const [isOfficialClosureFormOpen, setIsOfficialClosureFormOpen] = useState(false);
  const [isOfficialClosureFlowActive, setIsOfficialClosureFlowActive] =
    useState(false);
  const [mapSelectionTarget, setMapSelectionTarget] = useState<
    'tramo' | 'desvio' | null
  >(null);
  const [isOfficialLocationConfirmed, setIsOfficialLocationConfirmed] =
    useState(false);
  const [selectedOfficialLocation, setSelectedOfficialLocation] =
    useState<SelectedStreetLocation | null>(null);
  const [detourStreets, setDetourStreets] = useState<string[]>([]);
  const [pendingDetourLocation, setPendingDetourLocation] =
    useState<SelectedStreetLocation | null>(null);
  const userGamification =
    gamification && gamification.clerkUserId === userId
      ? gamification.profile
      : null;
  const isCitizen =
    isLoaded &&
    Boolean(isSignedIn && userId) &&
    userGamification?.user.role === 'CIUDADANO';
  const currentBadgeUnlocks =
    badgeUnlockQueue && badgeUnlockQueue.userId === userId
      ? badgeUnlockQueue.badges
      : [];
  const currentAuthorityWorkspace =
    authorityWorkspace?.clerkUserId === userId ? authorityWorkspace : null;
  const isAuthority = Boolean(currentAuthorityWorkspace);
  const closeMyReports = useCallback(() => setIsMyReportsOpen(false), []);

  const openNewOfficialClosure = () => {
    setIsOfficialClosuresOpen(false);
    setSelectedOfficialLocation(null);
    setIsOfficialLocationConfirmed(false);
    setDetourStreets([]);
    setPendingDetourLocation(null);
    setMapSelectionTarget(null);
    setIsOfficialClosureFlowActive(true);
    setIsOfficialClosureFormOpen(true);
  };

  const closeOfficialClosureForm = () => {
    setIsOfficialClosureFormOpen(false);
    setIsOfficialClosureFlowActive(false);
    setMapSelectionTarget(null);
    setSelectedOfficialLocation(null);
    setIsOfficialLocationConfirmed(false);
    setDetourStreets([]);
    setPendingDetourLocation(null);
  };

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) return;

    const controller = new AbortController();
    const loadAuthorityWorkspace = async () => {
      setIsAuthorityLoading(true);
      setAuthorityError(null);

      try {
        const response = await fetch("/official-reports", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await response.json()) as
          | { canScheduleClosures: boolean; closures: OfficialClosureSummary[] }
          | { error?: string };

        if (response.status === 403) {
          setAuthorityWorkspace(null);
          return;
        }
        if (!response.ok || !("closures" in result)) {
          throw new Error(
            "error" in result
              ? result.error ?? "No se pudo consultar la información de autoridad."
              : "No se pudo consultar la información de autoridad."
          );
        }

        setAuthorityWorkspace({
          clerkUserId: userId,
          canScheduleClosures: result.canScheduleClosures,
          closures: result.closures,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setAuthorityWorkspace(null);
          setAuthorityError(
            error instanceof Error
              ? error.message
              : "No se pudo consultar la información de autoridad."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsAuthorityLoading(false);
        }
      }
    };

    void loadAuthorityWorkspace();
    return () => controller.abort();
  }, [isLoaded, isSignedIn, officialClosuresRefreshKey, userId]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) return;

    const controller = new AbortController();
    const shouldShowLoading = loadedGamificationForUser.current !== userId;
    const loadGamification = async () => {
      if (shouldShowLoading) {
        setIsGamificationLoading(true);
        setGamificationError(null);
      }

      try {
        const response = await fetch("/gamification", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await response.json()) as GamificationProfile & { error?: string };
        if (!response.ok) {
          throw new Error(result.error ?? "No se pudo consultar tu gamificación.");
        }
        const previous = previousGamification.current;
        if (
          previous?.clerkUserId === userId &&
          result.user.actionPoints > previous.profile.user.actionPoints
        ) {
          const previouslyUnlocked = new Set(
            previous.profile.badges
              .filter((badge) => badge.unlocked)
              .map((badge) => badge.id)
          );
          const newlyUnlocked = result.badges.filter(
            (badge) => badge.unlocked && !previouslyUnlocked.has(badge.id)
          );
          if (newlyUnlocked.length > 0) {
            setBadgeUnlockQueue((current) => {
              const currentBadges =
                current?.userId === userId ? current.badges : [];
              const queuedBadgeIds = new Set(
                currentBadges.map((badge) => badge.id)
              );
              const unseenBadges = newlyUnlocked.filter(
                (badge) => !queuedBadgeIds.has(badge.id)
              );
              return unseenBadges.length > 0
                ? { userId, badges: [...currentBadges, ...unseenBadges] }
                : current;
            });
          }
        }
        previousGamification.current = {
          clerkUserId: userId,
          profile: result,
        };
        loadedGamificationForUser.current = userId;
        setGamification({ clerkUserId: userId, profile: result });
        setGamificationError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          if (loadedGamificationForUser.current !== userId) {
            setGamification(null);
            setGamificationError(
              error instanceof Error
                ? error.message
                : "No se pudo consultar tu gamificación."
            );
          } else {
            console.error("[Home] Could not refresh gamification:", error);
          }
        }
      } finally {
        if (!controller.signal.aborted && shouldShowLoading) {
          setIsGamificationLoading(false);
        }
      }
    };

    void loadGamification();
    return () => controller.abort();
  }, [gamificationRefreshKey, isLoaded, isSignedIn, userId]);

  useEffect(() => {
    if (!isCitizen) return;

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        setGamificationRefreshKey((current) => current + 1);
      }
    };
    const intervalId = window.setInterval(refreshWhenVisible, 5000);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [isCitizen]);

  const refreshGamification = () => {
    setGamificationRefreshKey((current) => current + 1);
  };

  const dismissBadgeUnlock = useCallback(() => {
    setBadgeUnlockQueue((current) => {
      if (!current || current.userId !== userId) return current;
      const remainingBadges = current.badges.slice(1);
      return remainingBadges.length > 0
        ? { ...current, badges: remainingBadges }
        : null;
    });
  }, [userId]);

  const handleBadgeToggled = (badgeId: number, isEquipped: boolean) => {
    setGamification((current) =>
      current
        ? {
            ...current,
            profile: {
              ...current.profile,
              badges: current.profile.badges.map((badge) =>
                badge.id === badgeId ? { ...badge, equipped: isEquipped } : badge
              ),
            },
          }
        : current
    );
  };

  return (
    <main className="flex flex-col h-svh w-full bg-background">
      <header className="bg-night-sky text-volcano-snow p-4 shrink-0 flex items-center justify-center">
        <Image src={LogoViaAtlixco} alt="Vía Atlixco Logo" width={32} height={32} className="h-8 w-8 mr-2 select-none" draggable={false} />
        <h1 className="text-xl font-bold">Vía Atlixco</h1>
      </header>
      
      <section className="flex-1 relative w-full overflow-hidden z-0">
        {isCitizen && (
          <div className="absolute top-25 left-4 z-10">
            <button
              type="button"
              onClick={() => {
                setIsGamificationMenuOpen(true);
                refreshGamification();
              }}
              aria-label="Abrir menú de gamificación"
              aria-expanded={isGamificationMenuOpen}
              className="flex cursor-pointer rounded-md bg-night-sky p-2 text-volcano-snow shadow-md"
            >
              <span className="material-icons-round text-3xl leading-none">emoji_events</span>
            </button>
          </div>
        )}
        {isAuthority && (
          <AuthorityNotifications
            onSelectReport={setSelectedAuthorityReportId}
          />
        )}
        
        <div className="absolute top-13 right-4 z-10 cursor-pointer">
          <Show when="signed-out">
            <SignInButton mode="modal">
                <button className="bg-sunday-church text-white rounded-full font-medium text-sm sm:text-base h-10 sm:h-12 px-4 sm:px-5 cursor-pointer">
                  U
                </button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <UserButton
              appearance={{
                elements: {
                  userButtonAvatarBox: {
                    width: "50px",
                    height: "50px"
                  }
                },
              }}
            />
          </Show>
        </div>

        <div className="absolute bottom-4 left-4 z-10 bg-background/80 p-3 rounded-md shadow-md backdrop-blur-sm">
          <p className="text-sm font-semibold mb-2 bg-night-sky text-volcano-snow px-2 py-1 rounded">Filtro</p>
          <div className="flex items-center gap-2 text-sm mt-1">
            <input
              id="transporte-publico"
              type="checkbox"
              checked={isPublicTransportVisible}
              onChange={(event) =>
                setIsPublicTransportVisible(event.target.checked)
              }
              className="appearance-none w-4 h-4 rounded-full bg-volcano-snow checked:bg-sunday-church cursor-pointer"
            />
            <label htmlFor="transporte-publico" className="cursor-pointer">Transporte público</label>
          </div>
          <div className="flex items-center gap-2 text-sm mt-1">
            <input
              id="cobertura"
              type="checkbox"
              checked={isCoverageVisible}
              onChange={(event) => setIsCoverageVisible(event.target.checked)}
              className="appearance-none w-4 h-4 rounded-full bg-volcano-snow checked:bg-sunday-church cursor-pointer"
            />
            <label htmlFor="cobertura" className="cursor-pointer">Cobertura del sistema</label>
          </div>
        </div>

        {/* El componente del mapa hereda el alto del contenedor 'flex-1' */}
        <MapViewer
          showCoverage={isCoverageVisible}
          showPublicTransport={isPublicTransportVisible}
          onGamificationChanged={refreshGamification}
          selectionTarget={mapSelectionTarget}
          selectedOfficialLocation={selectedOfficialLocation}
          isOfficialLocationConfirmed={isOfficialLocationConfirmed}
          detourStreets={detourStreets}
          onOfficialStreetSelected={(target, location) => {
            setMapSelectionTarget(null);
            if (target === 'tramo') {
              setSelectedOfficialLocation(location);
              setIsOfficialLocationConfirmed(false);
              setIsOfficialClosureFormOpen(false);
            } else {
              setPendingDetourLocation(location);
              setIsOfficialClosureFormOpen(false);
            }
          }}
          pendingDetourLocation={pendingDetourLocation}
          onConfirmOfficialLocation={() => {
            setIsOfficialLocationConfirmed(true);
            setIsOfficialClosureFormOpen(true);
          }}
          onConfirmDetourLocation={() => {
            if (pendingDetourLocation) {
              setDetourStreets((current) =>
                Array.from(new Set([...current, pendingDetourLocation.streetName]))
              );
            }
            setPendingDetourLocation(null);
            setIsOfficialClosureFormOpen(true);
          }}
          onChangeOfficialLocation={() => {
            setSelectedOfficialLocation(null);
            setIsOfficialLocationConfirmed(false);
            setMapSelectionTarget('tramo');
            setIsOfficialClosureFormOpen(false);
          }}
          onChangeDetourLocation={() => {
            setPendingDetourLocation(null);
            setMapSelectionTarget('desvio');
            setIsOfficialClosureFormOpen(false);
          }}
          onCancelStreetSelection={() => {
            setMapSelectionTarget(null);
            setIsOfficialClosureFormOpen(true);
          }}
        />
      </section>

      <footer className="bg-night-sky text-volcano-snow p-6 shrink-0 flex flex-wrap-reverse items-center justify-between gap-4">
        {isCitizen && (
          <div className="flex items-center gap-3 w-full md:w-1/2">
            <LevelProgressBar
              level={userGamification?.user.collaborationLevel ?? null}
              actionPoints={userGamification?.user.actionPoints ?? null}
            />
          </div>
        )}

        <div className="flex w-full flex-wrap justify-between gap-3 md:ml-auto md:w-auto md:justify-end">
          <Show when="signed-out">
            <SignInButton mode="modal">
              <ActionButton 
                variant="misReportes"
                icon="ballot">
              Mis reportes
              </ActionButton>
            </SignInButton>
          </Show>
          <Show when="signed-out">
            <SignInButton mode="modal">  
              <ActionButton 
                variant="reportar"
                icon="note_add">
              Reportar
              </ActionButton>
            </SignInButton>
          </Show>
          {isCitizen && (
            <ActionButton
              variant="misReportes"
              icon="ballot"
              onClick={() => setIsMyReportsOpen(true)}
            >
              Mis reportes
            </ActionButton>
          )}
          {isCitizen && (
            <ActionButton
              variant="reportar"
              icon="note_add"
              onClick={() => setIsReportFormOpen(true)}
            >
              Reportar
            </ActionButton>
          )}
          {isAuthority && (
            <>
              <ActionButton
                variant="historial"
                icon="fact_check"
                onClick={() => {
                  setIsOfficialClosuresOpen(true);
                  setOfficialClosuresRefreshKey((current) => current + 1);
                }}
              >
                Historial
              </ActionButton>
              {currentAuthorityWorkspace?.canScheduleClosures && (
                <ActionButton
                  variant="notificar"
                  icon="campaign"
                  onClick={openNewOfficialClosure}
                >
                  Notificar
                </ActionButton>
              )}
            </>
          )}
        </div>
        
      </footer>
      <ReportForm
        isOpen={isReportFormOpen}
        onClose={() => setIsReportFormOpen(false)}
        onReportCreated={() => refreshGamification()}
      />
      <MyReportsPanel
        isOpen={isCitizen && isMyReportsOpen}
        onClose={closeMyReports}
      />
      {isCitizen && (
        <GamificationDrawer
          isOpen={isGamificationMenuOpen}
          isLoading={isGamificationLoading}
          error={gamificationError}
          profile={userGamification}
          onClose={() => setIsGamificationMenuOpen(false)}
          onBadgeToggled={handleBadgeToggled}
        />
      )}
      {selectedAuthorityReportId && isAuthority && (
        <ReportDetail
          reportId={selectedAuthorityReportId}
          presentation="modal"
          onClose={() => setSelectedAuthorityReportId(null)}
          onVotesChanged={() => {}}
          onStatusChanged={(_reportId, status) => {
            if (status === "Falso" || status === "Vía Libre" || status === "Expirado") {
              setSelectedAuthorityReportId(null);
            }
          }}
        />
      )}
      {isAuthority && isOfficialClosureFlowActive && (
        <OfficialClosureForm
          isOpen={isOfficialClosureFormOpen}
          selectedLocation={selectedOfficialLocation}
          isLocationConfirmed={isOfficialLocationConfirmed}
          detourStreets={detourStreets}
          onClose={closeOfficialClosureForm}
          onSelectMap={(target) => {
            if (target === 'tramo') {
              setSelectedOfficialLocation(null);
              setIsOfficialLocationConfirmed(false);
            }
            setMapSelectionTarget(target);
            setIsOfficialClosureFormOpen(false);
          }}
          onSearchLocation={(location) => {
            setSelectedOfficialLocation(location);
            setIsOfficialLocationConfirmed(false);
            setIsOfficialClosureFormOpen(false);
          }}
          onStreetLimitsChanged={(limits) =>
            setSelectedOfficialLocation((current) =>
              current ? { ...current, ...limits } : current
            )
          }
          onSearchDetour={(location) => {
            setPendingDetourLocation(location);
            setIsOfficialClosureFormOpen(false);
          }}
          onDetourStreetsChange={setDetourStreets}
          onCreated={() =>
            setOfficialClosuresRefreshKey((current) => current + 1)
          }
        />
      )}
      {isAuthority && (
        <OfficialClosuresPanel
          isOpen={isOfficialClosuresOpen}
          canScheduleClosures={
            currentAuthorityWorkspace?.canScheduleClosures ?? false
          }
          closures={currentAuthorityWorkspace?.closures ?? []}
          isLoading={isAuthorityLoading}
          error={authorityError}
          onClose={() => setIsOfficialClosuresOpen(false)}
          onSchedule={openNewOfficialClosure}
        />
      )}
      {authorityError && isSignedIn && !isAuthority && (
        <p
          role="alert"
          className="fixed bottom-4 right-4 z-1400 m-0 max-w-sm rounded-lg bg-enphasis-red px-4 py-3 text-sm font-semibold text-volcano-snow shadow-lg"
        >
          {authorityError}
        </p>
      )}
      <BadgeUnlockDialog
        badge={isCitizen ? currentBadgeUnlocks[0] ?? null : null}
        onClose={dismissBadgeUnlock}
      />
    </main>
  );
}
