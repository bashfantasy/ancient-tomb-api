-- CreateTable
CREATE TABLE "areas" (
    "area_id" VARCHAR(4) NOT NULL,
    "area_no" SMALLINT NOT NULL,
    "ancestor" VARCHAR(60) NOT NULL DEFAULT '',
    "descendant" VARCHAR(60) NOT NULL DEFAULT '',
    "bill" INTEGER NOT NULL DEFAULT 0,
    "phone" VARCHAR(60) NOT NULL DEFAULT '',
    "remark" VARCHAR(120) NOT NULL DEFAULT '',
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "areas_pkey" PRIMARY KEY ("area_id","area_no")
);

-- CreateIndex
CREATE INDEX "areas_descendant_idx" ON "areas"("descendant");
