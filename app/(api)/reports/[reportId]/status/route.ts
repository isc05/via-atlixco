import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CitizenReportStatus = 'Confirmado' | 'Falso' | 'Vía Libre';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCitizenReportStatus(value: unknown): value is CitizenReportStatus {
  return value === 'Confirmado' || value === 'Falso' || value === 'Vía Libre';
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ reportId: string }> }
) {
  try {
    const { reportId } = await params;
    if (!UUID_PATTERN.test(reportId)) {
      return NextResponse.json(
        { error: 'El identificador del reporte no es válido.' },
        { status: 400 }
      );
    }

    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json(
        { error: 'Inicia sesión como autoridad para cambiar el estado.' },
        { status: 401 }
      );
    }

    const user = await prisma.users.findUnique({
      where: { clerk_id: clerkId },
      select: {
        role: true,
        Authorities: {
          select: { id: true, is_verified: true },
        },
      },
    });
    const authority = user?.Authorities;
    if (!user) {
      return NextResponse.json(
        { error: 'Tu usuario todavía no está sincronizado.' },
        { status: 404 }
      );
    }
    if (user.role !== 'AUTORIDAD' || !authority?.is_verified) {
      return NextResponse.json(
        { error: 'Esta función es exclusiva para autoridades verificadas.' },
        { status: 403 }
      );
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'El cuerpo de la solicitud no es válido.' },
        { status: 400 }
      );
    }
    if (!isObject(payload) || !isCitizenReportStatus(payload.status)) {
      return NextResponse.json(
        { error: 'El estado solicitado no es válido.' },
        { status: 400 }
      );
    }

    const requestedStatus = payload.status;
    const result = await prisma.$transaction(async (tx) => {
      const [report] = await tx.$queryRaw<
        Array<{
          report_type: string;
          status: string;
          expires_at: Date;
        }>
      >`
        SELECT [report_type], [status], [expires_at]
        FROM [core].[Reports] WITH (UPDLOCK, HOLDLOCK)
        WHERE [id] = ${reportId}
      `;

      if (!report || report.report_type !== 'CIUDADANO') {
        return { kind: 'not-found' as const };
      }

      const now = new Date();
      if (
        ['Reportado', 'Confirmado'].includes(report.status) &&
        report.expires_at <= now
      ) {
        await tx.reports.updateMany({
          where: {
            id: reportId,
            report_type: 'CIUDADANO',
            status: report.status,
            expires_at: { lte: now },
          },
          data: { status: 'Expirado', updated_at: now },
        });
        return { kind: 'expired' as const };
      }

      if (report.status === 'Reportado' && requestedStatus === 'Confirmado') {
        const updated = await tx.reports.updateMany({
          where: {
            id: reportId,
            report_type: 'CIUDADANO',
            status: 'Reportado',
            expires_at: { gt: now },
          },
          data: {
            status: 'Confirmado',
            status_changed_by_authority_id: authority.id,
            status_changed_at: now,
            updated_at: now,
          },
        });
        if (updated.count !== 1) {
          return { kind: 'invalid-transition' as const };
        }

        await tx.reportConfirmations.create({
          data: {
            report_id: reportId,
            authority_id: authority.id,
          },
        });

        return { kind: 'success' as const, status: requestedStatus };
      }

      const isAllowedResolution =
        (report.status === 'Reportado' && requestedStatus === 'Falso') ||
        (report.status === 'Confirmado' && requestedStatus === 'Vía Libre');
      if (!isAllowedResolution) {
        return { kind: 'invalid-transition' as const };
      }

      await tx.$queryRaw`
        EXEC [core].[sp_ResolverReporteCiudadano]
          @report_id = ${reportId},
          @authority_id = ${authority.id},
          @nuevo_status = ${requestedStatus},
          @notes = NULL,
          @resolution_photo_url = NULL,
          @penalizar_autor_falso = 1
      `;

      return { kind: 'success' as const, status: requestedStatus };
    });

    if (result.kind === 'not-found') {
      return NextResponse.json(
        { error: 'El reporte ciudadano solicitado no existe.' },
        { status: 404 }
      );
    }
    if (result.kind === 'expired') {
      return NextResponse.json(
        { error: 'El reporte venció y su estado fue actualizado a Expirado.' },
        { status: 409 }
      );
    }
    if (result.kind === 'invalid-transition') {
      return NextResponse.json(
        { error: 'No se permite ese cambio desde el estado actual.' },
        { status: 409 }
      );
    }

    return NextResponse.json({ status: result.status }, { status: 200 });
  } catch (error) {
    console.error('[PATCH /reports/:reportId/status] Error changing report status:', error);
    return NextResponse.json(
      { error: 'No se pudo cambiar el estado del reporte.' },
      { status: 500 }
    );
  }
}
