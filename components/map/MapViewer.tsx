"use client";

import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { GeoJSON, MapContainer, Marker, Popup, TileLayer } from "react-leaflet";
import type { ComponentProps } from "react";
import citizenPin from "@/assets/ReportsPin/pinCiudadano.png";
import officialPin from "@/assets/ReportsPin/pinOficial.png";
import ReportDetail from "@/components/map/ReportDetail";
import {
  formatReportAuthorName,
  formatReportTime,
  formatScheduledDate,
} from "@/lib/report-formatting";
import type { Feature, LineString, MultiLineString } from "geojson";
import "leaflet/dist/leaflet.css";

type GeoJSONData = ComponentProps<typeof GeoJSON>["data"];
type StreetSegment = Feature<LineString | MultiLineString>;

interface MapViewerProps {
  showCoverage: boolean;
}

interface MapReportBase {
  id: string;
  title: string;
  latitude: number;
  longitude: number;
  authorName: string;
  streetSegment: StreetSegment | null;
}

type MapReport = MapReportBase &
  (
    | {
        report_type: "CIUDADANO";
        createdAt: string;
        positiveVotes: number;
        negativeVotes: number;
      }
    | {
        report_type: "OFICIAL";
        impactLevel: string;
        scheduledStartAt: string;
        scheduledEndAt: string;
        thanksCount: number;
      }
  );

interface SelectedReportDetail {
  reportId: string;
  presentation: "popup" | "modal";
}

const REPORT_REFRESH_INTERVAL_MS = 5000;

const reportIcons = {
  CIUDADANO: L.icon({
    iconUrl: citizenPin.src,
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    popupAnchor: [0, -40],
  }),
  OFICIAL: L.icon({
    iconUrl: officialPin.src,
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    popupAnchor: [0, -40],
  }),
};

export default function MapViewer({ showCoverage }: MapViewerProps) {
  const [geojsonData, setGeojsonData] = useState<GeoJSONData | null>(null);
  const [reports, setReports] = useState<MapReport[]>([]);
  const [selectedReportDetail, setSelectedReportDetail] =
    useState<SelectedReportDetail | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [coverageError, setCoverageError] = useState<string | null>(null);
  const [isCoverageLoading, setIsCoverageLoading] = useState(false);
  const markerRefs = useRef(new Map<string, L.Marker>());
  const popupRefs = useRef(new Map<string, L.Popup>());

  useEffect(() => {
    if (selectedReportDetail?.presentation !== "popup") {
      return;
    }

    const popupKey = `CIUDADANO-${selectedReportDetail.reportId}`;
    const popup = popupRefs.current.get(popupKey);
    const frameId = window.requestAnimationFrame(() => {
      popup?.update();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [selectedReportDetail]);

  const openReportDetail = (reportId: string) => {
    setSelectedReportDetail({
      reportId,
      presentation: window.matchMedia("(max-width: 767px)").matches
        ? "modal"
        : "popup",
    });
  };

  const closeReportDetail = () => {
    if (selectedReportDetail) {
      markerRefs.current
        .get(`CIUDADANO-${selectedReportDetail.reportId}`)
        ?.closePopup();
    }
    setSelectedReportDetail(null);
  };

  const updateReportVotes = (
    reportId: string,
    positiveVotes: number,
    negativeVotes: number
  ) => {
    setReports((currentReports) =>
      currentReports.map((report) =>
        report.report_type === "CIUDADANO" && report.id === reportId
          ? { ...report, positiveVotes, negativeVotes }
          : report
      )
    );
  };

  useEffect(() => {
    if (!showCoverage) {
      return;
    }

    const controller = new AbortController();
    let isMounted = true;

    const loadCoverage = async () => {
      setIsCoverageLoading(true);
      setCoverageError(null);
      try {
        const response = await fetch("/streets-atlixco.json", {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error("No se pudo cargar la cobertura del sistema.");
        }

        const data = (await response.json()) as GeoJSONData;
        if (isMounted) {
          setGeojsonData(data);
        }
      } catch (error) {
        if (isMounted && !controller.signal.aborted) {
          setCoverageError(
            error instanceof Error
              ? error.message
              : "Ocurrió un error al cargar la cobertura del sistema."
          );
        }
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setIsCoverageLoading(false);
        }
      }
    };

    void loadCoverage();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [showCoverage]);

  useEffect(() => {
    let isMounted = true;
    let timeoutId: number | undefined;
    const controller = new AbortController();

    const refreshReports = async () => {
      try {
        const response = await fetch("/reports", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("No se pudieron cargar los reportes activos.");
        }

        const data = (await response.json()) as MapReport[];
        if (!Array.isArray(data)) {
          throw new Error("La respuesta de reportes tiene un formato inválido.");
        }

        if (isMounted) {
          setReports(data);
          setReportError(null);
        }
      } catch (error) {
        if (isMounted && !controller.signal.aborted) {
          setReportError(
            error instanceof Error
              ? error.message
              : "Ocurrió un error al actualizar los reportes."
          );
        }
      } finally {
        if (isMounted && !controller.signal.aborted) {
          timeoutId = window.setTimeout(
            () => void refreshReports(),
            REPORT_REFRESH_INTERVAL_MS
          );
        }
      }
    };

    void refreshReports();

    return () => {
      isMounted = false;
      controller.abort();
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    };
  }, []);

  const mapMessage =
    reportError ??
    (showCoverage
      ? coverageError ?? (isCoverageLoading ? "Cargando cobertura del sistema..." : null)
      : null);

  return (
    <div className="relative z-0 h-screen w-full">
      {mapMessage && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute right-30 top-4 z-1000 max-w-xs rounded-md bg-volcano-snow px-3 py-2 text-sm text-night-sky shadow-md"
        >
          {mapMessage}
        </div>
      )}
      <MapContainer
        center={[18.904, -98.434]}
        zoom={14}
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {showCoverage && geojsonData && (
          <GeoJSON
            data={geojsonData}
            style={{
              color: "#3b82f6",
              weight: 2,
              opacity: 0.5,
            }}
          />
        )}

        {reports.map(
          (report) =>
            report.streetSegment && (
              <GeoJSON
                key={`${report.report_type}-${report.id}-segment`}
                data={report.streetSegment}
                style={{
                  color: "var(--enphasis-red)",
                  weight: 6,
                  opacity: 0.9,
                }}
              />
            )
        )}

        {reports.map((report) => {
          const isDetailSelected =
            report.report_type === "CIUDADANO" &&
            selectedReportDetail?.reportId === report.id;
          const isPopupDetail =
            isDetailSelected && selectedReportDetail?.presentation === "popup";
          const isMobileModal =
            isDetailSelected && selectedReportDetail?.presentation === "modal";

          return (
            <Marker
              key={`${report.report_type}-${report.id}`}
              ref={(marker) => {
                const markerKey = `${report.report_type}-${report.id}`;
                if (marker) {
                  markerRefs.current.set(markerKey, marker);
                } else {
                  markerRefs.current.delete(markerKey);
                }
              }}
              eventHandlers={{
                popupclose: () => {
                  setSelectedReportDetail((current) =>
                    current?.reportId === report.id &&
                    current.presentation === "popup"
                      ? null
                      : current
                  );
                },
              }}
              position={[report.latitude, report.longitude]}
              icon={reportIcons[report.report_type]}
            >
              <Popup
                ref={(popup) => {
                  const popupKey = `${report.report_type}-${report.id}`;
                  if (popup) {
                    popupRefs.current.set(popupKey, popup);
                  } else {
                    popupRefs.current.delete(popupKey);
                  }
                }}
                className={[
                  "report-popup",
                  report.report_type === "OFICIAL" && "official-report-popup",
                  isMobileModal && "max-md:hidden",
                ]
                  .filter(Boolean)
                  .join(" ")}
                maxWidth={320}
                minWidth={0}
              >
                {report.report_type === "CIUDADANO" ? (
                  isPopupDetail ? (
                    <ReportDetail
                      reportId={report.id}
                      presentation="popup"
                      onClose={closeReportDetail}
                      onVotesChanged={updateReportVotes}
                    />
                  ) : (
                    <article
                      role="button"
                      tabIndex={0}
                      aria-label={`Abrir detalle de ${report.title}`}
                      onClickCapture={(event) => {
                        L.DomEvent.stopPropagation(event.nativeEvent);
                        openReportDetail(report.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          event.stopPropagation();
                          openReportDetail(report.id);
                        }
                      }}
                      className="flex w-44 max-w-[calc(100vw-64px)] cursor-pointer flex-col gap-1 focus-visible:outline-2 focus-visible:outline-night-sky"
                    >
                      <h3 className="m-0 truncate border-b-2 border-olive-seasoning text-center text-lg leading-tight font-semibold text-enphasis-red">
                        {report.title}
                      </h3>
                      <div className="grid min-h-8 grid-cols-[1fr_auto_1fr] items-center gap-1 text-xs text-night-sky">
                        <p className="m-0 truncate">
                          {formatReportAuthorName(report.authorName)}
                        </p>
                        <div
                          className="flex flex-col items-center"
                          aria-label="Ubicación del reporte"
                        >
                          <span
                            className="material-icons-round text-3xl select-none leading-none"
                            aria-hidden="true"
                          >
                            emergency_share
                          </span>
                        </div>
                        <time
                          className="whitespace-nowrap text-right"
                          dateTime={report.createdAt}
                        >
                          {formatReportTime(report.createdAt)}
                        </time>
                      </div>
                      <div
                        className="flex items-center justify-between"
                        aria-label="Conteo de votos"
                      >
                        <div className="flex items-center gap-1.5 text-lg leading-none font-semibold text-night-sky">
                          <span
                            className="grid size-9 place-items-center rounded-full bg-enphasis-green text-white"
                            aria-hidden="true"
                          >
                            <span className="material-icons-round text-2xl select-none">
                              thumb_up
                            </span>
                          </span>
                          <span>{report.positiveVotes}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-lg leading-none font-semibold text-night-sky">
                          <span
                            className="grid size-9 place-items-center rounded-full bg-enphasis-red text-white"
                            aria-hidden="true"
                          >
                            <span className="material-icons-round text-2xl select-none">
                              thumb_down
                            </span>
                          </span>
                          <span>{report.negativeVotes}</span>
                        </div>
                      </div>
                    </article>
                  )
                ) : (
                  <article className="flex w-44 max-w-[calc(100vw-64px)] flex-col gap-1.5">
                    <h3 className="m-0 truncate border-b-2 border-olive-seasoning text-center text-lg leading-tight font-semibold text-enphasis-red">
                      {report.title}
                    </h3>
                    <div className="grid min-h-10 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 text-night-sky">
                      <span
                        className="material-icons-round text-[30px] leading-none"
                        aria-hidden="true"
                      >
                        verified_user
                      </span>
                      <p className="m-0 text-center text-[11px] leading-3">
                        {report.impactLevel}
                      </p>
                      <div className="flex flex-col whitespace-nowrap text-[10px] leading-3">
                        <time dateTime={report.scheduledStartAt}>
                          {formatScheduledDate(report.scheduledStartAt)}
                        </time>
                        <time dateTime={report.scheduledEndAt}>
                          {formatScheduledDate(report.scheduledEndAt)}
                        </time>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-lg leading-none font-semibold text-night-sky">
                      <span className="grid size-9 place-items-center rounded-full bg-enphasis-green text-white" aria-hidden="true">
                        <span className="material-icons-round text-2xl">
                          handshake
                        </span>
                      </span>
                      <span>{report.thanksCount}</span>
                    </div>
                  </article>
                )}
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
      {selectedReportDetail?.presentation === "modal" && (
        <ReportDetail
          reportId={selectedReportDetail.reportId}
          presentation="modal"
          onClose={closeReportDetail}
          onVotesChanged={updateReportVotes}
        />
      )}
    </div>
  );
}
