import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {backup, DatabaseSync} from 'node:sqlite';
import {checkedTransaction} from './schema.mjs';

const shareMigration = new URL('../drizzle/0011_collector_collection_shares.sql', import.meta.url);

export async function migrateCollectionShares(filename) {
  const database = new DatabaseSync(filename);
  try {
    if (database.prepare('PRAGMA user_version').get().user_version !== 10) {
      throw new Error('The Railway volume needs a verified collector database');
    }
    if (database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'collector_collection_shares'").get()) return;
    const sql = readFileSync(shareMigration, 'utf8');
    const backupDir = mkdtempSync(join(dirname(filename), 'before-collection-shares-'));
    try {
      const backupFile = join(backupDir, 'collector.sqlite');
      await backup(database, backupFile);
      const copy = new DatabaseSync(backupFile);
      try {
        copy.exec('PRAGMA foreign_keys = ON; SAVEPOINT rehearsal');
        copy.exec(sql);
        if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok'
          || copy.prepare('PRAGMA foreign_key_check').get()) {
          throw new Error('The collection sharing migration failed verification on the backup');
        }
        copy.exec('ROLLBACK TO rehearsal; RELEASE rehearsal');
      } finally {
        copy.close();
      }
      checkedTransaction(database, () => database.exec(sql));
    } catch (error) {
      rmSync(backupDir, {recursive: true, force: true});
      throw error;
    }
    console.log('Verified the SQLite backup and applied the collection sharing migration.');
  } finally {
    database.close();
  }
}
