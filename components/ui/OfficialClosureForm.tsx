'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import iconDark from "@/assets/logo/icon-dark.png";
import {
  OFFICIAL_CLOSURE_CATEGORIES,
  OFFICIAL_IMPACT_LEVELS,
  validateOfficialClosure,
  type OfficialClosureErrors,
  type OfficialClosureInput,
} from '@/lib/official-closure-language';
import {
  findStreetByName,
  getStreetFeatures,
  getStreetNames,
  type SelectedStreetLocation,
  type StreetFeature,
} from '@/lib/street-selection';
import type { FeatureCollection } from 'geojson';

interface OfficialClosureFormProps {
  isOpen: boolean;
  selectedLocation: SelectedStreetLocation | null;
  isLocationConfirmed: boolean;
  detourStreets: string[];
  onClose: () => void;
  onSelectMap: (target: 'tramo' | 'desvio') => void;
  onSearchLocation: (location: SelectedStreetLocation) => void;
  onStreetLimitsChanged: (limits: {
    limitStreetA: string;
    limitStreetB: string;
  }) => void;
  onSearchDetour: (location: SelectedStreetLocation) => void;
  onDetourStreetsChange: (streets: string[]) => void;
  onCreated: () => void;
}

interface IncidentCategory {
  id: number;
  code: string;
  name: string;
  description: string | null;
}

const EMPTY_INPUT: OfficialClosureInput = {
  folio: '',
  mainStreet: '',
  limitStreetA: '',
  limitStreetB: '',
  incidentTypeCode: '',
  startDate: '',
  startTime: '',
  endDate: '',
  endTime: '',
  impactLevel: '',
  alternativeRoute: '',
  latitude: null,
  longitude: null,
};

function StreetSearchPicker({
  label,
  initialValue = '',
  streetNames,
  isLoading,
  onSelect,
}: {
  label: string;
  initialValue?: string;
  streetNames: string[];
  isLoading: boolean;
  onSelect: (streetName: string) => void;
}) {
  const [query, setQuery] = useState(initialValue);
  const suggestions = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (normalizedQuery.length < 2) return [];
    return streetNames
      .filter((name) => name.toLocaleLowerCase().includes(normalizedQuery))
      .slice(0, 7);
  }, [query, streetNames]);

  return (
    <div>
      <label className="block text-xs font-bold text-night-sky">
        {label}
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          disabled={isLoading}
          placeholder={isLoading ? 'Cargando calles...' : 'Escribe para buscar'}
          autoComplete="off"
          className="mt-1 w-full rounded-xl border-2 border-olive-seasoning bg-volcano-snow px-3 py-2 text-sm text-night-sky outline-none placeholder:text-night-sky/60 focus:border-night-sky disabled:opacity-60"
        />
      </label>
      {query.trim().length >= 2 && (
        <div className="mt-1 max-h-36 overflow-y-auto rounded-xl border border-olive-seasoning bg-volcano-snow shadow-sm">
          {suggestions.length > 0 ? (
            suggestions.map((streetName) => (
              <button
                type="button"
                key={streetName}
                onClick={() => {
                  setQuery(streetName);
                  onSelect(streetName);
                }}
                className="block w-full cursor-pointer px-3 py-2 text-left text-xs text-night-sky hover:bg-olive-seasoning/20"
              >
                {streetName}
              </button>
            ))
          ) : (
            <p className="m-0 px-3 py-2 text-xs text-night-sky/70">
              {isLoading ? 'Cargando calles...' : 'No se encontraron calles.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function OfficialClosureForm({
  isOpen,
  selectedLocation,
  isLocationConfirmed,
  detourStreets,
  onClose,
  onSelectMap,
  onSearchLocation,
  onStreetLimitsChanged,
  onSearchDetour,
  onDetourStreetsChange,
  onCreated,
}: OfficialClosureFormProps) {
  const [input, setInput] = useState<OfficialClosureInput>(EMPTY_INPUT);
  const [categories, setCategories] = useState<IncidentCategory[]>([]);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);
  const [streetFeatures, setStreetFeatures] = useState<StreetFeature[]>([]);
  const [streetError, setStreetError] = useState<string | null>(null);
  const [isLoadingStreets, setIsLoadingStreets] = useState(true);
  const [isTramoPickerOpen, setIsTramoPickerOpen] = useState(false);
  const [isDetourPickerOpen, setIsDetourPickerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [fieldTouched, setFieldTouched] = useState<
    Partial<Record<keyof OfficialClosureInput, boolean>>
  >({});
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [manualLimits, setManualLimits] = useState<{
    locationKey: string;
    limitStreetA: string;
    limitStreetB: string;
  } | null>(null);

  const streetNames = useMemo(
    () => getStreetNames(streetFeatures),
    [streetFeatures]
  );
  const selectedLocationKey = selectedLocation
    ? `${selectedLocation.latitude},${selectedLocation.longitude}`
    : '';
  const currentLimits = useMemo(
    () =>
      manualLimits?.locationKey === selectedLocationKey
        ? manualLimits
        : {
            locationKey: selectedLocationKey,
            limitStreetA: selectedLocation?.limitStreetA ?? input.limitStreetA,
            limitStreetB: selectedLocation?.limitStreetB ?? input.limitStreetB,
          },
    [
      input.limitStreetA,
      input.limitStreetB,
      manualLimits,
      selectedLocation,
      selectedLocationKey,
    ]
  );
  const validationInput = useMemo<OfficialClosureInput>(
    () => ({
        ...input,
        mainStreet: selectedLocation?.streetName ?? '',
        limitStreetA: currentLimits.limitStreetA,
        limitStreetB: currentLimits.limitStreetB,
        alternativeRoute: detourStreets.length
          ? detourStreets.join(', ')
          : 'Ninguna',
        latitude: selectedLocation?.latitude ?? null,
        longitude: selectedLocation?.longitude ?? null,
      }),
    [currentLimits, detourStreets, input, selectedLocation]
  );
  const validCategoryCodes = useMemo(
    () =>
      new Set(
        categories.length
          ? categories.map((category) => category.code)
          : Object.keys(OFFICIAL_CLOSURE_CATEGORIES)
      ),
    [categories]
  );
  const validation = useMemo(
    () => validateOfficialClosure(validationInput, validCategoryCodes),
    [validationInput, validCategoryCodes]
  );

  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    const loadCategories = async () => {
      try {
        const response = await fetch('/incident-types?for=authority', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const result = (await response.json()) as
          | IncidentCategory[]
          | { error?: string };
        if (!response.ok || !Array.isArray(result)) {
          throw new Error(
            !Array.isArray(result) && result.error
              ? result.error
              : 'No se pudieron cargar las categorías oficiales.'
          );
        }
        setCategories(result);
        setCategoriesError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          setCategoriesError(
            error instanceof Error
              ? error.message
              : 'No se pudieron cargar las categorías oficiales.'
          );
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingCategories(false);
      }
    };

    void loadCategories();
    return () => controller.abort();
  }, [isOpen]);

  useEffect(() => {
    const controller = new AbortController();
    const loadStreetCatalog = async () => {
      try {
        const response = await fetch('/streets-atlixco.json', {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error('No se pudo cargar el catálogo de calles.');
        }
        const collection = (await response.json()) as FeatureCollection;
        const features = getStreetFeatures(collection);
        if (features.length === 0) {
          throw new Error('El catálogo no contiene calles disponibles.');
        }
        setStreetFeatures(features);
      } catch (error) {
        if (!controller.signal.aborted) {
          setStreetError(
            error instanceof Error
              ? error.message
              : 'No se pudo cargar el catálogo de calles.'
          );
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingStreets(false);
      }
    };

    void loadStreetCatalog();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  const updateField = <K extends keyof OfficialClosureInput>(
    field: K,
    value: OfficialClosureInput[K]
  ) => {
    setInput((current) => ({ ...current, [field]: value }));
    setRequestError(null);
  };

  const updateStreetLimit = (
    field: 'limitStreetA' | 'limitStreetB',
    streetName: string
  ) => {
    const updatedLimits = {
      limitStreetA:
        field === 'limitStreetA' ? streetName : currentLimits.limitStreetA,
      limitStreetB:
        field === 'limitStreetB' ? streetName : currentLimits.limitStreetB,
    };
    setManualLimits({
      locationKey: selectedLocationKey,
      ...updatedLimits,
    });
    onStreetLimitsChanged(updatedLimits);
    setRequestError(null);
  };

  const visibleError = (field: keyof OfficialClosureInput) =>
    hasAttemptedSubmit || fieldTouched[field]
      ? validation.errors[field]
      : undefined;

  const addDetourStreet = (streetName: string) => {
    const location = findStreetByName(streetFeatures, streetName);
    if (!location) {
      setStreetError('No se encontró una ubicación para esa calle.');
      return;
    }
    setIsDetourPickerOpen(false);
    onSearchDetour(location);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setHasAttemptedSubmit(true);
    setRequestError(null);

    if (!isLocationConfirmed) {
      setRequestError('Confirma la ubicación del tramo antes de enviar el cierre.');
      return;
    }
    if (Object.keys(validation.errors).length > 0) return;

    try {
      setIsSubmitting(true);
      const response = await fetch('/official-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validationInput),
      });
      const result = (await response.json()) as {
        error?: string;
        errors?: OfficialClosureErrors;
      };

      if (!response.ok) {
        if (result.errors) {
          setFieldTouched(
            Object.fromEntries(
              Object.keys(result.errors).map((field) => [field, true])
            ) as Partial<Record<keyof OfficialClosureInput, boolean>>
          );
        }
        throw new Error(
          result.error ?? 'No se pudo programar el cierre oficial.'
        );
      }

      onCreated();
      onClose();
    } catch (error) {
      setRequestError(
        error instanceof Error
          ? error.message
          : 'No se pudo programar el cierre oficial.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const inputClassName =
    'w-full rounded-[14px] border-2 border-olive-seasoning bg-volcano-snow px-3 py-2 text-sm text-night-sky shadow-inner outline-none placeholder:text-night-sky/60 focus:border-night-sky';

  const renderError = (field: keyof OfficialClosureInput) => {
    const message = visibleError(field);
    return message ? (
      <p className="mb-0 mt-1 text-[12px] font-semibold text-enphasis-red" role="alert">
        {message}
      </p>
    ) : null;
  };

  const selectSearchedLocation = (streetName: string) => {
    const location = findStreetByName(streetFeatures, streetName);
    if (!location) {
      setStreetError('No se encontró una ubicación para esa calle.');
      return;
    }
    setIsTramoPickerOpen(false);
    onSearchLocation(location);
  };

  const renderDateTime = (
    dateField: 'startDate' | 'endDate',
    timeField: 'startTime' | 'endTime',
    label: string
  ) => (
    <fieldset className="grid grid-cols-2 gap-2">
      <legend className="mb-1 px-1 text-[14px] font-bold text-night-sky-light">{label}</legend>
      <label className="text-[14px] font-semibold">
        Fecha
        <input
          type="date"
          value={input[dateField]}
          onChange={(event) => updateField(dateField, event.target.value)}
          onBlur={() =>
            setFieldTouched((current) => ({ ...current, [dateField]: true }))
          }
          aria-invalid={Boolean(visibleError(dateField))}
          className={`${inputClassName} mt-1`}
        />
        {renderError(dateField)}
      </label>
      <label className="text-[14px] font-semibold">
        Hora
        <input
          type="time"
          value={input[timeField]}
          onChange={(event) => updateField(timeField, event.target.value)}
          onBlur={() =>
            setFieldTouched((current) => ({ ...current, [timeField]: true }))
          }
          aria-invalid={Boolean(visibleError(timeField))}
          className={`${inputClassName} mt-1`}
        />
        {renderError(timeField)}
      </label>
    </fieldset>
  );

  return (
    <section
      role="dialog"
      aria-labelledby="official-closure-title"
      className="fixed bottom-4 right-4 top-4 z-1300 flex w-[min(460px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[26px] border-[3px] border-olive-seasoning bg-oficial-blue text-volcano-snow shadow-2xl max-md:inset-2 max-md:h-[calc(100dvh-1rem)] max-md:w-auto max-md:rounded-3xl"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 bg-oficial-blue px-4 py-3 text-volcano-snow">
        <div className="flex min-w-0 items-center gap-2">
          <Image
            src={iconDark}
            alt="Vía Atlixco"
            width={36}
            height={36}
            className="size-9 shrink-0"
          />
          <div>
            <h2 id="official-closure-title" className="m-0 truncate text-lg font-bold leading-tight">
              Programar Cierre
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar formulario"
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-volcano-snow/15"
        >
          <span className="material-icons-round" aria-hidden="true">close</span>
        </button>
      </header>

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <label className="block text-[14px] font-bold">
            Folio de control
            <span className="relative mt-1 block">
              <span className="material-icons-round absolute left-3 top-1/2 -translate-y-1/2 text-xl text-night-sky/80" aria-hidden="true">
                confirmation_number
              </span>
              <input
                value={input.folio}
                onChange={(event) => updateField('folio', event.target.value)}
                onBlur={() =>
                  setFieldTouched((current) => ({ ...current, folio: true }))
                }
                maxLength={20}
                aria-invalid={Boolean(visibleError('folio'))}
                className={`${inputClassName} pl-10`}
                placeholder="SDUMAM-ATL-0001-2026"
              />
            </span>
            {renderError('folio')}
          </label>

          <div className="relative">
            <button
              type="button"
              aria-expanded={isTramoPickerOpen}
              onClick={() => {
                setIsTramoPickerOpen((open) => !open);
                setIsDetourPickerOpen(false);
              }}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[15px] border-2 border-olive-seasoning bg-night-sky-light px-3 py-2 text-left text-sm font-bold text-night-sky shadow-md hover:brightness-110"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="material-icons-round text-2xl" aria-hidden="true">
                  add_location_alt
                </span>
                <span className="min-w-0">
                  <span className="block leading-tight">Tramo afectado</span>
                  <span className="block truncate text-[10px] font-medium">
                    {selectedLocation?.streetName ?? 'Seleccionar ubicación'}
                  </span>
                </span>
              </span>
              <span className="material-icons-round" aria-hidden="true">
                {isTramoPickerOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>
            {isTramoPickerOpen && (
              <div className="absolute top-[calc(100%+0.5rem)] left-0 right-0 z-30 max-h-[60dvh] space-y-3 overflow-y-auto rounded-2xl border-2 border-olive-seasoning bg-volcano-snow p-3 text-night-sky shadow-xl">
                <p className="m-0 text-xs font-semibold">
                  Selecciona la ubicación manualmente o busca una calle del catálogo.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsTramoPickerOpen(false);
                    onSelectMap('tramo');
                  }}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-olive-seasoning bg-night-sky px-3 py-2 text-xs font-bold text-volcano-snow hover:brightness-110"
                >
                  <span className="material-icons-round text-lg" aria-hidden="true">
                    map
                  </span>
                  Poner pin en el mapa
                </button>
                {streetError && (
                  <p role="alert" className="m-0 text-xs font-semibold text-enphasis-red">
                    {streetError}
                  </p>
                )}
                <StreetSearchPicker
                  label="Buscar calle afectada"
                  streetNames={streetNames}
                  isLoading={isLoadingStreets}
                  onSelect={selectSearchedLocation}
                />
                <div className="grid grid-cols-2 gap-2 border-t border-olive-seasoning pt-2">
                  <StreetSearchPicker
                    key={`limit-a-${selectedLocation?.latitude}-${selectedLocation?.longitude}-${validationInput.limitStreetA}`}
                    label="Entre esta calle"
                    initialValue={currentLimits.limitStreetA}
                    streetNames={streetNames}
                    isLoading={isLoadingStreets}
                    onSelect={(streetName) =>
                      updateStreetLimit('limitStreetA', streetName)
                    }
                  />
                  <StreetSearchPicker
                    key={`limit-b-${selectedLocation?.latitude}-${selectedLocation?.longitude}-${validationInput.limitStreetB}`}
                    label="Y esta calle"
                    initialValue={currentLimits.limitStreetB}
                    streetNames={streetNames}
                    isLoading={isLoadingStreets}
                    onSelect={(streetName) =>
                      updateStreetLimit('limitStreetB', streetName)
                    }
                  />
                </div>
                {streetNames.length > 0 && (
                  <p className="m-0 text-[10px] text-night-sky/70">
                    Selecciona ambas calles límite para validar el tramo.
                  </p>
                )}
              </div>
            )}
            {renderError('mainStreet')}
            {renderError('limitStreetA')}
            {renderError('limitStreetB')}
            {!isLocationConfirmed && selectedLocation && (
              <p className="mb-0 mt-1 text-[11px] font-bold text-enphasis-red">
                Confirma el pin en el mapa con «Mantener».
              </p>
            )}
            {streetError && !isTramoPickerOpen && (
              <p role="alert" className="mb-0 mt-1 text-xs font-semibold text-enphasis-red">
                {streetError}
              </p>
            )}
          </div>

          <label className="block text-[14px] font-bold">
            Categoría del cierre
            <span className="relative mt-1 block">
              <span className="material-icons-round absolute left-3 top-1/2 -translate-y-1/2 text-xl" aria-hidden="true">
                category
              </span>
              <select
                value={input.incidentTypeCode}
                onChange={(event) => updateField('incidentTypeCode', event.target.value)}
                onBlur={() =>
                  setFieldTouched((current) => ({
                    ...current,
                    incidentTypeCode: true,
                  }))
                }
                disabled={isLoadingCategories || Boolean(categoriesError)}
                aria-invalid={Boolean(visibleError('incidentTypeCode'))}
                className={`${inputClassName} appearance-none pl-10 pr-9`}
              >
                <option value="">
                  {isLoadingCategories
                    ? 'Cargando categorías...'
                    : 'Selecciona categoría'}
                </option>
                {categories.map((category) => (
                  <option key={category.code} value={category.code}>
                    {category.name}
                  </option>
                ))}
              </select>
              <span className="material-icons-round pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true">
                expand_more
              </span>
            </span>
            {renderError('incidentTypeCode')}
            {categoriesError && (
              <span className="mt-1 block text-[11px] text-enphasis-red" role="alert">
                {categoriesError}
              </span>
            )}
          </label>

          <div className="flex flex-col gap-3 rounded-2xl border-2 border-olive-seasoning bg-oficial-blue p-3">
            {renderDateTime('startDate', 'startTime', 'Inicio')}
            {renderDateTime('endDate', 'endTime', 'Reapertura')}
          </div>

          <label className="block text-[14px] font-bold">
            Nivel de impacto
            <span className="relative mt-1 block">
              <span className="material-icons-round absolute left-3 top-1/2 -translate-y-1/2 text-xl" aria-hidden="true">
                warning
              </span>
              <select
                value={input.impactLevel}
                onChange={(event) => updateField('impactLevel', event.target.value)}
                onBlur={() =>
                  setFieldTouched((current) => ({ ...current, impactLevel: true }))
                }
                aria-invalid={Boolean(visibleError('impactLevel'))}
                className={`${inputClassName} appearance-none pl-10 pr-9`}
              >
                <option value="">Selecciona el nivel</option>
                {OFFICIAL_IMPACT_LEVELS.map((impactLevel) => (
                  <option key={impactLevel} value={impactLevel}>
                    {impactLevel}
                  </option>
                ))}
              </select>
              <span className="material-icons-round pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true">
                expand_more
              </span>
            </span>
            {renderError('impactLevel')}
          </label>

          <div className="relative">
            <button
              type="button"
              aria-expanded={isDetourPickerOpen}
              onClick={() => {
                setIsDetourPickerOpen((open) => !open);
                setIsTramoPickerOpen(false);
              }}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[15px] border-2 border-olive-seasoning bg-night-sky-light px-3 py-2 text-left text-sm font-bold text-night-sky shadow-md hover:brightness-110"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="material-icons-round text-2xl" aria-hidden="true">
                  alt_route
                </span>
                <span className="min-w-0">
                  <span className="block leading-tight">Desvío de circulación</span>
                  <span className="block truncate text-[10px] font-medium">
                    {detourStreets.length ? detourStreets.join(', ') : 'Ninguna'}
                  </span>
                </span>
              </span>
              <span className="material-icons-round" aria-hidden="true">
                {isDetourPickerOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>
            {isDetourPickerOpen && (
              <div className="absolute bottom-[calc(100%+0.5rem)] left-0 right-0 z-30 max-h-[55dvh] space-y-3 overflow-y-auto rounded-2xl border-2 border-olive-seasoning bg-volcano-snow p-3 text-night-sky shadow-xl">
                <p className="m-0 text-xs font-semibold">
                  Añade las calles del desvío buscando en el catálogo o seleccionándolas en el mapa.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsDetourPickerOpen(false);
                    onSelectMap('desvio');
                  }}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-olive-seasoning bg-night-sky px-3 py-2 text-xs font-bold text-volcano-snow hover:brightness-110"
                >
                  <span className="material-icons-round text-lg" aria-hidden="true">
                    map
                  </span>
                  Seleccionar en el mapa
                </button>
                <StreetSearchPicker
                  label="Buscar calle de desvío"
                  streetNames={streetNames}
                  isLoading={isLoadingStreets}
                  onSelect={addDetourStreet}
                />
                {detourStreets.length > 0 && (
                  <ul className="m-0 space-y-1 p-0">
                    {detourStreets.map((streetName) => (
                      <li
                        key={streetName}
                        className="flex items-center justify-between gap-2 rounded-lg bg-volcano-snow px-2 py-1 text-xs"
                      >
                        <span className="truncate">{streetName}</span>
                        <button
                          type="button"
                          aria-label={`Quitar ${streetName} del desvío`}
                          onClick={() =>
                            onDetourStreetsChange(
                              detourStreets.filter((name) => name !== streetName)
                            )
                          }
                          className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-olive-seasoning/20"
                        >
                          <span className="material-icons-round text-base" aria-hidden="true">
                            close
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {streetError && (
                  <p role="alert" className="m-0 text-xs font-semibold text-enphasis-red">
                    {streetError}
                  </p>
                )}
              </div>
            )}
            {renderError('alternativeRoute')}
          </div>

          <div className="flex items-center gap-2 rounded-[15px] border-2 border-olive-seasoning bg-volcano-snow px-3 py-2 text-[14px] font-semibold text-night-sky">
            <span className="material-icons-round text-xl" aria-hidden="true">
              directions_bus
            </span>
            <span>Rutas afectadas (Automático)</span>
            <span className="ml-auto rounded-full bg-volcano-snow px-3 py-1 font-bold">
              Ninguna
            </span>
          </div>

          {requestError && (
            <p className="m-0 rounded-xl bg-enphasis-red/10 p-3 text-xs font-semibold text-enphasis-red" role="alert">
              {requestError}
            </p>
          )}
        </div>

        <footer className="shrink-0 border-t-2 border-olive-seasoning bg-oficial-blue px-4 py-3">
          <button
            type="submit"
            disabled={
              isSubmitting ||
              isLoadingCategories ||
              Boolean(categoriesError) ||
              !isLocationConfirmed ||
              Object.keys(validation.errors).length > 0
            }
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-volcano-snow bg-night-sky px-5 py-2.5 text-sm font-bold text-volcano-snow shadow-md hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="material-icons-round text-xl" aria-hidden="true">
              send
            </span>
            {isSubmitting ? 'Enviando...' : 'Confirmar cierre'}
          </button>
        </footer>
      </form>
    </section>
  );
}
