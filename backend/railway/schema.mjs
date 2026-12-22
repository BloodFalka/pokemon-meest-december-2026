import {readFileSync, readdirSync} from 'node:fs';

const migrations = new URL('../drizzle/', import.meta.url);

export function installLegacySchema(database) {
  for (const migration of readdirSync(migrations).filter(file => /^000[0-9]_.*\.sql$/.test(file)).sort()) {
    database.exec(readFileSync(new URL(migration, migrations), 'utf8'));
  }
}

export function tableFields(database, table) {
  return database.prepare('SELECT name, pk FROM pragma_table_info(?) ORDER BY cid').all(table);
}

export function readTable(database, table) {
  const fields = tableFields(database, table);
  const keys = fields.filter(field => field.pk).sort((left, right) => left.pk - right.pk).map(field => field.name);
  if (!keys.length) throw new Error('Cannot verify a table without a primary key: ' + table);
  return database.prepare('SELECT * FROM ' + table + ' ORDER BY ' + keys.join(', '));
}

export const snapshotTables = [
  'catalog', 'catalog_search_cards', 'collector_users', 'collector_auth_limits', 'collector_cards',
  'collector_collection_events', 'collector_scan_batches', 'collector_scan_cache', 'collector_sessions',
  'distribution', 'exchange_rates', 'price_printings', 'price_history',
];

export function checkedTransaction(database, operation) {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    database.exec('COMMIT');
    return result;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
