export const USER_ROLES = [
  "Super Admin",
  "Platform Admin",
  "Company Owner",
  "Company Manager",
  "Judge",
  "Participant",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export type ResourceScope =
  | { type: "platform" }
  | { type: "organization"; organizationId: string }
  | { type: "competition"; competitionId: string };
