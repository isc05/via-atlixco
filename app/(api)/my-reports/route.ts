import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json(
        { error: 'Inicia sesión para consultar tus reportes.' },
        { status: 401 }
      );
    }

    const user = await prisma.users.findUnique({
      where: { clerk_id: clerkId },
      select: {
        id: true,
        role: true,
        Authorities: { select: { id: true } },
      },
    });
    if (!user) {
      return NextResponse.json(
        { error: 'Tu usuario todavía no está sincronizado.' },
        { status: 404 }
      );
    }
    if (user.role !== 'CIUDADANO' || user.Authorities) {
      return NextResponse.json(
        { error: 'El historial de reportes ciudadanos es exclusivo para ciudadanos.' },
        { status: 403 }
      );
    }

    const [reports, incidentTypes] = await Promise.all([
      prisma.reports.findMany({
        where: {
          user_id: user.id,
          report_type: 'CIUDADANO',
        },
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          title: true,
          street_name: true,
          status: true,
          created_at: true,
          IncidentTypes: {
            select: { id: true, name: true },
          },
          UserActionLogs: {
            where: { user_id: user.id },
            select: { points_awarded: true },
          },
        },
      }),
      prisma.incidentTypes.findMany({
        where: { available_for: { in: ['CIUDADANO', 'AMBOS'] } },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ]);

    return NextResponse.json(
      {
        reports: reports.map((report) => ({
          id: report.id,
          title: report.title,
          reportTypeId: report.IncidentTypes.id,
          reportTypeName: report.IncidentTypes.name,
          streetName: report.street_name,
          status: report.status,
          createdAt: report.created_at.toISOString(),
          actionPointsAwarded:
            report.UserActionLogs.length > 0
              ? report.UserActionLogs.reduce(
                  (total, action) => total + action.points_awarded,
                  0
                )
              : null,
        })),
        reportTypes: incidentTypes.map(({ id, name }) => ({ id, name })),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('[GET /my-reports] Error fetching citizen report history:', error);
    return NextResponse.json(
      { error: 'No se pudo consultar tu historial de reportes.' },
      { status: 500 }
    );
  }
}
