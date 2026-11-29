require('dotenv').config();
const { membersDb, adminsDb, settingsDb } = require('./database');
const { getDbPool } = require('./db_tidb');

async function migrateDataToTiDB() {
  console.log('--- Starting Migration from local NeDB to TiDB Cloud ---');
  const pool = getDbPool();

  try {
    // 1. Members
    const members = await membersDb.find({});
    console.log(`Migrating ${members.length} members...`);
    for (const m of members) {
      const sql = `
        INSERT INTO members (
          \`id\`, \`name\`, \`rank\`, \`total_exp\`, \`total_gems\`, \`days_in_clan\`, \`gems_active_days\`,
          \`current_spins\`, \`used_spins\`, \`exp_progress_for_spin\`,
          \`weekly_exp\`, \`weekly_gems\`, \`mvp_count\`, \`top2_count\`, \`top3_count\`,
          \`mvp_streak\`, \`top2_streak\`, \`top3_streak\`
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          \`rank\` = VALUES(\`rank\`),
          \`total_exp\` = VALUES(\`total_exp\`),
          \`total_gems\` = VALUES(\`total_gems\`),
          \`days_in_clan\` = VALUES(\`days_in_clan\`),
          \`gems_active_days\` = VALUES(\`gems_active_days\`),
          \`current_spins\` = VALUES(\`current_spins\`),
          \`used_spins\` = VALUES(\`used_spins\`),
          \`exp_progress_for_spin\` = VALUES(\`exp_progress_for_spin\`),
          \`weekly_exp\` = VALUES(\`weekly_exp\`),
          \`weekly_gems\` = VALUES(\`weekly_gems\`),
          \`mvp_count\` = VALUES(\`mvp_count\`),
          \`top2_count\` = VALUES(\`top2_count\`),
          \`top3_count\` = VALUES(\`top3_count\`);
      `;
      await pool.execute(sql, [
        m._id,
        m.name,
        m.rank,
        m.total_exp || 0,
        m.total_gems || 0,
        m.days_in_clan || 1,
        m.gems_active_days !== undefined ? m.gems_active_days : null,
        m.current_spins || 0,
        m.used_spins || 0,
        m.exp_progress_for_spin || 0,
        m.weekly_exp || 0,
        m.weekly_gems || 0,
        m.mvp_count || 0,
        m.top2_count || 0,
        m.top3_count || 0,
        m.mvp_streak || 0,
        m.top2_streak || 0,
        m.top3_streak || 0
      ]);
    }

    // 2. Admins
    const admins = await adminsDb.find({});
    console.log(`Migrating ${admins.length} admins...`);
    for (const a of admins) {
      const sql = `
        INSERT INTO admins (id, username, password_hash, role)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash);
      `;
      await pool.execute(sql, [a._id, a.username, a.password_hash, a.role || 'admin']);
    }

    // 3. Settings
    const cycle = await settingsDb.findOne({ key: 'clan_cycle' });
    if (cycle) {
      console.log('Migrating cycle settings...');
      const sql = `
        INSERT INTO cycle_settings (setting_key, week_number, cycle_date_range, end_datetime, last_midnight_utc)
        VALUES ('clan_cycle', ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          week_number = VALUES(week_number),
          cycle_date_range = VALUES(cycle_date_range),
          end_datetime = VALUES(end_datetime);
      `;
      await pool.execute(sql, [
        cycle.weekNumber || 1,
        cycle.cycleDateRange || 'Nov 24 - Nov 30, 2026',
        cycle.end_datetime || new Date().toISOString(),
        cycle.last_midnight_utc || new Date().toISOString().slice(0, 10)
      ]);
    }

    console.log('>>> Migration successfully completed! <<<');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrateDataToTiDB();
