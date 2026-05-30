import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const DEFAULT_BUCKETS = [
  { name: "Backlog", color: "#94a3b8", order: 0, isDone: false },
  { name: "To Do", color: "#3b82f6", order: 1, isDone: false },
  { name: "In Progress", color: "#f59e0b", order: 2, isDone: false },
  { name: "Review", color: "#8b5cf6", order: 3, isDone: false },
  { name: "Completed", color: "#22c55e", order: 4, isDone: true },
];

async function main() {
  const adminPassword = await bcrypt.hash("admin123", 12);

  const admin = await prisma.user.upsert({
    where: { email: "admin@teamshub.local" },
    update: {},
    create: {
      email: "admin@teamshub.local",
      password: adminPassword,
      name: "Admin",
      role: "ADMIN",
    },
  });

  const bucketCount = await prisma.ticketBucket.count();
  if (bucketCount === 0) {
    for (const b of DEFAULT_BUCKETS) {
      await prisma.ticketBucket.create({ data: b });
    }
    console.log("Created default ticket buckets");
  }

  const defaultBucket = await prisma.ticketBucket.findFirst({
    where: { isDone: false },
    orderBy: { order: "asc" },
  });

  const unassigned = await prisma.ticket.findMany({ where: { bucketId: null } });
  for (let i = 0; i < unassigned.length; i++) {
    const ticket = unassigned[i];
    const doneBucket = await prisma.ticketBucket.findFirst({ where: { isDone: true } });
    const targetBucket =
      ticket.status === "CLOSED" || ticket.status === "RESOLVED"
        ? doneBucket ?? defaultBucket
        : defaultBucket;

    if (targetBucket) {
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { bucketId: targetBucket.id, position: i },
      });
    }
  }

  console.log("Seeded admin user:");
  console.log("  Email: admin@teamshub.local");
  console.log("  Password: admin123");
  console.log("  ID:", admin.id);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
