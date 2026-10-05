-- Course parts marked finished in the study log (P3-32), one row per person, course and part.
CREATE TABLE "StudyPart" (
    "id" SERIAL NOT NULL,
    "course" TEXT NOT NULL,
    "part" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL DEFAULT current_setting('hyperfocus.user_id'),
    CONSTRAINT "StudyPart_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StudyPart_userId_course_part_key" ON "StudyPart"("userId", "course", "part");
CREATE INDEX "StudyPart_userId_idx" ON "StudyPart"("userId");
ALTER TABLE "StudyPart" ADD CONSTRAINT "StudyPart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
