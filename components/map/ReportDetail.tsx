"use client";

import {
  type FormEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  formatReportAuthorName,
  formatReportTime,
} from "@/lib/report-formatting";
import { getAccurateCurrentPosition } from "@/lib/geolocation";

type VoteType = "POSITIVE" | "NEGATIVE";
type Presentation = "popup" | "modal";
type CitizenReportStatus = "Reportado" | "Confirmado" | "Vía Libre" | "Falso" | "Expirado";

interface ReportBadge {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
}

interface StatusChangeResponse {
  status?: string;
  error?: string;
}

interface DenunciaResponse {
  message?: string;
  error?: string;
}

interface ReportDetailData {
  id: string;
  title: string;
  description: string | null;
  streetName: string | null;
  status: string;
  canManageStatus: boolean;
  evidencePhotoUrl: string | null;
  createdAt: string;
  expiresAt: string;
  authorName: string;
  collaborationLevel: number;
  actionPoints: number;
  badges: ReportBadge[];
  positiveVotes: number;
  negativeVotes: number;
  userVote: VoteType | null;
  canVote: boolean;
  voteDisabledMessage: string | null;
  canReport: boolean;
  hasReported: boolean;
  reportDisabledMessage: string | null;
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
  onStatusChanged: (reportId: string, status: CitizenReportStatus) => void;
  onGamificationChanged?: () => void;
}

interface VoteResponse {
  positiveVotes: number;
  negativeVotes: number;
  userVote: VoteType;
  status: string;
  error?: string;
}

interface BadgeTooltip {
  id: string;
  name: string;
  left: number;
  top: number;
  maxWidth: number;
  anchorX: number;
  boundaryLeft: number;
  boundaryRight: number;
}

function formatExpirationDateTime(value: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "America/Mexico_City",
  }).format(new Date(value));
}

function getAvailableStatusChanges(status: string): CitizenReportStatus[] {
  if (status === "Reportado") return ["Confirmado", "Falso"];
  if (status === "Confirmado") return ["Vía Libre"];
  return [];
}

function isCitizenReportStatus(value: unknown): value is CitizenReportStatus {
  return (
    value === "Reportado" ||
    value === "Confirmado" ||
    value === "Vía Libre" ||
    value === "Falso" ||
    value === "Expirado"
  );
}

export default function ReportDetail({
  reportId,
  presentation,
  onClose,
  onVotesChanged,
  onStatusChanged,
  onGamificationChanged,
}: ReportDetailProps) {
  const [detail, setDetail] = useState<ReportDetailData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isVoting, setIsVoting] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isDenunciaFormOpen, setIsDenunciaFormOpen] = useState(false);
  const [denunciaReason, setDenunciaReason] = useState("");
  const [denunciaError, setDenunciaError] = useState<string | null>(null);
  const [denunciaSuccess, setDenunciaSuccess] = useState<string | null>(null);
  const [isSubmittingDenuncia, setIsSubmittingDenuncia] = useState(false);
  const [hasImageError, setHasImageError] = useState(false);
  const [isImageExpanded, setIsImageExpanded] = useState(false);
  const [badgeTooltip, setBadgeTooltip] = useState<BadgeTooltip | null>(null);
  const badgeListRef = useRef<HTMLDivElement>(null);
  const badgeTooltipRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let isMounted = true;

    const loadDetail = async () => {
      setIsLoading(true);
      setLoadError(null);
      setIsDenunciaFormOpen(false);
      setDenunciaReason("");
      setDenunciaError(null);
      setDenunciaSuccess(null);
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
        } else if (badgeTooltip) {
          setBadgeTooltip(null);
        } else if (presentation === "modal") {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [badgeTooltip, isImageExpanded, onClose, presentation]);

  useEffect(() => {
    if (!badgeTooltip) return;

    const closeBadgePopup = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !badgeListRef.current?.contains(event.target)
      ) {
        setBadgeTooltip(null);
      }
    };

    const closeOnLayoutChange = () => setBadgeTooltip(null);
    document.addEventListener("pointerdown", closeBadgePopup);
    document.addEventListener("scroll", closeOnLayoutChange, true);
    window.addEventListener("resize", closeOnLayoutChange);
    return () => {
      document.removeEventListener("pointerdown", closeBadgePopup);
      document.removeEventListener("scroll", closeOnLayoutChange, true);
      window.removeEventListener("resize", closeOnLayoutChange);
    };
  }, [badgeTooltip]);

  useLayoutEffect(() => {
    const tooltip = badgeTooltipRef.current;
    if (!badgeTooltip || !tooltip) return;

    const tooltipWidth = tooltip.getBoundingClientRect().width;
    const left = Math.max(
      badgeTooltip.boundaryLeft,
      Math.min(
        badgeTooltip.anchorX - tooltipWidth / 2,
        badgeTooltip.boundaryRight - tooltipWidth
      )
    );
    if (Math.abs(left - badgeTooltip.left) > 0.5) {
      setBadgeTooltip((current) =>
        current?.id === badgeTooltip.id ? { ...current, left } : current
      );
    }
  }, [badgeTooltip]);

  const toggleBadgeTooltip = (
    badge: ReportBadge,
    button: HTMLButtonElement
  ) => {
    if (badgeTooltip?.id === badge.id) {
      setBadgeTooltip(null);
      return;
    }

    const badgeListBounds = badgeListRef.current?.getBoundingClientRect();
    if (!badgeListBounds) {
      setBadgeTooltip(null);
      return;
    }

    const badgeBounds = button.getBoundingClientRect();
    const maxWidth = Math.min(192, badgeListBounds.width);
    setBadgeTooltip({
      id: badge.id,
      name: badge.name,
      left: badgeListBounds.left,
      top: badgeBounds.top - 6,
      maxWidth,
      anchorX: badgeBounds.left + badgeBounds.width / 2,
      boundaryLeft: badgeListBounds.left,
      boundaryRight: badgeListBounds.right,
    });
  };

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
              status: result.status,
            }
          : current
      );
      onVotesChanged(reportId, result.positiveVotes, result.negativeVotes);
      onGamificationChanged?.();
      if (
        isCitizenReportStatus(result.status) &&
        result.status !== "Reportado"
      ) {
        onStatusChanged(reportId, result.status);
      }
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

  const submitDenuncia = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail?.canReport || isSubmittingDenuncia) return;

    const reason = denunciaReason.trim();
    if (!reason) {
      setDenunciaError("Escribe el motivo de la denuncia.");
      return;
    }

    setIsSubmittingDenuncia(true);
    setDenunciaError(null);
    try {
      const response = await fetch(
        `/reports/${encodeURIComponent(reportId)}/denuncias`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        }
      );
      const result = (await response.json()) as DenunciaResponse;
      if (response.status === 409) {
        setDetail((current) =>
          current
            ? {
                ...current,
                canReport: false,
                hasReported: true,
                reportDisabledMessage: "Ya denunciaste este reporte.",
              }
            : current
        );
        setIsDenunciaFormOpen(false);
        setDenunciaReason("");
        setDenunciaSuccess(result.error ?? "Ya denunciaste este reporte.");
        return;
      }
      if (!response.ok) {
        throw new Error(result.error ?? "No se pudo registrar la denuncia.");
      }

      setDetail((current) =>
        current
          ? {
              ...current,
              canReport: false,
              hasReported: true,
              reportDisabledMessage: "Ya denunciaste este reporte.",
            }
          : current
      );
      setDenunciaReason("");
      setIsDenunciaFormOpen(false);
      setDenunciaSuccess(
        result.message ?? "La denuncia del reporte y de su autor fue registrada."
      );
    } catch (error) {
      setDenunciaError(
        error instanceof Error
          ? error.message
          : "Ocurrió un error al registrar la denuncia."
      );
    } finally {
      setIsSubmittingDenuncia(false);
    }
  };

  const updateStatus = async (status: string) => {
    if (
      !detail?.canManageStatus ||
      isUpdatingStatus ||
      !isCitizenReportStatus(status) ||
      !getAvailableStatusChanges(detail.status).includes(status)
    ) {
      return;
    }

    setIsUpdatingStatus(true);
    setStatusError(null);
    try {
      const response = await fetch(`/reports/${reportId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as StatusChangeResponse;
      if (!response.ok) {
        throw new Error(result.error ?? "No se pudo cambiar el estado.");
      }
      const updatedStatus = result.status;
      if (!isCitizenReportStatus(updatedStatus) || updatedStatus !== status) {
        throw new Error("La respuesta del servidor contiene un estado inválido.");
      }

      setDetail((current) =>
        current ? { ...current, status: updatedStatus } : current
      );
      onStatusChanged(reportId, updatedStatus);
    } catch (error) {
      setStatusError(
        error instanceof Error
          ? error.message
          : "Ocurrió un error al cambiar el estado."
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const availableStatusChanges = detail
    ? getAvailableStatusChanges(detail.status)
    : [];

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
          className={`m-0 font-semibold text-tourist-flower ${
            presentation === "popup" ? "text-lg" : "text-xl"
          }`}
        >
          Detalle del reporte
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label={
              detail?.hasReported
                ? "Ya denunciaste este reporte"
                : "Denunciar reporte y autor"
            }
            aria-expanded={isDenunciaFormOpen}
            aria-controls={`report-denuncia-form-${reportId}`}
            title={detail?.reportDisabledMessage ?? undefined}
            disabled={isLoading || !detail || detail.hasReported || isSubmittingDenuncia}
            onClick={() => {
              setDenunciaError(null);
              setDenunciaSuccess(null);
              setIsDenunciaFormOpen((isOpen) => !isOpen);
            }}
            className="grid size-6 cursor-pointer place-items-center rounded text-enphasis-red hover:bg-enphasis-red/10 focus-visible:outline-2 focus-visible:outline-enphasis-red disabled:cursor-not-allowed disabled:opacity-50"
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

      {denunciaSuccess && (
        <p
          role="status"
          className="m-0 rounded-lg bg-enphasis-green/10 p-2 text-sm text-enphasis-green"
        >
          {denunciaSuccess}
        </p>
      )}

      {isDenunciaFormOpen && detail && (
        detail.canReport ? (
          <form
            id={`report-denuncia-form-${reportId}`}
            onSubmit={(event) => void submitDenuncia(event)}
            className="space-y-2 rounded-xl border border-olive-seasoning p-3"
          >
            <label
              htmlFor={`report-denuncia-reason-${reportId}`}
              className="block text-sm font-semibold"
            >
              Motivo de la denuncia
            </label>
            <p className="m-0 text-xs">
              La denuncia se asociará con este reporte y con quien lo publicó.
            </p>
            <textarea
              id={`report-denuncia-reason-${reportId}`}
              value={denunciaReason}
              onChange={(event) => setDenunciaReason(event.target.value)}
              maxLength={500}
              rows={3}
              required
              disabled={isSubmittingDenuncia}
              aria-describedby={`report-denuncia-count-${reportId}`}
              className="w-full resize-y rounded-lg border border-olive-seasoning bg-white p-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-night-sky disabled:opacity-60"
            />
            <p
              id={`report-denuncia-count-${reportId}`}
              className="m-0 text-right text-xs text-night-sky/70"
            >
              {denunciaReason.length}/500
            </p>
            {denunciaError && (
              <p role="alert" className="m-0 text-sm text-enphasis-red">
                {denunciaError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsDenunciaFormOpen(false);
                  setDenunciaError(null);
                }}
                disabled={isSubmittingDenuncia}
                className="cursor-pointer rounded-full px-3 py-1.5 text-sm font-semibold text-night-sky hover:bg-night-sky/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmittingDenuncia || !denunciaReason.trim()}
                className="cursor-pointer rounded-full bg-enphasis-red px-3 py-1.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmittingDenuncia ? "Enviando..." : "Enviar denuncia"}
              </button>
            </div>
          </form>
        ) : (
          <div
            id={`report-denuncia-form-${reportId}`}
            role="status"
            className="rounded-lg bg-night-sky/5 p-3 text-sm"
          >
            {detail.reportDisabledMessage ??
              "No puedes denunciar este reporte actualmente."}
          </div>
        )
      )}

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
                <div
                  className={`flex size-full flex-col items-center justify-center gap-1 text-center text-night-sky/70 ${
                    presentation === "popup" ? "text-xs" : "text-sm"
                  }`}
                >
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
                  presentation === "popup" ? "text-lg" : "text-2xl"
                }`}
              >
                {detail.title}
              </h3>
              <p
                className={`m-0! border-b-2 border-olive-seasoning py-2 leading-snug ${
                  presentation === "popup" ? "text-xs" : "text-sm"
                }`}
              >
                {detail.description || "Sin descripción."}
              </p>
              <p
                className={`m-0! pt-2 leading-snug ${
                  presentation === "popup" ? "text-xs" : "text-sm"
                }`}
              >
                {detail.streetName || "Ubicación no disponible"}
              </p>
            </div>
          </section>

          <p
            className={`m-0! ${
              presentation === "popup" ? "text-xs" : "text-sm"
            }`}
          >
            Reportado por:{" "}
            <span className="text-tourist-flower">
              {formatReportAuthorName(detail.authorName)}
            </span>{" "}
            a las{" "}
            <time className="text-tourist-flower" dateTime={detail.createdAt}>
              {formatReportTime(detail.createdAt)}
            </time>
          </p>
          <p
            className={`m-0! ${
              presentation === "popup" ? "text-xs" : "text-sm"
            }`}
          >
            Vigente hasta:{" "}
            <time className="text-tourist-flower" dateTime={detail.expiresAt}>
              {formatExpirationDateTime(detail.expiresAt)}
            </time>
          </p>

          <section
            className={`rounded-lg border-2 border-sunday-church ${
              presentation === "popup" ? "p-1" : "p-2"
            }`}
          >
            <p
              className={`m-0! ${
                presentation === "popup" ? "text-xs" : "text-sm"
              }`}
            >
              Nivel {detail.collaborationLevel} - {detail.actionPoints} pa
            </p>
            <div
              className={`flex flex-wrap items-center ${
                presentation === "popup"
                  ? "min-h-11 gap-2 px-1 py-1"
                  : "min-h-12 gap-4 px-2 py-2"
              }`}
              ref={badgeListRef}
            >
              {detail.badges.length > 0 ? (
                detail.badges.map((badge) => (
                  <div key={badge.id} className="relative">
                    <button
                      type="button"
                      aria-label={`Mostrar insignia ${badge.name}`}
                      aria-expanded={badgeTooltip?.id === badge.id}
                      aria-describedby={
                        badgeTooltip?.id === badge.id
                          ? `report-badge-name-${badge.id}`
                          : undefined
                      }
                      onClick={(event) =>
                        toggleBadgeTooltip(badge, event.currentTarget)
                      }
                      className="grid size-8 rotate-45 cursor-pointer place-items-center overflow-hidden rounded-md border border-night-sky bg-[#d3baff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night-sky"
                    >
                      {/* Badge icon URLs are stored in the database and may use arbitrary hosts. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={badge.iconUrl}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        className="size-full -rotate-45 object-contain"
                      />
                    </button>
                  </div>
                ))
              ) : (
                <span className="text-xs text-night-sky/70">Sin insignias equipadas</span>
              )}
            </div>
          </section>

          <section>
            <p
              className={`m-0! ${
                presentation === "popup" ? "text-xs" : "text-sm"
              }`}
            >
              Status
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {detail.canManageStatus && availableStatusChanges.length > 0 ? (
                <label
                  className={`inline-flex items-center gap-1 rounded-xl bg-night-sky-light px-2 py-1 ${
                    presentation === "popup" ? "text-xs" : "text-sm"
                  } ${isUpdatingStatus ? "opacity-70" : ""}`}
                >
                  <span
                    className="material-icons-round text-lg"
                    aria-hidden="true"
                  >
                    emergency_share
                  </span>
                  <select
                    aria-label={`Cambiar estado del reporte. Actual: ${detail.status}`}
                    value={detail.status}
                    disabled={isUpdatingStatus}
                    onChange={(event) => void updateStatus(event.target.value)}
                    className="max-w-36 cursor-pointer appearance-none bg-transparent font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night-sky disabled:cursor-wait"
                  >
                    <option value={detail.status} disabled>
                      {isUpdatingStatus ? "Actualizando..." : detail.status}
                    </option>
                    {availableStatusChanges.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                  <span
                    className="material-icons-round pointer-events-none -ml-1 text-base"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </label>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 rounded-xl bg-night-sky-light px-2 py-1 ${
                    presentation === "popup" ? "text-xs" : "text-sm"
                  }`}
                >
                  <span
                    className="material-icons-round text-lg"
                    aria-hidden="true"
                  >
                    emergency_share
                  </span>
                  {detail.status}
                </span>
              )}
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
            {statusError && (
              <p
                role="alert"
                className={`m-0! mt-1 text-enphasis-red ${
                  presentation === "popup" ? "text-xs" : "text-sm"
                }`}
              >
                {statusError}
              </p>
            )}
          </section>
          {!detail.canVote && detail.voteDisabledMessage && (
            <p
              className={`m-0! text-night-sky/70 ${
                presentation === "popup" ? "text-xs" : "text-sm"
              }`}
            >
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

  const badgeNameTooltip =
    badgeTooltip && typeof document !== "undefined"
      ? createPortal(
          <span
            id={`report-badge-name-${badgeTooltip.id}`}
            role="tooltip"
            ref={badgeTooltipRef}
            className="pointer-events-none fixed z-2100 -translate-y-full rounded-md bg-night-sky px-2 py-1 text-xs font-semibold text-volcano-snow shadow-lg"
            style={{
              left: badgeTooltip.left,
              top: badgeTooltip.top,
              maxWidth: badgeTooltip.maxWidth,
            }}
          >
            {badgeTooltip.name}
          </span>,
          document.body
        )
      : null;

  if (presentation === "popup") {
    return (
      <>
        {panel}
        {badgeNameTooltip}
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
      {badgeNameTooltip}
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
