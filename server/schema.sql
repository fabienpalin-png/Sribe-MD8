-- ScribeMD 8 Cloud - schema MySQL / MariaDB
-- Utilisable manuellement ; install.php cree et migre aussi ces tables.

CREATE TABLE IF NOT EXISTS md8_users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','user') NOT NULL DEFAULT 'user',
  quota_bytes BIGINT UNSIGNED NOT NULL DEFAULT 67108864,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_md8_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_workspaces (
  user_id INT UNSIGNED NOT NULL,
  revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  data LONGTEXT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_md8_workspaces_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_devices (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  device_id VARCHAR(120) NOT NULL,
  label VARCHAR(190) NOT NULL DEFAULT '',
  first_seen DATETIME NOT NULL,
  last_seen DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_md8_device (user_id, device_id),
  CONSTRAINT fk_md8_devices_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_invitations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(96) NOT NULL,
  email VARCHAR(190) NULL,
  note VARCHAR(255) NOT NULL DEFAULT '',
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NULL,
  used_at DATETIME NULL,
  used_by INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_md8_invitation_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_audit_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor VARCHAR(190) NOT NULL DEFAULT '',
  action VARCHAR(80) NOT NULL,
  target VARCHAR(255) NOT NULL DEFAULT '',
  details TEXT NULL,
  ip VARCHAR(45) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_md8_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_access_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL DEFAULT '',
  email VARCHAR(190) NOT NULL,
  message TEXT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  ip VARCHAR(45) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  handled_by INT UNSIGNED NULL,
  handled_at DATETIME NULL,
  invite_id INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_md8_requests_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_releases (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  version VARCHAR(40) NOT NULL,
  build VARCHAR(60) NOT NULL DEFAULT '',
  notes TEXT NULL,
  download_url VARCHAR(500) NOT NULL DEFAULT '',
  schema_version INT UNSIGNED NOT NULL DEFAULT 1,
  active TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  activated_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_md8_release_active (active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_reviews (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  token VARCHAR(64) NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  doc_id VARCHAR(120) NOT NULL DEFAULT '',
  title VARCHAR(255) NOT NULL DEFAULT '',
  markdown LONGTEXT NULL,
  images LONGTEXT NULL,
  reviewer VARCHAR(120) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  expires_at DATETIME NULL,
  closed_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_md8_review_token (token),
  KEY idx_md8_review_user (user_id),
  CONSTRAINT fk_md8_reviews_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_review_comments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  review_id INT UNSIGNED NOT NULL,
  author VARCHAR(120) NOT NULL DEFAULT '',
  quote TEXT NULL,
  message TEXT NOT NULL,
  proposal TEXT NULL,
  resolved TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_md8_review_comments_review (review_id, created_at),
  CONSTRAINT fk_md8_review_comments_review FOREIGN KEY (review_id) REFERENCES md8_reviews (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS md8_login_links (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  email VARCHAR(190) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  purpose VARCHAR(16) NOT NULL DEFAULT 'login',
  device_id VARCHAR(120) NOT NULL DEFAULT '',
  device_label VARCHAR(190) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_md8_login_token (token_hash),
  UNIQUE KEY uniq_md8_login_code (code_hash),
  KEY idx_md8_login_email (email),
  KEY idx_md8_login_expires (expires_at),
  CONSTRAINT fk_md8_login_links_user FOREIGN KEY (user_id) REFERENCES md8_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;