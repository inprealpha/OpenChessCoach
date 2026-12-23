-- One row for each day an install that agreed was used. The newest version of a day replaces the one before.
CREATE TABLE IF NOT EXISTS days (
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (id, day)
);
