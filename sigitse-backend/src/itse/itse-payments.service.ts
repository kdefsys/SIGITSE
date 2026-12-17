import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PaymentStatus, Prisma, RequestStatus, Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { limaDate } from './business-calendar';
import { AnnulPaymentDto } from './dto/annul-payment.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { buildRequestAccessWhere } from './itse-access.helper';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import { getProcedureFee } from './payment-catalog';

@Injectable()
export class ItsePaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
  ) {}

  async registerPayment(
    itseRequestId: number,
    dto: CreatePaymentDto,
    userId: number,
    role: Role,
    idempotencyKey?: string,
  ) {
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException('No tienes permiso para registrar pagos.');
    }
    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(itseRequestId, userId, role),
      select: { id: true, status: true, procedureCode: true },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const explicitReceipt = dto.receiptNumber?.trim() || null;

    const paymentDate = dto.paymentDate
      ? new Date(dto.paymentDate)
      : new Date();
    if (Number.isNaN(paymentDate.getTime())) {
      throw new BadRequestException('Ingresa una fecha de pago válida.');
    }

    const normalizedKey = idempotencyKey?.trim() || null;
    if (normalizedKey) {
      const existingByKey = await this.prisma.payment.findFirst({
        where: { itseRequestId, idempotencyKey: normalizedKey },
      });
      if (existingByKey) {
        const sameReceipt =
          !explicitReceipt || existingByKey.receiptNumber === explicitReceipt;
        const sameDate =
          !dto.paymentDate ||
          existingByKey.paymentDate.toISOString().slice(0, 10) ===
            paymentDate.toISOString().slice(0, 10);
        if (sameReceipt && sameDate) {
          return existingByKey;
        }
        throw new UnprocessableEntityException(
          'La clave de idempotencia ya fue usada con datos distintos.',
        );
      }
    }

    if (request.status !== RequestStatus.PENDIENTE_PAGO) {
      throw new ConflictException(
        'El pago solo se registra después de que el funcionario clasifique el riesgo como Bajo o Medio y antes de presentar la solicitud.',
      );
    }

    const procedureCode = request.procedureCode;
    if (!procedureCode) {
      throw new ConflictException(
        'La solicitud aún no tiene una clasificación de riesgo vigente.',
      );
    }

    const activePayment = await this.prisma.payment.findFirst({
      where: { itseRequestId, status: PaymentStatus.REGISTRADO },
      select: { id: true },
    });
    if (activePayment) {
      throw new ConflictException(
        'La solicitud ya tiene un pago registrado vigente. Anúlalo antes de registrar otro.',
      );
    }

    const receiptNumber =
      explicitReceipt ??
      `SIM-${limaDate(paymentDate).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const fee = getProcedureFee(procedureCode);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const payment = await transaction.payment.create({
          data: {
            receiptNumber,
            amount: fee.amount,
            procedureCode,
            status: PaymentStatus.REGISTRADO,
            paymentDate,
            idempotencyKey: normalizedKey,
            itseRequestId,
          },
        });
        await this.requestStatusSubject.notify({
          transaction,
          requestId: itseRequestId,
          actorId: userId,
          action: HISTORY_ACTION.PAYMENT_REGISTERED,
          description: `Pago simulado registrado (${fee.displayCode}, S/ ${fee.amount.toFixed(2)}, comprobante ${receiptNumber}).`,
        });
        return payment;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'El número de comprobante ya está registrado o la solicitud ya tiene un pago vigente.',
        );
      }
      throw error;
    }
  }

  async annulPayment(
    itseRequestId: number,
    paymentId: number,
    dto: AnnulPaymentDto,
    userId: number,
    role: Role,
    idempotencyKey?: string,
  ) {
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException(
        'Solo el administrado propietario puede anular el pago.',
      );
    }
    const normalizedKey = idempotencyKey?.trim();
    if (!normalizedKey) {
      throw new BadRequestException(
        'Debes enviar el encabezado Idempotency-Key para anular el pago.',
      );
    }
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException(
        'Debes indicar el motivo de la anulación.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(itseRequestId, userId, role),
      select: { id: true, status: true },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, itseRequestId },
    });
    if (!payment) {
      throw new NotFoundException('Pago no encontrado.');
    }

    if (payment.annulmentIdempotencyKey === normalizedKey) {
      if (payment.annulmentReason === reason) {
        return payment;
      }
      throw new UnprocessableEntityException(
        'La clave de idempotencia ya fue usada con otro motivo de anulación.',
      );
    }

    if (request.status !== RequestStatus.PENDIENTE_PAGO) {
      throw new ConflictException(
        'No se puede anular el pago fuera del estado pendiente de pago.',
      );
    }
    if (payment.status === PaymentStatus.ANULADO) {
      throw new ConflictException('El pago ya fue anulado.');
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const updated = await transaction.payment.update({
          where: { id: paymentId },
          data: {
            status: PaymentStatus.ANULADO,
            annulledAt: new Date(),
            annulmentReason: reason,
            annulmentIdempotencyKey: normalizedKey,
          },
        });
        await this.requestStatusSubject.notify({
          transaction,
          requestId: itseRequestId,
          actorId: userId,
          action: HISTORY_ACTION.PAYMENT_ANNULLED,
          description: `Pago simulado anulado (comprobante ${payment.receiptNumber}). Motivo: ${reason}`,
        });
        return updated;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'La anulación ya fue registrada con esa clave.',
        );
      }
      throw error;
    }
  }
}
