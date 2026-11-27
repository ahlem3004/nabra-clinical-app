-- CreateTable
CREATE TABLE "BootstrapState" (
    "key" VARCHAR(32) NOT NULL DEFAULT 'initial-owner',
    "ownerUserId" UUID NOT NULL,
    "completedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BootstrapState_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "BootstrapState_ownerUserId_key" ON "BootstrapState"("ownerUserId");

-- AddForeignKey
ALTER TABLE "BootstrapState" ADD CONSTRAINT "BootstrapState_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
