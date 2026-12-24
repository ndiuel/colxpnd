CREATE TABLE `developer_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`wallet_address` text NOT NULL,
	`message` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `developer_challenges_wallet_idx` ON `developer_challenges` (`wallet_address`);--> statement-breakpoint
CREATE INDEX `developer_challenges_expires_idx` ON `developer_challenges` (`expires_at`);--> statement-breakpoint
CREATE TABLE `developer_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`wallet_address` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE INDEX `developer_sessions_wallet_idx` ON `developer_sessions` (`wallet_address`);--> statement-breakpoint
CREATE INDEX `developer_sessions_expires_idx` ON `developer_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `merchant_key_events` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`event` text NOT NULL,
	`key_prefix` text NOT NULL,
	`actor_wallet` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `merchant_key_events_merchant_idx` ON `merchant_key_events` (`merchant_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `merchants` ADD `api_key_status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `merchants` ADD `api_key_created_at` integer;--> statement-breakpoint
ALTER TABLE `merchants` ADD `api_key_last_used_at` integer;--> statement-breakpoint
ALTER TABLE `merchants` ADD `api_key_revoked_at` integer;--> statement-breakpoint
ALTER TABLE `merchants` ADD `on_chain_registered_at` integer;--> statement-breakpoint
ALTER TABLE `merchants` ADD `registration_tx_hash` text;