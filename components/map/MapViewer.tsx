"use client";

import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  GeoJSON,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMapEvents,
} from "react-leaflet";
import type { ComponentProps } from "react";
import citizenPin from "@/assets/ReportsPin/pinCiudadano.png";
import officialPin from "@/assets/ReportsPin/pinOficial.png";
import ReportDetail from "@/components/map/ReportDetail";
import OfficialReportDetail from "@/components/map/OfficialReportDetail";
import {
  formatReportAuthorName,
  formatReportTime,
  formatScheduledDate,
} from "@/lib/report-formatting";
import {
  findNearestStreet,
  findStreetFeatureAtLocation,
  getStreetFeatures,
  getStreetName,
  type SelectedStreetLocation,
  type StreetFeature,
} from "@/lib/street-selection";
import type {
  Feature,
  FeatureCollection,
  LineString,
  MultiLineString,
} from "geojson";
import "leaflet/dist/leaflet.css";

type GeoJSONData = ComponentProps<typeof GeoJSON>["data"];
type StreetSegment = Feature<LineString | MultiLineString>;

interface MapViewerProps {
  showCoverage: boolean;
  selectionTarget?: "tramo" | "desvio" | null;
  selectedOfficialLocation?: SelectedStreetLocation | null;
  pendingDetourLocation?: SelectedStreetLocation | null;
  isOfficialLocationConfirmed?: boolean;
  detourStreets?: string[];
  onOfficialStreetSelected?: (
    target: "tramo" | "desvio",
    location: SelectedStreetLocation
  ) => void;
  onConfirmOfficialLocation?: () => void;
  onConfirmDetourLocation?: () => void;
  onChangeOfficialLocation?: () => void;
  onChangeDetourLocation?: () => void;
  onCancelStreetSelection?: () => void;
  onGamificationChanged?: () => void;
}

function MapClickSelector({
  selectionTarget,
  streetFeatures,
  onSelect,
  onNoStreetFound,
}: {
  selectionTarget: "tramo" | "desvio" | null;
  streetFeatures: StreetFeature[] | null;
  onSelect: (
    target: "tramo" | "desvio",
    location: SelectedStreetLocation
  ) => void;
  onNoStreetFound: () => void;
}) {
  useMapEvents({
    click(event) {
      if (!selectionTarget || !streetFeatures) return;

      const location = findNearestStreet(
        streetFeatures,
        event.latlng.lat,
        event.latlng.lng
      );
      if (!location) {
        onNoStreetFound();
        return;
      }

      onSelect(selectionTarget, {
        ...location,
        latitude: Number(location.latitude.toFixed(6)),
        longitude: Number(location.longitude.toFixed(6)),
      });
    },
  });

  return null;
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
        folio: string;
        streetName: string;
        betweenStreet1: string | null;
        betweenStreet2: string | null;
        impactLevel: string;
        alternativeRoute: string;
        affectedTransport: string;
        status: string;
        scheduledStartAt: string;
        scheduledEndAt: string;
        createdAt: string;
        thanksCount: number;
        canThank: boolean;
        hasThanked: boolean;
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

function OfficialReportPreview({
  report,
  onOpen,
}: {
  report: Extract<MapReport, { report_type: "OFICIAL" }>;
  onOpen: () => void;
}) {
  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`Abrir detalle de ${report.title}`}
      onClickCapture={(event) => {
        L.DomEvent.stopPropagation(event.nativeEvent);
        onOpen();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          onOpen();
        }
      }}
      className="flex w-[min(176px,calc(100vw-64px))] cursor-pointer flex-col gap-1 rounded-2xl border-2 border-olive-seasoning bg-[#d3baff] p-2 text-night-sky shadow-md focus-visible:outline-2 focus-visible:outline-night-sky md:w-52 md:gap-1.5 md:p-2.5"
    >
      <h3 className="m-0 truncate border-b-2 border-olive-seasoning pb-1 text-center text-lg font-bold leading-tight text-enphasis-red">
        {report.title}
      </h3>
      <div className="flex items-center justify-center gap-1.5 text-xs">
        <span
          className="material-icons-round text-2xl text-night-sky"
          aria-hidden="true"
        >
          verified_user
        </span>
        <span className="font-semibold">
          {report.status}
        </span>
      </div>
      <div className="grid grid-cols-[auto_1fr] items-center gap-1.5">
        <div className="flex items-center gap-1">
          <span className="grid size-9 place-items-center rounded-full bg-enphasis-green text-volcano-snow">
            <span className="material-icons-round text-2xl" aria-hidden="true">
              handshake
            </span>
          </span>
          <span className="text-lg font-bold leading-none">
            {report.thanksCount}
          </span>
        </div>
        <div className="text-right text-[10px] leading-tight">
          <time dateTime={report.scheduledStartAt}>
            {formatScheduledDate(report.scheduledStartAt)}
          </time>
          <br />
          <time dateTime={report.scheduledEndAt}>
            {formatScheduledDate(report.scheduledEndAt)}
          </time>
        </div>
      </div>
    </article>
  );
}

export default function MapViewer({
  showCoverage,
  selectionTarget = null,
  selectedOfficialLocation = null,
  pendingDetourLocation = null,
  isOfficialLocationConfirmed = false,
  detourStreets = [],
  onOfficialStreetSelected,
  onConfirmOfficialLocation,
  onConfirmDetourLocation,
  onChangeOfficialLocation,
  onChangeDetourLocation,
  onCancelStreetSelection,
  onGamificationChanged,
}: MapViewerProps) {
  const [geojsonData, setGeojsonData] = useState<GeoJSONData | null>(null);
  const [streetFeatures, setStreetFeatures] = useState<StreetFeature[] | null>(
    null
  );
  const [reports, setReports] = useState<MapReport[]>([]);
  const [selectedReportDetail, setSelectedReportDetail] =
    useState<SelectedReportDetail | null>(null);
  const [selectedOfficialReportDetail, setSelectedOfficialReportDetail] =
    useState<SelectedReportDetail | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [coverageError, setCoverageError] = useState<string | null>(null);
  const [streetLoadError, setStreetLoadError] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [isCoverageLoading, setIsCoverageLoading] = useState(false);
  const [isStreetLoading, setIsStreetLoading] = useState(false);
  const markerRefs = useRef(new Map<string, L.Marker>());
  const popupRefs = useRef(new Map<string, L.Popup>());
  const officialLocationMarkerRef = useRef<L.Marker | null>(null);
  const detourLocationMarkerRef = useRef<L.Marker | null>(null);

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

  useEffect(() => {
    if (selectedOfficialReportDetail?.presentation !== "popup") return;

    const popupKey = `OFICIAL-${selectedOfficialReportDetail.reportId}`;
    const popup = popupRefs.current.get(popupKey);
    const frameId = window.requestAnimationFrame(() => {
      popup?.update();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [selectedOfficialReportDetail]);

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

  const closeOfficialReportDetail = (reportId: string) => {
    markerRefs.current.get(`OFICIAL-${reportId}`)?.closePopup();
    setSelectedOfficialReportDetail((current) =>
      current?.reportId === reportId ? null : current
    );
  };

  const openOfficialReportDetail = (reportId: string) => {
    const presentation = window.matchMedia("(max-width: 767px)").matches
      ? "modal"
      : "popup";
    setSelectedOfficialReportDetail({ reportId, presentation });
    if (presentation === "modal") {
      markerRefs.current.get(`OFICIAL-${reportId}`)?.closePopup();
    }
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

  const handleCitizenReportStatusChanged = (
    reportId: string,
    status: string
  ) => {
    if (status !== "Falso" && status !== "Vía Libre") return;

    markerRefs.current.get(`CIUDADANO-${reportId}`)?.closePopup();
    setReports((currentReports) =>
      currentReports.filter(
        (report) =>
          report.report_type !== "CIUDADANO" || report.id !== reportId
      )
    );
    setSelectedReportDetail((current) =>
      current?.reportId === reportId ? null : current
    );
  };

  const updateOfficialThanks = (
    reportId: string,
    thanksCount: number,
    hasThanked: boolean
  ) => {
    setReports((currentReports) =>
      currentReports.map((report) =>
        report.report_type === "OFICIAL" && report.id === reportId
          ? { ...report, thanksCount, hasThanked }
          : report
      )
    );
  };

  const handleOfficialThanksChanged = (
    reportId: string,
    thanksCount: number,
    hasThanked: boolean
  ) => {
    updateOfficialThanks(reportId, thanksCount, hasThanked);
    onGamificationChanged?.();
  };

  const selectedOfficialLocationKey = selectedOfficialLocation
    ? `${selectedOfficialLocation.latitude},${selectedOfficialLocation.longitude}`
    : null;

  useEffect(() => {
    if (
      (!showCoverage && !selectionTarget && !selectedOfficialLocationKey) ||
      streetFeatures
    ) {
      return;
    }

    const controller = new AbortController();
    let isMounted = true;

    const loadStreetCatalog = async () => {
      setIsStreetLoading(true);
      if (showCoverage) setIsCoverageLoading(true);
      setCoverageError(null);
      setStreetLoadError(null);
      try {
        const response = await fetch("/streets-atlixco.json", {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error("No se pudo cargar el catálogo de calles.");
        }

        const data = (await response.json()) as GeoJSONData;
        const features = getStreetFeatures(data as FeatureCollection);
        if (features.length === 0) {
          throw new Error("El catálogo no contiene calles disponibles.");
        }
        if (isMounted) {
          setGeojsonData(data);
          setStreetFeatures(features);
        }
      } catch (error) {
        if (isMounted && !controller.signal.aborted) {
          const message =
            error instanceof Error
              ? error.message
              : "Ocurrió un error al cargar el catálogo de calles.";
          if (showCoverage) setCoverageError(message);
          if (selectionTarget) setStreetLoadError(message);
        }
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setIsCoverageLoading(false);
          setIsStreetLoading(false);
        }
      }
    };

    void loadStreetCatalog();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [selectedOfficialLocationKey, showCoverage, selectionTarget, streetFeatures]);

  useEffect(() => {
    if (!selectedOfficialLocationKey) return;
    const frameId = window.requestAnimationFrame(() => {
      officialLocationMarkerRef.current?.openPopup();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [
    selectedOfficialLocationKey,
    isOfficialLocationConfirmed,
  ]);

  useEffect(() => {
    if (!pendingDetourLocation) return;
    const frameId = window.requestAnimationFrame(() => {
      detourLocationMarkerRef.current?.openPopup();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [pendingDetourLocation]);

  const selectedRouteFeatures = useMemo(
    () =>
      (streetFeatures ?? []).filter((feature) => {
        const streetName = getStreetName(feature);
        return streetName ? detourStreets.includes(streetName) : false;
      }),
    [detourStreets, streetFeatures]
  );
  const selectedAffectedStreetFeature = useMemo(
    () =>
      selectedOfficialLocation && streetFeatures
        ? findStreetFeatureAtLocation(streetFeatures, selectedOfficialLocation)
        : null,
    [selectedOfficialLocation, streetFeatures]
  );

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
  const selectedOfficialReport = reports.find(
    (report): report is Extract<MapReport, { report_type: "OFICIAL" }> =>
      report.report_type === "OFICIAL" &&
      report.id === selectedOfficialReportDetail?.reportId
  );

  return (
    <div className="relative z-0 h-screen w-full">
      {mapMessage && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute right-10 top-4 z-1000 max-w-xs rounded-md bg-volcano-snow px-3 py-2 text-sm text-night-sky shadow-md"
        >
          {mapMessage}
        </div>
      )}
      {selectionTarget && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-24 left-1/2 z-1000 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 items-center justify-between gap-3 rounded-xl bg-night-sky px-4 py-3 text-sm text-volcano-snow shadow-lg"
        >
          <span>
            {isStreetLoading
              ? "Cargando calles..."
              : streetLoadError ||
                selectionError ||
                (selectionTarget === "tramo"
                  ? "Haz clic sobre la calle del tramo afectado."
                  : "Haz clic sobre las calles que forman el desvío.")}
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectionError(null);
              onCancelStreetSelection?.();
            }}
            className="shrink-0 cursor-pointer rounded-full bg-volcano-snow/15 px-3 py-1 font-semibold hover:bg-volcano-snow/25"
          >
            Cancelar
          </button>
        </div>
      )}
      <MapContainer
        center={[18.904, -98.434]}
        zoom={14}
        className={`h-full w-full ${selectionTarget ? "cursor-crosshair" : ""}`}
      >
        <MapClickSelector
          selectionTarget={selectionTarget}
          streetFeatures={streetFeatures}
          onSelect={(target, location) => {
            setSelectionError(null);
            onOfficialStreetSelected?.(target, location);
          }}
          onNoStreetFound={() =>
            setSelectionError("Haz clic a menos de 30 metros de una calle del catálogo.")
          }
        />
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

        {selectedRouteFeatures.map((feature, index) => (
          <GeoJSON
            key={`selected-detour-${index}`}
            data={feature}
            style={{
              color: "var(--enphasis-red)",
              weight: 6,
              opacity: 0.9,
            }}
          />
        ))}

        {selectedAffectedStreetFeature && (
          <GeoJSON
            key={`selected-affected-street-${selectedOfficialLocation?.latitude}-${selectedOfficialLocation?.longitude}-${selectedOfficialLocation?.limitStreetA}-${selectedOfficialLocation?.limitStreetB}`}
            data={selectedAffectedStreetFeature}
            style={{
              color: "var(--oficial-blue)",
              weight: 8,
              opacity: 0.9,
            }}
          />
        )}

        {selectedOfficialLocation && (
          <Marker
            ref={(marker) => {
              officialLocationMarkerRef.current = marker;
            }}
            position={[
              selectedOfficialLocation.latitude,
              selectedOfficialLocation.longitude,
            ]}
            icon={reportIcons.OFICIAL}
          >
            <Popup closeButton={false} autoClose={false}>
            <article className="w-56 space-y-2 text-center text-night-sky">
                <h3 className="m-0 text-sm font-bold text-enphasis-red">
                  Ubicación del cierre
                </h3>
                <p className="m-0 text-xs font-semibold">
                  {selectedOfficialLocation.streetName}
                </p>
                <p className="m-0 text-[11px]">
                  {isOfficialLocationConfirmed
                    ? "Ubicación mantenida."
                    : "¿Mantener este punto o cambiarlo?"}
                </p>
                <div className="flex justify-center gap-2">
                  {!isOfficialLocationConfirmed && (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onConfirmOfficialLocation?.();
                      }}
                      className="cursor-pointer rounded-full bg-enphasis-green px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Mantener
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      officialLocationMarkerRef.current?.closePopup();
                      onChangeOfficialLocation?.();
                    }}
                    className="cursor-pointer rounded-full bg-sunday-church px-3 py-1.5 text-xs font-bold text-night-sky"
                  >
                    Cambiar
                  </button>
                </div>
              </article>
            </Popup>
          </Marker>
        )}

        {pendingDetourLocation && (
          <Marker
            ref={(marker) => {
              detourLocationMarkerRef.current = marker;
            }}
            position={[
              pendingDetourLocation.latitude,
              pendingDetourLocation.longitude,
            ]}
            icon={reportIcons.OFICIAL}
          >
            <Popup closeButton={false} autoClose={false}>
            <article className="w-56 space-y-2 text-center text-night-sky">
                <h3 className="m-0 text-sm font-bold text-enphasis-red">
                  Calle de desvío
                </h3>
                <p className="m-0 text-xs font-semibold">
                  {pendingDetourLocation.streetName}
                </p>
                <p className="m-0 text-[11px]">
                  ¿Mantener esta calle como parte del desvío?
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onConfirmDetourLocation?.();
                    }}
                    className="cursor-pointer rounded-full bg-enphasis-green px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Mantener
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      detourLocationMarkerRef.current?.closePopup();
                      onChangeDetourLocation?.();
                    }}
                    className="cursor-pointer rounded-full bg-sunday-church px-3 py-1.5 text-xs font-bold text-night-sky"
                  >
                    Cambiar
                  </button>
                </div>
              </article>
            </Popup>
          </Marker>
        )}

        {reports.map(
          (report) =>
            report.streetSegment && (
              <GeoJSON
                key={`${report.report_type}-${report.id}-segment`}
                data={report.streetSegment}
                style={{
                  color:
                    report.report_type === "OFICIAL"
                      ? "var(--oficial-blue)"
                      : "var(--enphasis-red)",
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
          const isOfficialDetailSelected =
            report.report_type === "OFICIAL" &&
            selectedOfficialReportDetail?.reportId === report.id;
          const isOfficialPopupDetail =
            isOfficialDetailSelected &&
            selectedOfficialReportDetail?.presentation === "popup";
          const isOfficialMobileModal =
            isOfficialDetailSelected &&
            selectedOfficialReportDetail?.presentation === "modal";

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
                  if (report.report_type === "CIUDADANO") {
                    setSelectedReportDetail((current) =>
                      current?.reportId === report.id &&
                      current.presentation === "popup"
                        ? null
                        : current
                    );
                  } else {
                    setSelectedOfficialReportDetail((current) =>
                      current?.reportId === report.id &&
                      current.presentation === "popup"
                        ? null
                        : current
                    );
                  }
                },
              }}
              position={[report.latitude, report.longitude]}
              icon={reportIcons[report.report_type]}
            >
              <Popup
                closeButton={report.report_type === "CIUDADANO"}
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
                  report.report_type === "OFICIAL" &&
                    !isOfficialPopupDetail &&
                    "official-report-preview-popup",
                  (isMobileModal || isOfficialMobileModal) && "max-md:hidden",
                ]
                  .filter(Boolean)
                  .join(" ")}
                maxWidth={report.report_type === "OFICIAL" ? 480 : 320}
                minWidth={0}
              >
                {report.report_type === "CIUDADANO" ? (
                  isPopupDetail ? (
                    <ReportDetail
                      reportId={report.id}
                      presentation="popup"
                      onClose={closeReportDetail}
                      onVotesChanged={updateReportVotes}
                      onStatusChanged={handleCitizenReportStatusChanged}
                      onGamificationChanged={onGamificationChanged}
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
                ) : isOfficialPopupDetail ? (
                  <OfficialReportDetail
                    report={report}
                    presentation="popup"
                    onClose={() => closeOfficialReportDetail(report.id)}
                    onThanksChanged={handleOfficialThanksChanged}
                  />
                ) : (
                  <OfficialReportPreview
                    report={report}
                    onOpen={() => openOfficialReportDetail(report.id)}
                  />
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
          onStatusChanged={handleCitizenReportStatusChanged}
          onGamificationChanged={onGamificationChanged}
        />
      )}
      {selectedOfficialReport &&
        selectedOfficialReportDetail?.presentation === "modal" && (
          <OfficialReportDetail
            report={selectedOfficialReport}
            presentation="modal"
            onClose={() =>
              closeOfficialReportDetail(selectedOfficialReport.id)
            }
            onThanksChanged={handleOfficialThanksChanged}
          />
        )}
    </div>
  );
}
