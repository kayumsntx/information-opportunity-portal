import 'dotenv/config';
import * as argon2 from 'argon2';
import mongoose from 'mongoose';
import {
  ROLE_PERMISSIONS_MAP,
  SYSTEM_PERMISSIONS,
  SystemRole,
} from '../auth/constants/rbac.constants.js';
import { AccountStatus } from './enums.js';
import {
  Permission,
  PermissionSchema,
  Role,
  RoleSchema,
  User,
  UserSchema,
} from './schemas/auth.schema.js';

export async function seedRbacMongo(conn: mongoose.Connection = mongoose.connection) {
  console.log('🌱 Starting MongoDB RBAC seed process...');

  const PermissionModel =
    conn.models[Permission.name] || conn.model(Permission.name, PermissionSchema);
  const RoleModel = conn.models[Role.name] || conn.model(Role.name, RoleSchema);
  const UserModel = conn.models[User.name] || conn.model(User.name, UserSchema);

  // 1. Seed Permissions (Idempotent upsert)
  const permissionIdsByName: Record<string, mongoose.Types.ObjectId> = {};
  for (const perm of SYSTEM_PERMISSIONS) {
    const doc = await PermissionModel.findOneAndUpdate(
      { name: perm.name },
      {
        $set: {
          description: perm.description,
          module: perm.module,
        },
        $setOnInsert: { name: perm.name },
      },
      { upsert: true, new: true },
    );
    permissionIdsByName[perm.name] = doc._id as mongoose.Types.ObjectId;
  }
  console.log(`✅ Seeded ${Object.keys(permissionIdsByName).length} system permissions.`);

  // 2. Seed Roles with Permission ObjectIds (Idempotent upsert)
  const roleDescriptions: Record<SystemRole, string> = {
    [SystemRole.SUPER_ADMIN]: 'Super Administrator with full platform access',
    [SystemRole.CATEGORY_AUTHOR]: 'Category Author with content management permissions',
    [SystemRole.REGISTERED_USER]: 'Standard registered user',
  };

  const roleIdsByName: Record<string, mongoose.Types.ObjectId> = {};
  for (const roleName of Object.values(SystemRole)) {
    const permNames = ROLE_PERMISSIONS_MAP[roleName] || [];
    const permissionIds = permNames
      .map((n) => permissionIdsByName[n])
      .filter(Boolean);

    const roleDoc = await RoleModel.findOneAndUpdate(
      { name: roleName },
      {
        $set: {
          description: roleDescriptions[roleName],
          isSystem: true,
          permissionIds,
        },
        $setOnInsert: { name: roleName },
      },
      { upsert: true, new: true },
    );
    roleIdsByName[roleName] = roleDoc._id as mongoose.Types.ObjectId;
  }
  console.log(`✅ Seeded ${Object.keys(roleIdsByName).length} system roles.`);

  // 3. Secure Super Admin Bootstrap (if env vars provided)
  const adminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SUPER_ADMIN_PASSWORD;

  if (adminEmail && adminPassword) {
    console.log(`🔐 Checking Super Admin bootstrap account (${adminEmail})...`);
    const superAdminRoleId = roleIdsByName[SystemRole.SUPER_ADMIN];
    const existing = await UserModel.findOne({ email: adminEmail });

    if (existing) {
      await UserModel.updateOne(
        { _id: existing._id },
        { $addToSet: { roleIds: superAdminRoleId } },
      );
      console.log(`✅ User '${adminEmail}' verified with SUPER_ADMIN role.`);
    } else {
      const passwordHash = await argon2.hash(adminPassword, {
        type: argon2.argon2id,
        memoryCost: 2 ** 16,
        timeCost: 3,
        parallelism: 1,
      });

      await UserModel.create({
        email: adminEmail,
        passwordHash,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        emailVerifiedAt: new Date(),
        profile: { displayName: 'Super Admin' },
        roleIds: [superAdminRoleId],
      });
      console.log('✅ Super Admin bootstrap account successfully created.');
    }
  } else {
    console.log('ℹ️ No SUPER_ADMIN_EMAIL/PASSWORD provided. Skipping Super Admin bootstrap.');
  }

  console.log('🎉 MongoDB RBAC seed completed successfully.');
}

async function main() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/infoportdb';
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    await seedRbacMongo(mongoose.connection);
  } catch (error) {
    console.error('❌ Error during MongoDB RBAC seed:', error);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  void main();
}
