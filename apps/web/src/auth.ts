import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { ensurePersonalOrganization } from "@/lib/personal-organization";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [GitHub],
  session: { strategy: "database" },
  pages: { signIn: "/sign-in" },
  callbacks: {
    async signIn({ user }) {
      const userId = user.id;
      if (!userId) return false;

      await prisma.$transaction((transaction) =>
        ensurePersonalOrganization(transaction, {
          id: userId,
          name: user.name,
          email: user.email,
        }),
      );
      return true;
    },
    session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
      }
      return session;
    },
  },
});
