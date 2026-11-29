const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const { 
  membersDb, adminsDb, historyDb, settingsDb, 
  getThresholdForRank, getDefaultCycle, evaluateGemsAudit 
} = require('./database');
const { handleRankChange, calculateExpAddition } = require('./clanLogic');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: 'farclan_pixelworlds_super_secret_key_9823',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) {
    return next();
  }
  return res.status(401).json({ error: 'Unauthorized. Please login as admin.' });
}

// ----------------------------------------------------
// PUBLIC API
// ----------------------------------------------------

// Get Cycle Info with exact end_datetime for real-time countdown
app.get('/api/cycle-info', async (req, res) => {
  try {
    let setting = await settingsDb.findOne({ key: 'clan_cycle' });
    if (!setting) {
      setting = getDefaultCycle();
    }
    res.json(setting);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve cycle info.' });
  }
});

// Helper: build earned title badges array for any member (supports MVP, Top 2, Top 3 simultaneously)
function buildAllTimeTitleBadges(m) {
  const titles = [];
  const mvpCount = m.mvp_count || m.mvp_streak || 0;
  const top2Count = m.top2_count || m.top2_streak || 0;
  const top3Count = m.top3_count || m.top3_streak || 0;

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

// All-Time Leaderboard
app.get('/api/leaderboard/all-time', async (req, res) => {
  try {
    const members = await membersDb.find({}).sort({ total_exp: -1, total_gems: -1 });

    const formatted = members.map((m, idx) => ({
      position: idx + 1,
      id: m._id,
      name: m.name,
      rank: m.rank,
      exp: m.total_exp || 0,
      gems: m.total_gems || 0,
      days_in_clan: m.days_in_clan !== undefined ? m.days_in_clan : 1,
      gems_active_days: m.gems_active_days !== undefined && m.gems_active_days !== null ? m.gems_active_days : null,
      available_spins: m.current_spins || 0,
      used_spins: m.used_spins || 0,
      exp_progress: m.exp_progress_for_spin || 0,
      next_spin_threshold: getThresholdForRank(m.rank),
      allTimeTitles: buildAllTimeTitleBadges(m)
    }));

    res.json({ members: formatted });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve all-time leaderboard.' });
  }
});

// Weekly Contribution Leaderboard (Leader excluded; Top 1, Top 2, and Top 3 receive badges)
app.get('/api/leaderboard/weekly', async (req, res) => {
  try {
    const members = await membersDb.find({ rank: { $ne: 'Leader' } }).sort({ weekly_exp: -1, weekly_gems: -1 });

    const formatted = members.map((m, idx) => {
      const pos = idx + 1;
      const weeklyExp = m.weekly_exp || 0;
      const weeklyGems = m.weekly_gems || 0;
      const totalGems = m.total_gems || 0;
      const days = m.days_in_clan !== undefined ? m.days_in_clan : 1;
      const auditDays = (m.gems_active_days !== undefined && m.gems_active_days !== null) ? m.gems_active_days : days;

      const audit = evaluateGemsAudit(totalGems, auditDays, weeklyExp, m.rank);

      // Current week title: Top 1 (Clan MVP), Top 2, and Top 3 (Single clean title, NO 2x / streaks in weekly view)
      const weeklyTitles = [];
      if (pos === 1) {
        weeklyTitles.push({
          tier: 'top-1',
          label: 'Clan MVP'
        });
      } else if (pos === 2) {
        weeklyTitles.push({
          tier: 'top-2',
          label: 'Top 2'
        });
      } else if (pos === 3) {
        weeklyTitles.push({
          tier: 'top-3',
          label: 'Top 3'
        });
      }

      return {
        position: pos,
        id: m._id,
        name: m.name,
        rank: m.rank,
        days_in_clan: days,
        gems_active_days: m.gems_active_days !== undefined && m.gems_active_days !== null ? m.gems_active_days : null,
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
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve weekly contribution leaderboard.' });
  }
});

// In-Memory Rate Limiter & Lockout for Admin Login Protection
const loginAttempts = new Map(); // ip -> { count: number, lockedUntil: number, firstAttempt: number }

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record) return { allowed: true };

  // If locked
  if (record.lockedUntil && now < record.lockedUntil) {
    const remainingSeconds = Math.ceil((record.lockedUntil - now) / 1000);
    return {
      allowed: false,
      message: `Account access temporarily locked due to repeated failed attempts. Please try again in ${remainingSeconds} seconds.`
    };
  }

  // Reset window if 15 minutes have passed
  if (now - record.firstAttempt > 15 * 60 * 1000) {
    loginAttempts.delete(ip);
    return { allowed: true };
  }

  return { allowed: true };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip) || { count: 0, lockedUntil: 0, firstAttempt: now };
  record.count += 1;

  if (record.count >= 5) {
    // Lock out for 10 minutes after 5 consecutive failures
    record.lockedUntil = now + 10 * 60 * 1000;
  } else if (record.count >= 3) {
    // Progressive cooldown: 30 seconds after 3 failures
    record.lockedUntil = now + 30 * 1000;
  }

  loginAttempts.set(ip, record);
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

// Admin status
app.get('/api/auth/status', (req, res) => {
  res.json({
    isAdmin: !!(req.session && req.session.isAdmin),
    username: req.session ? req.session.username : null
  });
});

// Admin Login with Brute-Force Rate Limiting & Protection
app.post('/api/auth/login', async (req, res) => {
  const clientIp = req.ip || req.connection.remoteAddress || 'unknown-client';
  const rateLimitStatus = checkLoginRateLimit(clientIp);

  if (!rateLimitStatus.allowed) {
    return res.status(429).json({ error: rateLimitStatus.message });
  }

  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const admin = await adminsDb.findOne({ username });
  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
    recordFailedLogin(clientIp);
    const updated = loginAttempts.get(clientIp);
    const attemptsLeft = Math.max(0, 5 - (updated ? updated.count : 1));
    const warning = attemptsLeft > 0 
      ? `Invalid credentials. ${attemptsLeft} attempt(s) remaining before temporary lockout.`
      : 'Invalid credentials. Access is temporarily locked.';
    return res.status(401).json({ error: warning });
  }

  // Login successful: reset rate limit attempts
  clearLoginAttempts(clientIp);

  req.session.isAdmin = true;
  req.session.username = admin.username;
  res.json({ success: true, message: 'Logged in successfully as admin.', username: admin.username });
});

// Admin Logout
app.post('/api/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true, message: 'Logged out successfully.' });
});

// Add Member
app.post('/api/admin/members', requireAdmin, async (req, res) => {
  const { name, rank, total_exp, total_gems, current_spins, used_spins, days_in_clan, gems_active_days } = req.body;

  if (!name || !rank) {
    return res.status(400).json({ error: 'Member name and rank are required.' });
  }

  const validRanks = ['Rookie', 'Member', 'Veteran', 'Elder', 'Co Leader', 'Leader'];
  if (!validRanks.includes(rank)) {
    return res.status(400).json({ error: 'Invalid rank selection.' });
  }

  try {
    const existing = await membersDb.findOne({ name: name.trim() });
    if (existing) {
      return res.status(400).json({ error: 'Member with this IGN already exists.' });
    }

    const expNum = parseInt(total_exp, 10) || 0;
    const gemsNum = parseInt(total_gems, 10) || 0;
    const spinsNum = parseInt(current_spins, 10) || 0;
    const usedSpinsNum = parseInt(used_spins, 10) || 0;
    const daysNum = Math.max(1, parseInt(days_in_clan, 10) || 1);
    const gemsActiveNum = (gems_active_days !== undefined && gems_active_days !== '' && gems_active_days !== null)
      ? Math.max(0, parseInt(gems_active_days, 10))
      : null;

    const threshold = getThresholdForRank(rank);
    const progress = expNum % threshold;

    const newDoc = await membersDb.insert({
      name: name.trim(),
      rank,
      total_exp: expNum,
      total_gems: gemsNum,
      days_in_clan: daysNum,
      gems_active_days: gemsActiveNum,
      current_spins: spinsNum,
      used_spins: usedSpinsNum,
      exp_progress_for_spin: progress,
      weekly_exp: 0,
      weekly_gems: 0,
      mvp_count: 0,
      top2_count: 0,
      top3_count: 0,
      mvp_streak: 0,
      top2_streak: 0,
      top3_streak: 0,
      created_at: new Date(),
      updated_at: new Date()
    });

    res.json({ success: true, message: 'Member added successfully.', memberId: newDoc._id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add member.' });
  }
});

// Delete Member
app.delete('/api/admin/members/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const member = await membersDb.findOne({ _id: id });
    if (!member) {
      return res.status(404).json({ error: 'Member not found.' });
    }

    await membersDb.remove({ _id: id }, {});
    res.json({ success: true, message: `Member ${member.name} has been removed.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete member.' });
  }
});

// Edit Member
app.put('/api/admin/members/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { 
    name, rank, total_exp, total_gems, current_spins, used_spins,
    weekly_exp, weekly_gems, add_exp, add_gems, days_in_clan, gems_active_days,
    mvp_count, top2_count, top3_count 
  } = req.body;

  try {
    const member = await membersDb.findOne({ _id: id });
    if (!member) {
      return res.status(404).json({ error: 'Member not found.' });
    }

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

    if (days_in_clan !== undefined && days_in_clan !== null && days_in_clan !== '') {
      finalDays = Math.max(0, parseInt(days_in_clan, 10));
    }
    if (gems_active_days !== undefined) {
      if (gems_active_days === '' || gems_active_days === null) {
        finalGemsActiveDays = null;
      } else {
        finalGemsActiveDays = Math.max(0, parseInt(gems_active_days, 10));
      }
    }
    if (mvp_count !== undefined && mvp_count !== null && mvp_count !== '') {
      finalMvp = Math.max(0, parseInt(mvp_count, 10));
    }
    if (top2_count !== undefined && top2_count !== null && top2_count !== '') {
      finalTop2 = Math.max(0, parseInt(top2_count, 10));
    }
    if (top3_count !== undefined && top3_count !== null && top3_count !== '') {
      finalTop3 = Math.max(0, parseInt(top3_count, 10));
    }

    // Rank Promotion to Veteran
    if (finalRank !== member.rank) {
      const promotionResult = handleRankChange(member.rank, finalRank, finalSpins, finalProgress);
      finalSpins = promotionResult.spins;
      finalProgress = promotionResult.progress;
    }

    if (current_spins !== undefined && current_spins !== null && current_spins !== '') {
      finalSpins = Math.max(0, parseInt(current_spins, 10));
    }
    if (used_spins !== undefined && used_spins !== null && used_spins !== '') {
      finalUsedSpins = Math.max(0, parseInt(used_spins, 10));
    }

    // EXP update rule: automatically updates weekly_exp as well
    if (total_exp !== undefined && total_exp !== null && total_exp !== '') {
      const newTotal = Math.max(0, parseInt(total_exp, 10));
      const delta = newTotal - finalTotalExp;
      if (delta > 0) {
        finalWeeklyExp += delta;
        const expRes = calculateExpAddition(finalRank, delta, finalSpins, finalProgress, finalTotalExp);
        finalSpins = expRes.newSpins;
        finalProgress = expRes.newProgress;
      }
      finalTotalExp = newTotal;
    }

    if (total_gems !== undefined && total_gems !== null && total_gems !== '') {
      finalTotalGems = Math.max(0, parseInt(total_gems, 10));
    }
    if (weekly_exp !== undefined && weekly_exp !== null && weekly_exp !== '') {
      finalWeeklyExp = Math.max(0, parseInt(weekly_exp, 10));
    }
    if (weekly_gems !== undefined && weekly_gems !== null && weekly_gems !== '') {
      finalWeeklyGems = Math.max(0, parseInt(weekly_gems, 10));
    }

    // Quick Increment
    if (add_exp !== undefined && add_exp !== null && parseInt(add_exp, 10) !== 0) {
      const expToAdd = parseInt(add_exp, 10);
      const expRes = calculateExpAddition(finalRank, expToAdd, finalSpins, finalProgress, finalTotalExp);
      finalTotalExp = expRes.newTotalExp;
      finalSpins = expRes.newSpins;
      finalProgress = expRes.newProgress;
      finalWeeklyExp = Math.max(0, finalWeeklyExp + expToAdd);
    }
    if (add_gems !== undefined && add_gems !== null && parseInt(add_gems, 10) !== 0) {
      const gemsToAdd = parseInt(add_gems, 10);
      finalTotalGems = Math.max(0, finalTotalGems + gemsToAdd);
      finalWeeklyGems = Math.max(0, finalWeeklyGems + gemsToAdd);
    }

    await membersDb.update(
      { _id: id },
      {
        $set: {
          name: finalName,
          rank: finalRank,
          total_exp: finalTotalExp,
          total_gems: finalTotalGems,
          days_in_clan: finalDays,
          gems_active_days: finalGemsActiveDays,
          current_spins: finalSpins,
          used_spins: finalUsedSpins,
          exp_progress_for_spin: finalProgress,
          weekly_exp: finalWeeklyExp,
          weekly_gems: finalWeeklyGems,
          mvp_count: finalMvp,
          top2_count: finalTop2,
          top3_count: finalTop3,
          updated_at: new Date()
        }
      }
    );

    res.json({
      success: true,
      message: `Member ${finalName} updated successfully.`,
      data: {
        id,
        name: finalName,
        rank: finalRank,
        total_exp: finalTotalExp,
        total_gems: finalTotalGems,
        days_in_clan: finalDays,
        current_spins: finalSpins,
        used_spins: finalUsedSpins,
        exp_progress_for_spin: finalProgress,
        weekly_exp: finalWeeklyExp,
        weekly_gems: finalWeeklyGems
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update member data.' });
  }
});

// Reset Weekly Stats (With custom target end date & time)
app.post('/api/admin/reset-weekly', requireAdmin, async (req, res) => {
  const { weekNumber, cycleDateRange, end_datetime } = req.body;

  try {
    const sortedMembers = await membersDb.find({ rank: { $ne: 'Leader' } }).sort({ weekly_exp: -1, weekly_gems: -1 });

    for (let i = 0; i < sortedMembers.length; i++) {
      const m = sortedMembers[i];
      const pos = i + 1;

      let newMvpStreak = 0;
      let newTop2Streak = 0;
      let newTop3Streak = 0;
      let newMvpCount = m.mvp_count || 0;
      let newTop2Count = m.top2_count || 0;
      let newTop3Count = m.top3_count || 0;

      // Award title count +1 for Top 1 (Clan MVP), Top 2, and Top 3
      // The top 3 ranked members in the weekly leaderboard always receive their respective title won (+1)
      if (pos === 1) {
        newMvpStreak = (m.mvp_streak || 0) + 1;
        newMvpCount += 1;
      }
      if (pos === 2) {
        newTop2Streak = (m.top2_streak || 0) + 1;
        newTop2Count += 1;
      }
      if (pos === 3) {
        newTop3Streak = (m.top3_streak || 0) + 1;
        newTop3Count += 1;
      }

      await historyDb.insert({
        member_id: m._id,
        member_name: m.name,
        rank: m.rank,
        position: pos,
        weekly_exp: m.weekly_exp || 0,
        weekly_gems: m.weekly_gems || 0,
        days_in_clan: m.days_in_clan || 1,
        total_gems: m.total_gems || 0,
        recorded_at: new Date()
      });

      await membersDb.update(
        { _id: m._id },
        { 
          $set: { 
            weekly_exp: 0, 
            weekly_gems: 0, 
            mvp_streak: newMvpStreak,
            top2_streak: newTop2Streak,
            top3_streak: newTop3Streak,
            mvp_count: newMvpCount,
            top2_count: newTop2Count,
            top3_count: newTop3Count,
            updated_at: new Date() 
          } 
        }
      );
    }

    await membersDb.update({ rank: 'Leader' }, { $set: { weekly_exp: 0, weekly_gems: 0 } }, { multi: true });

    let setting = await settingsDb.findOne({ key: 'clan_cycle' });
    let nextWeek = (setting ? setting.weekNumber : 1) + 1;
    if (weekNumber) nextWeek = parseInt(weekNumber, 10);

    const now = new Date();
    const nextSunday = new Date(now);
    nextSunday.setDate(now.getDate() + 7);
    nextSunday.setHours(23, 59, 59, 999);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const newRange = cycleDateRange || `${months[now.getMonth()]} ${now.getDate()} - ${months[nextSunday.getMonth()]} ${nextSunday.getDate()}, ${nextSunday.getFullYear()}`;
    const targetEnd = end_datetime || nextSunday.toISOString();

    await settingsDb.update(
      { key: 'clan_cycle' },
      { 
        $set: { 
          weekNumber: nextWeek, 
          cycleDateRange: newRange, 
          end_datetime: targetEnd,
          updated_at: new Date() 
        } 
      },
      { upsert: true }
    );

    res.json({ 
      success: true, 
      message: `Week ${nextWeek} is now active (${newRange}). Countdown scheduled to ${new Date(targetEnd).toLocaleString('en-US')}.` 
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to reset weekly stats.' });
  }
});

app.listen(PORT, () => {
  console.log(`Far Clan Leaderboard Server running at http://localhost:${PORT}`);
});
