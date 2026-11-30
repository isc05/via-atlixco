import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  OFFICIAL_CLOSURE_CATEGORIES,
  validateOfficialClosure,
  type OfficialClosureInput,
} from '@/lib/official-closure-language';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function getCoordinate(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

async function getVerifiedAuthority(clerkId: string) {
  const user = await prisma.users.findUnique({
    where: { clerk_id: clerkId },
    select: {
      Authorities: {
        select: {
          id: true,
          is_verified: true,
          can_schedule_alerts: true,
        },
      },
    },
  });

  if (!user?.Authorities || !user.Authorities.is_verified) {
    return null;
  }

  return user.Authorities;
}

export async function GET() {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json(
        { error: 'Inicia sesión para consultar los cierres oficiales.' },
        { status: 401 }
      );
    }

    const authority = await getVerifiedAuthority(clerkId);
    if (!authority) {
      return NextResponse.json(
        { error: 'Esta función es exclusiva para autoridades verificadas.' },
        { status: 403 }
      );
    }

    const closures = await prisma.officialReports.findMany({
      where: { authority_id: authority.id },
      orderBy: { created_at: 'desc' },
      include: {
        IncidentTypes: { select: { name: true } },
      },
    });

    return NextResponse.json(
      {
        canScheduleClosures: authority.can_schedule_alerts,
        closures: closures.map((closure) => ({
          id: closure.id,
          folio: closure.folio,
          streetName: closure.street_name,
          betweenStreet1: closure.between_street_1,
          betweenStreet2: closure.between_street_2,
          latitude: Number(closure.latitude),
          longitude: Number(closure.longitude),
          category: closure.IncidentTypes.name,
          scheduledStartAt: closure.scheduled_start_at.toISOString(),
          scheduledEndAt: closure.scheduled_end_at.toISOString(),
          impactLevel: closure.impact_level,
          alternativeRoute: closure.alternative_route,
          affectedTransport: closure.affected_transport,
          status: closure.status === 'Reportado' ? 'Notificado' : closure.status,
          createdAt: closure.created_at.toISOString(),
        })),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('[GET /official-reports] Error fetching official closures:', error);
    return NextResponse.json(
      { error: 'No se pudieron consultar los cierres oficiales.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json(
        { error: 'Inicia sesión para programar un cierre oficial.' },
        { status: 401 }
      );
    }

    const authority = await getVerifiedAuthority(clerkId);
    if (!authority || !authority.can_schedule_alerts) {
      return NextResponse.json(
        { error: 'No cuentas con permiso para programar cierres oficiales.' },
        { status: 403 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'La solicitud no contiene JSON válido.' },
        { status: 400 }
      );
    }

    if (!isObject(body)) {
      return NextResponse.json(
        { error: 'Los datos del cierre oficial no son válidos.' },
        { status: 400 }
      );
    }

    const input: OfficialClosureInput = {
      folio: getString(body.folio),
      mainStreet: getString(body.mainStreet),
      limitStreetA: getString(body.limitStreetA),
      limitStreetB: getString(body.limitStreetB),
      incidentTypeCode: getString(body.incidentTypeCode),
      startDate: getString(body.startDate),
      startTime: getString(body.startTime),
      endDate: getString(body.endDate),
      endTime: getString(body.endTime),
      impactLevel: getString(body.impactLevel),
      alternativeRoute: getString(body.alternativeRoute),
      latitude: getCoordinate(body.latitude),
      longitude: getCoordinate(body.longitude),
    };

    const incidentTypes = await prisma.incidentTypes.findMany({
      where: {
        available_for: { in: ['AUTORIDAD', 'AMBOS'] },
        code: { in: Object.keys(OFFICIAL_CLOSURE_CATEGORIES) },
      },
      select: { id: true, code: true, name: true },
    });
    const validIncidentTypeCodes = new Set(
      incidentTypes.map(({ code }) => code)
    );
    const validation = validateOfficialClosure(input, validIncidentTypeCodes);

    if (Object.keys(validation.errors).length > 0 || !validation.startAt || !validation.endAt) {
      return NextResponse.json(
        {
          error: 'Corrige los campos indicados antes de programar el cierre.',
          errors: validation.errors,
        },
        { status: 400 }
      );
    }
    if (input.latitude === null || input.longitude === null) {
      return NextResponse.json(
        { error: 'Selecciona una ubicación válida dentro de Atlixco.' },
        { status: 400 }
      );
    }

    const incidentType = incidentTypes.find(
      ({ code }) => code === input.incidentTypeCode
    );
    if (!incidentType) {
      return NextResponse.json(
        { error: 'La categoría seleccionada no es válida.' },
        { status: 400 }
      );
    }

    const existingFolio = await prisma.officialReports.findUnique({
      where: { folio: input.folio.trim().normalize('NFC') },
      select: { id: true },
    });
    if (existingFolio) {
      return NextResponse.json(
        { error: 'Ya existe un cierre oficial con ese folio.', field: 'folio' },
        { status: 409 }
      );
    }

    const closure = await prisma.officialReports.create({
      data: {
        authority_id: authority.id,
        folio: input.folio.trim().normalize('NFC'),
        street_name: input.mainStreet.trim().normalize('NFC'),
        between_street_1: input.limitStreetA.trim().normalize('NFC'),
        between_street_2: input.limitStreetB.trim().normalize('NFC'),
        latitude: input.latitude,
        longitude: input.longitude,
        incident_type_id: incidentType.id,
        scheduled_start_at: validation.startAt,
        scheduled_end_at: validation.endAt,
        impact_level: input.impactLevel.trim().normalize('NFC'),
        alternative_route: input.alternativeRoute.trim().normalize('NFC'),
        affected_transport: 'Ninguna',
        status: 'Notificado',
      },
    });

    return NextResponse.json(
      {
        id: closure.id,
        folio: closure.folio,
        category: incidentType.name,
        status: closure.status,
      },
      { status: 201 }
    );
  } catch (error) {
    if (
      isObject(error) &&
      error.code === 'P2002'
    ) {
      return NextResponse.json(
        { error: 'Ya existe un cierre oficial con ese folio.', field: 'folio' },
        { status: 409 }
      );
    }

    console.error('[POST /official-reports] Error creating official closure:', error);
    return NextResponse.json(
      { error: 'No se pudo programar el cierre oficial.' },
      { status: 500 }
    );
  }
}
