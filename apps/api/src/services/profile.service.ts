import { prisma } from "../lib/prisma.js";

/**
 * Idempotently ensures a UserProfile exists for a Better Auth user.
 * Used both by the Better Auth `user.create.after` hook and as lazy recovery.
 */
export async function ensureUserProfile(userId: string, displayName: string) {
  return prisma.userProfile.upsert({
    where: { userId },
    create: {
      userId,
      displayName: displayName.trim() || "QUESTRA User",
    },
    update: {},
  });
}

/**
 * Safely updates allowlisted profile fields (mass-assignment protection).
 */
export async function updateUserProfile(
  userId: string,
  input: { displayName?: string; bio?: string | null },
  fallbackDisplayName = "QUESTRA User"
) {
  await ensureUserProfile(userId, fallbackDisplayName);

  const data: { displayName?: string; bio?: string | null } = {};
  if (input.displayName !== undefined) {
    data.displayName = input.displayName.trim();
  }
  if (input.bio !== undefined) {
    data.bio = input.bio;
  }

  return prisma.userProfile.update({
    where: { userId },
    data,
  });
}
