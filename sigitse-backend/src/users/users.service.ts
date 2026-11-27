import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';

const userListSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const profileSelect = {
  id: true,
  name: true,
  email: true,
  documentType: true,
  documentNumber: true,
  address: true,
  phone: true,
  phoneCountry: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  listUsers() {
    return this.prisma.user.findMany({
      select: userListSelect,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getMyProfile(userId: number) {
    const profile = await this.prisma.user.findUnique({
      where: { id: userId },
      select: profileSelect,
    });
    if (!profile) throw new NotFoundException('No se encontró la cuenta.');
    return profile;
  }

  async updateMyProfile(userId: number, dto: UpdateMyProfileDto) {
    const documentType = dto.documentType.trim().toUpperCase();
    const documentNumber = dto.documentNumber.trim().toUpperCase();
    if (documentType === 'DNI' && !/^\d{8}$/.test(documentNumber)) {
      throw new ConflictException('El DNI debe tener 8 dígitos.');
    }
    if (documentType === 'CE' && !/^[A-Z0-9]{1,20}$/.test(documentNumber)) {
      throw new ConflictException('El CE admite hasta 20 letras o dígitos.');
    }

    try {
      return await this.prisma.user.update({
        where: { id: userId },
        data: {
          name: dto.name.trim(),
          documentType,
          documentNumber,
          address: dto.address.trim(),
          phone: dto.phone.trim(),
          phoneCountry: dto.phoneCountry.trim().toUpperCase(),
        },
        select: profileSelect,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Este documento ya está registrado en otra cuenta.');
      }
      throw error;
    }
  }

  updateRole(userId: number, role: Role, actorUserId: number) {
    if (userId === actorUserId && role !== Role.ADMIN) {
      throw new ForbiddenException('No puedes cambiar tu propio rol de administrador');
    }

    return this.prisma.$transaction(
      async (transaction) => {
        const user = await transaction.user.findUnique({
          where: { id: userId },
          select: { id: true, role: true },
        });

        if (!user) {
          throw new NotFoundException('No se encontró el usuario');
        }

        if (user.role === Role.ADMIN && role !== Role.ADMIN) {
          const adminCount = await transaction.user.count({
            where: { role: Role.ADMIN },
          });

          if (adminCount <= 1) {
            throw new ConflictException('No se puede quitar el rol al último administrador');
          }
        }

        return transaction.user.update({
          where: { id: userId },
          data: { role },
          select: userListSelect,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
