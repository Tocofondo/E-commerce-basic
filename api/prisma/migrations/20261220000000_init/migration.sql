-- Las columnas con utf8mb4_bin (emails y códigos) y los CHECK del final están
-- escritos a mano: Prisma no los puede expresar en schema.prisma.

-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `phone` VARCHAR(30) NOT NULL,
    `hashed_password` VARCHAR(255) NOT NULL,
    `full_name` VARCHAR(255) NULL,
    `role` VARCHAR(20) NOT NULL DEFAULT 'customer',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `referral_code` VARCHAR(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `referred_by_id` CHAR(36) NULL,
    `referral_rewarded_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `users_email_key`(`email`),
    UNIQUE INDEX `users_referral_code_key`(`referral_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(255) NOT NULL,
    `description` TEXT NOT NULL,
    `category` VARCHAR(100) NOT NULL,
    `price` DECIMAL(12, 2) NOT NULL,
    `original_price` DECIMAL(12, 2) NULL,
    `stock` INTEGER NOT NULL DEFAULT 0,
    `rating` DOUBLE NULL,
    `review_count` INTEGER NULL,
    `badge_label` VARCHAR(50) NULL,
    `badge_variant` VARCHAR(20) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `products_category_idx`(`category`),
    INDEX `products_is_active_idx`(`is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_images` (
    `id` CHAR(36) NOT NULL,
    `product_id` INTEGER NOT NULL,
    `filename` VARCHAR(255) NOT NULL,
    `content_type` VARCHAR(100) NOT NULL,
    `thumb_filename` VARCHAR(255) NULL,
    `width` INTEGER NULL,
    `height` INTEGER NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_images_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `orders` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` CHAR(36) NULL,
    `customer_email` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    `subtotal` DECIMAL(12, 2) NOT NULL,
    `discount_total` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(12, 2) NOT NULL,
    `discounts` JSON NOT NULL,
    `coupon_id` INTEGER NULL,
    `coupon_code` VARCHAR(40) NULL,
    `shipping_full_name` VARCHAR(255) NOT NULL,
    `shipping_phone` VARCHAR(50) NULL,
    `shipping_address` VARCHAR(255) NOT NULL,
    `shipping_city` VARCHAR(100) NOT NULL,
    `shipping_postal_code` VARCHAR(20) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `orders_user_id_idx`(`user_id`),
    INDEX `orders_coupon_id_idx`(`coupon_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `product_id` INTEGER NULL,
    `product_name` VARCHAR(255) NOT NULL,
    `product_image` VARCHAR(1000) NOT NULL,
    `unit_price` DECIMAL(12, 2) NOT NULL,
    `qty` INTEGER NOT NULL,

    INDEX `order_items_order_id_idx`(`order_id`),
    INDEX `order_items_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `promotions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `percent` DECIMAL(5, 2) NOT NULL,
    `product_id` INTEGER NULL,
    `category` VARCHAR(100) NULL,
    `min_qty` INTEGER NOT NULL DEFAULT 1,
    `min_amount` DECIMAL(12, 2) NULL,
    `starts_at` DATETIME(3) NULL,
    `ends_at` DATETIME(3) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `promotions_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `coupons` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `percent` DECIMAL(5, 2) NOT NULL,
    `min_amount` DECIMAL(12, 2) NULL,
    `max_uses` INTEGER NULL,
    `uses` INTEGER NOT NULL DEFAULT 0,
    `expires_at` DATETIME(3) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `origin` VARCHAR(20) NOT NULL DEFAULT 'admin',
    `owner_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `coupons_code_key`(`code`),
    INDEX `coupons_owner_id_idx`(`owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `withdrawal_requests` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `full_name` VARCHAR(255) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `phone` VARCHAR(30) NOT NULL,
    `order_number` VARCHAR(50) NOT NULL,
    `reason` TEXT NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `withdrawal_requests_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_referred_by_id_fkey` FOREIGN KEY (`referred_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_images` ADD CONSTRAINT `product_images_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_coupon_id_fkey` FOREIGN KEY (`coupon_id`) REFERENCES `coupons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `promotions` ADD CONSTRAINT `promotions_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `coupons` ADD CONSTRAINT `coupons_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs
ALTER TABLE `users` ADD CONSTRAINT `ck_users_role` CHECK (role IN ('customer', 'admin'));
ALTER TABLE `users` ADD CONSTRAINT `ck_users_email_lowercase` CHECK (email = LOWER(email));
ALTER TABLE `products` ADD CONSTRAINT `ck_products_badge_variant` CHECK (badge_variant IS NULL OR badge_variant IN ('sale', 'new', 'out-of-stock', 'featured', 'neutral'));
ALTER TABLE `products` ADD CONSTRAINT `ck_products_stock` CHECK (stock >= 0);
ALTER TABLE `orders` ADD CONSTRAINT `ck_orders_status` CHECK (status IN ('pendiente', 'pagado', 'enviado', 'entregado', 'cancelado'));
ALTER TABLE `orders` ADD CONSTRAINT `ck_orders_contact` CHECK (customer_email IS NOT NULL OR shipping_phone IS NOT NULL);
ALTER TABLE `promotions` ADD CONSTRAINT `ck_promotions_kind` CHECK (kind IN ('product', 'order'));
ALTER TABLE `promotions` ADD CONSTRAINT `ck_promotions_percent` CHECK (percent > 0 AND percent <= 100);
ALTER TABLE `promotions` ADD CONSTRAINT `ck_promotions_min_qty` CHECK (min_qty >= 1);
ALTER TABLE `promotions` ADD CONSTRAINT `ck_promotions_single_scope` CHECK (product_id IS NULL OR category IS NULL);
ALTER TABLE `promotions` ADD CONSTRAINT `ck_promotions_min_amount` CHECK ((kind = 'order') = (min_amount IS NOT NULL));
ALTER TABLE `coupons` ADD CONSTRAINT `ck_coupons_code_upper` CHECK (code = UPPER(code));
ALTER TABLE `coupons` ADD CONSTRAINT `ck_coupons_percent` CHECK (percent > 0 AND percent <= 100);
ALTER TABLE `coupons` ADD CONSTRAINT `ck_coupons_origin` CHECK (origin IN ('admin', 'referral'));
ALTER TABLE `coupons` ADD CONSTRAINT `ck_coupons_uses` CHECK (uses >= 0);
ALTER TABLE `coupons` ADD CONSTRAINT `ck_coupons_max_uses` CHECK (max_uses IS NULL OR uses <= max_uses);
ALTER TABLE `withdrawal_requests` ADD CONSTRAINT `ck_withdrawal_requests_status` CHECK (status IN ('pendiente', 'resuelta'));
