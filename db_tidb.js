require('dotenv').config();
const mysql = require('mysql2/promise');

let pool = null;

function getDbPool() {
  if (pool) return pool;

  // TiDB Cloud requires SSL
  const connectionConfig = process.env.TIDB_DATABASE_URL
    ? {
        uri: process.env.TIDB_DATABASE_URL,
        ssl: {
          minVersion: 'TLSv1.2',
          rejectUnauthorized: true
        },
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
      }
    : {
        host: process.env.TIDB_HOST || 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com',
        port: parseInt(process.env.TIDB_PORT, 10) || 4000,
        user: process.env.TIDB_USER,
        password: process.env.TIDB_PASSWORD,
        database: process.env.TIDB_DATABASE || 'farclan',
        ssl: {
          minVersion: 'TLSv1.2',
          rejectUnauthorized: true
        },
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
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
function evaluateGemsAudit(totalGems, daysInClan, weeklyExp, rank) {
  const days = Math.max(1, parseInt(daysInClan, 10) || 1);
  const targetGems = days * 1000;
  const currentGems = parseInt(totalGems, 10) || 0;
  const deficit = Math.max(0, targetGems - currentGems);

  const reasons = [];
  if (rank !== 'Leader') {
    if (deficit > 0) {
      reasons.push(`Gems deficit: -${deficit.toLocaleString()} (Target: ${targetGems.toLocaleString()} for ${days}d)`);
    }
    if ((parseInt(weeklyExp, 10) || 0) <= 0) {
      reasons.push('0 Weekly EXP');
    }
  }

  const isWarningKick = reasons.length > 0;
  return {
    targetGems,
    deficit,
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
