import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { ensurePersonalOrganization } from "@/lib/personal-organization";

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  adapter: PrismaAdapter(prisma),
  providers: [GitHub],
  session: { strategy: "database" },
  pages: { signIn: "/sign-in" },
  callbacks: {
    async signIn({ user }) {
      const userId = user.id;
      if (!userId) return false;

      const persistedUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true },
      });
      if (persistedUser) {
        await prisma.$transaction((transaction) =>
          ensurePersonalOrganization(transaction, persistedUser),
        );
      }
      return true;
    },
    session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
      }
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      const userId = user.id;
      if (!userId) throw new Error("Cannot provision a workspace without a persisted user ID.");
      await prisma.$transaction((transaction) =>
        ensurePersonalOrganization(transaction, {
          id: userId,
          name: user.name,
          email: user.email,
        }),
      );
    },
  },
});
