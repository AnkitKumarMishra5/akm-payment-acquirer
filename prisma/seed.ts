import { PrismaClient } from '@prisma/client'
import 'dotenv/config'

const prisma = new PrismaClient()

async function main() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE merchants, ledger_transactions, trace_events RESTART IDENTITY CASCADE
  `)

  await prisma.merchant.create({
    data: {
      id: 'mer_akment',
      mid: 'MID-4471002938',
      name: 'AKM Enterprises',
      interchangeBps: 75,
      currency: 'USD',
    },
  })

  console.log('Acquirer seeded: 1 merchant (MID-4471002938, AKM Enterprises, USD, 75bps)')
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
