import { UserRepository } from '../repositories/user.repository';
import { RoleRepository } from '../repositories/role.repository';
import { UserRoleRepository } from '../repositories/user-role.repository';
import { UserError, UserNotFoundError, RoleNotFoundError } from '../errors/user.errors';
import { AssignRoleDto } from '../dto/request/assign-role.dto';
import { UserResponseDto } from '../dto/response/user.response.dto';
import { UserMapper } from '../mappers/user.mapper';
import { UserEvents, UserEventType } from '../events/user.events';
import { logger } from '../../../utils/logger';

export interface RoleActorContext {
  id?: string | null;
  org_id?: string | null;
  roles?: string[];
}

export class UserRoleService {
  private static assertActorAuthority(
    targetUser: any,
    roleName: string | undefined,
    actor?: RoleActorContext | string | null,
  ) {
    if (!actor || typeof actor === 'string') return;
    const actorRoles = (actor.roles || []).map((r) => String(r).toUpperCase());
    const isSuperAdmin = actorRoles.includes('SUPERADMIN') || actorRoles.includes('SUPER_ADMIN');
    if (!isSuperAdmin) {
      if (actor.org_id && targetUser.org_id && targetUser.org_id !== actor.org_id) {
        throw new UserError(
          'Cross-tenant role modification is forbidden',
          403,
          'FORBIDDEN_CROSS_TENANT',
        );
      }
      if (roleName && ['SUPERADMIN', 'SUPER_ADMIN'].includes(roleName.toUpperCase())) {
        throw new UserError(
          'Only SUPERADMIN can assign or remove SUPERADMIN role',
          403,
          'FORBIDDEN_ESCALATION',
        );
      }
    }
  }

  static async assignRole(
    userId: string,
    dto: AssignRoleDto,
    performedBy?: RoleActorContext | string | null,
  ): Promise<UserResponseDto> {
    const user = await UserRepository.findById(userId);
    if (!user) throw new UserNotFoundError(userId);

    const role = await RoleRepository.findById(dto.role_id);
    if (!role) throw new RoleNotFoundError(dto.role_id);

    this.assertActorAuthority(user, role.role_name, performedBy);
    const actorId = typeof performedBy === 'string' ? performedBy : performedBy?.id || null;

    const existing = await UserRoleRepository.find(userId, dto.role_id);
    if (!existing) {
      await UserRoleRepository.assign(userId, dto.role_id, actorId);
      logger.info(`Role ${dto.role_id} assigned to user ${userId}`, {
        userId,
        roleId: dto.role_id,
        performedBy: actorId,
      });

      // Post-commit event emission
      await UserEvents.publish(UserEventType.ROLE_ASSIGNED, {
        userId,
        roleId: dto.role_id,
        performedBy: actorId ? String(actorId) : undefined,
        timestamp: new Date().toISOString(),
      });
    }

    const updatedUser = await UserRepository.findById(userId);
    return UserMapper.toUserResponseDto(updatedUser);
  }

  static async removeRole(
    userId: string,
    roleId: string,
    performedBy?: RoleActorContext | string | null,
  ): Promise<UserResponseDto> {
    const user = await UserRepository.findById(userId);
    if (!user) throw new UserNotFoundError(userId);

    const role = await RoleRepository.findById(roleId);
    this.assertActorAuthority(user, role?.role_name, performedBy);
    const actorId = typeof performedBy === 'string' ? performedBy : performedBy?.id || null;

    const existing = await UserRoleRepository.find(userId, roleId);
    if (existing) {
      await UserRoleRepository.remove(userId, roleId);
      logger.info(`Role ${roleId} removed from user ${userId}`, {
        userId,
        roleId,
        performedBy: actorId,
      });

      // Post-commit event emission
      await UserEvents.publish(UserEventType.ROLE_REMOVED, {
        userId,
        roleId,
        performedBy: actorId ? String(actorId) : undefined,
        timestamp: new Date().toISOString(),
      });
    }

    const updatedUser = await UserRepository.findById(userId);
    return UserMapper.toUserResponseDto(updatedUser);
  }
}
