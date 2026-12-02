import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { Prisma } from '@/lib/generated/prisma';
import { prisma } from '@/lib/prisma';
import { isUserActiveOrSuspensionExpired } from '@/lib/user-status';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function POST(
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
        { error: 'Inicia sesión para denunciar un reporte.' },
        { status: 401 }
      );
    }

    const user = await prisma.users.findUnique({
      where: { clerk_id: clerkId },
      select: {
        id: true,
        role: true,
        status: true,
        suspended_until: true,
      },
    });
    if (!user) {
      return NextResponse.json(
        { error: 'Tu usuario todavía no está sincronizado.' },
        { status: 404 }
      );
    }
    if (!isUserActiveOrSuspensionExpired(user)) {
      return NextResponse.json(
        { error: 'Tu cuenta no puede denunciar actualmente.' },
        { status: 403 }
      );
    }
    if (user.role !== 'CIUDADANO') {
      return NextResponse.json(
        { error: 'Solo los usuarios ciudadanos pueden denunciar.' },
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
    if (!isObject(payload)) {
      return NextResponse.json(
        { error: 'El cuerpo de la solicitud no es válido.' },
        { status: 400 }
      );
    }
    const reason = payload.reason;
    if (
      typeof reason !== 'string' ||
      reason.trim().length === 0 ||
      reason.trim().length > 500
    ) {
      return NextResponse.json(
        { error: 'Escribe un motivo de hasta 500 caracteres.' },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const report = await tx.reports.findUnique({
          where: { id: reportId },
          select: { id: true, user_id: true, report_type: true },
        });
        if (!report || report.report_type !== 'CIUDADANO') {
          return { kind: 'not-found' as const };
        }
        if (report.user_id === user.id) {
          return { kind: 'self-report' as const };
        }

        const existingReport = await tx.denuncias.findFirst({
          where: {
            reporter_user_id: user.id,
            reported_report_id: report.id,
          },
          select: { id: true },
        });
        if (existingReport) {
          return { kind: 'duplicate' as const };
        }

        await tx.$executeRaw`
          INSERT INTO [social].[Denuncias]
            ([reporter_user_id], [reported_user_id], [reported_report_id], [reason])
          VALUES
            (${user.id}, ${report.user_id}, ${report.id}, ${reason.trim()})
        `;
        return { kind: 'created' as const };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    if (result.kind === 'not-found') {
      return NextResponse.json(
        { error: 'El reporte ciudadano solicitado no existe.' },
        { status: 404 }
      );
    }
    if (result.kind === 'self-report') {
      return NextResponse.json(
        { error: 'No puedes denunciar tu propio reporte.' },
        { status: 403 }
      );
    }
    if (result.kind === 'duplicate') {
      return NextResponse.json(
        { error: 'Ya denunciaste este reporte.' },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { message: 'La denuncia del reporte y de su autor fue registrada.' },
      { status: 201 }
    );
  } catch (error) {
    console.error('[POST /reports/:reportId/denuncias] Error recording report:', error);
    return NextResponse.json(
      { error: 'No se pudo registrar la denuncia.' },
      { status: 500 }
    );
  }
}
