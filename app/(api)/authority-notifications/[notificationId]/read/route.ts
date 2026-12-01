import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ notificationId: string }> }
) {
  try {
    const { notificationId } = await params;
    if (!UUID_PATTERN.test(notificationId)) {
      return NextResponse.json(
        { error: 'El identificador de notificación no es válido.' },
        { status: 400 }
      );
    }

    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json(
        { error: 'Inicia sesión como autoridad para abrir la notificación.' },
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
    if (user?.role !== 'AUTORIDAD' || !authority?.is_verified) {
      return NextResponse.json(
        { error: 'Esta función es exclusiva para autoridades verificadas.' },
        { status: 403 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const notification = await tx.authorityNotifications.findFirst({
        where: {
          id: notificationId,
          Reports: {
            is: {
              report_type: 'CIUDADANO',
              status: 'Reportado',
              expires_at: { gt: new Date() },
            },
          },
        },
        select: { id: true, is_read: true },
      });

      if (!notification) return { kind: 'not-found' as const };

      if (!notification.is_read) {
        await tx.authorityNotifications.update({
          where: { id: notification.id },
          data: {
            is_read: true,
            read_by_authority_id: authority.id,
            read_at: new Date(),
          },
        });
      }

      return { kind: 'success' as const };
    });

    if (result.kind === 'not-found') {
      return NextResponse.json(
        { error: 'El reporte ya no está disponible para revisión.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ isRead: true }, { status: 200 });
  } catch (error) {
    console.error('[PATCH /authority-notifications/:id/read] Error marking notification read:', error);
    return NextResponse.json(
      { error: 'No se pudo abrir la notificación.' },
      { status: 500 }
    );
  }
}
