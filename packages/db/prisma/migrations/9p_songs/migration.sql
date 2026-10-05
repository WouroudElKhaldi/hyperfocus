-- Songs people add to their own music player (a YouTube link they paste), one row per person and video.
CREATE TABLE "Song" (
    "id" SERIAL NOT NULL,
    "yt" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "artist" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL DEFAULT current_setting('hyperfocus.user_id'),
    CONSTRAINT "Song_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Song_userId_yt_key" ON "Song"("userId", "yt");
CREATE INDEX "Song_userId_idx" ON "Song"("userId");
ALTER TABLE "Song" ADD CONSTRAINT "Song_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
