"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  formatReportAuthorName,
  formatReportTime,
} from "@/lib/report-formatting";
import { getAccurateCurrentPosition } from "@/lib/geolocation";

type VoteType = "POSITIVE" | "NEGATIVE";
type Presentation = "popup" | "modal";

interface ReportBadge {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
}

interface ReportDetailData {
  id: string;
  title: string;
  description: string | null;
  streetName: string | null;
  status: string;
  evidencePhotoUrl: string | null;
  createdAt: string;
  authorName: string;
  collaborationLevel: number;
  actionPoints: number;
  badges: ReportBadge[];
  positiveVotes: number;
  negativeVotes: number;
  userVote: VoteType | null;
  canVote: boolean;
  voteDisabledMessage: string | null;
}

interface ReportDetailProps {
  reportId: string;
  presentation: Presentation;
  onClose: () => void;
  onVotesChanged: (
    reportId: string,
    positiveVotes: number,
    negativeVotes: number
  ) => void;
}

interface VoteResponse {
  positiveVotes: number;
  negativeVotes: number;
  userVote: VoteType;
  error?: string;
}

const badgeBackgrounds = [
  "bg-[#d3baff]",
  "bg-sunday-church",
  "bg-tourist-flower",
] as const;

export default function ReportDetail({
  reportId,
  presentation,
  onClose,
  onVotesChanged,
}: ReportDetailProps) {
  const [detail, setDetail] = useState<ReportDetailData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isVoting, setIsVoting] = useState(false);
  const [hasImageError, setHasImageError] = useState(false);
  const [isImageExpanded, setIsImageExpanded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let isMounted = true;

    const loadDetail = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const response = await fetch(`/reports/${reportId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as ReportDetailData & {
          error?: string;
        };
        if (!response.ok) {
          throw new Error(data.error ?? "No se pudo cargar el reporte.");
        }

        if (isMounted) {
          setDetail(data);
          setHasImageError(false);
        }
      } catch (error) {
        if (isMounted && !controller.signal.aborted) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Ocurrió un error al cargar el reporte."
          );
        }
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void loadDetail();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [reportId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isImageExpanded) {
          setIsImageExpanded(false);
        } else if (presentation === "modal") {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isImageExpanded, onClose, presentation]);

  const submitVote = async (ratingType: VoteType) => {
    setIsVoting(true);
    setVoteError(null);
    try {
      const position = await getAccurateCurrentPosition();
      const response = await fetch(`/reports/${reportId}/ratings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ratingType,
          userLatitude: position.coords.latitude,
          userLongitude: position.coords.longitude,
        }),
      });
      const result = (await response.json()) as VoteResponse;
      if (!response.ok) {
        if (response.status === 409) {
          setDetail((current) =>
            current
              ? {
                  ...current,
                  canVote: false,
                  voteDisabledMessage: result.error ?? "Este reporte ya no acepta votos.",
                }
              : current
          );
        }
        throw new Error(result.error ?? "No se pudo registrar el voto.");
      }

      setDetail((current) =>
        current
          ? {
              ...current,
              positiveVotes: result.positiveVotes,
              negativeVotes: result.negativeVotes,
              userVote: result.userVote,
            }
          : current
      );
      onVotesChanged(reportId, result.positiveVotes, result.negativeVotes);
    } catch (error) {
      setVoteError(
        error instanceof Error
          ? error.message
          : "Ocurrió un error al registrar el voto."
      );
    } finally {
      setIsVoting(false);
    }
  };

  const panel = (
    <article
      className={`flex max-h-[calc(100dvh-32px)] flex-col overflow-y-auto rounded-3xl bg-volcano-snow text-night-sky shadow-xl ${
        presentation === "popup"
          ? "w-[288px] gap-2 p-3"
          : "w-[calc(100vw-32px)] max-w-150 gap-3 p-4"
      }`}
      onClick={(event) => event.stopPropagation()}
    >
      <header className="flex items-center justify-between gap-2">
        <h2
          id={`report-detail-title-${reportId}`}
          className="m-0 text-lg font-semibold text-tourist-flower"
        >
          Detalle del reporte
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label="Reportar este reporte"
            className="grid size-6 cursor-pointer place-items-center rounded text-enphasis-red hover:bg-enphasis-red/10 focus-visible:outline-2 focus-visible:outline-enphasis-red"
          >
            <span className="material-icons-round text-xl" aria-hidden="true">
              report
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle del reporte"
            className="grid size-7 place-items-center rounded-full text-night-sky hover:bg-night-sky/10 focus-visible:outline-2 focus-visible:outline-night-sky"
          >
            <span className="material-icons-round text-2xl" aria-hidden="true">
              close
            </span>
          </button>
        </div>
      </header>

      {isLoading ? (
        <p role="status" className="m-0 py-8 text-center text-sm">
          Cargando reporte...
        </p>
      ) : loadError ? (
        <p role="alert" className="m-0 rounded-lg bg-enphasis-red/10 p-3 text-sm">
          {loadError}
        </p>
      ) : detail ? (
        <>
          <section
            className={`grid gap-3 ${
              presentation === "popup"
                ? "grid-cols-[116px_minmax(0,1fr)]"
                : "grid-cols-2"
            }`}
          >
            <div className="relative aspect-square overflow-hidden rounded-2xl bg-night-sky/10">
              {detail.evidencePhotoUrl && !hasImageError ? (
                // URLs come from Cloudinary or local uploads and aren't restricted to one image host.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={detail.evidencePhotoUrl}
                  alt={`Evidencia del reporte: ${detail.title}`}
                  loading="lazy"
                  className="absolute inset-0 size-full object-cover"
                  onError={() => setHasImageError(true)}
                />
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-1 text-center text-xs text-night-sky/70">
                  <span className="material-icons-round text-3xl" aria-hidden="true">
                    image_not_supported
                  </span>
                  Sin evidencia fotográfica
                </div>
              )}
              {detail.evidencePhotoUrl && !hasImageError && (
                <button
                  type="button"
                  onClick={() => setIsImageExpanded(true)}
                  aria-label={`Ampliar foto del reporte: ${detail.title}`}
                  className="absolute right-1 top-1 grid size-7 cursor-zoom-in place-items-center rounded-md bg-volcano-snow/90 text-night-sky shadow-sm hover:bg-volcano-snow focus-visible:outline-2 focus-visible:outline-night-sky"
                >
                  <span className="material-icons-round text-lg" aria-hidden="true">
                    open_in_full
                  </span>
                </button>
              )}
            </div>
            <div className="min-w-0">
              <h3
                className={`m-0! border-b-2 border-olive-seasoning pb-1 leading-tight font-semibold text-night-sky ${
                  presentation === "popup" ? "text-lg" : "text-xl"
                }`}
              >
                {detail.title}
              </h3>
              <p className="m-0! border-b-2 border-olive-seasoning py-2 text-xs leading-snug">
                {detail.description || "Sin descripción."}
              </p>
              <p className="m-0! pt-2 text-xs leading-snug">
                {detail.streetName || "Ubicación no disponible"}
              </p>
            </div>
          </section>

          <p className="m-0! text-xs">
            Reportado por:{" "}
            <span className="text-tourist-flower">
              {formatReportAuthorName(detail.authorName)}
            </span>{" "}
            a las{" "}
            <time className="text-tourist-flower" dateTime={detail.createdAt}>
              {formatReportTime(detail.createdAt)}
            </time>
          </p>

          <section
            className={`rounded-lg border-2 border-sunday-church ${
              presentation === "popup" ? "p-1" : "p-2"
            }`}
          >
            <p className="m-0! text-xs">
              Nivel {detail.collaborationLevel} - {detail.actionPoints} pa
            </p>
            <div
              className={`flex flex-wrap items-center ${
                presentation === "popup"
                  ? "min-h-11 gap-2 px-1 py-1"
                  : "min-h-12 gap-4 px-2 py-2"
              }`}
            >
              {detail.badges.length > 0 ? (
                detail.badges.map((badge, index) => (
                  <div
                    key={badge.id}
                    className={`grid size-8 rotate-45 place-items-center rounded-md border border-night-sky ${badgeBackgrounds[index % badgeBackgrounds.length]}`}
                    title={`${badge.name}: ${badge.description}`}
                  >
                    {/* See evidence image note above: badge URLs can also be arbitrary database URLs. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={badge.iconUrl}
                      alt={badge.name}
                      loading="lazy"
                      className="size-5 -rotate-45 object-contain"
                    />
                  </div>
                ))
              ) : (
                <span className="text-xs text-night-sky/70">Sin insignias equipadas</span>
              )}
            </div>
          </section>

          <section>
            <p className="m-0! text-xs">Status</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-xl bg-[#d3baff] px-2 py-1 text-xs">
                <span className="material-icons-round text-lg" aria-hidden="true">
                  emergency_share
                </span>
                {detail.status}
              </span>
              <div className="flex items-center gap-2">
                <VoteButton
                  type="POSITIVE"
                  count={detail.positiveVotes}
                  selected={detail.userVote === "POSITIVE"}
                  disabled={!detail.canVote || isVoting}
                  onVote={submitVote}
                />
                <VoteButton
                  type="NEGATIVE"
                  count={detail.negativeVotes}
                  selected={detail.userVote === "NEGATIVE"}
                  disabled={!detail.canVote || isVoting}
                  onVote={submitVote}
                />
              </div>
            </div>
          </section>
          {!detail.canVote && detail.voteDisabledMessage && (
            <p className="m-0! text-xs text-night-sky/70">
              {detail.voteDisabledMessage}
            </p>
          )}
          {voteError && (
            <p role="alert" className="m-0! text-xs text-enphasis-red">
              {voteError}
            </p>
          )}
        </>
      ) : null}
    </article>
  );

  const expandedImage =
    isImageExpanded &&
    detail?.evidencePhotoUrl &&
    !hasImageError &&
    typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Foto ampliada: ${detail.title}`}
            className="fixed inset-0 z-2100 flex items-center justify-center bg-night-sky/90 p-4"
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setIsImageExpanded(false);
              }
            }}
          >
            <button
              type="button"
              onClick={() => setIsImageExpanded(false)}
              aria-label="Cerrar foto ampliada"
              className="absolute right-4 top-4 grid size-10 cursor-pointer place-items-center rounded-full bg-volcano-snow text-night-sky hover:bg-white focus-visible:outline-2 focus-visible:outline-white"
            >
              <span className="material-icons-round text-2xl" aria-hidden="true">
                close
              </span>
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={detail.evidencePhotoUrl}
              alt={`Foto ampliada del reporte: ${detail.title}`}
              className="max-h-[calc(100dvh-48px)] max-w-full rounded-xl object-contain shadow-2xl"
            />
          </div>,
          document.body
        )
      : null;

  if (presentation === "popup") {
    return (
      <>
        {panel}
        {expandedImage}
      </>
    );
  }
  if (typeof document === "undefined") {
    return null;
  }

  return (
    <>
      {createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`report-detail-title-${reportId}`}
          className="fixed inset-0 z-2000 flex items-center justify-center bg-black/50 p-4"
          onClick={onClose}
        >
          {panel}
        </div>,
        document.body
      )}
      {expandedImage}
    </>
  );
}

interface VoteButtonProps {
  type: VoteType;
  count: number;
  selected: boolean;
  disabled: boolean;
  onVote: (type: VoteType) => void;
}

function VoteButton({ type, count, selected, disabled, onVote }: VoteButtonProps) {
  const isPositive = type === "POSITIVE";

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      aria-label={isPositive ? `Votar positivo: ${count}` : `Votar negativo: ${count}`}
      onClick={() => onVote(type)}
      className={`flex items-center gap-1 text-xl leading-none font-semibold text-night-sky disabled:cursor-not-allowed disabled:opacity-50 ${
        selected ? "rounded-full outline-2 outline-offset-2 outline-sunday-church" : ""
      }`}
    >
      <span
        className={`grid size-10 place-items-center rounded-full text-white ${
          isPositive ? "bg-enphasis-green" : "bg-enphasis-red"
        }`}
        aria-hidden="true"
      >
        <span className="material-icons-round text-2xl">
          {isPositive ? "thumb_up" : "thumb_down"}
        </span>
      </span>
      {count}
    </button>
  );
}
