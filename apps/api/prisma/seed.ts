import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const organization = await prisma.organization.upsert({
    where: { slug: "studio" },
    update: {},
    create: { name: "Studio Workspace", slug: "studio" },
  });

  await prisma.project.upsert({
    where: {
      organizationId_slug: { organizationId: organization.id, slug: "demo-product" },
    },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Demo Product",
      slug: "demo-product",
    },
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
