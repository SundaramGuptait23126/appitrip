-- MySQL Workbench Setup Script for Laptop Microservices
-- Creates isolated schemas for Auth Service and Product Service

CREATE DATABASE IF NOT EXISTS auth_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE DATABASE IF NOT EXISTS product_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- ==========================================
-- 1. AUTH MICROSERVICE SCHEMA (auth_db)
-- ==========================================
USE auth_db;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  revoked TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_refresh_token_hash (token_hash),
  KEY idx_refresh_user_id (user_id),
  KEY idx_refresh_tokens_expires_at (expires_at),
  CONSTRAINT fk_refresh_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;

-- ==========================================
-- 2. PRODUCT MICROSERVICE SCHEMA (product_db)
-- ==========================================
USE product_db;

CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  address VARCHAR(255) NOT NULL DEFAULT '',
  description TEXT NULL,
  hotel_photo MEDIUMTEXT NULL,
  room_photos LONGTEXT NULL,
  price DECIMAL(10, 2) NOT NULL,
  checkin_time VARCHAR(20) NOT NULL DEFAULT '14:00',
  checkout_time VARCHAR(20) NOT NULL DEFAULT '11:00',
  stock INT NOT NULL DEFAULT 10,
  created_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_products_created_by (created_by),
  KEY idx_products_price_id (price, id DESC),
  KEY idx_products_name (name)
) ENGINE=InnoDB;

INSERT IGNORE INTO products (id, name, address, description, price, checkin_time, checkout_time, stock, created_by) VALUES
  (1, 'Goa Beachfront Resort & Villa', 'Calangute Beach Road, North Goa, Goa 403516', 'Private beach access, infinity pool & breakfast', 4299.00, '14:00', '11:00', 18, 1),
  (2, 'Manali Himalayan Pine Retreat', 'Old Manali, Near Mall Road, Himachal Pradesh 175131', 'Snow view cottages, bonfire & Mall Road transfer', 2899.00, '13:00', '10:30', 14, 1),
  (3, 'Jaipur Royal Heritage Haveli', 'MI Road, Pink City, Jaipur, Rajasthan 302001', 'Rooftop dining, palace tour & airport pickup', 3499.00, '14:00', '11:00', 22, 1),
  (4, 'Mumbai Marine Drive Sea Suite', 'Netaji Subhash Chandra Bose Road, Marine Drive, Mumbai 400020', 'Executive sea-facing rooms near business district', 6499.00, '15:00', '12:00', 9, 1);

-- ==========================================
-- 3. HOTEL MICROSERVICE SCHEMA (hotel_db)
-- ==========================================
CREATE DATABASE IF NOT EXISTS hotel_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE hotel_db;

CREATE TABLE IF NOT EXISTS hotels (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  address VARCHAR(255) NOT NULL DEFAULT '',
  description TEXT NULL,
  hotel_photo MEDIUMTEXT NULL,
  room_photos LONGTEXT NULL,
  price DECIMAL(10, 2) NOT NULL,
  checkin_time VARCHAR(20) NOT NULL DEFAULT '14:00',
  checkout_time VARCHAR(20) NOT NULL DEFAULT '11:00',
  stock INT NOT NULL DEFAULT 10,
  created_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_hotels_created_by (created_by),
  KEY idx_hotels_price_id (price, id DESC),
  KEY idx_hotels_name (name),
  FULLTEXT KEY idx_hotels_search (name, address, description)
) ENGINE=InnoDB;

INSERT IGNORE INTO hotels (id, name, address, description, price, checkin_time, checkout_time, stock, created_by) VALUES
  (1, 'Goa Beachfront Resort & Villa', 'Calangute Beach Road, North Goa, Goa 403516', 'Private beach access, infinity pool & breakfast', 4299.00, '14:00', '11:00', 18, 1),
  (2, 'Manali Himalayan Pine Retreat', 'Old Manali, Near Mall Road, Himachal Pradesh 175131', 'Snow view cottages, bonfire & Mall Road transfer', 2899.00, '13:00', '10:30', 14, 1),
  (3, 'Jaipur Royal Heritage Haveli', 'MI Road, Pink City, Jaipur, Rajasthan 302001', 'Rooftop dining, palace tour & airport pickup', 3499.00, '14:00', '11:00', 22, 1),
  (4, 'Mumbai Marine Drive Sea Suite', 'Netaji Subhash Chandra Bose Road, Marine Drive, Mumbai 400020', 'Executive sea-facing rooms near business district', 6499.00, '15:00', '12:00', 9, 1);

CREATE TABLE IF NOT EXISTS bookings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_ref VARCHAR(32) NOT NULL,
  hotel_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  room_type VARCHAR(100) NOT NULL DEFAULT 'DELUXE DOUBLE AC ROOM',
  check_in VARCHAR(20) NOT NULL,
  check_out VARCHAR(20) NOT NULL,
  nights INT NOT NULL DEFAULT 1,
  rooms INT NOT NULL DEFAULT 1,
  adults INT NOT NULL DEFAULT 2,
  guest_title VARCHAR(10) NOT NULL DEFAULT 'Mr',
  guest_first_name VARCHAR(80) NOT NULL,
  guest_last_name VARCHAR(80) NOT NULL,
  guest_email VARCHAR(191) NOT NULL,
  guest_phone VARCHAR(30) NOT NULL,
  coupon_code VARCHAR(40) NULL,
  trip_secure TINYINT(1) NOT NULL DEFAULT 0,
  payment_mode VARCHAR(30) NOT NULL DEFAULT 'pay_now',
  total_amount DECIMAL(10, 2) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_bookings_ref (booking_ref),
  KEY idx_bookings_user (user_id),
  KEY idx_bookings_hotel_id (hotel_id),
  KEY idx_bookings_created_at (created_at),
  CONSTRAINT fk_bookings_hotel
    FOREIGN KEY (hotel_id) REFERENCES hotels(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;
