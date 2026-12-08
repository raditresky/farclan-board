let currentFilter = 'all'; // 'all', 'weekly', 'audit'
let isAdmin = false;
let membersData = [];
let searchQuery = '';
let cycleData = { weekNumber: 1, cycleDateRange: 'Nov 24 - Nov 30, 2026' };

// DOM Elements
const leaderboardContainer = document.getElementById('leaderboardContainer');
const adminPanel = document.getElementById('adminPanel');
const adminGreeting = document.getElementById('adminGreeting');
const btnAuthToggle = document.getElementById('btnAuthToggle');
const authBtnLabel = document.getElementById('authBtnLabel');
const ruleBanner = document.getElementById('ruleBanner');
const ruleBannerText = document.getElementById('ruleBannerText');
const filterPills = document.getElementById('filterPills');
const memberSearchInput = document.getElementById('memberSearchInput');
const btnClearSearch = document.getElementById('btnClearSearch');

const cycleWeekLabel = document.getElementById('cycleWeekLabel');
const cycleDateRangeLabel = document.getElementById('cycleDateRangeLabel');

const loginModal = document.getElementById('loginModal');
const btnCloseLogin = document.getElementById('btnCloseLogin');
const loginForm = document.getElementById('loginForm');

const addMemberModal = document.getElementById('addMemberModal');
const btnOpenAddMember = document.getElementById('btnOpenAddMember');
const btnCloseAddMember = document.getElementById('btnCloseAddMember');
const addMemberForm = document.getElementById('addMemberForm');

const editMemberModal = document.getElementById('editMemberModal');
const btnCloseEditMember = document.getElementById('btnCloseEditMember');
const editMemberForm = document.getElementById('editMemberForm');
const btnDeleteCurrentMember = document.getElementById('btnDeleteCurrentMember');

// Stepper controls in Edit modal
const btnAvailMinus = document.getElementById('btnAvailMinus');
const btnAvailPlus = document.getElementById('btnAvailPlus');
const editAvailSpins = document.getElementById('editAvailSpins');

const btnUsedMinus = document.getElementById('btnUsedMinus');
const btnUsedPlus = document.getElementById('btnUsedPlus');
const editUsedSpins = document.getElementById('editUsedSpins');

const rankPillGrid = document.getElementById('rankPillGrid');

// Reset Week Modal
const resetWeekModal = document.getElementById('resetWeekModal');
const btnOpenResetWeekly = document.getElementById('btnOpenResetWeekly');
const btnCloseResetWeek = document.getElementById('btnCloseResetWeek');
const btnCancelResetWeek = document.getElementById('btnCancelResetWeek');
const resetWeekForm = document.getElementById('resetWeekForm');
const newWeekNumberInput = document.getElementById('newWeekNumberInput');
const newDateRangeInput = document.getElementById('newDateRangeInput');
const newEndDatetimeInput = document.getElementById('newEndDatetimeInput');
const countdownClockDisplay = document.getElementById('countdownClockDisplay');

// Title Counters in Edit Modal
const editMvpCount = document.getElementById('editMvpCount');
const editTop2Count = document.getElementById('editTop2Count');
const editTop3Count = document.getElementById('editTop3Count');

// Custom Confirmation Dialog Modal
const confirmDialogModal = document.getElementById('confirmDialogModal');
const confirmDialogTitle = document.getElementById('confirmDialogTitle');
const confirmDialogMessage = document.getElementById('confirmDialogMessage');
const btnConfirmAccept = document.getElementById('btnConfirmAccept');
const btnConfirmCancel = document.getElementById('btnConfirmCancel');
const confirmIconWrap = document.getElementById('confirmIconWrap');
const confirmIcon = document.getElementById('confirmIcon');

// Toast container
const toastContainer = document.getElementById('toastContainer');

let pendingConfirmAction = null;

// Modern In-App Notification (Toast)
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast-item toast-${type}`;
  toast.innerHTML = `
    <span class="material-symbols-outlined text-[18px]">
      ${type === 'error' ? 'error' : 'check_circle'}
    </span>
    <span>${escapeHtml(message)}</span>
  `;
  toastContainer.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 250);
  }, 3500);
}

// Modern In-App Confirmation Modal
function showConfirmDialog({ title, message, isDanger = true, onConfirm }) {
  confirmDialogTitle.textContent = title || 'Confirm Action';
  confirmDialogMessage.textContent = message || 'Are you sure you want to proceed?';
  
  if (isDanger) {
    confirmIconWrap.style.background = 'var(--error-container)';
    confirmIconWrap.style.color = 'var(--error)';
    confirmIcon.textContent = 'warning';
    btnConfirmAccept.style.background = 'var(--error)';
    btnConfirmAccept.style.color = '#fff';
  } else {
    confirmIconWrap.style.background = 'var(--surface-container)';
    confirmIconWrap.style.color = 'var(--text-primary)';
    confirmIcon.textContent = 'help';
    btnConfirmAccept.style.background = 'var(--primary)';
    btnConfirmAccept.style.color = 'var(--on-primary)';
  }

  pendingConfirmAction = onConfirm;
  openModal(confirmDialogModal);
}

btnConfirmAccept.addEventListener('click', () => {
  closeModal(confirmDialogModal);
  if (typeof pendingConfirmAction === 'function') {
    pendingConfirmAction();
  }
});
btnConfirmCancel.addEventListener('click', () => {
  closeModal(confirmDialogModal);
  pendingConfirmAction = null;
});

// Format numbers
function formatNum(num) {
  return new Intl.NumberFormat('en-US').format(num || 0);
}

function rankClass(rank) {
  return (rank || '').toLowerCase().replace(/\s+/g, '-');
}

// Real-time Countdown Timer runner
let countdownInterval = null;

function startCountdownClock() {
  if (countdownInterval) clearInterval(countdownInterval);

  function updateClock() {
    if (!countdownClockDisplay) return;

    if (!cycleData || !cycleData.end_datetime) {
      countdownClockDisplay.textContent = '--:--:--';
      return;
    }

    const targetTime = new Date(cycleData.end_datetime).getTime();
    const now = Date.now();
    const diff = targetTime - now;

    if (isNaN(targetTime)) {
      countdownClockDisplay.textContent = '--:--:--';
      return;
    }

    if (diff <= 0) {
      countdownClockDisplay.textContent = '00:00:00 (Cycle Finished)';
      return;
    }

    const totalSeconds = Math.floor(diff / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const pad = n => String(n).padStart(2, '0');
    const dayStr = days > 0 ? `${days}d ` : '';
    countdownClockDisplay.textContent = `${dayStr}${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }

  updateClock();
  countdownInterval = setInterval(updateClock, 1000);
}

// Fetch cycle info
async function loadCycleInfo() {
  try {
    const res = await fetch('/api/cycle-info');
    const data = await res.json();
    cycleData = data;
    cycleWeekLabel.textContent = `Week ${data.weekNumber || 1}`;
    cycleDateRangeLabel.textContent = data.cycleDateRange || '';
    if (newWeekNumberInput) newWeekNumberInput.value = (data.weekNumber || 1) + 1;
    startCountdownClock();
  } catch (err) {
    console.error('Failed to load cycle info', err);
  }
}

// Check session
async function checkAuthStatus() {
  try {
    const res = await fetch('/api/auth/status');
    const data = await res.json();
    isAdmin = data.isAdmin;
    updateAdminUI(data.username);
  } catch (err) {
    console.error('Failed to check auth', err);
  }
}

function updateAdminUI(username) {
  const auditTab = document.querySelector('.admin-only-tab');
  if (isAdmin) {
    adminPanel.style.display = 'block';
    adminGreeting.textContent = `admin (${username || 'leader'})`;
    authBtnLabel.textContent = 'Logout';
    btnAuthToggle.classList.add('active');
    if (auditTab) auditTab.style.display = 'block';
  } else {
    adminPanel.style.display = 'none';
    authBtnLabel.textContent = 'Admin';
    btnAuthToggle.classList.remove('active');
    if (auditTab) auditTab.style.display = 'none';
    if (currentFilter === 'audit') {
      currentFilter = 'all';
      document.querySelectorAll('.filter-chip').forEach(b => b.classList.toggle('active', b.dataset.filter === 'all'));
    }
  }
}

// Fetch and render Leaderboard
async function loadLeaderboard() {
  leaderboardContainer.innerHTML = '<div class="state-message">Loading clan roster...</div>';

  const isWeeklyMode = (currentFilter === 'weekly' || currentFilter === 'audit');
  const endpoint = isWeeklyMode ? '/api/leaderboard/weekly' : '/api/leaderboard/all-time';

  try {
    const res = await fetch(endpoint);
    const data = await res.json();

    if (!data.members || data.members.length === 0) {
      leaderboardContainer.innerHTML = '<div class="state-message">No members found in clan roster.</div>';
      return;
    }

    membersData = data.members;
    renderRoster();
  } catch (err) {
    console.error(err);
    leaderboardContainer.innerHTML = '<div class="state-message" style="color: #ba1a1a;">Failed to load data from server.</div>';
  }
}

function renderRoster() {
  if (currentFilter === 'weekly' || currentFilter === 'audit') {
    ruleBanner.className = 'rule-banner warning-mode';
    ruleBannerText.innerHTML = `
      <strong>Weekly Contribution Policy:</strong> Audited per-day: members are expected to have at least <strong>1,000 Gems per day</strong> since joining. Mid-week newcomers only need 1,000 gems per day active.
    `;
  } else {
    ruleBanner.className = 'rule-banner';
    ruleBannerText.innerHTML = `
      <strong>Spin Rules:</strong> Rookie &amp; Member earn 1 spin per 200k Exp. Veteran+ earn 1 spin per 150k Exp. Promotion to Veteran awards an instant +1 bonus spin and resets spin counting progress to 0 (all-time Exp remains intact).
    `;
  }

  let filtered = [...membersData];

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    filtered = filtered.filter(m => 
      (m.name || '').toLowerCase().includes(q) || 
      (m.rank || '').toLowerCase().includes(q)
    );
  }

  if (currentFilter === 'audit') {
    filtered = filtered.filter(m => m.warning_kick);
  }

  if (filtered.length === 0) {
    leaderboardContainer.innerHTML = '<div class="state-message">No members match your criteria.</div>';
    return;
  }

  const isWeeklyView = (currentFilter === 'weekly' || currentFilter === 'audit');

  leaderboardContainer.innerHTML = filtered.map(m => {
    const isTop = m.position <= 3;
    const posStr = m.position < 10 ? `0${m.position}` : `${m.position}`;

    const threshold = m.next_spin_threshold || 200000;
    const progress = m.exp_progress || 0;
    const progressPercent = Math.min(100, Math.round((progress / threshold) * 100));

    // Titles (Clan MVP, Top 2, Top 3) without emojis
    // Visible in both Weekly Contribution and All-Time view
    let titlesList = [];
    if (isWeeklyView) {
      if (Array.isArray(m.titleBadges) && m.titleBadges.length > 0) {
        titlesList = m.titleBadges;
      } else if (m.titleBadge) {
        titlesList = [m.titleBadge];
      }
    } else {
      if (Array.isArray(m.allTimeTitles) && m.allTimeTitles.length > 0) {
        titlesList = m.allTimeTitles;
      }
    }

    const titleBadgesHtml = titlesList.map(t => {
      const tierClass = t.tier || 'top-1';
      return `
        <span class="title-badge-clean ${tierClass}">
          <span>${t.label}</span>
          ${t.streak ? `<span class="streak-pill-clean">${t.streak}</span>` : ''}
        </span>
      `;
    }).join(' ');

    const hasMultipleTitles = titlesList.length >= 2;
    const inlineTitleHtml = (!hasMultipleTitles && titlesList.length === 1) ? titleBadgesHtml : '';
    const belowTitleHtml = hasMultipleTitles ? `<div class="player-titles-below-row">${titleBadgesHtml}</div>` : '';

    // Days tag (e.g. "20 day" instead of "20d in clan")
    const daysText = `${m.days_in_clan || 1} day`;

    return `
      <article class="member-card ${m.warning_kick ? 'card-deficit' : ''}" data-id="${m.id}">
        <div class="card-header-row">
          <div class="card-player-info">
            <div class="rank-badge-number ${isTop ? 'top-rank' : ''}">${posStr}</div>
            <div class="player-details">
              <div class="player-name-row">
                <span class="player-name">${escapeHtml(m.name)}</span>
                ${inlineTitleHtml}
              </div>
              ${belowTitleHtml}
              <div class="player-sub-row">
                <span class="rank-pill ${rankClass(m.rank)}">${m.rank}</span>
                <span class="days-tag">${daysText}</span>
              </div>
            </div>
          </div>

          <div class="card-score-col">
            <span class="score-exp">${formatNum(isWeeklyView ? m.weekly_exp : m.exp)} <span style="font-size: 11px; font-weight: normal; color: var(--text-secondary);">EXP</span></span>
            <div class="score-gems-row">
              <span class="material-symbols-outlined text-[14px]">diamond</span>
              <span>${formatNum(isWeeklyView ? m.total_gems : m.gems)} Total Gems</span>
            </div>
          </div>
        </div>

        ${isWeeklyView ? `
          ${m.warning_kick ? `
            <div class="deficit-alert-box">
              <span class="deficit-pill">Kick Warning</span>
              <span class="deficit-desc">${m.warning_reasons.join(' • ')}</span>
            </div>
          ` : `
            <div class="safe-status-box">
              <div style="display: flex; align-items: center; gap: 4px;">
                <span>Audit requirement fulfilled (Safe: ${formatNum(m.total_gems)} / ${formatNum(m.target_gems)} gems for ${m.audit_days || m.days_in_clan}d)</span>
              </div>
            </div>
          `}
        ` : `
          <div class="spin-tracker-box">
            <div class="spin-tracker-top">
              <div class="spin-badge-group">
                <span class="spin-avail-pill">${m.available_spins !== undefined ? m.available_spins : (m.spins || 0)} Spins Available</span>
                <span class="spin-used-pill">• ${m.used_spins || 0} Used</span>
              </div>
              <span class="spin-goal-text">${formatNum(progress)} / ${formatNum(threshold)} EXP per spin</span>
            </div>
            <div class="spin-bar-track" aria-hidden="true">
              <div class="spin-bar-fill" style="width: ${progressPercent}%;"></div>
            </div>
          </div>
        `}

        ${isAdmin ? `
          <div class="card-admin-actions">
            <button class="btn-card-edit-stitch" type="button" onclick="openEditMember('${m.id}')">
              <span class="material-symbols-outlined text-[15px]">tune</span>
              Edit Stats
            </button>
            <button class="btn-card-del-stitch" type="button" onclick="confirmDeleteMember('${m.id}', '${escapeHtml(m.name)}')">
              <span class="material-symbols-outlined text-[15px]">delete</span>
              Delete
            </button>
          </div>
        ` : ''}
      </article>
    `;
  }).join('');
}

function escapeHtml(str) {
  return (str || '').replace(/[&<>'"]/g, tag => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[tag] || tag));
}

// Filter pill clicks
filterPills.addEventListener('click', (e) => {
  const target = e.target.closest('.filter-chip');
  if (!target) return;

  document.querySelectorAll('.filter-chip').forEach(btn => btn.classList.remove('active'));
  target.classList.add('active');

  const filter = target.dataset.filter;
  const oldFilter = currentFilter;
  currentFilter = filter;

  const wasWeekly = (oldFilter === 'weekly' || oldFilter === 'audit');
  const isWeekly = (filter === 'weekly' || filter === 'audit');

  if (wasWeekly !== isWeekly) {
    loadLeaderboard();
  } else {
    renderRoster();
  }
});

// Search input handler
memberSearchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value;
  btnClearSearch.style.display = searchQuery ? 'flex' : 'none';
  renderRoster();
});

btnClearSearch.addEventListener('click', () => {
  memberSearchInput.value = '';
  searchQuery = '';
  btnClearSearch.style.display = 'none';
  renderRoster();
});

// Modal helpers
function openModal(el) {
  el.classList.add('open');
}

function closeModal(el) {
  el.classList.remove('open');
}

// Admin Auth toggle with modern dialog
btnAuthToggle.addEventListener('click', () => {
  if (isAdmin) {
    showConfirmDialog({
      title: 'Sign Out Admin',
      message: 'Are you sure you want to log out from the Far Clan admin console?',
      isDanger: false,
      onConfirm: () => {
        fetch('/api/auth/logout', { method: 'POST' }).then(() => {
          isAdmin = false;
          updateAdminUI();
          loadLeaderboard();
          showToast('Logged out successfully.');
        });
      }
    });
  } else {
    openModal(loginModal);
    document.getElementById('loginUsername').focus();
  }
});

btnCloseLogin.addEventListener('click', () => closeModal(loginModal));

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('loginUsername').value;
  const password = document.getElementById('loginPassword').value;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (res.ok) {
      isAdmin = true;
      closeModal(loginModal);
      loginForm.reset();
      updateAdminUI(data.username);
      loadLeaderboard();
      showToast('Signed in successfully as Admin.');
    } else {
      showToast(data.error || 'Login failed.', 'error');
    }
  } catch (err) {
    showToast('Network error occurred.', 'error');
  }
});

// Add Member Modal handlers
btnOpenAddMember.addEventListener('click', () => {
  openModal(addMemberModal);
  document.getElementById('newMemberName').focus();
});
btnCloseAddMember.addEventListener('click', () => closeModal(addMemberModal));

addMemberForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('newMemberName').value;
  const rank = document.getElementById('newMemberRank').value;
  const days_in_clan = document.getElementById('newMemberDays').value;
  const gems_active_days = document.getElementById('newMemberGemsDays') ? document.getElementById('newMemberGemsDays').value : undefined;
  const total_exp = document.getElementById('newMemberExp').value;
  const total_gems = document.getElementById('newMemberGems').value;
  const current_spins = document.getElementById('newMemberSpins').value;
  const used_spins = document.getElementById('newMemberUsedSpins').value;

  try {
    const res = await fetch('/api/admin/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, rank, days_in_clan, gems_active_days, total_exp, total_gems, current_spins, used_spins })
    });
    const data = await res.json();

    if (res.ok) {
      closeModal(addMemberModal);
      addMemberForm.reset();
      loadLeaderboard();
      showToast(`Member ${name} added successfully.`);
    } else {
      showToast(data.error || 'Failed to add member.', 'error');
    }
  } catch (err) {
    showToast('Failed to connect to server.', 'error');
  }
});

// Edit Member Modal handlers
window.openEditMember = function(memberId) {
  const m = membersData.find(item => String(item.id) === String(memberId));
  if (!m) return;

  document.getElementById('editMemberId').value = m.id;
  document.getElementById('editMemberDisplayName').textContent = m.name;
  document.getElementById('editMemberName').value = m.name;
  document.getElementById('editMemberRank').value = m.rank;
  document.getElementById('editDaysInClan').value = m.days_in_clan !== undefined ? m.days_in_clan : 1;
  const editGemsDaysEl = document.getElementById('editGemsActiveDays');
  if (editGemsDaysEl) {
    editGemsDaysEl.value = (m.gems_active_days !== undefined && m.gems_active_days !== null) ? m.gems_active_days : '';
  }
  
  editMemberModal.dataset.originalRank = m.rank;
  editMemberModal.dataset.hasPromotionBonusApplied = 'false';

  document.querySelectorAll('.rank-choice-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.rank === m.rank);
  });

  const editDiscordIdInput = document.getElementById('editDiscordId');
  if (editDiscordIdInput) editDiscordIdInput.value = m.discord_id || '';

  const editVeteranBaseExpInput = document.getElementById('editVeteranBaseExp');
  if (editVeteranBaseExpInput) editVeteranBaseExpInput.value = (m.veteran_base_exp !== null && m.veteran_base_exp !== undefined) ? m.veteran_base_exp : '';

  // Spin balances & baseline trackers
  const baseAvailSpins = m.available_spins !== undefined ? m.available_spins : (m.spins || 0);
  const baseUsedSpins = m.used_spins !== undefined ? m.used_spins : 0;
  const baseTotalExp = m.exp !== undefined ? m.exp : (m.total_exp || 0);
  const baseWeeklyExp = m.weekly_exp || 0;
  const baseTotalGems = m.gems !== undefined ? m.gems : (m.total_gems || 0);
  const baseWeeklyGems = m.weekly_gems || 0;
  const baseProgress = m.exp_progress || m.exp_progress_for_spin || 0;

  editAvailSpins.value = baseAvailSpins;
  editAvailSpins.dataset.original = baseAvailSpins;
  editUsedSpins.value = baseUsedSpins;
  editUsedSpins.dataset.original = baseUsedSpins;

  editMemberModal.dataset.memberRank = m.rank || 'Member';
  editMemberModal.dataset.baseExpProgress = baseProgress;

  const editTotalExpInput = document.getElementById('editTotalExp');
  const editWeeklyExpInput = document.getElementById('editWeeklyExp');
  const expDiffBadge = document.getElementById('expDiffBadge');

  editTotalExpInput.value = baseTotalExp;
  editTotalExpInput.dataset.original = baseTotalExp;
  editWeeklyExpInput.value = baseWeeklyExp;
  editWeeklyExpInput.dataset.original = baseWeeklyExp;

  if (expDiffBadge) {
    expDiffBadge.style.display = 'none';
    expDiffBadge.textContent = '+0 Weekly';
  }

  const editTotalGemsInput = document.getElementById('editTotalGems');
  const editWeeklyGemsInput = document.getElementById('editWeeklyGems');
  const gemsDiffBadge = document.getElementById('gemsDiffBadge');

  editTotalGemsInput.value = baseTotalGems;
  editTotalGemsInput.dataset.original = baseTotalGems;
  editWeeklyGemsInput.value = baseWeeklyGems;
  editWeeklyGemsInput.dataset.original = baseWeeklyGems;

  if (gemsDiffBadge) {
    gemsDiffBadge.style.display = 'none';
    gemsDiffBadge.textContent = '+0 Weekly';
  }

  // Title counters
  if (editMvpCount) editMvpCount.value = m.mvp_count || m.mvp_streak || 0;
  if (editTop2Count) editTop2Count.value = m.top2_count || m.top2_streak || 0;
  if (editTop3Count) editTop3Count.value = m.top3_count || m.top3_streak || 0;


  openModal(editMemberModal);
};

// Helper: spin threshold per rank
function getSpinThreshold(rank) {
  return ['Veteran', 'Elder', 'Co Leader', 'Leader'].includes(rank) ? 150000 : 200000;
}

// Live EXP difference calculation, Weekly EXP sync, and Auto Spin conversion
const editTotalExpInput = document.getElementById('editTotalExp');
const editWeeklyExpInput = document.getElementById('editWeeklyExp');
const expDiffBadge = document.getElementById('expDiffBadge');

if (editTotalExpInput) {
  editTotalExpInput.addEventListener('input', () => {
    const originalTotal = parseInt(editTotalExpInput.dataset.original, 10) || 0;
    const originalWeekly = parseInt(editWeeklyExpInput.dataset.original, 10) || 0;
    const originalAvailSpins = parseInt(editAvailSpins.dataset.original, 10) || 0;
    const baseProgress = parseInt(editMemberModal.dataset.baseExpProgress, 10) || 0;
    const currentRank = document.getElementById('editMemberRank').value || editMemberModal.dataset.memberRank || 'Member';
    const threshold = getSpinThreshold(currentRank);

    const newTotal = parseInt(editTotalExpInput.value, 10) || 0;
    const diff = newTotal - originalTotal;

    if (diff > 0) {
      // Calculate spins earned from this difference
      const totalEarnedExp = baseProgress + diff;
      const earnedSpins = Math.floor(totalEarnedExp / threshold);

      if (expDiffBadge) {
        expDiffBadge.style.display = 'inline-block';
        expDiffBadge.className = 'input-preview-badge badge-diff';
        const spinText = earnedSpins > 0 ? ` (+${earnedSpins} Spin)` : '';
        expDiffBadge.textContent = `+${formatNum(diff)} Weekly${spinText}`;
      }
      if (editWeeklyExpInput) {
        editWeeklyExpInput.value = Math.max(0, originalWeekly + diff);
      }
      if (editAvailSpins) {
        editAvailSpins.value = Math.max(0, originalAvailSpins + earnedSpins);
      }
    } else {
      if (expDiffBadge) {
        expDiffBadge.style.display = 'none';
      }
      if (editWeeklyExpInput) {
        editWeeklyExpInput.value = originalWeekly;
      }
      if (editAvailSpins) {
        editAvailSpins.value = originalAvailSpins;
      }
    }
  });
}

// Live Gems difference calculation and Weekly Gems sync
const editTotalGemsInput = document.getElementById('editTotalGems');
const editWeeklyGemsInput = document.getElementById('editWeeklyGems');
const gemsDiffBadge = document.getElementById('gemsDiffBadge');

if (editTotalGemsInput) {
  editTotalGemsInput.addEventListener('input', () => {
    const originalTotalGems = parseInt(editTotalGemsInput.dataset.original, 10) || 0;
    const originalWeeklyGems = parseInt(editWeeklyGemsInput.dataset.original, 10) || 0;
    const newTotalGems = parseInt(editTotalGemsInput.value, 10) || 0;
    const diffGems = newTotalGems - originalTotalGems;

    if (diffGems > 0) {
      if (gemsDiffBadge) {
        gemsDiffBadge.style.display = 'inline-block';
        gemsDiffBadge.className = 'input-preview-badge badge-diff';
        gemsDiffBadge.textContent = `+${formatNum(diffGems)} to Weekly`;
      }
      if (editWeeklyGemsInput) {
        editWeeklyGemsInput.value = Math.max(0, originalWeeklyGems + diffGems);
      }
    } else {
      if (gemsDiffBadge) {
        gemsDiffBadge.style.display = 'none';
      }
      if (editWeeklyGemsInput) {
        editWeeklyGemsInput.value = originalWeeklyGems;
      }
    }
  });
}

// Delegate quick chips (+10k, +50k, +100k, +1M, etc.)
document.addEventListener('click', (e) => {
  const chip = e.target.closest('.quick-chip');
  if (chip) {
    const parentRow = chip.closest('.quick-chip-row');
    const targetId = parentRow ? parentRow.dataset.target : null;
    if (targetId) {
      const input = document.getElementById(targetId);
      if (input) {
        const currentVal = parseInt(input.value, 10) || 0;
        const addVal = parseInt(chip.dataset.val, 10) || 0;
        input.value = currentVal + addVal;
        updateInputPreviews();
      }
    }
    return;
  }

  const clearChip = e.target.closest('.quick-chip-clear');
  if (clearChip) {
    const targetId = clearChip.dataset.target;
    if (targetId) {
      const input = document.getElementById(targetId);
      if (input) {
        input.value = '';
        updateInputPreviews();
      }
    }
  }
});

// Automatic +1 Spin upon switching to Veteran
rankPillGrid.addEventListener('click', (e) => {
  const target = e.target.closest('.rank-choice-pill');
  if (!target) return;

  const originalRank = editMemberModal.dataset.originalRank || 'Member';
  const previouslyWasNonVet = (originalRank === 'Rookie' || originalRank === 'Member');
  const selectedRank = target.dataset.rank;
  const isNowVetOrHigher = ['Veteran', 'Elder', 'Co Leader', 'Leader'].includes(selectedRank);
  const bonusAlreadyApplied = (editMemberModal.dataset.hasPromotionBonusApplied === 'true');

  document.querySelectorAll('.rank-choice-pill').forEach(btn => btn.classList.remove('active'));
  target.classList.add('active');
  document.getElementById('editMemberRank').value = selectedRank;

  if (previouslyWasNonVet && isNowVetOrHigher && !bonusAlreadyApplied) {
    const currentSpins = parseInt(editAvailSpins.value, 10) || 0;
    editAvailSpins.value = currentSpins + 1;
    editMemberModal.dataset.hasPromotionBonusApplied = 'true';
    showToast('Promoted to Veteran! +1 Available Spin bonus applied automatically.');
  } else if (previouslyWasNonVet && !isNowVetOrHigher && bonusAlreadyApplied) {
    const currentSpins = parseInt(editAvailSpins.value, 10) || 0;
    if (currentSpins > 0) editAvailSpins.value = currentSpins - 1;
    editMemberModal.dataset.hasPromotionBonusApplied = 'false';
  }
});

// Available Spin Stepper
btnAvailMinus.addEventListener('click', () => {
  const val = parseInt(editAvailSpins.value, 10) || 0;
  if (val > 0) editAvailSpins.value = val - 1;
});

btnAvailPlus.addEventListener('click', () => {
  const val = parseInt(editAvailSpins.value, 10) || 0;
  editAvailSpins.value = val + 1;
});

// Used Spin Stepper (Used +1 -> Available -1)
btnUsedMinus.addEventListener('click', () => {
  const val = parseInt(editUsedSpins.value, 10) || 0;
  if (val > 0) editUsedSpins.value = val - 1;
});

btnUsedPlus.addEventListener('click', () => {
  const val = parseInt(editUsedSpins.value, 10) || 0;
  editUsedSpins.value = val + 1;

  const availVal = parseInt(editAvailSpins.value, 10) || 0;
  if (availVal > 0) {
    editAvailSpins.value = availVal - 1;
  }
});

btnCloseEditMember.addEventListener('click', () => closeModal(editMemberModal));

editMemberForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('editMemberId').value;
  const name = document.getElementById('editMemberName').value;
  const rank = document.getElementById('editMemberRank').value;
  const days_in_clan = document.getElementById('editDaysInClan').value;
  const gems_active_days = document.getElementById('editGemsActiveDays') ? document.getElementById('editGemsActiveDays').value : undefined;
  const discord_id = document.getElementById('editDiscordId') ? document.getElementById('editDiscordId').value.trim() : undefined;
  const veteran_base_exp = document.getElementById('editVeteranBaseExp') ? document.getElementById('editVeteranBaseExp').value : undefined;
  const total_exp = document.getElementById('editTotalExp').value;
  const total_gems = document.getElementById('editTotalGems').value;
  const current_spins = editAvailSpins.value;
  const used_spins = editUsedSpins.value;
  const weekly_exp = document.getElementById('editWeeklyExp').value;
  const weekly_gems = document.getElementById('editWeeklyGems').value;
  const mvp_count = editMvpCount ? editMvpCount.value : 0;
  const top2_count = editTop2Count ? editTop2Count.value : 0;
  const top3_count = editTop3Count ? editTop3Count.value : 0;

  try {
    const res = await fetch(`/api/admin/members/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        rank,
        days_in_clan,
        gems_active_days,
        discord_id,
        veteran_base_exp,
        total_exp,
        total_gems,
        current_spins,
        used_spins,
        weekly_exp,
        weekly_gems,
        mvp_count,
        top2_count,
        top3_count
      })
    });
    const data = await res.json();

    if (res.ok) {
      closeModal(editMemberModal);
      loadLeaderboard();
      showToast(`Member ${name} updated successfully.`);
    } else {
      showToast(data.error || 'Failed to update member.', 'error');
    }
  } catch (err) {
    showToast('Error updating member.', 'error');
  }
});

// Modern UI Confirmation for Delete Member
window.confirmDeleteMember = function(id, name, fromModal = false) {
  showConfirmDialog({
    title: 'Delete Member',
    message: `Are you sure you want to remove "${name}" from Far Clan? This action cannot be undone.`,
    isDanger: true,
    onConfirm: async () => {
      try {
        const res = await fetch(`/api/admin/members/${id}`, { method: 'DELETE' });
        const data = await res.json();

        if (res.ok) {
          if (fromModal) closeModal(editMemberModal);
          loadLeaderboard();
          showToast(`Member "${name}" was successfully removed.`);
        } else {
          showToast(data.error || 'Failed to delete member.', 'error');
        }
      } catch (err) {
        showToast('Failed to connect to server.', 'error');
      }
    }
  });
};

btnDeleteCurrentMember.addEventListener('click', () => {
  const id = document.getElementById('editMemberId').value;
  const name = document.getElementById('editMemberName').value;
  confirmDeleteMember(id, name, true);
});

// Reset Week
btnOpenResetWeekly.addEventListener('click', () => {
  newWeekNumberInput.value = (cycleData.weekNumber || 1) + 1;
  const now = new Date();
  const nextSunday = new Date(now);
  nextSunday.setDate(now.getDate() + 7);
  nextSunday.setHours(23, 59, 0, 0);

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  newDateRangeInput.value = `${months[now.getMonth()]} ${now.getDate()} - ${months[nextSunday.getMonth()]} ${nextSunday.getDate()}, ${nextSunday.getFullYear()}`;
  
  if (newEndDatetimeInput) {
    // Format to YYYY-MM-DDTHH:MM for datetime-local input
    const pad = n => String(n).padStart(2, '0');
    const yyyy = nextSunday.getFullYear();
    const mm = pad(nextSunday.getMonth() + 1);
    const dd = pad(nextSunday.getDate());
    const hh = pad(nextSunday.getHours());
    const min = pad(nextSunday.getMinutes());
    newEndDatetimeInput.value = `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  }

  openModal(resetWeekModal);
});

function bindDiscordAction(buttonId, endpoint, defaultError, confirmTitle, confirmMessage) {
  const btn = document.getElementById(buttonId);
  if (!btn) return;

  btn.addEventListener('click', () => {
    showConfirmDialog({
      title: confirmTitle,
      message: confirmMessage,
      isDanger: false,
      onConfirm: async () => {
        const originalHTML = btn.innerHTML;
        btn.style.minWidth = `${btn.offsetWidth}px`;
        btn.style.justifyContent = 'center';
        btn.style.opacity = '0.6';
        btn.disabled = true;
        try {
          const res = await fetch(endpoint, { method: 'POST' });
          const data = await res.json();
          showToast(res.ok ? (data.message || 'Sent to Discord!') : (data.error || defaultError), res.ok ? 'success' : 'error');
        } catch (err) {
          showToast('Failed to connect to server.', 'error');
        } finally {
          btn.disabled = false;
          btn.style.minWidth = '';
          btn.style.opacity = '';
          btn.innerHTML = originalHTML;
        }
      }
    });
  });
}

bindDiscordAction(
  'btnAnnounceDiscord',
  '/api/admin/announce-discord',
  'Failed to announce to Discord.',
  'Announce EXP Leaderboard?',
  'Send the full Weekly EXP Leaderboard to the Contribution Log Discord channel?'
);
bindDiscordAction(
  'btnAnnounceTop5',
  '/api/admin/announce-top5',
  'Failed to announce Top 5.',
  'Announce Top 5 Weekly?',
  'Send the Top 5 Weekly & Rewards announcement to the Weekly Event Discord channel?'
);
bindDiscordAction(
  'btnAnnounceWarning',
  '/api/admin/announce-warning',
  'Failed to announce warning.',
  'Announce Warning Audit?',
  'Send the Warning List (Gems & EXP) to the Contribution Log Discord channel?'
);

// Weekly Event Custom Announcement Modal
const weeklyEventModal = document.getElementById('weeklyEventModal');
const btnOpenEventModal = document.getElementById('btnOpenEventModal');
const btnCloseEventModal = document.getElementById('btnCloseEventModal');
const btnCancelEventModal = document.getElementById('btnCancelEventModal');
const weeklyEventForm = document.getElementById('weeklyEventForm');

if (btnOpenEventModal && weeklyEventModal) {
  btnOpenEventModal.addEventListener('click', () => {
    const startInput = document.getElementById('eventStartDatetime');
    const endInput = document.getElementById('eventEndDatetime');
    const pad = n => String(n).padStart(2, '0');
    const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    if (startInput && !startInput.value) {
      const now = new Date();
      startInput.value = toLocalInput(now);
    }
    if (endInput && !endInput.value) {
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 7);
      endInput.value = toLocalInput(nextWeek);
    }
    openModal(weeklyEventModal);
  });
}
if (btnCloseEventModal && weeklyEventModal) {
  btnCloseEventModal.addEventListener('click', () => closeModal(weeklyEventModal));
}
if (btnCancelEventModal && weeklyEventModal) {
  btnCancelEventModal.addEventListener('click', () => closeModal(weeklyEventModal));
}

if (weeklyEventForm) {
  weeklyEventForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('btnSubmitEvent');
    const originalText = submitBtn ? submitBtn.textContent : 'Send to Weekly Event';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending...';
    }

    try {
      const res = await fetch('/api/admin/announce-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: document.getElementById('eventTitle').value.trim(),
          startDatetime: new Date(document.getElementById('eventStartDatetime').value).toISOString(),
          endDatetime: new Date(document.getElementById('eventEndDatetime').value).toISOString(),
          description: document.getElementById('eventDescription').value.trim(),
          reward1: document.getElementById('eventReward1').value.trim(),
          reward2: document.getElementById('eventReward2').value.trim(),
          reward3: document.getElementById('eventReward3').value.trim(),
          closing: document.getElementById('eventClosing').value.trim(),
          mentionEveryone: document.getElementById('eventMentionEveryone').checked
        })
      });
      const data = await res.json();
      if (res.ok) {
        closeModal(weeklyEventModal);
        showToast(data.message || 'Weekly event announced to Discord!');
      } else {
        showToast(data.error || 'Failed to announce event.', 'error');
      }
    } catch (err) {
      showToast('Failed to connect to server.', 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    }
  });
}

// Claim Prize Modal
const claimPrizeModal = document.getElementById('claimPrizeModal');
const btnOpenClaimPrize = document.getElementById('btnOpenClaimPrize');
const btnCloseClaimPrize = document.getElementById('btnCloseClaimPrize');
const btnCancelClaimPrize = document.getElementById('btnCancelClaimPrize');
const claimPrizeForm = document.getElementById('claimPrizeForm');

if (btnOpenClaimPrize && claimPrizeModal) {
  btnOpenClaimPrize.addEventListener('click', () => {
    const optionsHtml = (allMembersData || [])
      .map(m => `<option value="${m.id}">${escapeHtml(m.name)} (${escapeHtml(m.rank)})</option>`)
      .join('');

    ['claimWinner1', 'claimWinner2', 'claimWinner3'].forEach((selectId, idx) => {
      const sel = document.getElementById(selectId);
      if (sel) {
        sel.innerHTML = optionsHtml || '<option value="">No members found</option>';
        if (allMembersData && allMembersData[idx]) {
          sel.value = allMembersData[idx].id;
        }
      }
    });
    openModal(claimPrizeModal);
  });
}
if (btnCloseClaimPrize && claimPrizeModal) {
  btnCloseClaimPrize.addEventListener('click', () => closeModal(claimPrizeModal));
}
if (btnCancelClaimPrize && claimPrizeModal) {
  btnCancelClaimPrize.addEventListener('click', () => closeModal(claimPrizeModal));
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

if (claimPrizeForm) {
  claimPrizeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('btnSubmitClaim');
    const originalText = submitBtn ? submitBtn.textContent : 'Send Claim Prize';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending...';
    }

    try {
      const fileInput = document.getElementById('claimImageInput');
      const files = fileInput && fileInput.files ? Array.from(fileInput.files).slice(0, 3) : [];
      const images = [];

      for (const file of files) {
        const base64 = await readFileAsDataURL(file);
        images.push({ base64, name: file.name });
      }

      const res = await fetch('/api/admin/announce-claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          winnerIds: [
            document.getElementById('claimWinner1').value,
            document.getElementById('claimWinner2').value,
            document.getElementById('claimWinner3').value
          ].filter(Boolean),
          description: document.getElementById('claimDescription').value.trim(),
          images
        })
      });
      const data = await res.json();
      if (res.ok) {
        claimPrizeForm.reset();
        closeModal(claimPrizeModal);
        showToast(data.message || 'Claim Prize announced to Discord!');
      } else {
        showToast(data.error || 'Failed to announce claim.', 'error');
      }
    } catch (err) {
      showToast('Failed to send claim prize.', 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    }
  });
}

btnCloseResetWeek.addEventListener('click', () => closeModal(resetWeekModal));
btnCancelResetWeek.addEventListener('click', () => closeModal(resetWeekModal));

resetWeekForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const weekNumber = newWeekNumberInput.value;
  const cycleDateRange = newDateRangeInput.value;
  const end_datetime = newEndDatetimeInput ? newEndDatetimeInput.value : null;

  try {
    const res = await fetch('/api/admin/reset-weekly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ weekNumber, cycleDateRange, end_datetime })
    });
    const data = await res.json();

    if (res.ok) {
      closeModal(resetWeekModal);
      await loadCycleInfo();
      loadLeaderboard();
      showToast(data.message || 'Weekly cycle reset successfully.');
    } else {
      showToast(data.error || 'Failed to reset week.', 'error');
    }
  } catch (err) {
    showToast('Failed to connect to server.', 'error');
  }
});

// Close modals on Escape
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeModal(loginModal);
    closeModal(addMemberModal);
    closeModal(editMemberModal);
    closeModal(resetWeekModal);
    closeModal(confirmDialogModal);
  }
});

// Initialize
checkAuthStatus().then(() => {
  loadCycleInfo();
  loadLeaderboard();
});
