require('dotenv').config();
const mysql = require('mysql2/promise');

let pool = null;

function getDbPool() {
  if (pool) return pool;

  // TiDB Cloud Serverless Connection
  // Can use DATABASE_URL, TIDB_DATABASE_URL, or individual parameters
  const connUri = process.env.DATABASE_URL || process.env.TIDB_DATABASE_URL;

  const connectionConfig = connUri
    ? {
        uri: connUri,
        ssl: {
          rejectUnauthorized: false
        },
        waitForConnections: true,
        connectionLimit: 5,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0
      }
    : {
        host: process.env.TIDB_HOST,
        port: parseInt(process.env.TIDB_PORT, 10) || 4000,
        user: process.env.TIDB_USER,
        password: process.env.TIDB_PASSWORD,
        database: process.env.TIDB_DATABASE || 'test',
        ssl: {
          rejectUnauthorized: false
        },
        waitForConnections: true,
        connectionLimit: 5,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0
      };

  pool = mysql.createPool(connectionConfig);
  return pool;
}

// Spin thresholds
function getThresholdForRank(rank) {
  if (['Veteran', 'Elder', 'Co Leader', 'Leader'].includes(rank)) {
    return 150000;
  }
  return 200000;
}

// Daily Audit Evaluation (1k gems/day)
// auditDays can be gems_active_days (if specified) or days_in_clan
function evaluateGemsAudit(totalGems, auditDays, weeklyExp, rank) {
  const days = Math.max(1, parseInt(auditDays, 10) || 1);
  const targetGems = days * 1000;
  const currentGems = parseInt(totalGems, 10) || 0;
  const deficit = Math.max(0, targetGems - currentGems);

  const reasons = [];
  let warningLevel = 'safe';
  if (rank !== 'Leader') {
    if (deficit >= 7000) {
      warningLevel = 'kick';
      reasons.push(`🚨 KICK WARNING: -${deficit.toLocaleString()} gems (Target: ${targetGems.toLocaleString()} for ${days}d)`);
    } else if (deficit >= 5000) {
      warningLevel = 'severe';
      reasons.push(`🔴 5k+ Deficit: -${deficit.toLocaleString()} gems (Target: ${targetGems.toLocaleString()} for ${days}d)`);
    } else if (deficit >= 3000) {
      warningLevel = 'warn3k';
      reasons.push(`🟠 3k+ Deficit: -${deficit.toLocaleString()} gems (Target: ${targetGems.toLocaleString()} for ${days}d)`);
    } else if (deficit > 0) {
      warningLevel = 'notice';
      reasons.push(`Gems deficit: -${deficit.toLocaleString()} (Target: ${targetGems.toLocaleString()} for ${days}d)`);
    }
    if ((parseInt(weeklyExp, 10) || 0) <= 0) {
      if (warningLevel === 'safe') warningLevel = 'notice';
      reasons.push('0 Weekly EXP');
    }
  }

  const isWarningKick = reasons.length > 0;
  return {
    auditDays: days,
    targetGems,
    deficit,
    warningLevel,
    isWarningKick,
    warningReasons: reasons,
    safe: !isWarningKick
  };
}

module.exports = {
  getDbPool,
  getThresholdForRank,
  evaluateGemsAudit
};
