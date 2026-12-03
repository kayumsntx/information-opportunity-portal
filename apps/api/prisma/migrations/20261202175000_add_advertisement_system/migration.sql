-- CreateEnum
CREATE TYPE "AdProviderType" AS ENUM ('GOOGLE_ADSENSE', 'DIRECT_ADVERTISEMENT', 'CUSTOM_HTML');
CREATE TYPE "AdPlacementKey" AS ENUM (
  'HEADER', 'HOMEPAGE_TOP', 'HOMEPAGE_MIDDLE', 'HOMEPAGE_BOTTOM',
  'SIDEBAR', 'ARTICLE_TOP', 'ARTICLE_MIDDLE', 'ARTICLE_BOTTOM',
  'SEARCH_RESULTS', 'FOOTER'
);
CREATE TYPE "AdCampaignStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'REJECTED');
CREATE TYPE "AdTargetDevice" AS ENUM ('ALL', 'DESKTOP', 'MOBILE');

-- CreateTable: advertisement_providers
CREATE TABLE "advertisement_providers" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" "AdProviderType" NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT false,
  "publisher_id" TEXT,
  "adsense_client_id" TEXT,
  "auto_ads_enabled" BOOLEAN NOT NULL DEFAULT false,
  "config_json" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "advertisement_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ad_placements
CREATE TABLE "ad_placements" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "placement_key" "AdPlacementKey" NOT NULL,
  "provider_type" "AdProviderType" NOT NULL,
  "ad_format" TEXT NOT NULL DEFAULT 'auto',
  "adsense_slot_id" TEXT,
  "desktop_visible" BOOLEAN NOT NULL DEFAULT true,
  "mobile_visible" BOOLEAN NOT NULL DEFAULT true,
  "is_enabled" BOOLEAN NOT NULL DEFAULT false,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "display_rules" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ad_placements_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ad_campaigns
CREATE TABLE "ad_campaigns" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "advertiser_name" TEXT NOT NULL,
  "banner_image_url" TEXT NOT NULL,
  "destination_url" TEXT NOT NULL,
  "alt_text" TEXT NOT NULL,
  "placement_id" TEXT NOT NULL,
  "start_date" TIMESTAMP(3) NOT NULL,
  "end_date" TIMESTAMP(3) NOT NULL,
  "status" "AdCampaignStatus" NOT NULL DEFAULT 'DRAFT',
  "priority" INTEGER NOT NULL DEFAULT 0,
  "target_device" "AdTargetDevice" NOT NULL DEFAULT 'ALL',
  "sanitized_html" TEXT,
  "created_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ad_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ad_creatives
CREATE TABLE "ad_creatives" (
  "id" TEXT NOT NULL,
  "campaign_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "image_url" TEXT NOT NULL,
  "alt_text" TEXT NOT NULL,
  "width" INTEGER,
  "height" INTEGER,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ad_creatives_pkey" PRIMARY KEY ("id")
);

-- CreateTable: advertisement_settings
CREATE TABLE "advertisement_settings" (
  "id" TEXT NOT NULL,
  "ads_enabled" BOOLEAN NOT NULL DEFAULT false,
  "ads_txt_content" TEXT,
  "consent_required" BOOLEAN NOT NULL DEFAULT true,
  "excluded_paths" JSONB,
  "updated_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "advertisement_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "advertisement_providers_type_key" ON "advertisement_providers"("type");
CREATE UNIQUE INDEX "ad_placements_placement_key_key" ON "ad_placements"("placement_key");
CREATE INDEX "ad_placements_is_enabled_priority_idx" ON "ad_placements"("is_enabled", "priority");
CREATE INDEX "ad_campaigns_placement_id_status_start_date_end_date_idx" ON "ad_campaigns"("placement_id", "status", "start_date", "end_date");
CREATE INDEX "ad_creatives_campaign_id_idx" ON "ad_creatives"("campaign_id");

ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_placement_id_fkey" FOREIGN KEY ("placement_id") REFERENCES "ad_placements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ad_creatives" ADD CONSTRAINT "ad_creatives_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "ad_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
