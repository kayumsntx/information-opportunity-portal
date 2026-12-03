import 'dotenv/config';
import * as argon2 from 'argon2';
import mongoose from 'mongoose';
import { SystemRole } from '../src/auth/constants/rbac.constants.js';
import { AccountStatus } from '../src/database/enums.js';
import { Role, RoleSchema, User, UserSchema } from '../src/database/schemas/auth.schema.js';

async function bootstrapAdmin() {
  const email = (process.argv[2] || process.env.SUPER_ADMIN_EMAIL)?.trim().toLowerCase();
  const password = process.argv[3] || process.env.SUPER_ADMIN_PASSWORD;

  if (!email || !password) {
    console.error('❌ Usage:');
    console.error('   tsx scripts/bootstrap-admin.ts <email> <password>');
    console.error('   OR provide SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD environment variables.');
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('❌ Password must be at least 8 characters long.');
    process.exit(1);
  }

  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/infoportdb';
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

  try {
    console.log(`🔐 Bootstrapping Super Admin for email: ${email}`);

    const RoleModel = mongoose.models[Role.name] || mongoose.model(Role.name, RoleSchema);
    const UserModel = mongoose.models[User.name] || mongoose.model(User.name, UserSchema);

    const superAdminRole = await RoleModel.findOneAndUpdate(
      { name: SystemRole.SUPER_ADMIN },
      {
        $set: { isSystem: true },
        $setOnInsert: {
          name: SystemRole.SUPER_ADMIN,
          description: 'Super Administrator with full platform access',
          permissionIds: [],
        },
      },
      { upsert: true, new: true },
    );

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16,
      timeCost: 3,
      parallelism: 1,
    });

    const existingUser = await UserModel.findOne({ email });

    if (existingUser) {
      await UserModel.updateOne(
        { _id: existingUser._id },
        {
          $set: {
            passwordHash,
            status: AccountStatus.ACTIVE,
            emailVerified: true,
          },
          $addToSet: { roleIds: superAdminRole._id },
        },
      );
      console.log('✅ Existing user updated with new password and SUPER_ADMIN role.');
    } else {
      await UserModel.create({
        email,
        passwordHash,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        emailVerifiedAt: new Date(),
        profile: { displayName: 'Super Admin' },
        roleIds: [superAdminRole._id],
      });
      console.log('✅ New Super Admin user created successfully.');
    }
  } finally {
    await mongoose.disconnect();
  }
}

bootstrapAdmin().catch((error) => {
  console.error('❌ Error bootstrapping Super Admin:', error);
  process.exit(1);
});
