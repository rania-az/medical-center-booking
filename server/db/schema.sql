-- Medical Center Booking — MySQL schema
-- All date/times are stored as clinic local time (Europe/Athens).

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS medical_history;
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS doctor_time_off;
DROP TABLE IF EXISTS doctor_schedules;
DROP TABLE IF EXISTS doctors;
DROP TABLE IF EXISTS patients;
DROP TABLE IF EXISTS specialties;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- Login accounts for every role
CREATE TABLE users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role          ENUM('patient','doctor','secretary') NOT NULL,
  email         VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  first_name    VARCHAR(80)  NOT NULL,
  last_name     VARCHAR(80)  NOT NULL,
  phone         VARCHAR(30)  NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE specialties (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug           VARCHAR(60)  NOT NULL UNIQUE,
  name_el        VARCHAR(100) NOT NULL,
  name_en        VARCHAR(100) NOT NULL,
  description_el VARCHAR(500) NOT NULL,
  description_en VARCHAR(500) NOT NULL,
  icon           VARCHAR(40)  NOT NULL DEFAULT 'stethoscope'
) ENGINE=InnoDB;

-- Doctor profile (1:1 with a user of role 'doctor')
CREATE TABLE doctors (
  user_id          INT UNSIGNED PRIMARY KEY,
  specialty_id     INT UNSIGNED NOT NULL,
  title_el         VARCHAR(120) NOT NULL DEFAULT '',
  title_en         VARCHAR(120) NOT NULL DEFAULT '',
  bio_el           TEXT NULL,
  bio_en           TEXT NULL,
  years_experience TINYINT UNSIGNED NOT NULL DEFAULT 0,
  office           VARCHAR(40)  NULL,
  languages        VARCHAR(120) NULL,
  consultation_fee DECIMAL(7,2) NULL,
  slot_minutes     SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  CONSTRAINT fk_doctor_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_doctor_specialty FOREIGN KEY (specialty_id) REFERENCES specialties(id),
  CONSTRAINT chk_slot CHECK (slot_minutes BETWEEN 10 AND 120)
) ENGINE=InnoDB;

-- Weekly working hours. weekday: 1 = Monday ... 7 = Sunday (ISO-8601)
CREATE TABLE doctor_schedules (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doctor_id  INT UNSIGNED NOT NULL,
  weekday    TINYINT UNSIGNED NOT NULL,
  start_time TIME NOT NULL,
  end_time   TIME NOT NULL,
  CONSTRAINT fk_sched_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(user_id) ON DELETE CASCADE,
  CONSTRAINT chk_weekday CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT chk_range CHECK (end_time > start_time),
  INDEX idx_sched_doctor (doctor_id, weekday)
) ENGINE=InnoDB;

-- Days the doctor is unavailable (leave, conference...)
CREATE TABLE doctor_time_off (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doctor_id INT UNSIGNED NOT NULL,
  off_date  DATE NOT NULL,
  reason    VARCHAR(200) NULL,
  CONSTRAINT fk_off_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(user_id) ON DELETE CASCADE,
  UNIQUE KEY uq_off (doctor_id, off_date)
) ENGINE=InnoDB;

-- Patient records. A patient may have an online account (user_id)
-- or be a walk-in registered by the reception desk (user_id NULL).
CREATE TABLE patients (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NULL UNIQUE,
  first_name VARCHAR(80)  NOT NULL,
  last_name  VARCHAR(80)  NOT NULL,
  phone      VARCHAR(30)  NULL,
  email      VARCHAR(190) NULL,
  birth_date DATE NULL,
  amka       VARCHAR(11)  NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_patient_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_patient_name (last_name, first_name)
) ENGINE=InnoDB;

CREATE TABLE appointments (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doctor_id   INT UNSIGNED NOT NULL,
  patient_id  INT UNSIGNED NOT NULL,
  starts_at   DATETIME NOT NULL,
  ends_at     DATETIME NOT NULL,
  status      ENUM('booked','completed','cancelled') NOT NULL DEFAULT 'booked',
  source      ENUM('online','reception') NOT NULL,
  reason      VARCHAR(300) NULL,
  created_by  INT UNSIGNED NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- 1 while the slot is taken, NULL once cancelled: lets the UNIQUE key below
  -- guarantee no double booking at the database level, while still allowing
  -- a cancelled slot to be booked again.
  active_flag TINYINT GENERATED ALWAYS AS (IF(status = 'cancelled', NULL, 1)) STORED,
  CONSTRAINT fk_appt_doctor  FOREIGN KEY (doctor_id)  REFERENCES doctors(user_id),
  CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  CONSTRAINT fk_appt_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_doctor_slot (doctor_id, starts_at, active_flag),
  INDEX idx_appt_doctor_time (doctor_id, starts_at),
  INDEX idx_appt_patient (patient_id, starts_at)
) ENGINE=InnoDB;

CREATE TABLE medical_history (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id  INT UNSIGNED NOT NULL,
  doctor_id   INT UNSIGNED NULL,
  -- who wrote the entry: the patient (health questionnaire) or a doctor (after a visit)
  source      ENUM('patient','doctor') NOT NULL DEFAULT 'doctor',
  entry_type  ENUM('condition','allergy','medication','surgery','note') NOT NULL,
  title       VARCHAR(200) NOT NULL,
  details     TEXT NULL,
  recorded_at DATE NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_hist_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  CONSTRAINT fk_hist_doctor  FOREIGN KEY (doctor_id)  REFERENCES doctors(user_id) ON DELETE SET NULL,
  INDEX idx_hist_patient (patient_id, recorded_at)
) ENGINE=InnoDB;
