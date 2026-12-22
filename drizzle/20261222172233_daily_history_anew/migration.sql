-- What was done on each day is not carried over to the times that it was done. The work of today is done once more, which finds what is left.
DELETE FROM "daily_days";
--> statement-breakpoint
-- A job that was given up says which day it was for, and nobody can do it again without the time.
DELETE FROM "failures" WHERE "task" = '"daily"';
