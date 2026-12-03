import { describe, it, expect, vi } from 'vitest';
import { seedRbacMongo } from '../database/seed.js';
import { SystemRole, SYSTEM_PERMISSIONS } from '../auth/constants/rbac.constants.js';

describe('Seed and Registration RBAC Security', () => {
  it('should be idempotent and not create duplicate roles or permissions on multiple seed runs', async () => {
    const rolesMap = new Map<string, any>();
    const permissionsMap = new Map<string, any>();

    const mockPermissionModel: any = {
      findOneAndUpdate: vi.fn(({ name }, update) => {
        if (permissionsMap.has(name)) {
          const updated = { ...permissionsMap.get(name), ...update.$set };
          permissionsMap.set(name, updated);
          return updated;
        }
        const created = { _id: `perm-${permissionsMap.size + 1}`, name, ...update.$set };
        permissionsMap.set(name, created);
        return created;
      }),
    };

    const mockRoleModel: any = {
      findOneAndUpdate: vi.fn(({ name }, update) => {
        if (rolesMap.has(name)) {
          const updated = { ...rolesMap.get(name), ...update.$set };
          rolesMap.set(name, updated);
          return updated;
        }
        const created = { _id: `role-${rolesMap.size + 1}`, name, ...update.$set };
        rolesMap.set(name, created);
        return created;
      }),
    };

    const mockUserModel: any = {
      findOne: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      updateOne: vi.fn(),
    };

    const mockConn: any = {
      models: {
        Permission: mockPermissionModel,
        Role: mockRoleModel,
        User: mockUserModel,
      },
    };

    await seedRbacMongo(mockConn);
    const rolesCountRun1 = rolesMap.size;
    const permissionsCountRun1 = permissionsMap.size;

    expect(rolesCountRun1).toBe(Object.values(SystemRole).length);
    expect(permissionsCountRun1).toBe(SYSTEM_PERMISSIONS.length);

    await seedRbacMongo(mockConn);
    expect(rolesMap.size).toBe(rolesCountRun1);
    expect(permissionsMap.size).toBe(permissionsCountRun1);
  });
});
