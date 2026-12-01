export const OFFICIAL_IMPACT_LEVELS = [
  'Cierre Total',
  'Cierre Parcial',
  'Paso Restringido',
] as const;

export const OFFICIAL_CLOSURE_CATEGORIES = {
  AUT_AGUA: 'Obras de Agua / Drenaje',
  AUT_ASFALTO: 'Mantenimiento de Asfalto / Pavimento', 
  AUT_CONSTRUCCION: 'Maniobras de Construcción / Edificación',
  AUT_SERVICIOS: 'Reparación de Red Eléctrica / Servicios',
  AUT_EVENTO: 'Evento Público / Festividad Municipal',
  AUT_OPERATIVO: 'Operativo de Seguridad / Vialidad',
  AMB_EMERGENCIA: 'Desastre Natural / Emergencia Mayor',
} as const;

export type OfficialImpactLevel = (typeof OFFICIAL_IMPACT_LEVELS)[number];
export type OfficialClosureCategoryCode =
  keyof typeof OFFICIAL_CLOSURE_CATEGORIES;

export interface OfficialClosureInput {
  folio: string;
  mainStreet: string;
  limitStreetA: string;
  limitStreetB: string;
  incidentTypeCode: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  impactLevel: string;
  alternativeRoute: string;
  latitude: number | null;
  longitude: number | null;
}

export type OfficialClosureField = keyof OfficialClosureInput;

export type OfficialClosureErrors = Partial<
  Record<OfficialClosureField, string>
>;

type TokenType =
  | 'FOLIO'
  | 'VIA'
  | 'COMA'
  | 'CATEGORIA'
  | 'FECHA'
  | 'HORA'
  | 'IMPACTO'
  | 'VACIO'
  | 'ERROR_LEX'
  | 'FDC';

interface Token {
  type: TokenType;
  value: string;
  field: OfficialClosureField;
}

const FOLIO_PREFIX = 'SDUMAM-ATL-';
const FOLIO_SUFFIX_PREFIX = '-202';
const FOLIO_LENGTH = FOLIO_PREFIX.length + 4 + 5;
const VIA_ALLOWED_PUNCTUATION = new Set(["'", '.', '#', '-', '/']);
const MAX_STREET_LENGTH = 256;
const MAX_ROUTE_LENGTH = 500;
const ATLIXCO_BOUNDS = {
  minLatitude: 18.84,
  maxLatitude: 18.97,
  minLongitude: -98.52,
  maxLongitude: -98.37,
};

function isDigit(character: string): boolean {
  return character >= '0' && character <= '9';
}

function recognizesFolio(value: string): boolean {
  if (value.length !== FOLIO_LENGTH || !value.startsWith(FOLIO_PREFIX)) {
    return false;
  }

  const serial = value.slice(FOLIO_PREFIX.length, FOLIO_PREFIX.length + 4);
  const suffix = value.slice(FOLIO_PREFIX.length + 4);

  return (
    [...serial].every(isDigit) &&
    serial !== '0000' &&
    suffix.length === 5 &&
    suffix.slice(0, 4) === FOLIO_SUFFIX_PREFIX &&
    ['6', '7', '8', '9'].includes(suffix[4])
  );
}

function recognizesDate(value: string): boolean {
  return (
    value.length === 10 &&
    value[4] === '-' &&
    value[7] === '-' &&
    [...value.slice(0, 4), ...value.slice(5, 7), ...value.slice(8)].every(
      isDigit
    )
  );
}

function recognizesTime(value: string): boolean {
  if (
    value.length !== 5 ||
    value[2] !== ':' ||
    !isDigit(value[0]) ||
    !isDigit(value[1]) ||
    !isDigit(value[3]) ||
    !isDigit(value[4])
  ) {
    return false;
  }

  const hour = Number(value.slice(0, 2));
  const minute = Number(value.slice(3, 5));
  return hour <= 23 && minute <= 59;
}

function recognizesStreet(
  value: string,
  maxLength = MAX_STREET_LENGTH
): boolean {
  if (!value || value.length > maxLength) {
    return false;
  }

  let hasLetterOrNumber = false;
  for (const character of value) {
    if (/[\p{L}\p{N}]/u.test(character)) {
      hasLetterOrNumber = true;
      continue;
    }

    if (/\s/u.test(character) || VIA_ALLOWED_PUNCTUATION.has(character)) {
      continue;
    }

    return false;
  }

  return hasLetterOrNumber;
}

function isValidCalendarDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function normalize(value: string): string {
  return value.trim().normalize('NFC');
}

function pushToken(
  tokens: Token[],
  errors: OfficialClosureErrors,
  field: OfficialClosureField,
  type: TokenType,
  value: string,
  recognizer?: (candidate: string) => boolean
): void {
  const normalized = normalize(value);

  if (!normalized) {
    tokens.push({
      type: type === 'CATEGORIA' || type === 'IMPACTO' ? 'VACIO' : 'ERROR_LEX',
      value: normalized,
      field,
    });
    if (type !== 'CATEGORIA' && type !== 'IMPACTO') {
      errors[field] = 'Este campo es obligatorio.';
    }
    return;
  }

  if (recognizer && !recognizer(normalized)) {
    tokens.push({ type: 'ERROR_LEX', value: normalized, field });
    errors[field] = 'El valor no cumple el formato léxico requerido.';
    return;
  }

  tokens.push({ type, value: normalized, field });
}

function scan(
  input: OfficialClosureInput,
  validIncidentTypeCodes: ReadonlySet<string>
): { tokens: Token[]; errors: OfficialClosureErrors } {
  const tokens: Token[] = [];
  const errors: OfficialClosureErrors = {};

  pushToken(tokens, errors, 'folio', 'FOLIO', input.folio, recognizesFolio);
  pushToken(tokens, errors, 'mainStreet', 'VIA', input.mainStreet, recognizesStreet);
  pushToken(tokens, errors, 'limitStreetA', 'VIA', input.limitStreetA, (value) =>
    recognizesStreet(value, 150)
  );
  pushToken(tokens, errors, 'limitStreetB', 'VIA', input.limitStreetB, (value) =>
    recognizesStreet(value, 150)
  );

  const category = normalize(input.incidentTypeCode);
  if (!category) {
    tokens.push({ type: 'VACIO', value: '', field: 'incidentTypeCode' });
  } else if (validIncidentTypeCodes.has(category)) {
    tokens.push({ type: 'CATEGORIA', value: category, field: 'incidentTypeCode' });
  } else {
    tokens.push({ type: 'ERROR_LEX', value: category, field: 'incidentTypeCode' });
    errors.incidentTypeCode = 'Selecciona una categoría oficial válida.';
  }

  pushToken(tokens, errors, 'startDate', 'FECHA', input.startDate, recognizesDate);
  pushToken(tokens, errors, 'startTime', 'HORA', input.startTime, recognizesTime);
  pushToken(tokens, errors, 'endDate', 'FECHA', input.endDate, recognizesDate);
  pushToken(tokens, errors, 'endTime', 'HORA', input.endTime, recognizesTime);

  const impact = normalize(input.impactLevel);
  if (!impact) {
    tokens.push({ type: 'VACIO', value: '', field: 'impactLevel' });
  } else if (OFFICIAL_IMPACT_LEVELS.includes(impact as OfficialImpactLevel)) {
    tokens.push({ type: 'IMPACTO', value: impact, field: 'impactLevel' });
  } else {
    tokens.push({ type: 'ERROR_LEX', value: impact, field: 'impactLevel' });
    errors.impactLevel = 'Selecciona un nivel de impacto válido.';
  }

  const route = normalize(input.alternativeRoute);
  if (!route) {
    errors.alternativeRoute = 'Indica al menos una vía de desvío.';
    tokens.push({ type: 'ERROR_LEX', value: route, field: 'alternativeRoute' });
  } else if (route.length > MAX_ROUTE_LENGTH) {
    errors.alternativeRoute = `El desvío no puede superar ${MAX_ROUTE_LENGTH} caracteres.`;
    tokens.push({ type: 'ERROR_LEX', value: route, field: 'alternativeRoute' });
  } else {
    const routeStreets = route.split(',');
    routeStreets.forEach((street, index) => {
      const normalizedStreet = normalize(street);
      if (index > 0) {
        tokens.push({
          type: 'COMA',
          value: ',',
          field: 'alternativeRoute',
        });
      }

      if (!recognizesStreet(normalizedStreet)) {
        errors.alternativeRoute =
          'Escribe las vías de desvío separadas por comas y sin caracteres especiales.';
        tokens.push({
          type: 'ERROR_LEX',
          value: normalizedStreet,
          field: 'alternativeRoute',
        });
      } else {
        tokens.push({
          type: 'VIA',
          value: normalizedStreet,
          field: 'alternativeRoute',
        });
      }
    });
  }

  tokens.push({ type: 'FDC', value: '', field: 'folio' });
  return { tokens, errors };
}

function parseLL1(tokens: Token[]): OfficialClosureErrors {
  const errors: OfficialClosureErrors = {};
  let cursor = 0;
  const current = () => tokens[cursor];

  const expect = (type: TokenType, field: OfficialClosureField) => {
    if (current()?.type !== type) {
      errors[field] = `Error sintáctico: se esperaba ${type}.`;
      return;
    }
    cursor += 1;
  };

  const parseFolio = () => expect('FOLIO', 'folio');
  const parseCallePrincipal = () => expect('VIA', 'mainStreet');
  const parseLimiteA = () => expect('VIA', 'limitStreetA');
  const parseLimiteB = () => expect('VIA', 'limitStreetB');
  const parseTramo = () => {
    parseCallePrincipal();
    parseLimiteA();
    parseLimiteB();
  };
  const parseCategoria = () => expect('CATEGORIA', 'incidentTypeCode');
  const parseInicio = () => {
    expect('FECHA', 'startDate');
    expect('HORA', 'startTime');
  };
  const parseReapertura = () => {
    expect('FECHA', 'endDate');
    expect('HORA', 'endTime');
  };
  const parseImpacto = () => expect('IMPACTO', 'impactLevel');
  const parseMasVias = (): void => {
    if (current()?.type === 'COMA') {
      expect('COMA', 'alternativeRoute');
      expect('VIA', 'alternativeRoute');
      parseMasVias();
    }
  };
  const parseDesvio = () => {
    expect('VIA', 'alternativeRoute');
    parseMasVias();
  };
  const parseFormulario = () => {
    parseFolio();
    parseTramo();
    parseCategoria();
    parseInicio();
    parseReapertura();
    parseImpacto();
    parseDesvio();
    expect('FDC', 'alternativeRoute');
  };

  parseFormulario();
  if (cursor < tokens.length) {
    errors.alternativeRoute = 'Error sintáctico: hay tokens después de FDC.';
  }

  return errors;
}

function createLocalDate(date: string, time: string): Date {
  return new Date(`${date}T${time}:00-06:00`);
}

export function validateOfficialClosure(
  input: OfficialClosureInput,
  validIncidentTypeCodes: ReadonlySet<string>,
  now: Date = new Date()
): {
  errors: OfficialClosureErrors;
  startAt: Date | null;
  endAt: Date | null;
} {
  const { tokens, errors } = scan(input, validIncidentTypeCodes);

  if (Object.keys(errors).length > 0) {
    return { errors, startAt: null, endAt: null };
  }

  const syntaxErrors = parseLL1(tokens);
  Object.assign(errors, syntaxErrors);
  if (Object.keys(errors).length > 0) {
    return { errors, startAt: null, endAt: null };
  }

  const startAt = createLocalDate(input.startDate, input.startTime);
  const endAt = createLocalDate(input.endDate, input.endTime);

  if (!isValidCalendarDate(input.startDate)) {
    errors.startDate = 'La fecha de inicio no existe en el calendario.';
  }
  if (!isValidCalendarDate(input.endDate)) {
    errors.endDate = 'La fecha de reapertura no existe en el calendario.';
  }
  if (startAt <= now) {
    errors.startDate = 'El inicio del cierre debe ser una fecha y hora futuras.';
  }
  if (endAt <= startAt) {
    errors.endDate = 'La reapertura debe ser posterior al inicio.';
  }

  const mainStreet = normalize(input.mainStreet).toLocaleLowerCase();
  const tramo = [
    input.mainStreet,
    input.limitStreetA,
    input.limitStreetB,
  ].map((street) => normalize(street).toLocaleLowerCase());
  if (new Set(tramo).size !== tramo.length) {
    errors.limitStreetB = 'Las tres vías del tramo deben ser distintas.';
  }

  const detourStreets = normalize(input.alternativeRoute)
    .split(',')
    .map((street) => normalize(street).toLocaleLowerCase());
  if (detourStreets.includes(mainStreet)) {
    errors.alternativeRoute = 'El desvío no puede incluir la vía principal.';
  }

  if (input.folio.length > 20) {
    errors.folio = 'El folio no puede superar 20 caracteres.';
  }
  if (normalize(input.mainStreet).length > 256) {
    errors.mainStreet = 'La vía principal no puede superar 256 caracteres.';
  }
  if (normalize(input.limitStreetA).length > 150) {
    errors.limitStreetA = 'La vía límite no puede superar 150 caracteres.';
  }
  if (normalize(input.limitStreetB).length > 150) {
    errors.limitStreetB = 'La vía límite no puede superar 150 caracteres.';
  }

  if (
    input.latitude === null ||
    input.longitude === null ||
    !Number.isFinite(input.latitude) ||
    !Number.isFinite(input.longitude) ||
    input.latitude < ATLIXCO_BOUNDS.minLatitude ||
    input.latitude > ATLIXCO_BOUNDS.maxLatitude ||
    input.longitude < ATLIXCO_BOUNDS.minLongitude ||
    input.longitude > ATLIXCO_BOUNDS.maxLongitude
  ) {
    errors.latitude = 'Selecciona una ubicación válida dentro de Atlixco.';
  }

  return {
    errors,
    startAt: Object.keys(errors).length === 0 ? startAt : null,
    endAt: Object.keys(errors).length === 0 ? endAt : null,
  };
}
