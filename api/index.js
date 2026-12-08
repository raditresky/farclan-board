require('dotenv').config();
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { getDbPool, getThresholdForRank, evaluateGemsAudit } = require('../db_tidb');
const { handleRankChange, calculateExpAddition } = require('../clanLogic');

const app = express();
const JWT_SECRET = process.env.JWT_SECRET || 'farclan_pixelworlds_jwt_super_secret_9988';

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Helper authentication via JWT Cookie (Serverless friendly)
function requireAdmin(req, res, next) {
  const token = req.cookies.admin_token || (req.headers.authorization && req.headers.authorization.split(' ')[1]);
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized. Please login as admin.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Session expired or invalid. Please login again.' });
  }
}

// Build earned title badges helper
function buildAllTimeTitleBadges(m) {
  const titles = [];
  const mvpCount = m.mvp_count || 0;
  const top2Count = m.top2_count || 0;
  const top3Count = m.top3_count || 0;

  if (mvpCount > 0) {
    titles.push({
      tier: 'top-1',
      label: mvpCount > 1 ? `Clan MVP ${mvpCount}x` : 'Clan MVP'
    });
  }
  if (top2Count > 0) {
    titles.push({
      tier: 'top-2',
      label: top2Count > 1 ? `Top 2 ${top2Count}x` : 'Top 2'
    });
  }
  if (top3Count > 0) {
    titles.push({
      tier: 'top-3',
      label: top3Count > 1 ? `Top 3 ${top3Count}x` : 'Top 3'
    });
  }

  return titles;
}

// ONE-TIME SETUP: Create all tables and insert default data
// Call once from browser: https://farclan-board.vercel.app/api/setup-db
// REMOVE THIS ENDPOINT AFTER RUNNING
app.get('/api/setup-db', async (req, res) => {
  try {
    const pool = getDbPool();

    await pool.execute(`
      CREATE TABLE IF NOT EXISTS \`members\` (
        \`id\`                    VARCHAR(64)   NOT NULL,
        \`name\`                  VARCHAR(100)  NOT NULL,
        \`rank\`                  VARCHAR(50)   NOT NULL DEFAULT 'Member',
        \`total_exp\`             BIGINT        NOT NULL DEFAULT 0,
        \`total_gems\`            BIGINT        NOT NULL DEFAULT 0,
        \`weekly_exp\`            BIGINT        NOT NULL DEFAULT 0,
        \`weekly_gems\`           BIGINT        NOT NULL DEFAULT 0,
        \`days_in_clan\`          INT           NOT NULL DEFAULT 1,
        \`gems_active_days\`      INT                    DEFAULT NULL,
        \`current_spins\`         INT           NOT NULL DEFAULT 0,
        \`used_spins\`            INT           NOT NULL DEFAULT 0,
        \`exp_progress_for_spin\` INT           NOT NULL DEFAULT 0,
        \`mvp_count\`             INT           NOT NULL DEFAULT 0,
        \`top2_count\`            INT           NOT NULL DEFAULT 0,
        \`top3_count\`            INT           NOT NULL DEFAULT 0,
        \`created_at\`            TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_name\` (\`name\`)
      )
    `);

    await pool.execute(`
      CREATE TABLE IF NOT EXISTS \`admins\` (
        \`id\`            INT           NOT NULL AUTO_INCREMENT,
        \`username\`      VARCHAR(100)  NOT NULL,
        \`password_hash\` VARCHAR(255)  NOT NULL,
        \`created_at\`    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_username\` (\`username\`)
      )
    `);

    await pool.execute(`
      CREATE TABLE IF NOT EXISTS \`cycle_settings\` (
        \`setting_key\`       VARCHAR(50)   NOT NULL,
        \`week_number\`       INT           NOT NULL DEFAULT 1,
        \`cycle_date_range\`  VARCHAR(100)  NOT NULL DEFAULT '',
        \`end_datetime\`      VARCHAR(50)   NOT NULL DEFAULT '',
        \`last_midnight_utc\` VARCHAR(10)   NOT NULL DEFAULT '',
        PRIMARY KEY (\`setting_key\`)
      )
    `);

    // Insert default admin (password: akukuntulfarclan123!)
    await pool.execute(`
      INSERT INTO \`admins\` (\`username\`, \`password_hash\`)
      VALUES ('admin', '$2a$10$pKS7s4r1S6ybBU3go3dY0OTPJQntvTy8njdx5kIKrlt3FIP1KjfV.')
      ON DUPLICATE KEY UPDATE \`username\` = \`username\`
    `);

    // Insert default cycle
    await pool.execute(`
      INSERT INTO \`cycle_settings\` (\`setting_key\`, \`week_number\`, \`cycle_date_range\`, \`end_datetime\`, \`last_midnight_utc\`)
      VALUES ('clan_cycle', 1, 'Nov 24 - Nov 30, 2026', '2026-11-30T23:59:59.999Z', '2026-11-29')
      ON DUPLICATE KEY UPDATE \`setting_key\` = \`setting_key\`
    `);

    const [memberCount] = await pool.query('SELECT COUNT(*) as cnt FROM members');
    const [adminCount] = await pool.query('SELECT COUNT(*) as cnt FROM admins');
    const [cycleCount] = await pool.query('SELECT COUNT(*) as cnt FROM cycle_settings');

    res.json({
      status: 'Database setup complete!',
      tables_created: ['members', 'admins', 'cycle_settings'],
      row_counts: {
        members: memberCount[0].cnt,
        admins: adminCount[0].cnt,
        cycle_settings: cycleCount[0].cnt
      },
      note: 'Remove /api/setup-db endpoint from api/index.js after this.'
    });
  } catch (err) {
    res.status(500).json({ status: 'Setup failed', error: err.message, code: err.code });
  }
});

// Diagnostic endpoint to check environment variables and TiDB connectivity
app.get('/api/debug-db', async (req, res) => {
  const envCheck = {
    has_DATABASE_URL: !!process.env.DATABASE_URL,
    has_TIDB_DATABASE_URL: !!process.env.TIDB_DATABASE_URL,
    has_TIDB_HOST: !!process.env.TIDB_HOST,
    TIDB_HOST: process.env.TIDB_HOST ? process.env.TIDB_HOST.substring(0, 15) + '...' : null,
    has_TIDB_USER: !!process.env.TIDB_USER,
    has_TIDB_PASSWORD: !!process.env.TIDB_PASSWORD,
    TIDB_DATABASE: process.env.TIDB_DATABASE || 'test',
    TIDB_PORT: process.env.TIDB_PORT || '4000'
  };

  try {
    const pool = getDbPool();
    const [rows] = await pool.query('SELECT 1 as test, DATABASE() as current_db');
    res.json({
      status: 'Connected to TiDB successfully!',
      env: envCheck,
      db_response: rows
    });
  } catch (err) {
    res.status(500).json({
      status: 'Connection to TiDB failed',
      env: envCheck,
      error_message: err.message,
      error_code: err.code
    });
  }
});

// Helper: Check and auto-increment days per member every 24 hours from registration
async function checkMidnightUtcIncrementTiDB(pool) {
  try {
    await pool.execute(`
      UPDATE \`members\`
      SET
        \`days_in_clan\` = \`days_in_clan\` + 1,
        \`gems_active_days\` = IF(\`gems_active_days\` IS NOT NULL, \`gems_active_days\` + 1, NULL),
        \`last_day_sync_at\` = DATE_ADD(COALESCE(\`last_day_sync_at\`, \`created_at\`), INTERVAL 24 HOUR)
      WHERE TIMESTAMPDIFF(HOUR, COALESCE(\`last_day_sync_at\`, \`created_at\`), NOW()) >= 24
    `);
  } catch (err) {
    console.error('[24h Member Day TiDB] Error checking 24h increment:', err.message);
  }
}

// 1. Cycle Info
app.get('/api/cycle-info', async (req, res) => {
  try {
    const pool = getDbPool();
    await checkMidnightUtcIncrementTiDB(pool);
    const [rows] = await pool.query('SELECT * FROM cycle_settings WHERE setting_key = "clan_cycle" LIMIT 1');
    if (rows.length === 0) {
      return res.json({
        weekNumber: 1,
        cycleDateRange: 'Nov 24 - Nov 30, 2026',
        end_datetime: '2026-11-29T23:59:59.999Z'
      });
    }
    const c = rows[0];
    res.json({
      weekNumber: c.week_number,
      cycleDateRange: c.cycle_date_range,
      end_datetime: c.end_datetime
    });
  } catch (err) {
    console.error('Cycle info error:', err);
    res.status(500).json({ error: `Database error: ${err.message}` });
  }
});

// 2. All-Time Leaderboard
app.get('/api/leaderboard/all-time', async (req, res) => {
  try {
    const pool = getDbPool();
    const [members] = await pool.query('SELECT * FROM members ORDER BY total_exp DESC, total_gems DESC');

    const formatted = members.map((m, idx) => ({
      position: idx + 1,
      id: m.id,
      name: m.name,
      rank: m.rank,
      exp: m.total_exp || 0,
      gems: m.total_gems || 0,
      weekly_exp: m.weekly_exp || 0,
      weekly_gems: m.weekly_gems || 0,
      days_in_clan: m.days_in_clan !== undefined ? m.days_in_clan : 1,
      gems_active_days: m.gems_active_days !== undefined && m.gems_active_days !== null ? m.gems_active_days : null,
      discord_id: m.discord_id || '',
      veteran_base_exp: m.veteran_base_exp !== undefined && m.veteran_base_exp !== null ? m.veteran_base_exp : null,
      available_spins: m.current_spins || 0,
      used_spins: m.used_spins || 0,
      exp_progress: m.exp_progress_for_spin || 0,
      next_spin_threshold: getThresholdForRank(m.rank),
      allTimeTitles: buildAllTimeTitleBadges(m)
    }));

    res.json({ members: formatted });
  } catch (err) {
    console.error('All-time error:', err);
    res.status(500).json({ error: `Database error: ${err.message}` });
  }
});

// 3. Weekly Contribution Leaderboard
app.get('/api/leaderboard/weekly', async (req, res) => {
  try {
    const pool = getDbPool();
    const [members] = await pool.query("SELECT * FROM members WHERE `rank` NOT IN ('Leader', 'Co Leader') ORDER BY weekly_exp DESC, weekly_gems DESC");

    const formatted = members.map((m, idx) => {
      const pos = idx + 1;
      const weeklyExp = m.weekly_exp || 0;
      const weeklyGems = m.weekly_gems || 0;
      const totalGems = m.total_gems || 0;
      const days = m.days_in_clan !== undefined ? m.days_in_clan : 1;
      const auditDays = (m.gems_active_days !== undefined && m.gems_active_days !== null) ? m.gems_active_days : days;

      const audit = evaluateGemsAudit(totalGems, auditDays, weeklyExp, m.rank);

      // Clean single title for top 3 in weekly view
      const weeklyTitles = [];
      if (pos === 1) weeklyTitles.push({ tier: 'top-1', label: 'Clan MVP' });
      else if (pos === 2) weeklyTitles.push({ tier: 'top-2', label: 'Top 2' });
      else if (pos === 3) weeklyTitles.push({ tier: 'top-3', label: 'Top 3' });

      return {
        position: pos,
        id: m.id,
        name: m.name,
        rank: m.rank,
        days_in_clan: days,
        gems_active_days: m.gems_active_days !== undefined && m.gems_active_days !== null ? m.gems_active_days : null,
        discord_id: m.discord_id || '',
        veteran_base_exp: m.veteran_base_exp !== undefined && m.veteran_base_exp !== null ? m.veteran_base_exp : null,
      veteran_base_exp: m.veteran_base_exp !== undefined && m.veteran_base_exp !== null ? m.veteran_base_exp : null,
        audit_days: auditDays,
        weekly_exp: weeklyExp,
        weekly_gems: weeklyGems,
        total_exp: m.total_exp || 0,
        total_gems: totalGems,
        current_spins: m.current_spins || 0,
        used_spins: m.used_spins || 0,
        available_spins: m.current_spins || 0,
        exp_progress: m.exp_progress_for_spin || 0,
        next_spin_threshold: getThresholdForRank(m.rank),
        mvp_count: m.mvp_count || 0,
        top2_count: m.top2_count || 0,
        top3_count: m.top3_count || 0,
        target_gems: audit.targetGems,
        gems_deficit: audit.deficit,
        warning_kick: audit.isWarningKick,
        warning_reasons: audit.warningReasons,
        safe: audit.safe,
        titleBadges: weeklyTitles
      };
    });

    res.json({ members: formatted });
  } catch (err) {
    console.error('Weekly error:', err);
    res.status(500).json({ error: `Database error: ${err.message}` });
  }
});

// 4. Auth Status
app.get('/api/auth/status', (req, res) => {
  const token = req.cookies.admin_token;
  if (!token) return res.json({ isAdmin: false, username: null });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    res.json({ isAdmin: true, username: decoded.username });
  } catch (err) {
    res.json({ isAdmin: false, username: null });
  }
});

// 5. Auth Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  try {
    const pool = getDbPool();
    const [rows] = await pool.query('SELECT * FROM admins WHERE username = ? LIMIT 1', [username]);
    if (rows.length === 0 || !bcrypt.compareSync(password, rows[0].password_hash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const token = jwt.sign({ username: rows[0].username, id: rows[0].id }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('admin_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    res.json({ success: true, message: 'Logged in successfully as admin.', username: rows[0].username });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Authentication database error.' });
  }
});

// 6. Auth Logout
app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('admin_token');
  res.json({ success: true, message: 'Logged out successfully.' });
});

// 7. Add Member
app.post('/api/admin/members', requireAdmin, async (req, res) => {
  const { name, rank, total_exp, total_gems, current_spins, used_spins, days_in_clan, gems_active_days } = req.body;
  if (!name || !rank) return res.status(400).json({ error: 'Member name and rank are required.' });

  try {
    const pool = getDbPool();
    const expNum = parseInt(total_exp, 10) || 0;
    const gemsNum = parseInt(total_gems, 10) || 0;
    const spinsNum = parseInt(current_spins, 10) || 0;
    const usedSpinsNum = parseInt(used_spins, 10) || 0;
    const daysNum = Math.max(1, parseInt(days_in_clan, 10) || 1);
    const gemsActiveNum = (gems_active_days !== undefined && gems_active_days !== '' && gems_active_days !== null) 
      ? Math.max(0, parseInt(gems_active_days, 10)) 
      : null;
    const id = 'mem_' + Date.now() + Math.random().toString(36).substring(2, 7);

    const threshold = getThresholdForRank(rank);
    const progress = expNum % threshold;

    const sql = `
      INSERT INTO members (
        \`id\`, \`name\`, \`rank\`, \`total_exp\`, \`total_gems\`, \`days_in_clan\`, \`gems_active_days\`,
        \`current_spins\`, \`used_spins\`, \`exp_progress_for_spin\`,
        \`weekly_exp\`, \`weekly_gems\`, \`mvp_count\`, \`top2_count\`, \`top3_count\`
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0)
    `;
    await pool.execute(sql, [id, name.trim(), rank, expNum, gemsNum, daysNum, gemsActiveNum, spinsNum, usedSpinsNum, progress]);

    res.json({ success: true, message: 'Member added successfully.', memberId: id });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'A member with this name already exists.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Failed to add member: ' + err.message });
  }
});

// 8. Edit Member
app.put('/api/admin/members/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const {
    name, rank, total_exp, total_gems, current_spins, used_spins,
    weekly_exp, weekly_gems, add_exp, add_gems, days_in_clan, gems_active_days, discord_id, veteran_base_exp,
    mvp_count, top2_count, top3_count
  } = req.body;

  try {
    const pool = getDbPool();
    const [rows] = await pool.query('SELECT * FROM members WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Member not found.' });

    const member = rows[0];
    let finalName = name ? name.trim() : member.name;
    let finalRank = rank || member.rank;
    let finalSpins = member.current_spins || 0;
    let finalUsedSpins = member.used_spins || 0;
    let finalProgress = member.exp_progress_for_spin || 0;
    let finalTotalExp = member.total_exp || 0;
    let finalTotalGems = member.total_gems || 0;
    let finalWeeklyExp = member.weekly_exp || 0;
    let finalWeeklyGems = member.weekly_gems || 0;
    let finalDays = member.days_in_clan !== undefined ? member.days_in_clan : 1;
    let finalGemsActiveDays = member.gems_active_days !== undefined ? member.gems_active_days : null;
    let finalMvp = member.mvp_count || 0;
    let finalTop2 = member.top2_count || 0;
    let finalTop3 = member.top3_count || 0;

    if (days_in_clan !== undefined && days_in_clan !== '') finalDays = Math.max(0, parseInt(days_in_clan, 10));
    if (gems_active_days !== undefined) {
      if (gems_active_days === '' || gems_active_days === null) {
        finalGemsActiveDays = null;
      } else {
        finalGemsActiveDays = Math.max(0, parseInt(gems_active_days, 10));
      }
    }
    if (mvp_count !== undefined && mvp_count !== '') finalMvp = Math.max(0, parseInt(mvp_count, 10));
    if (top2_count !== undefined && top2_count !== '') finalTop2 = Math.max(0, parseInt(top2_count, 10));
    if (top3_count !== undefined && top3_count !== '') finalTop3 = Math.max(0, parseInt(top3_count, 10));

    let finalVeteranBaseExp = member.veteran_base_exp !== undefined && member.veteran_base_exp !== null ? member.veteran_base_exp : null;
    if (veteran_base_exp !== undefined) {
      finalVeteranBaseExp = (veteran_base_exp === '' || veteran_base_exp === null) ? null : Math.max(0, parseInt(veteran_base_exp, 10));
    }

    // Handle rank change promotion
    if (finalRank !== member.rank) {
      const promotionRes = handleRankChange(member.rank, finalRank, finalSpins, finalProgress);
      finalSpins = promotionRes.spins;
      finalProgress = promotionRes.progress;

      const wasNonVet = ['Rookie', 'Member'].includes(member.rank);
      const isNowVet = ['Veteran', 'Elder', 'Co Leader', 'Leader'].includes(finalRank);
      if (wasNonVet && isNowVet && (veteran_base_exp === undefined || veteran_base_exp === '')) {
        finalVeteranBaseExp = finalTotalExp;
      }
    }

    // Calculate total EXP diff and apply to Weekly EXP & Spin progress
    let hasExpDiff = false;
    if (total_exp !== undefined && total_exp !== '') {
      const newTotal = Math.max(0, parseInt(total_exp, 10));
      const expDiff = newTotal - finalTotalExp;
      if (expDiff > 0) {
        hasExpDiff = true;
        finalWeeklyExp += expDiff;
        // Calculate spin conversion based on member's base progress and base spins
        const expRes = calculateExpAddition(finalRank, expDiff, finalSpins, finalProgress, finalTotalExp);
        finalSpins = expRes.newSpins;
        finalProgress = expRes.newProgress;
      }
      finalTotalExp = newTotal;
    }

    // Calculate total Gems diff and apply to Weekly Gems
    let hasGemsDiff = false;
    if (total_gems !== undefined && total_gems !== '') {
      const newTotalGems = Math.max(0, parseInt(total_gems, 10));
      const gemsDiff = newTotalGems - finalTotalGems;
      if (gemsDiff > 0) {
        hasGemsDiff = true;
        finalWeeklyGems += gemsDiff;
      }
      finalTotalGems = newTotalGems;
    }

    // Allow explicit weekly override only if total_exp/total_gems wasn't increased
    if (!hasExpDiff && weekly_exp !== undefined && weekly_exp !== '') {
      const reqWeekly = Math.max(0, parseInt(weekly_exp, 10));
      if (reqWeekly !== (member.weekly_exp || 0)) {
        finalWeeklyExp = reqWeekly;
      }
    }
    if (!hasGemsDiff && weekly_gems !== undefined && weekly_gems !== '') {
      const reqWeeklyGems = Math.max(0, parseInt(weekly_gems, 10));
      if (reqWeeklyGems !== (member.weekly_gems || 0)) {
        finalWeeklyGems = reqWeeklyGems;
      }
    }

    // Allow manual spin override from stepper if user explicitly changed it
    if (current_spins !== undefined && current_spins !== '') {
      const reqSpins = Math.max(0, parseInt(current_spins, 10));
      // If user adjusted stepper manually, use that
      if (reqSpins !== (member.current_spins || 0)) {
        finalSpins = reqSpins;
      }
    }
    if (used_spins !== undefined && used_spins !== '') {
      finalUsedSpins = Math.max(0, parseInt(used_spins, 10));
    }

    // Quick Increment
    if (add_exp !== undefined && parseInt(add_exp, 10) !== 0) {
      const expToAdd = parseInt(add_exp, 10);
      const expRes = calculateExpAddition(finalRank, expToAdd, finalSpins, finalProgress, finalTotalExp);
      finalTotalExp = expRes.newTotalExp;
      finalSpins = expRes.newSpins;
      finalProgress = expRes.newProgress;
      finalWeeklyExp = Math.max(0, finalWeeklyExp + expToAdd);
    }
    if (add_gems !== undefined && parseInt(add_gems, 10) !== 0) {
      const gemsToAdd = parseInt(add_gems, 10);
      finalTotalGems = Math.max(0, finalTotalGems + gemsToAdd);
      finalWeeklyGems = Math.max(0, finalWeeklyGems + gemsToAdd);
    }

    const finalDiscordId = discord_id !== undefined ? (discord_id ? discord_id.trim() : null) : (member.discord_id || null);

    // Recalculate progress cleanly from veteran_base_exp if set
    if (finalVeteranBaseExp !== null && finalTotalExp >= finalVeteranBaseExp) {
      const threshold = getThresholdForRank(finalRank);
      finalProgress = (finalTotalExp - finalVeteranBaseExp) % threshold;
    }

    const updateSql = `
      UPDATE members SET
        \`name\` = ?, \`rank\` = ?, \`total_exp\` = ?, \`total_gems\` = ?, \`days_in_clan\` = ?, \`gems_active_days\` = ?, \`discord_id\` = ?, \`veteran_base_exp\` = ?,
        \`current_spins\` = ?, \`used_spins\` = ?, \`exp_progress_for_spin\` = ?,
        \`weekly_exp\` = ?, \`weekly_gems\` = ?, \`mvp_count\` = ?, \`top2_count\` = ?, \`top3_count\` = ?
      WHERE \`id\` = ?
    `;
    await pool.execute(updateSql, [
      finalName, finalRank, finalTotalExp, finalTotalGems, finalDays, finalGemsActiveDays, finalDiscordId, finalVeteranBaseExp,
      finalSpins, finalUsedSpins, finalProgress,
      finalWeeklyExp, finalWeeklyGems, finalMvp, finalTop2, finalTop3,
      id
    ]);

    res.json({ success: true, message: `Member ${finalName} updated successfully.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update member: ' + err.message });
  }
});

// 9. Delete Member
app.delete('/api/admin/members/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const pool = getDbPool();
    await pool.execute('DELETE FROM members WHERE id = ?', [id]);
    res.json({ success: true, message: 'Member deleted successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete member.' });
  }
});

// Helper: Send Embed message to Discord via Bot Token
async function sendDiscordEmbed(embed, customChannelId, contentText) {
  const token = process.env.DISCORD_BOT_TOKEN;
  const channelId = customChannelId || process.env.DISCORD_CHANNEL_ID;
  if (!token || !channelId) {
    return { skipped: true, reason: 'DISCORD_BOT_TOKEN or DISCORD_CHANNEL_ID is not configured.' };
  }

  const payload = { embeds: [embed] };
  if (contentText) payload.content = contentText;

  const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bot ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Discord API error (${response.status}): ${errText}`);
  }

  return { sent: true };
}

// 10. Reset Weekly
app.post('/api/admin/reset-weekly', requireAdmin, async (req, res) => {
  const { weekNumber, cycleDateRange, end_datetime } = req.body;

  try {
    const pool = getDbPool();

    const [sorted] = await pool.query(
      "SELECT * FROM `members` WHERE `rank` NOT IN ('Leader', 'Co Leader') ORDER BY `weekly_exp` DESC, `weekly_gems` DESC"
    );

    for (let i = 0; i < sorted.length; i++) {
      const m = sorted[i];
      const pos = i + 1;
      const addMvp  = pos === 1 ? 1 : 0;
      const addTop2 = pos === 2 ? 1 : 0;
      const addTop3 = pos === 3 ? 1 : 0;
      await pool.execute(
        "UPDATE `members` SET `weekly_exp` = 0, `weekly_gems` = 0, `mvp_count` = `mvp_count` + ?, `top2_count` = `top2_count` + ?, `top3_count` = `top3_count` + ? WHERE `id` = ?",
        [addMvp, addTop2, addTop3, m.id]
      );
    }

    await pool.execute("UPDATE `members` SET `weekly_exp` = 0, `weekly_gems` = 0 WHERE `rank` IN ('Leader', 'Co Leader')");

    const nextWeek  = parseInt(weekNumber, 10) || 1;
    const nextRange = cycleDateRange || '';
    const nextEnd   = end_datetime || new Date().toISOString();

    await pool.execute(
      "INSERT INTO `cycle_settings` (`setting_key`, `week_number`, `cycle_date_range`, `end_datetime`, `last_midnight_utc`) VALUES ('clan_cycle', ?, ?, ?, '') ON DUPLICATE KEY UPDATE `week_number` = ?, `cycle_date_range` = ?, `end_datetime` = ?",
      [nextWeek, nextRange, nextEnd, nextWeek, nextRange, nextEnd]
    );

    res.json({ success: true, message: 'Weekly cycle reset successfully.' });
  } catch (err) {
    console.error('Reset weekly error:', err.message, err.code);
    res.status(500).json({ error: 'Failed to reset week: ' + err.message });
  }
});

function formatDiscordTag(m) {
  const raw = (m.discord_id || '').trim();
  if (!raw) return `**${m.name}**`;
  if (/^\d{15,22}$/.test(raw)) return `**${m.name}** (<@${raw}>)`;
  return `**${m.name}** (${raw})`;
}

// 11. Announce Full Leaderboard (EXP Only) to Discord
app.post('/api/admin/announce-discord', requireAdmin, async (req, res) => {
  try {
    const pool = getDbPool();
    const [members] = await pool.query(
      "SELECT * FROM `members` WHERE `rank` NOT IN ('Leader', 'Co Leader') ORDER BY `weekly_exp` DESC, `weekly_gems` DESC"
    );
    const [cycleRows] = await pool.query('SELECT * FROM cycle_settings WHERE setting_key = "clan_cycle" LIMIT 1');
    const cycle = cycleRows[0] || { week_number: 1, cycle_date_range: '' };

    const unixNow = Math.floor(Date.now() / 1000);
    const lines = members.map((m, idx) => {
      const pos = idx + 1;
      const medal = pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : `\`#${String(pos).padStart(2, '0')}\``;
      return `${medal} ${formatDiscordTag(m)} • \`${m.rank}\` — **${(m.weekly_exp || 0).toLocaleString()}** EXP`;
    });

    const result = await sendDiscordEmbed({
      title: `🏆 Far Clan — Week ${cycle.week_number} EXP Leaderboard`,
      description: [
        `📅 **Cycle:** ${cycle.cycle_date_range || 'Active'}`,
        `🕒 **Updated:** <t:${unixNow}:F>`,
        '',
        lines.length > 0 ? lines.join('\n').slice(0, 3800) : 'No members found.'
      ].join('\n'),
      color: 0x111315,
      footer: { text: `${members.length} Members • Far Clan Leaderboard` },
      timestamp: new Date().toISOString()
    });

    if (result.skipped) {
      return res.status(400).json({ error: result.reason });
    }

    res.json({ success: true, message: 'EXP Leaderboard announced to Discord!' });
  } catch (err) {
    console.error('Announce Discord error:', err.message);
    res.status(500).json({ error: 'Failed to announce to Discord: ' + err.message });
  }
});

// 12. Announce Warning List (Gems & EXP) to Discord
app.post('/api/admin/announce-warning', requireAdmin, async (req, res) => {
  try {
    const pool = getDbPool();
    const [members] = await pool.query(
      "SELECT * FROM `members` WHERE `rank` NOT IN ('Leader', 'Co Leader') ORDER BY `weekly_exp` DESC, `weekly_gems` DESC"
    );
    const [cycleRows] = await pool.query('SELECT * FROM cycle_settings WHERE setting_key = "clan_cycle" LIMIT 1');
    const cycle = cycleRows[0] || { week_number: 1, cycle_date_range: '' };

    const unixNow = Math.floor(Date.now() / 1000);
    const warningLines = [];

    members.forEach((m) => {
      const weeklyExp = m.weekly_exp || 0;
      const totalGems = m.total_gems || 0;
      const days = m.days_in_clan !== undefined ? m.days_in_clan : 1;
      const auditDays = (m.gems_active_days !== undefined && m.gems_active_days !== null) ? m.gems_active_days : days;
      const audit = evaluateGemsAudit(totalGems, auditDays, weeklyExp, m.rank);

      if (audit.isWarningKick) {
        const shortReasons = [];
        if (audit.deficit > 0) shortReasons.push(`Gems deficit: **-${audit.deficit.toLocaleString()}**`);
        if (weeklyExp <= 0) shortReasons.push('**0 Weekly EXP**');

        warningLines.push(
          `⚠️ ${formatDiscordTag(m)} \`${m.rank}\`\n` +
          `┗ ${shortReasons.join(' • ')}`
        );
      }
    });

    const result = await sendDiscordEmbed({
      title: `⚠️ Far Clan — Week ${cycle.week_number} Warning Audit`,
      description: [
        `📅 **Cycle:** ${cycle.cycle_date_range || 'Active'}`,
        `🕒 **Checked:** <t:${unixNow}:F>`,
        '',
        warningLines.length > 0
          ? warningLines.join('\n\n').slice(0, 3800)
          : '✅ **All members are safe!** No warnings for Gems or EXP.'
      ].join('\n'),
      color: warningLines.length > 0 ? 0xdc2626 : 0x10b981,
      footer: { text: `${warningLines.length} Warning(s) • Far Clan Audit` },
      timestamp: new Date().toISOString()
    });

    if (result.skipped) {
      return res.status(400).json({ error: result.reason });
    }

    res.json({ success: true, message: `Warning list (${warningLines.length}) sent to Discord!` });
  } catch (err) {
    console.error('Announce Warning error:', err.message);
    res.status(500).json({ error: 'Failed to announce warning: ' + err.message });
  }
});

// 13. Announce Top 5 Weekly + Rewards to Discord
app.post('/api/admin/announce-top5', requireAdmin, async (req, res) => {
  try {
    const pool = getDbPool();
    const [members] = await pool.query(
      "SELECT * FROM `members` WHERE `rank` NOT IN ('Leader', 'Co Leader') ORDER BY `weekly_exp` DESC, `weekly_gems` DESC LIMIT 5"
    );
    const [cycleRows] = await pool.query('SELECT * FROM cycle_settings WHERE setting_key = "clan_cycle" LIMIT 1');
    const cycle = cycleRows[0] || { week_number: 1, cycle_date_range: '' };

    const unixNow = Math.floor(Date.now() / 1000);
    const top5Lines = members.map((m, idx) => {
      const pos = idx + 1;
      if (pos <= 3) {
        const medal = pos === 1 ? '🥇' : pos === 2 ? '🥈' : '🥉';
        return `${medal} ${formatDiscordTag(m)} • \`${m.rank}\` — **${(m.weekly_exp || 0).toLocaleString()}** EXP`;
      }
      return `-# #${pos} ${m.name} • ${m.rank} — ${(m.weekly_exp || 0).toLocaleString()} EXP`;
    });

    const isEligibleForVet = (m) => m && ['Rookie', 'Member'].includes(m.rank);
    const reward1 = `🥇 **#1 Weekly:** 2x VIP Spins + Clan MVP Role${isEligibleForVet(members[0]) ? ' + Promotion to Veteran' : ''}`;
    const reward2 = `🥈 **#2 Weekly:** 1x VIP Spin + 3x Normal Spins${isEligibleForVet(members[1]) ? ' + Promotion to Veteran' : ''}`;
    const reward3 = `🥉 **#3 Weekly:** 1x VIP Spin${isEligibleForVet(members[2]) ? ' + Promotion to Veteran' : ''}`;

    const result = await sendDiscordEmbed({
      title: `🏆 Far Clan — Week ${cycle.week_number} Top 5 Weekly`,
      description: [
        `📅 **Cycle:** ${cycle.cycle_date_range || 'Active'}`,
        `🕒 **Announced:** <t:${unixNow}:F>`,
        '',
        top5Lines.length > 0 ? top5Lines.join('\n') : 'No members found.'
      ].join('\n'),
      color: 0xf59e0b,
      fields: [
        {
          name: '🎁 Weekly Rewards',
          value: `${reward1}\n${reward2}\n${reward3}\n\n📩 *To claim your rewards, please contact **Leader** or **Co Leader**.*`,
          inline: false
        }
      ],
      footer: { text: 'Far Clan Leaderboard • Top 5 Weekly' },
      timestamp: new Date().toISOString()
    }, process.env.DISCORD_TOP5_CHANNEL_ID || process.env.DISCORD_CHANNEL_ID);

    if (result.skipped) {
      return res.status(400).json({ error: result.reason });
    }

    res.json({ success: true, message: 'Top 5 Weekly & Rewards announced to Discord!' });
  } catch (err) {
    console.error('Announce Top 5 error:', err.message);
    res.status(500).json({ error: 'Failed to announce Top 5: ' + err.message });
  }
});

// 14. Announce Custom Weekly Event to Discord (Weekly Event Channel)
app.post('/api/admin/announce-event', requireAdmin, async (req, res) => {
  const { title, startDatetime, endDatetime, description, reward1, reward2, reward3, closing, mentionEveryone } = req.body;

  if (!title || !startDatetime || !endDatetime || !description || !reward1 || !reward2 || !reward3) {
    return res.status(400).json({ error: 'Title, Start/End time, Description, and all 3 Rewards are required.' });
  }

  try {
    const startUnix = Math.floor(new Date(startDatetime).getTime() / 1000);
    const endUnix = Math.floor(new Date(endDatetime).getTime() / 1000);

    if (isNaN(startUnix) || isNaN(endUnix)) {
      return res.status(400).json({ error: 'Invalid Start or End Date & Time.' });
    }

    const rewardsBlock = [
      `🥇 **TOP 1**`,
      `• ${reward1}`,
      `• Promotion to Veteran (if still a Member)`,
      ``,
      `🥈 **TOP 2**`,
      `• ${reward2}`,
      `• Promotion to Veteran (if still a Member)`,
      ``,
      `🥉 **TOP 3**`,
      `• ${reward3}`,
      `• Promotion to Veteran (if still a Member)`,
      ``,
      `📝 **Note:** Veteran rank unlocks the **150k EXP/spin** perk (down from 200k EXP/spin for Rookie & Member).`
    ].join('\n');

    const bodyText = [
      `📅 **Period:** <t:${startUnix}:f> – <t:${endUnix}:f>`,
      `⏳ **Ends in:** <t:${endUnix}:R>`,
      '',
      description,
      '',
      '🏆 **Weekly Rewards:**',
      rewardsBlock,
      '',
      '---',
      '',
      closing || ''
    ].join('\n');

    const result = await sendDiscordEmbed(
      {
        title,
        description: bodyText.slice(0, 4090),
        color: 0xf59e0b,
        footer: { text: 'Far Clan Weekly Event' },
        timestamp: new Date().toISOString()
      },
      process.env.DISCORD_TOP5_CHANNEL_ID || process.env.DISCORD_CHANNEL_ID,
      mentionEveryone ? '@everyone' : undefined
    );

    if (result.skipped) {
      return res.status(400).json({ error: result.reason });
    }

    res.json({ success: true, message: 'Weekly Event announced to Discord!' });
  } catch (err) {
    console.error('Announce Event error:', err.message);
    res.status(500).json({ error: 'Failed to announce event: ' + err.message });
  }
});

// 15. Announce Claim Prize (Top 3 Winners + up to 3 Images) to Discord
app.post('/api/admin/announce-claim', requireAdmin, async (req, res) => {
  const { winnerIds, description, images } = req.body;

  if (!Array.isArray(winnerIds) || winnerIds.length === 0) {
    return res.status(400).json({ error: 'Please select the Top 3 winners.' });
  }

  const token = process.env.DISCORD_BOT_TOKEN;
  const channelId = process.env.DISCORD_CLAIM_CHANNEL_ID || process.env.DISCORD_TOP5_CHANNEL_ID || process.env.DISCORD_CHANNEL_ID;
  if (!token || !channelId) {
    return res.status(400).json({ error: 'DISCORD_BOT_TOKEN or DISCORD_CHANNEL_ID is not configured.' });
  }

  try {
    const pool = getDbPool();
    const placeholders = winnerIds.map(() => '?').join(', ');
    const [rows] = await pool.query(
      `SELECT \`id\`, \`name\`, \`discord_id\` FROM \`members\` WHERE \`id\` IN (${placeholders})`,
      winnerIds
    );

    const memberMap = new Map(rows.map(r => [r.id, r]));
    const medals = ['🥇 **TOP 1**', '🥈 **TOP 2**', '🥉 **TOP 3**'];
    const winnerLines = winnerIds.map((id, idx) => {
      const m = memberMap.get(id);
      const label = medals[idx] || `**#${idx + 1}**`;
      return m ? `${label}: ${formatDiscordTag(m)}` : `${label}: Unknown`;
    });

    const unixNow = Math.floor(Date.now() / 1000);

    const mainEmbed = {
      title: '🎁 Far Clan — All Prizes Claimed!',
      description: [
        description || 'All prizes have been claimed!',
        '',
        ...winnerLines,
        '',
        `🕒 **Claimed:** <t:${unixNow}:F>`
      ].join('\n'),
      color: 0x10b981,
      footer: { text: 'Far Clan • Claim Prize Log' },
      timestamp: new Date().toISOString()
    };

    const validImages = Array.isArray(images)
      ? images.filter(img => img && img.base64 && img.base64.includes(',')).slice(0, 3)
      : [];

    let response;
    if (validImages.length > 0) {
      const form = new FormData();
      const embeds = [mainEmbed];

      validImages.forEach((img, idx) => {
        const [meta, base64Data] = img.base64.split(',');
        const mimeMatch = meta.match(/data:(.*?);base64/);
        const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
        const safeName = `${idx}_${(img.name || 'claim.png').replace(/[^a-zA-Z0-9._-]/g, '_')}`;

        const buffer = Buffer.from(base64Data, 'base64');
        form.append(`files[${idx}]`, new Blob([buffer], { type: mimeType }), safeName);

        if (idx === 0) {
          mainEmbed.image = { url: `attachment://${safeName}` };
        } else {
          embeds.push({
            color: 0x10b981,
            image: { url: `attachment://${safeName}` }
          });
        }
      });

      form.append('payload_json', JSON.stringify({ embeds }));
      response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
        method: 'POST',
        headers: { 'Authorization': `Bot ${token}` },
        body: form
      });
    } else {
      response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bot ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ embeds: [mainEmbed] })
      });
    }

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Discord API error (${response.status}): ${errText}`);
    }

    res.json({ success: true, message: 'Claim Prize announced to Discord!' });
  } catch (err) {
    console.error('Announce Claim error:', err.message);
    res.status(500).json({ error: 'Failed to announce claim: ' + err.message });
  }
});

// Export Express App for Vercel Serverless Function
module.exports = app;
