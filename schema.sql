-- Skema Database TiDB Cloud (Far Clan Leaderboard)
-- Eksekusi query ini di Web Console TiDB Cloud (SQL Editor)

CREATE TABLE IF NOT EXISTS members (
  `id` VARCHAR(64) PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL UNIQUE,
  `rank` VARCHAR(50) NOT NULL,
  `total_exp` BIGINT DEFAULT 0,
  `total_gems` BIGINT DEFAULT 0,
  `days_in_clan` INT DEFAULT 1,
  `gems_active_days` INT DEFAULT NULL,
  `current_spins` INT DEFAULT 0,
  `used_spins` INT DEFAULT 0,
  `exp_progress_for_spin` BIGINT DEFAULT 0,
  `weekly_exp` BIGINT DEFAULT 0,
  `weekly_gems` BIGINT DEFAULT 0,
  `mvp_count` INT DEFAULT 0,
  `top2_count` INT DEFAULT 0,
  `top3_count` INT DEFAULT 0,
  `mvp_streak` INT DEFAULT 0,
  `top2_streak` INT DEFAULT 0,
  `top3_streak` INT DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admins (
  `id` VARCHAR(64) PRIMARY KEY,
  `username` VARCHAR(100) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(50) DEFAULT 'admin',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cycle_settings (
  `setting_key` VARCHAR(50) PRIMARY KEY,
  `week_number` INT DEFAULT 1,
  `cycle_date_range` VARCHAR(100) DEFAULT 'Nov 24 - Nov 30, 2026',
  `end_datetime` VARCHAR(100) DEFAULT '2026-11-29T23:59:59.999Z',
  `last_midnight_utc` VARCHAR(50) DEFAULT '2026-11-29',
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cycle_history (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `member_id` VARCHAR(64),
  `member_name` VARCHAR(100),
  `rank` VARCHAR(50),
  `position` INT,
  `weekly_exp` BIGINT DEFAULT 0,
  `weekly_gems` BIGINT DEFAULT 0,
  `days_in_clan` INT DEFAULT 1,
  `total_gems` BIGINT DEFAULT 0,
  `recorded_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
