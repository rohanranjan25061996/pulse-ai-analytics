export interface PersonalOrganizationTransaction {
  membership: {
    findFirst(args: {
      where: { userId: string };
      select: { id: true };
    }): Promise<{ id: string } | null>;
    upsert(args: {
      where: { userId_organizationId: { userId: string; organizationId: string } };
      create: { userId: string; organizationId: string; role: "OWNER" };
      update: Record<string, never>;
    }): Promise<unknown>;
  };
  organization: {
    upsert(args: {
      where: { slug: string };
      create: { name: string; slug: string };
      update: Record<string, never>;
    }): Promise<{ id: string }>;
  };
}

export interface AuthenticatedUserIdentity {
  id: string;
  name?: string | null;
  email?: string | null;
}

export async function ensurePersonalOrganization(
  transaction: PersonalOrganizationTransaction,
  user: AuthenticatedUserIdentity,
) {
  const membership = await transaction.membership.findFirst({
    where: { userId: user.id },
    select: { id: true },
  });
  if (membership) return;

  const displayName = user.name?.trim() || user.email?.split("@")[0] || "Personal";
  const slug = `personal-${user.id}`;
  const organization = await transaction.organization.upsert({
    where: { slug },
    create: { name: `${displayName}'s Workspace`, slug },
    update: {},
  });

  await transaction.membership.upsert({
    where: {
      userId_organizationId: {
        userId: user.id,
        organizationId: organization.id,
      },
    },
    create: {
      userId: user.id,
      organizationId: organization.id,
      role: "OWNER",
    },
    update: {},
  });
}
