import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  // Registrar un nuevo administrado / usuario
  async register(registerDto: RegisterDto) {
    const { email, password, name, documentType, documentNumber, address, phone, phoneCountry } = registerDto;
    if (password.length < 12) {
      throw new BadRequestException('La contraseña debe tener al menos 12 caracteres.');
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('La contraseña no puede superar 72 bytes.');
    }

    const normalizedDocumentType = documentType.trim().toUpperCase();
    const normalizedDocumentNumber = documentNumber.trim().toUpperCase();
    if (normalizedDocumentType === 'DNI' && !/^\d{8}$/.test(normalizedDocumentNumber)) {
      throw new BadRequestException('El DNI debe tener 8 dígitos.');
    }
    if (normalizedDocumentType === 'CE' && !/^[A-Z0-9]{1,20}$/.test(normalizedDocumentNumber)) {
      throw new BadRequestException('El CE admite hasta 20 letras o dígitos.');
    }

    // 1. Verificar si el correo ya existe
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('El correo electrónico ya está registrado');
    }

    // 2. Encriptamos la contraseña
    const hashedPassword = await bcrypt.hash(password, 10);

    // 3. Creamos el usuario en la base de datos
    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          email: email.trim().toLowerCase(),
          name: name.trim(),
          password: hashedPassword,
          documentType: normalizedDocumentType,
          documentNumber: normalizedDocumentNumber,
          address: address.trim(),
          phone: phone.trim(),
          phoneCountry: phoneCountry.trim().toUpperCase(),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Este documento ya está registrado en otra cuenta.');
      }
      throw error;
    }

    // 4. Generaramos el Token JWT de sesión
    const token = await this.generateToken(user.id, user.email, user.role);

    return {
      message: 'Usuario registrado exitosamente',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      token,
    };
  }

  // Iniciar sesión
  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    // 1. Buscamos al usuario
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    // 2. Comparamos la contraseña ingresada con el hash guardado
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    // 3. Generamos Token JWT
    const token = await this.generateToken(user.id, user.email, user.role);

    return {
      message: 'Inicio de sesión exitoso',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      token,
    };
  }

  // Método auxiliar para firmar Tokens JWT
  private async generateToken(
    userId: number,
    email: string,
    role: Role,
  ): Promise<{ access_token: string }> {
    const payload = { sub: userId, email, role };
    return {
      access_token: await this.jwtService.signAsync(payload),
    };
  }
}
