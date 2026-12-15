import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const DDL = [
  `CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  );`,
  `CREATE TABLE IF NOT EXISTS "SyncState" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "records" TEXT NOT NULL DEFAULT '{}',
    "daily" TEXT NOT NULL DEFAULT '{}',
    "exams" TEXT NOT NULL DEFAULT '[]',
    "favorites" TEXT NOT NULL DEFAULT '{}',
    "learnedChapters" TEXT NOT NULL DEFAULT '{}',
    "activeSessions" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Session_token_key" ON "Session"("token");`,
]

async function main() {
  await prisma.$queryRawUnsafe(`PRAGMA journal_mode = WAL;`)
  await prisma.$executeRawUnsafe(`PRAGMA foreign_keys = ON;`)
  for (const sql of DDL) {
    await prisma.$executeRawUnsafe(sql)
  }
  // 兼容从旧库升级：自动补齐新增列
  const cols = await prisma.$queryRawUnsafe(`PRAGMA table_info("SyncState");`)
  const colNames = new Set(Array.isArray(cols) ? cols.map((c) => c.name) : [])
  if (!colNames.has('learnedChapters')) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "SyncState" ADD COLUMN "learnedChapters" TEXT NOT NULL DEFAULT '{}';`,
    )
  }
  if (!colNames.has('activeSessions')) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "SyncState" ADD COLUMN "activeSessions" TEXT NOT NULL DEFAULT '{}';`,
    )
  }
  console.log('[408Lab] SQLite schema ready.')
}

main()
  .catch((err) => {
    console.error('[408Lab] DB init failed:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
