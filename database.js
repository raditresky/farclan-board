const Datastore = require('nedb-promises');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const membersDb = Datastore.create({
  filename: path.join(dataDir, 'members.db'),
  autoload: true
});

const adminsDb = Datastore.create({
  filename: path.join(dataDir, 'admins.db'),
  autoload: true
});

const historyDb = Datastore.create({
  filename: path.join(dataDir, 'history.db'),
  autoload: true
});

const settingsDb = Datastore.create({
  filename: path.join(dataDir, 'settings.db'),
  autoload: true
});

const EXP_THRESHOLD_NORMAL = 200000;  // Rookie & Member: 200k EXP per spin
const EXP_THRESHOLD_VETERAN = 150000; // Veteran, Elder, Co Leader, Leader: 150k EXP per spin
const DAILY_GEMS_RATE = 1000;         // 1,000 gems per day in clan benchmark

const IS_VETERAN_OR_HIGHER = {
  'Rookie': false,
  'Member': false,
  'Veteran': true,
  'Elder': true,
  'Co Leader': true,
  'Leader': true
};

function getThresholdForRank(rank) {
  return IS_VETERAN_OR_HIGHER[rank] ? EXP_THRESHOLD_VETERAN : EXP_THRESHOLD_NORMAL;
}

function getDefaultCycle() {
  const now = new Date();
  const day = now.getUTCDay();
  const diffToMonday = (day === 0 ? -6 : 1) - day;
  const monday = new Date(now);
  monday.setUTCDate(now.getUTCDate() + diffToMonday);
  monday.setUTCHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  sunday.setUTCHours(23, 59, 59, 999);

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const startStr = `${months[monday.getUTCMonth()]} ${monday.getUTCDate()}`;
  const endStr = `${months[sunday.getUTCMonth()]} ${sunday.getUTCDate()}, ${sunday.getUTCFullYear()}`;

  return {
    weekNumber: 1,
    cycleDateRange: `${startStr} - ${endStr}`,
    end_datetime: sunday.toISOString(), // Real-time countdown target
    startDate: monday.toISOString()
  };
}

function evaluateGemsAudit(totalGems, auditDays, weeklyExp, rank) {
  if (rank === 'Leader') {
    return {
      isWarningKick: false,
      warningReasons: [],
      safe: true,
      targetGems: 0,
      deficit: 0,
      auditDays: 0
    };
  }

  const effectiveDays = Math.max(1, parseInt(auditDays, 10) || 1);
  const targetGems = effectiveDays * DAILY_GEMS_RATE;
  const deficit = targetGems - (totalGems || 0);

  const isUnderGems = deficit > 0;
  const isZeroExp = (weeklyExp || 0) < 1;
  const isWarningKick = isUnderGems || isZeroExp;

  let warningReasons = [];
  if (isUnderGems) {
    warningReasons.push(`Gems deficit: -${deficit.toLocaleString('en-US')} (Target: ${targetGems.toLocaleString('en-US')} for ${effectiveDays}d)`);
  }
  if (isZeroExp) {
    warningReasons.push('0 Weekly EXP');
  }

  return {
    isWarningKick,
    warningReasons,
    safe: !isWarningKick,
    targetGems,
    deficit: Math.max(0, deficit),
    auditDays: effectiveDays
  };
}

async function initDatabase() {
  const adminCount = await adminsDb.count({});
  if (adminCount === 0) {
    const hash = bcrypt.hashSync('farclan123', 10);
    await adminsDb.insert({
      username: 'admin',
      password_hash: hash,
      created_at: new Date()
    });
    console.log('[DB] Default admin created: username="admin", password="farclan123"');
  }

  const def = getDefaultCycle();
  const setting = await settingsDb.findOne({ key: 'clan_cycle' });
  if (!setting) {
    await settingsDb.insert({
      key: 'clan_cycle',
      weekNumber: def.weekNumber,
      cycleDateRange: def.cycleDateRange,
      end_datetime: def.end_datetime,
      last_midnight_utc: new Date().toISOString().slice(0, 10),
      created_at: new Date()
    });
  } else if (!setting.end_datetime) {
    await settingsDb.update({ key: 'clan_cycle' }, { $set: { end_datetime: def.end_datetime } });
  }

  // Ensure members have all lifetime title count fields initialized
  const members = await membersDb.find({});
  for (const m of members) {
    let updateFields = {};
    if (m.mvp_count === undefined) updateFields.mvp_count = m.mvp_streak || 0;
    if (m.top2_count === undefined) updateFields.top2_count = m.top2_streak || 0;
    if (m.top3_count === undefined) updateFields.top3_count = m.top3_streak || 0;
    if (Object.keys(updateFields).length > 0) {
      await membersDb.update({ _id: m._id }, { $set: updateFields });
    }
  }

  setInterval(checkMidnightUtcIncrement, 60 * 1000);
}

async function checkMidnightUtcIncrement() {
  try {
    const todayUtc = new Date().toISOString().slice(0, 10);
    let setting = await settingsDb.findOne({ key: 'clan_cycle' });
    if (!setting) return;

    if (setting.last_midnight_utc !== todayUtc) {
      console.log(`[UTC 24:00] New UTC day reached (${todayUtc}). Incrementing days for all members.`);
      const members = await membersDb.find({});
      for (const m of members) {
        const nextDays = (m.days_in_clan || 0) + 1;
        const updateDoc = { days_in_clan: nextDays, updated_at: new Date() };
        if (m.gems_active_days !== undefined && m.gems_active_days !== null) {
          updateDoc.gems_active_days = m.gems_active_days + 1;
        }
        await membersDb.update({ _id: m._id }, { $set: updateDoc });
      }
      await settingsDb.update({ key: 'clan_cycle' }, { $set: { last_midnight_utc: todayUtc } });
    }
  } catch (err) {
    console.error('[UTC 24:00] Error checking midnight increment', err);
  }
}

initDatabase().catch(console.error);

module.exports = {
  membersDb,
  adminsDb,
  historyDb,
  settingsDb,
  EXP_THRESHOLD_NORMAL,
  EXP_THRESHOLD_VETERAN,
  DAILY_GEMS_RATE,
  IS_VETERAN_OR_HIGHER,
  getThresholdForRank,
  getDefaultCycle,
  evaluateGemsAudit
};
