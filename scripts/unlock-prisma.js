// scripts/unlock-prisma.js
// Safeguard for serverless Postgres (Neon / Supabase):
// Clears any orphaned advisory locks (72707369) left by previous interrupted migrations.

const { Client } = require('pg');
try { require('dotenv').config(); } catch (_) {}

async function unlockPrisma() {
  const rawUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!rawUrl) {
    return;
  }

  // Always use direct unpooled connection
  const directUrl = rawUrl.includes('-pooler.')
    ? rawUrl.replace('-pooler.', '.')
    : rawUrl;

  const client = new Client({
    connectionString: directUrl,
    connectionTimeoutMillis: 5000,
  });

  try {
    await client.connect();
    
    // Terminate any stale session holding Prisma's migration advisory lock
    const res = await client.query(`
      SELECT pg_terminate_backend(pid) 
      FROM pg_locks 
      WHERE objid = 72707369 AND pid <> pg_backend_pid();
    `);

    if (res.rowCount && res.rowCount > 0) {
      console.log(`[unlock-prisma] Released ${res.rowCount} stale advisory lock session(s).`);
    } else {
      console.log('[unlock-prisma] No stale advisory locks found.');
    }

    await client.end();
  } catch (err) {
    // Non-fatal: if this fails, log warning and let prisma migrate attempt normally
    console.warn('[unlock-prisma] Note:', err.message);
    try { await client.end(); } catch (_) {}
  }
}

unlockPrisma();
