"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useAuth } from "@clerk/nextjs";
import LogoViaAtlixco from "@/app/(icon)/icon.png";
import ActionButton from "@/components/ui/ActionButton";
import LevelProgressBar from "@/components/gamification/LevelProgressBar";
import GamificationDrawer from "@/components/gamification/GamificationDrawer";
import MapLoading from "@/components/map/MapLoading";
import ReportForm from "@/components/ui/ReportForm";
import { Show, SignInButton, UserButton } from '@clerk/nextjs';
import type { GamificationProfile } from "@/lib/gamification";

const MapViewer = dynamic(() => import("@/components/map/MapViewer"), { 
  ssr: false, 
  loading: () => <MapLoading /> 
});

interface UserGamification {
  clerkUserId: string;
  profile: GamificationProfile;
}

export default function Home() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [isReportFormOpen, setIsReportFormOpen] = useState(false);
  const [isCoverageVisible, setIsCoverageVisible] = useState(false);
  const [isGamificationMenuOpen, setIsGamificationMenuOpen] = useState(false);
  const [gamification, setGamification] = useState<UserGamification | null>(null);
  const [isGamificationLoading, setIsGamificationLoading] = useState(true);
  const [gamificationError, setGamificationError] = useState<string | null>(null);
  const [gamificationRefreshKey, setGamificationRefreshKey] = useState(0);
  const userGamification =
    gamification && gamification.clerkUserId === userId
      ? gamification.profile
      : null;
  const isCitizen =
    isLoaded &&
    Boolean(isSignedIn && userId) &&
    userGamification?.user.role === 'CIUDADANO';

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) return;

    const controller = new AbortController();
    const loadGamification = async () => {
      setIsGamificationLoading(true);
      setGamificationError(null);

      try {
        const response = await fetch("/gamification", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await response.json()) as GamificationProfile & { error?: string };
        if (!response.ok) {
          throw new Error(result.error ?? "No se pudo consultar tu gamificación.");
        }
        setGamification({ clerkUserId: userId, profile: result });
      } catch (error) {
        if (!controller.signal.aborted) {
          setGamification(null);
          setGamificationError(
            error instanceof Error ? error.message : "No se pudo consultar tu gamificación."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsGamificationLoading(false);
        }
      }
    };

    void loadGamification();
    return () => controller.abort();
  }, [gamificationRefreshKey, isLoaded, isSignedIn, userId]);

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
                setGamificationRefreshKey((current) => current + 1);
              }}
              aria-label="Abrir menú de gamificación"
              aria-expanded={isGamificationMenuOpen}
              className="flex cursor-pointer rounded-md bg-night-sky p-2 text-volcano-snow shadow-md"
            >
              <span className="material-icons-round text-3xl leading-none">menu</span>
            </button>
          </div>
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
            <input id="transporte-publico" type="checkbox" className="appearance-none w-4 h-4 rounded-full bg-volcano-snow checked:bg-sunday-church cursor-pointer" />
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
        <MapViewer showCoverage={isCoverageVisible} />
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

        <div className="flex w-full justify-between gap-4 md:ml-auto md:w-auto md:justify-end">
          <Show when="signed-out">
            <SignInButton mode="modal">
              <ActionButton variant="misReportes">
              Tus reportes
              </ActionButton>
            </SignInButton>
          </Show>
          <Show when="signed-out">
            <SignInButton mode="modal">  
              <ActionButton variant="reportar">
              Reportar
              </ActionButton>
            </SignInButton>
          </Show>

          <Show when="signed-in">
            <ActionButton variant="misReportes">
              Mis reportes
            </ActionButton>
          </Show>
          <Show when="signed-in">
            <ActionButton
              variant="reportar"
              onClick={() => setIsReportFormOpen(true)}
            >
              Reportar
            </ActionButton>
          </Show>
        </div>
        
      </footer>
      <ReportForm
        isOpen={isReportFormOpen}
        onClose={() => setIsReportFormOpen(false)}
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
    </main>
  );
}
