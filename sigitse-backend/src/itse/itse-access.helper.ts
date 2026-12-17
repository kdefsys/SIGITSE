import {
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RequestStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  itseRequestResponseInclude,
  toItseRequestResponseDto,
} from './dto/itse-request-response.dto';

export function buildRequestAccessWhere(id: number, userId: number, role: Role) {
  if (role === Role.ADMIN) {
    throw new ForbiddenException('El administrador solo gestiona cuentas.');
  }
  if (role === Role.FUNCIONARIO) {
    return { id, status: { not: RequestStatus.BORRADOR } };
  }
  if (role === Role.INSPECTOR) {
    return {
      id,
      inspectorId: userId,
      status: { not: RequestStatus.BORRADOR },
    };
  }
  return { id, userId };
}

export async function canAccessItseRequest(
  prisma: PrismaService,
  id: number,
  userId: number,
  role: Role,
): Promise<boolean> {
  const request = await prisma.itseRequest.findFirst({
    where: buildRequestAccessWhere(id, userId, role),
    select: { id: true },
  });
  return request !== null;
}

export async function ensureItseRequestAccess(
  prisma: PrismaService,
  id: number,
  userId: number,
  role: Role,
): Promise<void> {
  if (!(await canAccessItseRequest(prisma, id, userId, role))) {
    throw new NotFoundException('Solicitud no encontrada.');
  }
}

export async function findItseRequestDetail(
  prisma: PrismaService,
  id: number,
  userId: number,
  role: Role,
) {
  const request = await prisma.itseRequest.findFirst({
    where: buildRequestAccessWhere(id, userId, role),
    include: itseRequestResponseInclude,
  });
  if (!request) {
    throw new NotFoundException('Solicitud no encontrada.');
  }
  return toItseRequestResponseDto(request);
}

export function asJsonField(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;
  return value as Prisma.InputJsonValue;
}
