-- Chat persistence schema. Account IDs are the UUID identifiers issued by Identity.
-- Django migrations are the source of truth; this file is a MariaDB reference schema.

CREATE DATABASE IF NOT EXISTS `py_smartdocs`
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE `py_smartdocs`;

CREATE TABLE IF NOT EXISTS `conversations`
(
    `conversations_id`         INT          NOT NULL AUTO_INCREMENT,
    `conversations_account_id` CHAR(36)     NOT NULL,
    `conversations_name`       VARCHAR(255) NOT NULL DEFAULT '',
    `conversations_title`      VARCHAR(255) NOT NULL DEFAULT '',
    `conversations_created_at` DATETIME(6)  NOT NULL,
    PRIMARY KEY (`conversations_id`),
    KEY `conversations_name_idx` (`conversations_name`),
    UNIQUE KEY `conversations_account_id_unique` (`conversations_account_id`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `messages`
(
    `messages_id`             INT         NOT NULL AUTO_INCREMENT,
    `message_conversation_id` INT         NOT NULL,
    `messages_is_user_send`   TINYINT(1)  NOT NULL,
    `messages_content`        LONGTEXT    NOT NULL,
    `messages_created_at`     DATETIME(6) NOT NULL,
    PRIMARY KEY (`messages_id`),
    KEY `message_conversation_id_idx` (`message_conversation_id`),
    CONSTRAINT `messages_conversation_fk`
        FOREIGN KEY (`message_conversation_id`) REFERENCES `conversations` (`conversations_id`)
            ON DELETE CASCADE
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;
