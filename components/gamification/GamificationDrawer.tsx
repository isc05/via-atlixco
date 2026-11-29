'use client';

import { useEffect, useState } from 'react';
import {
  ACTION_POINTS_PER_LEVEL,
  getLevelProgress,
  type GamificationBadge,
  type GamificationProfile,
} from '@/lib/gamification';

interface GamificationDrawerProps {
  isOpen: boolean;
  isLoading: boolean;
  error: string | null;
  profile: GamificationProfile | null;
  onClose: () => void;
  onBadgeToggled: (badgeId: number, isEquipped: boolean) => void;
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'ACTIVE':
      return 'Activo';
    case 'SUSPENDED':
      return 'Suspendido';
    case 'BANNED':
      return 'Bloqueado';
    default:
      return status;
  }
}

function getBadgeRequirements(badge: GamificationBadge): string {
  return `Nivel ${badge.requiredLevel} y ${badge.requiredActionPoints} puntos de acción`;
}

export default function GamificationDrawer({
  isOpen,
  isLoading,
  error,
  profile,
  onClose,
  onBadgeToggled,
}: GamificationDrawerProps) {
  const [selectedBadgeId, setSelectedBadgeId] = useState<number | null>(null);
  const [isSavingBadge, setIsSavingBadge] = useState(false);
  const [badgeError, setBadgeError] = useState<string | null>(null);
  const [hoveredBadge, setHoveredBadge] = useState<{
    badge: GamificationBadge;
    left: number;
    top: number;
    width: number;
    showBelow: boolean;
  } | null>(null);
  const selectedBadge =
    profile?.badges.find((badge) => badge.id === selectedBadgeId) ?? null;

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedBadgeId !== null) {
          setSelectedBadgeId(null);
          setHoveredBadge(null);
        } else {
          setBadgeError(null);
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, selectedBadgeId]);

  const closeDrawer = () => {
    setSelectedBadgeId(null);
    setHoveredBadge(null);
    setBadgeError(null);
    onClose();
  };

  const showBadgeTooltip = (
    badge: GamificationBadge,
    button: HTMLButtonElement
  ) => {
    const panel = button.closest('aside');
    if (!panel) return;

    const panelBounds = panel.getBoundingClientRect();
    const badgeBounds = button.getBoundingClientRect();
    const width = Math.min(224, panelBounds.width - 24);
    const preferredLeft =
      badgeBounds.left + badgeBounds.width / 2 - width / 2;
    const left = Math.max(
      panelBounds.left + 12,
      Math.min(preferredLeft, panelBounds.right - width - 12)
    );
    const tooltipHeight = 64;
    const spaceAbove = badgeBounds.top - panelBounds.top;
    const spaceBelow = panelBounds.bottom - badgeBounds.bottom;
    const showBelow = spaceAbove < tooltipHeight + 8 && spaceBelow >= tooltipHeight + 8;

    setHoveredBadge({
      badge,
      left,
      top: showBelow
        ? badgeBounds.bottom + 8
        : Math.max(panelBounds.top + tooltipHeight, badgeBounds.top - 8),
      width,
      showBelow,
    });
  };

  const toggleBadge = async (badge: GamificationBadge) => {
    setIsSavingBadge(true);
    setBadgeError(null);

    try {
      const response = await fetch('/gamification', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ badgeId: badge.id, isEquipped: !badge.equipped }),
      });
      const result = (await response.json()) as { error?: string; isEquipped?: boolean };
      if (!response.ok || typeof result.isEquipped !== 'boolean') {
        throw new Error(result.error ?? 'No se pudo actualizar la insignia.');
      }

      onBadgeToggled(badge.id, result.isEquipped);
    } catch (error) {
      setBadgeError(
        error instanceof Error ? error.message : 'No se pudo actualizar la insignia.'
      );
    } finally {
      setIsSavingBadge(false);
    }
  };

  if (!isOpen) return null;

  const unlockedBadges = profile?.badges.filter((badge) => badge.unlocked) ?? [];
  const lockedBadges = profile?.badges.filter((badge) => !badge.unlocked) ?? [];

  return (
    <div
      className="fixed inset-0 z-1200 bg-night-sky/60"
      onClick={closeDrawer}
      role="presentation"
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="gamification-drawer-title"
        onClick={(event) => event.stopPropagation()}
        className="flex h-dvh w-full max-w-md flex-col bg-volcano-snow text-night-sky shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 bg-night-sky px-5 py-4 text-volcano-snow">
          <div>
            <p className="m-0 text-xs font-semibold uppercase tracking-widest text-sunday-church">
              Tu perfil
            </p>
            <h2 id="gamification-drawer-title" className="m-0 text-xl font-bold">
              Gamificación
            </h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Cerrar menú de gamificación"
            className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-volcano-snow/15 focus-visible:outline-2 focus-visible:outline-sunday-church"
          >
            <span className="material-icons-round text-2xl" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {isLoading ? (
          <p role="status" className="m-0 p-6 text-center">
            Cargando tu información...
          </p>
        ) : error ? (
          <p role="alert" className="m-5 rounded-xl bg-enphasis-red/10 p-4 text-enphasis-red">
            {error}
          </p>
        ) : profile ? (
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            <section className="rounded-2xl border-2 border-olive-seasoning bg-white/70 p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="m-0 text-base font-bold">Estado de usuario</h3>
                <span className="rounded-full bg-sunday-church px-3 py-1 text-sm font-bold">
                  {getStatusLabel(profile.user.status)}
                </span>
              </div>
              <p className="m-0 text-sm">
                {profile.user.role === 'CIUDADANO' ? 'Ciudadano' : profile.user.role}
              </p>
              <div className="mt-4">
                <p className="mb-2 mt-0 text-sm font-semibold">
                  Nivel {profile.user.collaborationLevel} · {profile.user.actionPoints} puntos de acción
                </p>
                <LevelProgress
                  level={profile.user.collaborationLevel}
                  actionPoints={profile.user.actionPoints}
                />
              </div>
            </section>

            <BadgeSection
              title="Insignias desbloqueadas"
              badges={unlockedBadges}
              onSelect={setSelectedBadgeId}
              onHover={showBadgeTooltip}
              onUnhover={() => setHoveredBadge(null)}
            />
            <BadgeSection
              title="Por desbloquear"
              badges={lockedBadges}
              onSelect={setSelectedBadgeId}
              onHover={showBadgeTooltip}
              onUnhover={() => setHoveredBadge(null)}
            />
          </div>
        ) : null}
      </aside>

      {hoveredBadge && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-1300 rounded-lg bg-night-sky px-3 py-2 text-left text-xs text-volcano-snow shadow-lg"
          style={{
            left: hoveredBadge.left,
            top: hoveredBadge.top,
            width: hoveredBadge.width,
            transform: hoveredBadge.showBelow ? undefined : 'translateY(-100%)',
          }}
        >
          <p className="m-0 font-semibold">{hoveredBadge.badge.name}</p>
          {!hoveredBadge.badge.unlocked && (
            <p className="m-0 mt-1">
              Requiere {getBadgeRequirements(hoveredBadge.badge)}.
            </p>
          )}
        </div>
      )}

      {selectedBadge && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="badge-detail-title"
          className="fixed inset-0 z-1201 flex items-center justify-center bg-night-sky/60 p-4"
          onClick={(event) => {
            event.stopPropagation();
            if (event.target === event.currentTarget) {
              setSelectedBadgeId(null);
            }
          }}
        >
          <section
            className="w-full max-w-sm rounded-2xl border-2 border-olive-seasoning bg-volcano-snow p-5 text-night-sky shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <BadgeImage badge={selectedBadge} locked={!selectedBadge.unlocked} />
                <div>
                  <h3 id="badge-detail-title" className="m-0 text-lg font-bold">
                    {selectedBadge.name}
                  </h3>
                  <p className="m-0 text-sm">
                    {selectedBadge.unlocked
                      ? selectedBadge.equipped
                        ? 'Insignia equipada'
                        : 'Insignia desbloqueada'
                      : 'Insignia bloqueada'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBadgeId(null)}
                aria-label="Cerrar información de insignia"
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-night-sky/10"
              >
                <span className="material-icons-round" aria-hidden="true">close</span>
              </button>
            </div>
            <p className="mb-3 mt-0 text-sm">{selectedBadge.description}</p>
            {!selectedBadge.unlocked && (
              <p className="mb-4 mt-0 rounded-lg bg-sunday-church/35 p-3 text-sm font-semibold">
                Para desbloquearla: {getBadgeRequirements(selectedBadge)}.
              </p>
            )}
            {selectedBadge.unlocked && (
              <button
                type="button"
                onClick={() => void toggleBadge(selectedBadge)}
                disabled={isSavingBadge}
                className="w-full cursor-pointer rounded-full bg-night-sky px-4 py-2.5 font-semibold text-volcano-snow transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
              >
                {isSavingBadge
                  ? 'Actualizando...'
                  : selectedBadge.equipped
                    ? 'Desequipar insignia'
                    : 'Equipar insignia'}
              </button>
            )}
            {badgeError && (
              <p role="alert" className="mb-0 mt-3 text-sm text-enphasis-red">
                {badgeError}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function BadgeSection({
  title,
  badges,
  onSelect,
  onHover,
  onUnhover,
}: {
  title: string;
  badges: GamificationBadge[];
  onSelect: (badgeId: number) => void;
  onHover: (badge: GamificationBadge, button: HTMLButtonElement) => void;
  onUnhover: () => void;
}) {
  return (
    <section>
      <h3 className="mb-3 mt-0 text-base font-bold">{title}</h3>
      {badges.length === 0 ? (
        <p className="m-0 rounded-xl bg-white/60 p-4 text-sm">
          {title === 'Insignias desbloqueadas'
            ? 'Aún no tienes insignias desbloqueadas.'
            : 'No hay más insignias por desbloquear.'}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {badges.map((badge) => (
            <button
              key={badge.id}
              type="button"
              onClick={() => {
                onUnhover();
                onSelect(badge.id);
              }}
              onMouseEnter={(event) => onHover(badge, event.currentTarget)}
              onMouseLeave={onUnhover}
              onFocus={(event) => onHover(badge, event.currentTarget)}
              onBlur={onUnhover}
              aria-label={`${badge.name}${badge.unlocked ? ', desbloqueada' : `, bloqueada. Requiere ${getBadgeRequirements(badge)}`}`}
              className="relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-olive-seasoning bg-white/70 p-2 text-center transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-night-sky"
            >
              <BadgeImage badge={badge} locked={!badge.unlocked} />
              <span className="line-clamp-2 text-xs font-semibold">{badge.name}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function BadgeImage({ badge, locked }: { badge: GamificationBadge; locked: boolean }) {
  return (
    <span className="relative grid size-12 shrink-0 place-items-center">
      {/* Badge icons are stored as URLs in the database and may use arbitrary hosts. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={badge.iconUrl}
        alt=""
        aria-hidden="true"
        loading="eager"
        draggable={false}
        className={`size-10 object-contain ${locked ? 'opacity-40 grayscale' : ''}`}
      />
      {locked ? (
        <span
          className="material-icons-round absolute inset-0 grid place-items-center text-2xl text-night-sky"
          aria-hidden="true"
        >
          lock
        </span>
      ) : badge.equipped ? (
        <span
          className="material-icons-round absolute -right-1 -top-1 rounded-full bg-enphasis-green text-base text-white"
          aria-label="Equipada"
        >
          check
        </span>
      ) : null}
    </span>
  );
}

function LevelProgress({
  level,
  actionPoints,
}: {
  level: number;
  actionPoints: number;
}) {
  const { pointsIntoLevel } = getLevelProgress(actionPoints);
  const progress = (pointsIntoLevel / ACTION_POINTS_PER_LEVEL) * 100;

  return (
    <div>
      <div
        className="relative h-5 w-full overflow-hidden rounded-full bg-white"
        role="progressbar"
        aria-label={`Progreso del nivel ${level}`}
        aria-valuemin={0}
        aria-valuemax={ACTION_POINTS_PER_LEVEL}
        aria-valuenow={pointsIntoLevel}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-tourist-flower transition-[width]"
          style={{ width: `${progress}%` }}
        />
        <span className="relative z-10 flex h-full items-center justify-center text-xs font-semibold text-night-sky">
          {pointsIntoLevel}/{ACTION_POINTS_PER_LEVEL}
        </span>
      </div>
    </div>
  );
}
