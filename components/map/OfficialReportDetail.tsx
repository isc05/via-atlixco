'use client';

import { useAuth } from '@clerk/nextjs';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatReportAuthorName } from '@/lib/report-formatting';

interface OfficialReportDetailData {
  id: string;
  folio: string;
  title: string;
  streetName: string;
  betweenStreet1: string | null;
  betweenStreet2: string | null;
  impactLevel: string;
  alternativeRoute: string;
  affectedTransport: string;
  status: string;
  authorName: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  createdAt: string;
  thanksCount: number;
  canThank: boolean;
  hasThanked: boolean;
}

interface NewlyUnlockedBadge {
  id: number;
  name: string;
  description: string;
  iconUrl: string;
}

interface OfficialReportDetailProps {
  report: OfficialReportDetailData;
  presentation: 'popup' | 'modal';
  onClose: () => void;
  onThanksChanged: (
    reportId: string,
    thanksCount: number,
    hasThanked: boolean
  ) => void;
}

interface ThanksResponse {
  thanksCount: number;
  hasThanked: boolean;
  newlyUnlockedBadges: NewlyUnlockedBadge[];
  error?: string;
}

function formatLocalDate(value: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Mexico_City',
  }).format(new Date(value));
}

function formatLocalTime(value: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/Mexico_City',
  }).format(new Date(value));
}

function formatLocalDateTime(value: string): string {
  return `${formatLocalDate(value)} - ${formatLocalTime(value)}`;
}

function impactLabel(value: string): string {
  switch (value) {
    case 'Cierre Total':
      return 'Cierre total de calle';
    case 'Cierre Parcial':
      return 'Cierre parcial de calle';
    case 'Paso Restringido':
      return 'Paso restringido';
    default:
      return value;
  }
}

function ReportCard({
  report,
  presentation,
  onClose,
  onThanksChanged,
}: OfficialReportDetailProps) {
  const { isLoaded: isAuthLoaded, isSignedIn } = useAuth();
  const [isThanking, setIsThanking] = useState(false);
  const [thanksError, setThanksError] = useState<string | null>(null);
  const [newlyUnlockedBadges, setNewlyUnlockedBadges] = useState<
    NewlyUnlockedBadge[]
  >([]);
  const [isUnlockDialogVisible, setIsUnlockDialogVisible] = useState(false);
  const thanksRequestInFlight = useRef(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (newlyUnlockedBadges.length > 0) {
        setNewlyUnlockedBadges([]);
        setIsUnlockDialogVisible(false);
      } else if (presentation === 'modal') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [newlyUnlockedBadges.length, onClose, presentation]);

  useEffect(() => {
    if (newlyUnlockedBadges.length === 0) return;

    const frameId = window.requestAnimationFrame(() => {
      setIsUnlockDialogVisible(true);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [newlyUnlockedBadges]);

  const thankAuthority = async () => {
    if (
      thanksRequestInFlight.current ||
      !report.canThank ||
      report.hasThanked
    ) {
      return;
    }

    thanksRequestInFlight.current = true;
    setIsThanking(true);
    setThanksError(null);
    try {
      const response = await fetch(
        `/official-reports/${encodeURIComponent(report.id)}/thanks`,
        { method: 'POST' }
      );
      const result = (await response.json()) as ThanksResponse;
      if (!response.ok) {
        throw new Error(result.error ?? 'No se pudo agradecer a la autoridad.');
      }

      onThanksChanged(report.id, result.thanksCount, result.hasThanked);
      setNewlyUnlockedBadges(result.newlyUnlockedBadges ?? []);
    } catch (error) {
      setThanksError(
        error instanceof Error
          ? error.message
          : 'Ocurrió un error al agradecer a la autoridad.'
      );
    } finally {
      thanksRequestInFlight.current = false;
      setIsThanking(false);
    }
  };

  const isTransportAffected =
    report.affectedTransport.trim().toLocaleLowerCase() !== 'ninguna';
  const isPopup = presentation === 'popup';
  const card = (
    <article
      className={`flex max-h-[calc(100dvh-32px)] flex-col overflow-y-auto rounded-3xl bg-volcano-snow text-night-sky shadow-xl ${
        isPopup
          ? 'w-[min(288px,calc(100vw-64px))] gap-2 p-3'
          : 'w-[min(600px,calc(100vw-32px))] gap-3 p-4'
      }`}
      onClick={(event) => event.stopPropagation()}
    >
      <header
        className={`flex items-center justify-between gap-2 border-b-2 border-olive-seasoning ${
          isPopup ? 'pb-2' : 'pb-3'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="material-icons-round shrink-0 text-2xl text-oficial-blue"
            aria-hidden="true"
          >
            verified_user
          </span>
          <div className="min-w-0">
            <h2
              id={`official-report-detail-${report.id}`}
              className="m-0 font-bold leading-tight text-oficial-blue text-lg"
            >
              Detalle del reporte
            </h2>
            <p className="m-0! truncate text-xs font-semibold">
              Folio {report.folio}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle del cierre oficial"
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-night-sky hover:bg-night-sky/10 focus-visible:outline-2 focus-visible:outline-night-sky"
        >
          <span className="material-icons-round text-2xl" aria-hidden="true">
            close
          </span>
        </button>
      </header>

      <section
        className={`border-b-2 border-olive-seasoning text-center ${
          isPopup ? 'flex flex-col gap-1 pb-2' : 'space-y-2 pb-3'
        }`}
      >
        <h3
          className={`m-0 font-bold leading-tight text-night-sky ${
            isPopup ? 'text-lg' : 'text-xl'
          }`}
        >
          {report.title}
        </h3>
        <p
          className={`m-0! rounded-full bg-tourist-flower font-semibold text-volcano-snow ${
            isPopup ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm'
          }`}
        >
          {report.streetName}
        </p>
        {(report.betweenStreet1 || report.betweenStreet2) && (
          <p
            className={`m-0! leading-tight ${
              isPopup ? 'text-xs' : 'text-sm'
            }`}
          >
            Entre{' '}
            <span className="font-semibold text-tourist-flower">
              {report.betweenStreet1 ?? '—'}
            </span>{' '}
            y{' '}
            <span className="font-semibold text-tourist-flower">
              {report.betweenStreet2 ?? '—'}
            </span>
          </p>
        )}
      </section>

      <section
        className={`border-b-2 border-olive-seasoning ${
          isPopup
            ? 'flex flex-col gap-1 pb-2 text-xs leading-tight'
            : 'space-y-2 pb-3 text-sm'
        }`}
      >
        <p className="m-0!">
          Del{' '}
          <time className="font-semibold text-tourist-flower" dateTime={report.scheduledStartAt}>
            {formatLocalDate(report.scheduledStartAt)}
          </time>{' '}
          a las{' '}
          <time className="font-semibold text-tourist-flower" dateTime={report.scheduledStartAt}>
            {formatLocalTime(report.scheduledStartAt)}
          </time>
        </p>
        <p className="m-0!">
          Al{' '}
          <time className="font-semibold text-tourist-flower" dateTime={report.scheduledEndAt}>
            {formatLocalDate(report.scheduledEndAt)}
          </time>{' '}
          a las{' '}
          <time className="font-semibold text-tourist-flower" dateTime={report.scheduledEndAt}>
            {formatLocalTime(report.scheduledEndAt)}
          </time>
        </p>
      </section>

      <section
        className={
          isPopup
            ? 'flex flex-col gap-1 text-[11px] leading-tight'
            : 'space-y-2 text-sm'
        }
      >
        <div className="flex items-center justify-between gap-3">
          <p
            className={`m-0! font-semibold text-enphasis-red ${
              isPopup ? 'text-sm leading-tight' : 'text-base'
            }`}
          >
            {impactLabel(report.impactLevel)}
          </p>
          <span
            className={`shrink-0 rounded-full border border-olive-seasoning px-2 font-semibold ${
              isPopup ? 'py-0.5 text-xs' : 'py-1 text-xs'
            }`}
          >
            {report.status}
          </span>
        </div>
        <p className="m-0! leading-snug">
          Desvío recomendado por{' '}
          <span className="font-semibold text-tourist-flower">
            {report.alternativeRoute || 'Ninguno'}
          </span>
        </p>
        {isTransportAffected && (
          <p className="m-0! leading-snug">
            Rutas afectadas:{' '}
            <span className="font-semibold text-tourist-flower">
              {report.affectedTransport}
            </span>
          </p>
        )}
      </section>

      <footer
        className={`flex items-end justify-between gap-2 border-t-2 border-olive-seasoning ${
          isPopup ? 'pt-2' : 'pt-3'
        }`}
      >
        <div className="min-w-0 text-xs">
          <p className="m-0!">
            Notificado por:{' '}
            <span className="font-semibold text-tourist-flower">
              {formatReportAuthorName(report.authorName)}
            </span>
          </p>
          <time
            className={`block text-tourist-flower ${
              isPopup ? 'mt-0.5' : 'mt-1'
            }`}
            dateTime={report.createdAt}
          >
            {formatLocalDateTime(report.createdAt)}
          </time>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={!report.canThank || report.hasThanked || isThanking}
            aria-busy={isThanking}
            aria-pressed={report.hasThanked}
            aria-label={
              report.hasThanked
                ? `Ya agradeciste a esta autoridad. ${report.thanksCount} agradecimientos`
                : `Agradecer a la autoridad. ${report.thanksCount} agradecimientos`
            }
            onClick={(event) => {
              event.stopPropagation();
              void thankAuthority();
            }}
            className="grid size-10 cursor-pointer place-items-center rounded-full bg-enphasis-green text-volcano-snow transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-enphasis-green disabled:cursor-not-allowed disabled:opacity-70"
          >
            <span className="material-icons-round text-2xl" aria-hidden="true">
              handshake
            </span>
          </button>
          <span
            className={`font-bold leading-none ${
              isPopup ? 'text-xl' : 'text-lg'
            }`}
          >
            {report.thanksCount}
          </span>
        </div>
      </footer>
      {isAuthLoaded && !isSignedIn && (
        <p
          className={`m-0! rounded-lg bg-night-sky/5 p-2 text-center text-night-sky/75 ${
            isPopup ? 'text-xs' : 'text-sm'
          }`}
        >
          Inicia sesión para agradecer a la autoridad.
        </p>
      )}
      {thanksError && (
        <p
          className="m-0! rounded-lg bg-enphasis-red/10 p-2 text-center text-xs text-enphasis-red"
          role="alert"
        >
          {thanksError}
        </p>
      )}
    </article>
  );

  const unlockedBadgeDialog =
    newlyUnlockedBadges.length > 0 && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="newly-unlocked-badge-title"
            className={`fixed inset-0 z-1700 flex items-center justify-center bg-black/70 p-4 transition-opacity duration-200 motion-reduce:transition-none ${
              isUnlockDialogVisible ? 'opacity-100' : 'opacity-0'
            }`}
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setNewlyUnlockedBadges([]);
                setIsUnlockDialogVisible(false);
              }
            }}
          >
            <section
              className={`w-full max-w-sm rounded-2xl border-2 border-olive-seasoning bg-volcano-snow p-5 text-night-sky shadow-2xl transition-transform duration-200 motion-reduce:transition-none ${
                isUnlockDialogVisible ? 'scale-100' : 'scale-95'
              }`}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <h2
                  id="newly-unlocked-badge-title"
                  className="m-0 text-xl font-bold text-oficial-blue"
                >
                  ¡Insignia desbloqueada!
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setNewlyUnlockedBadges([]);
                    setIsUnlockDialogVisible(false);
                  }}
                  aria-label="Cerrar insignias desbloqueadas"
                  className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-night-sky/10"
                >
                  <span className="material-icons-round" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
              <div className="space-y-3">
                {newlyUnlockedBadges.map((badge) => (
                  <div key={badge.id} className="flex items-center gap-3">
                    <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-sunday-church/50 p-2">
                      {/* Badge icons are stored as URLs and may use arbitrary hosts. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={badge.iconUrl}
                        alt=""
                        aria-hidden="true"
                        className="size-full object-contain"
                      />
                    </span>
                    <div className="min-w-0">
                      <h3 className="m-0 text-base font-bold">{badge.name}</h3>
                      <p className="m-0! mt-1 text-sm">{badge.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>,
          document.body
        )
      : null;

  if (presentation === 'popup') {
    return (
      <>
        {card}
        {unlockedBadgeDialog}
      </>
    );
  }
  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`official-report-detail-${report.id}`}
        className="fixed inset-0 z-1600 flex items-center justify-center bg-black/50 p-3"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        {card}
      </div>
      {unlockedBadgeDialog}
    </>,
    document.body
  );
}

export default function OfficialReportDetail(
  props: OfficialReportDetailProps
) {
  return <ReportCard {...props} />;
}
