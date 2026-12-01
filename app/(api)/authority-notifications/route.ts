import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

async function getVerifiedAuthority(clerkId: string) {
  const user = await prisma.users.findUnique({
    where: { clerk_id: clerkId },
    select: {
      role: true,
      Authorities: {
        select: { id: true, is_verified: true },
      },
    },
  });

  if (
    user?.role !== 'AUTORIDAD' ||
    !user.Authorities?.is_verified
  ) {
    return null;
  }

  return user.Authorities;
}

export async function GET() {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json(
        { error: 'Inicia sesión como autoridad para consultar las notificaciones.' },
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

    const now = new Date();
    const activeReportFilter = {
      Reports: {
        is: {
          report_type: 'CIUDADANO',
          status: 'Reportado',
          expires_at: { gt: now },
        },
      },
    };
    const [notifications, unreadCount] = await Promise.all([
      prisma.authorityNotifications.findMany({
        where: activeReportFilter,
        orderBy: { created_at: 'desc' },
        take: 50,
        select: {
          id: true,
          report_id: true,
          title: true,
          street_name: true,
          is_read: true,
          created_at: true,
          Reports: {
            select: {
              positive_votes: true,
              negative_votes: true,
            },
          },
        },
      }),
      prisma.authorityNotifications.count({
        where: { ...activeReportFilter, is_read: false },
      }),
    ]);

    return NextResponse.json(
      {
        unreadCount,
        notifications: notifications.map((notification) => ({
          id: notification.id,
          reportId: notification.report_id,
          title: notification.title,
          streetName: notification.street_name,
          isRead: notification.is_read,
          createdAt: notification.created_at.toISOString(),
          positiveVotes: notification.Reports.positive_votes,
          negativeVotes: notification.Reports.negative_votes,
        })),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('[GET /authority-notifications] Error loading inbox:', error);
    return NextResponse.json(
      { error: 'No se pudieron consultar las notificaciones de reportes.' },
      { status: 500 }
    );
  }
}
