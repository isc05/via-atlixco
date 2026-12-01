'use client';

import { useEffect, useMemo, useState } from 'react';

interface MyReport {
  id: string;
  title: string;
  reportTypeId: number;
  reportTypeName: string;
  streetName: string | null;
  status: string;
  createdAt: string;
  actionPointsAwarded: number | null;
}

interface ReportTypeOption {
  id: number;
  name: string;
}

interface MyReportsResponse {
  reports: MyReport[];
  reportTypes: ReportTypeOption[];
  error?: string;
}

interface MyReportsPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

const REFRESH_INTERVAL_MS = 5000;
const REPORT_STATUSES = [
  'Reportado',
  'Confirmado',
  'Vía Libre',
  'Falso',
  'Expirado',
];

function getLocalDate(value: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/Mexico_City',
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function formatLocalDateTime(value: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Mexico_City',
  }).format(new Date(value));
}

function getStatusStyle(status: string): string {
  switch (status) {
    case 'Confirmado':
    case 'Vía Libre':
      return 'bg-enphasis-green/15 text-enphasis-green';
    case 'Falso':
      return 'bg-enphasis-red/15 text-enphasis-red';
    case 'Expirado':
      return 'bg-night-sky/10 text-night-sky/65';
    default:
      return 'bg-sunday-church text-night-sky';
  }
}

export default function MyReportsPanel({
  isOpen,
  onClose,
}: MyReportsPanelProps) {
  const [reports, setReports] = useState<MyReport[]>([]);
  const [reportTypes, setReportTypes] = useState<ReportTypeOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    let isFetching = false;
    let controller: AbortController | null = null;
    let hasLoaded = false;

    const loadReports = async () => {
      if (!active || isFetching) return;
      isFetching = true;
      controller = new AbortController();
      if (!hasLoaded) setIsLoading(true);

      try {
        const response = await fetch('/my-reports', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const result = (await response.json()) as MyReportsResponse;
        if (!response.ok) {
          throw new Error(result.error ?? 'No se pudo cargar tu historial.');
        }

        if (active) {
          hasLoaded = true;
          setReports(result.reports);
          setReportTypes(result.reportTypes);
          setError(null);
        }
      } catch (loadError) {
        if (active && !controller?.signal.aborted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'No se pudo cargar tu historial.'
          );
        }
      } finally {
        if (active) {
          isFetching = false;
          setIsLoading(false);
        }
      }
    };

    const initialLoadId = window.setTimeout(() => void loadReports(), 0);
    const intervalId = window.setInterval(
      () => void loadReports(),
      REFRESH_INTERVAL_MS
    );
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);

    return () => {
      active = false;
      window.clearTimeout(initialLoadId);
      window.clearInterval(intervalId);
      window.removeEventListener('keydown', closeOnEscape);
      controller?.abort();
    };
  }, [isOpen, onClose]);

  const filteredReports = useMemo(
    () =>
      reports.filter((report) => {
        if (typeFilter && report.reportTypeId !== Number(typeFilter)) return false;
        if (statusFilter && report.status !== statusFilter) return false;

        const reportDate = getLocalDate(report.createdAt);
        if (fromDate && reportDate < fromDate) return false;
        if (toDate && reportDate > toDate) return false;
        return true;
      }),
    [fromDate, reports, statusFilter, toDate, typeFilter]
  );

  if (!isOpen) return null;

  const invalidDateRange = Boolean(fromDate && toDate && fromDate > toDate);

  return (
    <div
      className="fixed inset-0 z-1200 flex items-center justify-center bg-night-sky/60 p-3 sm:p-5"
      onClick={onClose}
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="my-reports-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-olive-seasoning bg-volcano-snow text-night-sky shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 bg-night-sky px-5 py-4 text-volcano-snow">
          <div>
            <h2 id="my-reports-title" className="m-0 text-xl font-bold">
              Mis reportes
            </h2>
            <p className="m-0 mt-1 text-xs text-volcano-snow/80">
              {reports.length} {reports.length === 1 ? 'reporte registrado' : 'reportes registrados'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar mis reportes"
            className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-volcano-snow/15"
          >
            <span className="material-icons-round" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <section
            aria-label="Filtros de reportes"
            className="grid grid-cols-1 gap-3 rounded-xl border border-olive-seasoning bg-white/70 p-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Tipo de reporte
              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
                className="min-h-10 rounded-lg border border-olive-seasoning bg-volcano-snow px-2 text-sm text-night-sky"
              >
                <option value="">Todos los tipos</option>
                {reportTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold">
              Status
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="min-h-10 rounded-lg border border-olive-seasoning bg-volcano-snow px-2 text-sm text-night-sky"
              >
                <option value="">Todos los status</option>
                {REPORT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold">
              Desde
              <input
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(event) => setFromDate(event.target.value)}
                className="min-h-10 rounded-lg border border-olive-seasoning bg-volcano-snow px-2 text-sm text-night-sky"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold">
              Hasta
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(event) => setToDate(event.target.value)}
                className="min-h-10 rounded-lg border border-olive-seasoning bg-volcano-snow px-2 text-sm text-night-sky"
              />
            </label>
          </section>

          {error && (
            <p
              role="alert"
              className="m-0 rounded-xl bg-enphasis-red/10 p-3 text-sm text-enphasis-red"
            >
              {error}
            </p>
          )}

          {isLoading ? (
            <p role="status" className="m-0 p-4 text-center">
              Cargando tus reportes...
            </p>
          ) : invalidDateRange ? (
            <p className="m-0 rounded-xl border border-olive-seasoning bg-white/70 p-4 text-sm">
              El rango de fechas no es válido.
            </p>
          ) : filteredReports.length === 0 ? (
            <p className="m-0 rounded-xl border border-olive-seasoning bg-white/70 p-4 text-sm">
              {reports.length === 0
                ? 'Aún no has realizado reportes.'
                : 'No hay reportes que coincidan con los filtros seleccionados.'}
            </p>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((report) => (
                <article
                  key={report.id}
                  className="rounded-xl border border-olive-seasoning bg-white/70 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="m-0 font-bold text-enphasis-red">
                        {report.reportTypeName}
                      </h3>
                      <p className="m-0 mt-1 text-xs text-night-sky/70">
                        {formatLocalDateTime(report.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusStyle(report.status)}`}
                    >
                      {report.status}
                    </span>
                  </div>
                  <p className="mb-0 mt-3 text-sm font-semibold">
                    {report.streetName ?? 'Ubicación sin nombre de calle'}
                  </p>
                  <p className="m-0 mt-2 inline-flex items-center gap-1 text-sm font-semibold">
                    <span className="material-icons-round text-lg text-tourist-flower" aria-hidden="true">
                      stars
                    </span>
                    {report.actionPointsAwarded === null
                      ? 'Sin registro histórico de puntos'
                      : `${report.actionPointsAwarded > 0 ? '+' : ''}${report.actionPointsAwarded} puntos de acción`}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
