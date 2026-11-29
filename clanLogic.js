const IS_VETERAN_OR_HIGHER = {
  'Rookie': false,
  'Member': false,
  'Veteran': true,
  'Elder': true,
  'Co Leader': true,
  'Leader': true
};

function getThresholdForRank(rank) {
  return IS_VETERAN_OR_HIGHER[rank] ? 150000 : 200000;
}

function handleRankChange(oldRank, newRank, currentSpins, currentProgress) {
  const wasVet = IS_VETERAN_OR_HIGHER[oldRank];
  const isNowVet = IS_VETERAN_OR_HIGHER[newRank];

  let spins = currentSpins;
  let progress = currentProgress;

  // Promotion from non-veteran to Veteran or higher:
  if (!wasVet && isNowVet) {
    spins += 1; // +1 bonus spin
    progress = 0; // Calculation base for next spin resets to 0 (all-time exp unaffected)
  }

  return { spins, progress };
}

function calculateExpAddition(rank, addedExp, currentSpins, currentProgress, currentTotalExp) {
  const threshold = getThresholdForRank(rank);
  const newTotal = Math.max(0, currentTotalExp + addedExp);
  let spins = currentSpins;
  let progress = currentProgress + addedExp;

  if (progress >= threshold) {
    const earnedSpins = Math.floor(progress / threshold);
    spins += earnedSpins;
    progress = progress % threshold;
  }

  return {
    newTotalExp: newTotal,
    newSpins: spins,
    newProgress: progress
  };
}

module.exports = {
  handleRankChange,
  calculateExpAddition
};
