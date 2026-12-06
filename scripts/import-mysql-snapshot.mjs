import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';

const { Client } = pg;

function normalizeRow(row) {
  return {
    area_id: String(row.area_id ?? '').trim().toUpperCase(),
    area_no: Number(row.area_no),
    ancestor: row.ancestor == null ? '' : String(row.ancestor),
    descendant: row.descendant == null ? '' : String(row.descendant),
    bill: row.bill == null ? 0 : Number(row.bill),
    phone: row.phone == null ? '' : String(row.phone),
    remark: row.remark == null ? '' : String(row.remark),
  };
}

function rowHash(row) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        row.area_id,
        row.area_no,
        row.ancestor,
        row.descendant,
        row.bill,
        row.phone,
        row.remark,
      ]),
    )
    .digest('hex');
}

function summarize(rows) {
  const byZone = new Map();
  let grandTotal = 0;
  for (const r of rows) {
    const entry = byZone.get(r.area_id) ?? { count: 0, empty: 0, sum: 0 };
    entry.count += 1;
    if (r.descendant.trim() === '') entry.empty += 1;
    entry.sum += r.bill;
    grandTotal += r.bill;
    byZone.set(r.area_id, entry);
  }
  const zones = Object.fromEntries(
    [...byZone.entries()].sort(([a], [b]) => a.localeCompare(b)),
  );
  return { totalRows: rows.length, grandTotal, zones };
}

async function main() {
  const snapshotPath = process.argv[2];
  if (!snapshotPath) {
    console.error('Usage: node scripts/import-mysql-snapshot.mjs <snapshot.json>');
    process.exit(1);
  }

  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }

  const rawRows = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const sourceRows = rawRows.map(normalizeRow).sort((a, b) => {
    const idCmp = a.area_id.localeCompare(b.area_id);
    return idCmp !== 0 ? idCmp : a.area_no - b.area_no;
  });

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    await client.query('BEGIN');
    for (const r of sourceRows) {
      await client.query(
        `INSERT INTO areas (area_id, area_no, ancestor, descendant, bill, phone, remark, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (area_id, area_no) DO UPDATE SET
           ancestor = EXCLUDED.ancestor,
           descendant = EXCLUDED.descendant,
           bill = EXCLUDED.bill,
           phone = EXCLUDED.phone,
           remark = EXCLUDED.remark,
           updated_at = NOW()`,
        [r.area_id, r.area_no, r.ancestor, r.descendant, r.bill, r.phone, r.remark],
      );
    }
    await client.query('COMMIT');

    const { rows: pgRawRows } = await client.query(
      `SELECT area_id, area_no, ancestor, descendant, bill, phone, remark
       FROM areas
       ORDER BY area_id ASC, area_no ASC`,
    );
    const targetRows = pgRawRows.map(normalizeRow);

    const srcSummary = summarize(sourceRows);
    const dstSummary = summarize(targetRows);

    const srcMap = new Map(
      sourceRows.map((r) => [`${r.area_id}#${r.area_no}`, rowHash(r)]),
    );
    const dstMap = new Map(
      targetRows.map((r) => [`${r.area_id}#${r.area_no}`, rowHash(r)]),
    );

    const mismatches = [];
    for (const [key, hash] of srcMap.entries()) {
      if (dstMap.get(key) !== hash) {
        mismatches.push(`MISMATCH_OR_MISSING:${key}`);
      }
    }
    for (const key of dstMap.keys()) {
      if (!srcMap.has(key)) {
        mismatches.push(`EXTRA_IN_TARGET:${key}`);
      }
    }

    const report = {
      parityOk:
        srcSummary.totalRows === dstSummary.totalRows &&
        srcSummary.grandTotal === dstSummary.grandTotal &&
        JSON.stringify(srcSummary.zones) === JSON.stringify(dstSummary.zones) &&
        mismatches.length === 0,
      source: srcSummary,
      target: dstSummary,
      mismatchCount: mismatches.length,
      mismatches: mismatches.slice(0, 20),
    };

    console.log(JSON.stringify(report, null, 2));
    if (!report.parityOk) {
      process.exit(1);
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

await main();
