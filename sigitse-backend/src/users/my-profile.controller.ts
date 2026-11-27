import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import { UsersService } from './users.service';

type AuthenticatedRequest = Request & { user: { userId: number; role: Role } };

@Controller('users/me')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMINISTRADO')
export class MyProfileController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  getProfile(@Req() request: AuthenticatedRequest) {
    return this.usersService.getMyProfile(request.user.userId);
  }

  @Patch()
  updateProfile(
    @Body() dto: UpdateMyProfileDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.updateMyProfile(request.user.userId, dto);
  }
}
