import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ensurePersonalOrganization,
  type PersonalOrganizationTransaction,
} from "../src/lib/personal-organization";

describe("ensurePersonalOrganization", () => {
  it("creates a deterministic personal workspace and owner membership", async () => {
    const organizations: Array<{ name: string; slug: string }> = [];
    const memberships: Array<{
      userId: string;
      organizationId: string;
      role: "OWNER";
    }> = [];
    const transaction: PersonalOrganizationTransaction = {
      membership: {
        findFirst: async () => null,
        upsert: async ({ create }) => {
          memberships.push(create);
          return create;
        },
      },
      organization: {
        upsert: async ({ create }) => {
          organizations.push(create);
          return { id: "org-1" };
        },
      },
    };

    await ensurePersonalOrganization(transaction, {
      id: "user-1",
      name: "Rohan Ranjan",
      email: "rohan@example.com",
    });

    assert.deepEqual(organizations, [
      { name: "Rohan Ranjan's Workspace", slug: "personal-user-1" },
    ]);
    assert.deepEqual(memberships, [
      { userId: "user-1", organizationId: "org-1", role: "OWNER" },
    ]);
  });

  it("does not create another workspace when a membership already exists", async () => {
    let writes = 0;
    const transaction: PersonalOrganizationTransaction = {
      membership: {
        findFirst: async () => ({ id: "membership-1" }),
        upsert: async () => {
          writes += 1;
          return {};
        },
      },
      organization: {
        upsert: async () => {
          writes += 1;
          return { id: "org-1" };
        },
      },
    };

    await ensurePersonalOrganization(transaction, { id: "user-1" });

    assert.equal(writes, 0);
  });
});
